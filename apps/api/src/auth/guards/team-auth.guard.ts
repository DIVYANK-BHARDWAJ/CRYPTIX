import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { CRYPTIX_ERROR_CODES } from '@cryptix/shared';
import { CryptixHttpException } from '../../common/exceptions/cryptix.exception';
import {
  SessionService,
  TEAM_CSRF_COOKIE,
  TEAM_SESSION_COOKIE,
  ValidatedTeamSession,
} from '../session.service';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface TeamAuthenticatedRequest extends Request {
  team?: ValidatedTeamSession['team'];
  teamMember?: ValidatedTeamSession['member'];
  teamSessionId?: string;
  __validatedTeamSession?: ValidatedTeamSession;
}

@Injectable()
export class TeamAuthGuard implements CanActivate {
  constructor(private readonly sessionService: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<TeamAuthenticatedRequest>();
    const rawToken = req.cookies?.[TEAM_SESSION_COOKIE] as string | undefined;

    if (!rawToken) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Team authentication required',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const validated =
      req.__validatedTeamSession ?? (await this.sessionService.validateTeamSession(rawToken));
    if (!validated) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Invalid or expired team session',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
      if (!this.sessionService.verifyCsrf(req, TEAM_CSRF_COOKIE, rawToken)) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.CSRF_INVALID,
          'Invalid or missing CSRF token',
          HttpStatus.FORBIDDEN,
        );
      }
    }

    req.team = validated.team;
    req.teamMember = validated.member;
    req.teamSessionId = validated.sessionId;
    return true;
  }
}
