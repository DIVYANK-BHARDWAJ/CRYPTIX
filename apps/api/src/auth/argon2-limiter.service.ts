import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CRYPTIX_ERROR_CODES } from '@cryptix/shared';
import { EnvConfig } from '../config/env.validation';
import { CryptixHttpException } from '../common/exceptions/cryptix.exception';

@Injectable()
export class Argon2LimiterService {
  private readonly maxConcurrent: number;
  private readonly maxQueue = 200;
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {
    this.maxConcurrent = this.configService.get('MAX_CONCURRENT_ARGON2', { infer: true });
  }

  getStats() {
    return {
      active: this.active,
      queued: this.queue.length,
      maxConcurrent: this.maxConcurrent,
    };
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      if (this.queue.length >= this.maxQueue) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.RATE_LIMITED,
          'Authentication service is temporarily busy. Please retry shortly.',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      await new Promise<void>((resolve) => {
        this.queue.push(resolve);
      });
    }

    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}
