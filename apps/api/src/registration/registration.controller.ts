import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import {
  CreateTeamRegistrationResponse,
  JoinTeamResponse,
  PublicRegistrationInfoResponse,
} from '@cryptix/shared';
import { SessionService, TEAM_SESSION_COOKIE } from '../auth/session.service';
import { CreateTeamRegistrationDto, JoinTeamRegistrationDto } from './registration.dto';
import { RegistrationService } from './registration.service';

@ApiTags('Registration')
@Controller('registration')
export class RegistrationController {
  constructor(
    private readonly registrationService: RegistrationService,
    private readonly sessionService: SessionService,
  ) {}

  @Get('status')
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @ApiOperation({ summary: 'Get public registration status and capacity for the active event' })
  getStatus(@Query('eventId') eventId?: string): Promise<PublicRegistrationInfoResponse> {
    return this.registrationService.getPublicStatus(eventId);
  }

  @Post('create-team')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Create a new team and register the first team member' })
  async createTeam(
    @Body() dto: CreateTeamRegistrationDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CreateTeamRegistrationResponse> {
    const priorRawToken = req.cookies?.[TEAM_SESSION_COOKIE] as string | undefined;
    const result = await this.registrationService.createTeam(dto, {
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

    return result.response;
  }

  @Post('join-team')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Join an existing team using a confidential invitation code' })
  async joinTeam(
    @Body() dto: JoinTeamRegistrationDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<JoinTeamResponse> {
    const priorRawToken = req.cookies?.[TEAM_SESSION_COOKIE] as string | undefined;
    const result = await this.registrationService.joinTeam(dto, {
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

    return result.response;
  }
}
