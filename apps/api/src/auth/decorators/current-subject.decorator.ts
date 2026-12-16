import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { TeamAuthenticatedRequest } from '../guards/team-auth.guard';
import { AdminAuthenticatedRequest } from '../guards/admin-auth.guard';
import { ValidatedAdminSession, ValidatedTeamSession } from '../session.service';

export const CurrentTeam = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ValidatedTeamSession['team'] => {
    const req = ctx.switchToHttp().getRequest<TeamAuthenticatedRequest>();
    return req.team!;
  },
);

export const CurrentTeamMember = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ValidatedTeamSession['member'] | undefined => {
    const req = ctx.switchToHttp().getRequest<TeamAuthenticatedRequest>();
    return req.teamMember;
  },
);

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ValidatedAdminSession['admin'] => {
    const req = ctx.switchToHttp().getRequest<AdminAuthenticatedRequest>();
    return req.admin!;
  },
);
