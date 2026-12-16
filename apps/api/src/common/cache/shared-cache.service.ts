import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { EnvConfig } from '../../config/env.validation';

export interface MaintenanceState {
  enabled: boolean;
  reason?: string;
  activatedAt?: string;
  activatedBy?: string;
}

const INCR_TTL_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local pttl = redis.call('PTTL', KEYS[1])
if pttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  pttl = tonumber(ARGV[1])
end
return { current, pttl }
`;

@Injectable()
export class SharedCacheService implements OnModuleDestroy {
  private readonly logger = new Logger(SharedCacheService.name);
  private readonly redisUrl?: string;
  private readonly redisCacheMode: 'full' | 'control-only';
  private readonly redis?: Redis;
  private readonly localCache = new Map<string, { value: unknown; expiresAt: number }>();
  private readonly localCounters = new Map<string, { count: number; expiresAt: number }>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly maxLocalEntries = 2000;
  private readonly maxLocalCounters = 10000;
  private hits = 0;
  private misses = 0;
  private redisErrors = 0;
  private maintenanceFallback: MaintenanceState = { enabled: false };

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {
    this.redisUrl = this.configService.get('REDIS_URL', { infer: true });
    this.redisCacheMode = this.configService.get('REDIS_CACHE_MODE', { infer: true });
    if (this.redisUrl) {
      const useTls = this.redisUrl.startsWith('rediss://');
      this.redis = new Redis(this.redisUrl, {
        connectTimeout: 2500,
        commandTimeout: 1500,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        lazyConnect: false,
        ...(useTls ? { tls: {} } : {}),
        retryStrategy: (times) => Math.min(times * 250, 3000),
      });
      this.redis.on('error', (err) => {
        this.redisErrors++;
        this.logger.warn(`Redis client error: ${err.message}`);
      });
    }
  }

  async onModuleDestroy() {
    this.localCache.clear();
    this.localCounters.clear();
    this.inFlight.clear();
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        this.redis.disconnect();
      }
    }
  }

  getStats() {
    return {
      backend: this.redis ? 'ioredis+local-fallback' : 'in-memory',
      redisStatus: this.redis ? this.redis.status : 'disabled',
      hits: this.hits,
      misses: this.misses,
      redisErrors: this.redisErrors,
      localEntries: this.localCache.size,
      localCounters: this.localCounters.size,
    };
  }

  async getOrSet<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      this.hits++;
      return cached;
    }

    const pending = this.inFlight.get(key) as Promise<T> | undefined;
    if (pending) {
      this.hits++;
      return pending;
    }

    this.misses++;
    const promise = (async () => {
      try {
        const fresh = await loader();
        await this.set(key, fresh, ttlMs);
        return fresh;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, promise);
    return promise;
  }

  async get<T>(key: string, forceRedis = false): Promise<T | null> {
    const useRedis =
      this.redis &&
      this.redis.status === 'ready' &&
      (forceRedis || this.redisCacheMode === 'full');
    if (useRedis && this.redis) {
      try {
        const raw = await this.redis.get(key);
        if (typeof raw === 'string') {
          return JSON.parse(raw) as T;
        }
        return null;
      } catch (err) {
        this.redisErrors++;
        this.logger.warn(
          `Redis GET failed for "${key}", using bounded fallback: ${err instanceof Error ? err.message : 'err'}`,
        );
      }
    }

    const entry = this.localCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.localCache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  async set(key: string, value: unknown, ttlMs: number, forceRedis = false): Promise<void> {
    const serialized = JSON.stringify(value);
    const useRedis =
      this.redis &&
      this.redis.status === 'ready' &&
      (forceRedis || this.redisCacheMode === 'full');
    if (useRedis && this.redis) {
      try {
        const ttlSec = Math.max(1, Math.ceil(ttlMs / 1000));
        await this.redis.setex(key, ttlSec, serialized);
        return;
      } catch (err) {
        this.redisErrors++;
        this.logger.warn(
          `Redis SETEX failed for "${key}": ${err instanceof Error ? err.message : 'err'}`,
        );
      }
    }

    if (this.localCache.size >= this.maxLocalEntries) {
      const oldestKey = this.localCache.keys().next().value;
      if (oldestKey) this.localCache.delete(oldestKey);
    }
    this.localCache.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  async del(key: string): Promise<void> {
    this.localCache.delete(key);
    if (this.redis && this.redis.status === 'ready') {
      try {
        await this.redis.del(key);
      } catch {
        this.redisErrors++;
      }
    }
  }

  async incrWithTtl(
    key: string,
    ttlMs: number,
  ): Promise<{ totalHits: number; timeToExpire: number }> {
    const safeTtlMs = Math.max(1000, ttlMs);
    if (this.redis && this.redis.status === 'ready' && this.redisCacheMode === 'full') {
      try {
        const res = (await this.redis.eval(INCR_TTL_LUA, 1, key, String(safeTtlMs))) as [
          number,
          number,
        ];
        return {
          totalHits: Number(res[0]),
          timeToExpire: Math.max(1, Math.ceil(Number(res[1]) / 1000)),
        };
      } catch (err) {
        this.redisErrors++;
        this.logger.warn(
          `Redis INCR failed for "${key}", using bounded fallback: ${err instanceof Error ? err.message : 'err'}`,
        );
      }
    }

    const now = Date.now();
    const existing = this.localCounters.get(key);
    if (!existing || now > existing.expiresAt) {
      if (this.localCounters.size >= this.maxLocalCounters) {
        const oldestKey = this.localCounters.keys().next().value;
        if (oldestKey) this.localCounters.delete(oldestKey);
      }
      this.localCounters.set(key, { count: 1, expiresAt: now + safeTtlMs });
      return { totalHits: 1, timeToExpire: Math.ceil(safeTtlMs / 1000) };
    }

    existing.count += 1;
    return {
      totalHits: existing.count,
      timeToExpire: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
    };
  }

  async getEmergencyMaintenance(): Promise<MaintenanceState> {
    const val = await this.get<MaintenanceState>('cryptix:system:maintenance', true);
    return val ?? this.maintenanceFallback;
  }

  async setEmergencyMaintenance(state: MaintenanceState): Promise<void> {
    this.maintenanceFallback = state;
    await this.set('cryptix:system:maintenance', state, 24 * 60 * 60 * 1000, true);
  }

  async pingRedis(): Promise<boolean> {
    if (!this.redis) return true;
    try {
      const res = await this.redis.ping();
      return res === 'PONG';
    } catch {
      return false;
    }
  }
}
