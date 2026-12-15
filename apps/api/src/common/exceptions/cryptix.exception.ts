import { HttpException, HttpStatus } from '@nestjs/common';

export class CryptixHttpException extends HttpException {
  constructor(errorCode: string, message: string, status: HttpStatus, details?: unknown) {
    super(
      {
        errorCode,
        message,
        ...(details !== undefined ? { details } : {}),
      },
      status,
    );
  }
}
