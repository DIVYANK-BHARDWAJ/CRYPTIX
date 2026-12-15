import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { monitorEventLoopDelay, IntervalHistogram } from 'perf_hooks';

@Injectable()
export class MetricsService implements OnModuleDestroy {
  private readonly loopMonitor: IntervalHistogram;
  private readonly latenciesMs: number[] = [];
  private readonly maxSamples = 2000;
  private totalRequests = 0;
  private serverErrors = 0;
  private submissionsTotal = 0;
  private readonly startedAt = Date.now();

  constructor() {
    this.loopMonitor = monitorEventLoopDelay({ resolution: 20 });
    this.loopMonitor.enable();
  }

  onModuleDestroy() {
    this.loopMonitor.disable();
  }

  recordRequest(durationMs: number, statusCode: number, isSubmission = false) {
    this.totalRequests++;
    if (statusCode >= 500) this.serverErrors++;
    if (isSubmission) this.submissionsTotal++;
    if (this.latenciesMs.length >= this.maxSamples) {
      this.latenciesMs.shift();
    }
    this.latenciesMs.push(durationMs);
  }

  private percentile(sorted: number[], p: number): number {
    if (sorted.length === 0) return 0;
    const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
    return Number(sorted[idx].toFixed(2));
  }

  getSnapshot() {
    const sorted = [...this.latenciesMs].sort((a, b) => a - b);
    const mem = process.memoryUsage();
    return {
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      totalRequests: this.totalRequests,
      serverErrors: this.serverErrors,
      errorRatePct:
        this.totalRequests > 0
          ? Number(((this.serverErrors / this.totalRequests) * 100).toFixed(3))
          : 0,
      submissionsTotal: this.submissionsTotal,
      latencyMs: {
        p50: this.percentile(sorted, 50),
        p95: this.percentile(sorted, 95),
        p99: this.percentile(sorted, 99),
      },
      eventLoopDelayMs: {
        mean: Number((this.loopMonitor.mean / 1e6).toFixed(2)),
        p99: Number((this.loopMonitor.percentile(99) / 1e6).toFixed(2)),
      },
      memoryMb: {
        rss: Math.round(mem.rss / (1024 * 1024)),
        heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
      },
    };
  }
}
