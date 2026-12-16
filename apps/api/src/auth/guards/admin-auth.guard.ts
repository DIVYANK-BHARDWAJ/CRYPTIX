import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { CRYPTIX_ERROR_CODES } from '@cryptix/shared';
import { CryptixHttpException } from '../../common/exceptions/cryptix.exception';
import {
  ADMIN_CSRF_COOKIE,
  ADMIN_SESSION_COOKIE,
  SessionService,
  ValidatedAdminSession,
} from '../session.service';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface AdminAuthenticatedRequest extends Request {
  admin?: ValidatedAdminSession['admin'];
  adminSessionId?: string;
  __validatedAdminSession?: ValidatedAdminSession;
}

@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(private readonly sessionService: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AdminAuthenticatedRequest>();
    const rawToken = req.cookies?.[ADMIN_SESSION_COOKIE] as string | undefined;

    if (!rawToken) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Administrator authentication required',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const validated =
      req.__validatedAdminSession ?? (await this.sessionService.validateAdminSession(rawToken));
    if (!validated) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Invalid or expired administrator session',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
      if (!this.sessionService.verifyCsrf(req, ADMIN_CSRF_COOKIE, rawToken)) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.CSRF_INVALID,
          'Invalid or missing CSRF token',
          HttpStatus.FORBIDDEN,
        );
      }
    }

    req.admin = validated.admin;
    req.adminSessionId = validated.sessionId;
    return true;
  }
}
