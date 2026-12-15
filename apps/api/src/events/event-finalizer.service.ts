import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvConfig } from '../config/env.validation';
import { EventStateService } from './event-state.service';

@Injectable()
export class EventFinalizerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventFinalizerService.name);
  private timer: NodeJS.Timeout | null = null;
  private isRunning = false;

  constructor(
    private readonly eventStateService: EventStateService,
    private readonly configService: ConfigService<EnvConfig, true>,
  ) {}

  onModuleInit(): void {
    const nodeEnv = this.configService.get('NODE_ENV', { infer: true });
    if (nodeEnv === 'test') {
      return;
    }

    this.timer = setInterval(() => {
      void this.tick();
    }, 15_000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async tick(): Promise<number> {
    if (this.isRunning) {
      return 0;
    }
    this.isRunning = true;
    try {
      const count = await this.eventStateService.finalizeExpiredEvents();
      if (count > 0) {
        this.logger.log(`Auto-finalized ${count} expired competition(s)`);
      }
      return count;
    } catch (err) {
      this.logger.error(
        `Auto-finalization sweep failed: ${err instanceof Error ? err.message : 'unknown'}`,
      );
      return 0;
    } finally {
      this.isRunning = false;
    }
  }
}
