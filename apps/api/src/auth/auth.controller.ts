import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AdminMeResponse, TeamMeResponse } from '@cryptix/shared';
import { AuthService } from './auth.service';
import { AdminLoginDto, TeamLoginDto } from './dto/auth.dto';
import {
  ADMIN_SESSION_COOKIE,
  SessionService,
  TEAM_SESSION_COOKIE,
  ValidatedAdminSession,
  ValidatedTeamSession,
} from './session.service';
import { TeamAuthGuard } from './guards/team-auth.guard';
import { AdminAuthGuard } from './guards/admin-auth.guard';
import { CurrentAdmin, CurrentTeam, CurrentTeamMember } from './decorators/current-subject.decorator';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
  ) {}

  @Post('team/login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Authenticate a participant team' })
  async teamLogin(
    @Body() dto: TeamLoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<TeamMeResponse> {
    const priorRawToken = req.cookies?.[TEAM_SESSION_COOKIE] as string | undefined;
    const result = await this.authService.loginTeam(dto, {
      priorRawToken,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    });

    this.sessionService.setSessionCookies(
      res,
      TEAM_SESSION_COOKIE,
      result.rawToken,
      result.csrfToken,
      result.expiresAt,
    );

    return result.team;
  }

  @Post('team/logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(TeamAuthGuard)
  @ApiOperation({ summary: 'Revoke the current team session' })
  async teamLogout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const rawToken = req.cookies?.[TEAM_SESSION_COOKIE] as string | undefined;
    if (rawToken) {
      await this.sessionService.revokeByRawToken(rawToken);
    }
    this.sessionService.clearSessionCookie(res, TEAM_SESSION_COOKIE);
  }

  @Get('team/me')
  @UseGuards(TeamAuthGuard)
  @ApiOperation({ summary: 'Get authenticated team and member profile' })
  teamMe(
    @CurrentTeam() team: ValidatedTeamSession['team'],
    @CurrentTeamMember() member: ValidatedTeamSession['member'] | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): TeamMeResponse {
    this.sessionService.attachCsrfHeaderForToken(
      res,
      req.cookies?.[TEAM_SESSION_COOKIE] as string | undefined,
    );
    return this.authService.toTeamMeResponse(team, member);
  }

  @Post('admin/login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Authenticate an administrator' })
  async adminLogin(
    @Body() dto: AdminLoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AdminMeResponse> {
    const priorRawToken = req.cookies?.[ADMIN_SESSION_COOKIE] as string | undefined;
    const result = await this.authService.loginAdmin(dto, {
      priorRawToken,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    });

    this.sessionService.setSessionCookies(
      res,
      ADMIN_SESSION_COOKIE,
      result.rawToken,
      result.csrfToken,
      result.expiresAt,
    );

    return result.admin;
  }

  @Post('admin/logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AdminAuthGuard)
  @ApiOperation({ summary: 'Revoke the current administrator session' })
  async adminLogout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const rawToken = req.cookies?.[ADMIN_SESSION_COOKIE] as string | undefined;
    if (rawToken) {
      await this.sessionService.revokeByRawToken(rawToken);
    }
    this.sessionService.clearSessionCookie(res, ADMIN_SESSION_COOKIE);
  }

  @Get('admin/me')
  @UseGuards(AdminAuthGuard)
  @ApiOperation({ summary: 'Get authenticated administrator profile' })
  adminMe(
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): AdminMeResponse {
    this.sessionService.attachCsrfHeaderForToken(
      res,
      req.cookies?.[ADMIN_SESSION_COOKIE] as string | undefined,
    );
    return this.authService.toAdminMeResponse(admin);
  }
}
