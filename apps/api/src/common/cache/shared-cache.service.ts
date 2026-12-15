import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as net from 'net';
import * as tls from 'tls';
import { EnvConfig } from '../../config/env.validation';

export interface MaintenanceState {
  enabled: boolean;
  reason?: string;
  activatedAt?: string;
  activatedBy?: string;
}

@Injectable()
export class SharedCacheService implements OnModuleDestroy {
  private readonly logger = new Logger(SharedCacheService.name);
  private readonly redisUrl?: string;
  private readonly localCache = new Map<string, { value: unknown; expiresAt: number }>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly maxLocalEntries = 2000;
  private hits = 0;
  private misses = 0;
  private redisErrors = 0;
  private maintenanceFallback: MaintenanceState = { enabled: false };

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {
    this.redisUrl = this.configService.get('REDIS_URL', { infer: true });
  }

  onModuleDestroy() {
    this.localCache.clear();
    this.inFlight.clear();
  }

  getStats() {
    return {
      backend: this.redisUrl ? 'redis+local-fallback' : 'in-memory',
      hits: this.hits,
      misses: this.misses,
      redisErrors: this.redisErrors,
      localEntries: this.localCache.size,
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

  async get<T>(key: string): Promise<T | null> {
    if (this.redisUrl) {
      try {
        const raw = await this.redisCommand(['GET', key]);
        if (typeof raw === 'string') {
          return JSON.parse(raw) as T;
        }
        return null;
      } catch (err) {
        this.redisErrors++;
        this.logger.warn(`Redis GET failed for "${key}", using bounded fallback: ${err instanceof Error ? err.message : 'err'}`);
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

  async set(key: string, value: unknown, ttlMs: number): Promise<void> {
    const serialized = JSON.stringify(value);
    if (this.redisUrl) {
      try {
        const ttlSec = Math.max(1, Math.ceil(ttlMs / 1000));
        await this.redisCommand(['SETEX', key, String(ttlSec), serialized]);
        return;
      } catch (err) {
        this.redisErrors++;
        this.logger.warn(`Redis SETEX failed for "${key}": ${err instanceof Error ? err.message : 'err'}`);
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
    if (this.redisUrl) {
      try {
        await this.redisCommand(['DEL', key]);
      } catch {
        this.redisErrors++;
      }
    }
  }

  async getEmergencyMaintenance(): Promise<MaintenanceState> {
    const val = await this.get<MaintenanceState>('cryptix:system:maintenance');
    return val ?? this.maintenanceFallback;
  }

  async setEmergencyMaintenance(state: MaintenanceState): Promise<void> {
    this.maintenanceFallback = state;
    await this.set('cryptix:system:maintenance', state, 24 * 60 * 60 * 1000);
  }

  async pingRedis(): Promise<boolean> {
    if (!this.redisUrl) return true;
    try {
      const res = await this.redisCommand(['PING']);
      return res === 'PONG';
    } catch {
      return false;
    }
  }

  private redisCommand(args: string[]): Promise<string | number | null> {
    return new Promise((resolve, reject) => {
      if (!this.redisUrl) {
        reject(new Error('No REDIS_URL configured'));
        return;
      }
      const u = new URL(this.redisUrl);
      const isTls = u.protocol === 'rediss:';
      const port = Number(u.port || (isTls ? 6380 : 6379));
      const host = u.hostname;
      const password = u.password ? decodeURIComponent(u.password) : undefined;
      const username = u.username ? decodeURIComponent(u.username) : undefined;

      const encodeCmd = (parts: string[]) =>
        `*${parts.length}\r\n` +
        parts.map((p) => `$${Buffer.byteLength(p, 'utf8')}\r\n${p}\r\n`).join('');

      const socket = isTls
        ? tls.connect({ host, port, servername: host })
        : net.createConnection({ host, port });

      socket.setTimeout(1500);
      let buffer = '';
      let authed = !password;
      let settled = false;

      const finish = (err: Error | null, res?: string | number | null) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        if (err) reject(err);
        else resolve(res ?? null);
      };

      socket.on('error', (err) => finish(err));
      socket.on('timeout', () => finish(new Error('Redis command timeout')));
      socket.on('connect', () => {
        if (password) {
          const authArgs = username && username !== 'default' ? ['AUTH', username, password] : ['AUTH', password];
          socket.write(encodeCmd(authArgs));
        } else {
          socket.write(encodeCmd(args));
        }
      });

      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        if (!buffer.endsWith('\r\n')) return;

        if (!authed) {
          if (buffer.startsWith('+OK')) {
            authed = true;
            buffer = '';
            socket.write(encodeCmd(args));
            return;
          }
          finish(new Error(`Redis AUTH failed: ${buffer.trim()}`));
          return;
        }

        const first = buffer[0];
        if (first === '+') {
          finish(null, buffer.slice(1, buffer.indexOf('\r\n')));
        } else if (first === ':') {
          finish(null, Number(buffer.slice(1, buffer.indexOf('\r\n'))));
        } else if (first === '$') {
          const nl = buffer.indexOf('\r\n');
          const len = Number(buffer.slice(1, nl));
          if (len === -1) finish(null, null);
          else finish(null, buffer.slice(nl + 2, nl + 2 + len));
        } else if (first === '-') {
          finish(new Error(buffer.slice(1, buffer.indexOf('\r\n'))));
        } else {
          finish(null, buffer.trim());
        }
      });
    });
  }
}
