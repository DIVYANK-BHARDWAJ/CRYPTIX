import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { Response } from 'express';
import { RequestWithCorrelation } from '../middleware/correlation-id.middleware';
import { MetricsService } from '../metrics/metrics.service';
import { redactSensitiveFields } from '../utils/secret-redaction';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const httpCtx = context.switchToHttp();
    const req = httpCtx.getRequest<RequestWithCorrelation>();
    const res = httpCtx.getResponse<Response>();
    const startedAt = Date.now();
    const reqPath = req.originalUrl ?? req.url;
    const isSubmission = req.method === 'POST' && reqPath.includes('/clues/answer');

    return next.handle().pipe(
      tap({
        next: () => {
          const durationMs = Date.now() - startedAt;
          this.metrics.recordRequest(durationMs, res.statusCode, isSubmission);
          const logPayload = redactSensitiveFields({
            correlationId: req.correlationId ?? 'unknown',
            method: req.method,
            path: reqPath,
            statusCode: res.statusCode,
            durationMs,
          });
          this.logger.log(JSON.stringify(logPayload));
        },
        error: () => {
          const durationMs = Date.now() - startedAt;
          this.metrics.recordRequest(durationMs, res.statusCode >= 400 ? res.statusCode : 500, isSubmission);
          const logPayload = redactSensitiveFields({
            correlationId: req.correlationId ?? 'unknown',
            method: req.method,
            path: reqPath,
            statusCode: res.statusCode,
            durationMs,
          });
          this.logger.warn(JSON.stringify(logPayload));
        },
      }),
    );
  }
}
