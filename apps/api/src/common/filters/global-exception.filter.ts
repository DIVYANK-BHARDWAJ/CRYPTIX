import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiErrorResponse } from '@cryptix/shared';
import { RequestWithCorrelation } from '../middleware/correlation-id.middleware';
import { redactSensitiveFields } from '../utils/secret-redaction';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithCorrelation>();

    const isProduction = process.env.NODE_ENV === 'production';
    const correlationId = request.correlationId ?? 'unknown';

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorCode = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected error occurred.';
    let details: unknown;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
        errorCode = HttpStatus[statusCode] ?? 'HTTP_ERROR';
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const body = exceptionResponse as Record<string, unknown>;
        const rawMessage = body.message;
        if (Array.isArray(rawMessage)) {
          message = 'Validation failed';
          details = redactSensitiveFields(rawMessage);
          errorCode = 'VALIDATION_ERROR';
        } else if (typeof rawMessage === 'string') {
          message = rawMessage;
          errorCode =
            typeof body.errorCode === 'string'
              ? body.errorCode
              : HttpStatus[statusCode] ?? 'HTTP_ERROR';
        }
      }
    } else if (exception instanceof Error) {
      this.logger.error(
        JSON.stringify(
          redactSensitiveFields({
            correlationId,
            path: request.originalUrl ?? request.url,
            error: exception.message,
            stack: isProduction ? undefined : exception.stack,
          }),
        ),
      );
      if (!isProduction) {
        message = exception.message;
      }
    }

    const payload: ApiErrorResponse = {
      statusCode,
      errorCode,
      message,
      correlationId,
      timestamp: new Date().toISOString(),
      path: request.originalUrl ?? request.url,
      ...(details !== undefined ? { details } : {}),
    };

    response.status(statusCode).json(payload);
  }
}
