import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuditActorType, TeamStatus } from '@prisma/client';
import { Response } from 'express';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { CurrentAdmin } from '../auth/decorators/current-subject.decorator';
import { ValidatedAdminSession } from '../auth/session.service';
import { RequestWithCorrelation } from '../common/middleware/correlation-id.middleware';
import { SharedCacheService } from '../common/cache/shared-cache.service';
import { EventStateService } from '../events/event-state.service';
import { ReadinessService } from '../events/readiness.service';
import { LeaderboardService } from '../leaderboard/leaderboard.service';
import {
  OfficialExportType,
  ResultFinalizationService,
} from '../leaderboard/result-finalization.service';
import { ScoreIntegrityService } from '../leaderboard/score-integrity.service';
import {
  AdminAuditQueryDto,
  AdminSubmissionsQueryDto,
  AdminTeamsQueryDto,
  CreateClueDto,
  CreateEventDto,
  CreateTeamDto,
  ImportTeamsDto,
  MandatoryReasonDto,
  OptionalReasonDto,
  ReorderCluesDto,
  TestClueAnswerDto,
  UpdateClueDto,
  UpdateEventDto,
  UpdateTeamDto,
} from './dto/admin.dto';
import {
  MemberActionReasonDto,
  ResetMemberPasswordDto,
  UpdateRegistrationConfigDto,
} from './dto/admin-registration.dto';
import { AdminCluesService } from './services/admin-clues.service';
import { AdminEventsService } from './services/admin-events.service';
import { AdminOperationsService, ExportType } from './services/admin-operations.service';
import { AdminRegistrationService } from './services/admin-registration.service';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { AdminTeamsService } from './services/admin-teams.service';
import { ContentGenerationService } from './services/content-generation.service';
import { Argon2LimiterService } from '../auth/argon2-limiter.service';
import { SessionService } from '../auth/session.service';

@ApiTags('Admin')
@Controller('admin')
@UseGuards(AdminAuthGuard)
export class AdminController {
  constructor(
    private readonly eventsService: AdminEventsService,
    private readonly eventStateService: EventStateService,
    private readonly readinessService: ReadinessService,
    private readonly teamsService: AdminTeamsService,
    private readonly cluesService: AdminCluesService,
    private readonly operationsService: AdminOperationsService,
    private readonly registrationService: AdminRegistrationService,
    private readonly leaderboardService: LeaderboardService,
    private readonly scoreIntegrityService: ScoreIntegrityService,
    private readonly resultFinalizationService: ResultFinalizationService,
    private readonly contentGenerationService: ContentGenerationService,
    private readonly cache: SharedCacheService,
    private readonly argon2Limiter: Argon2LimiterService,
    private readonly sessionService: SessionService,
  ) {
    this.eventLoopDelay.enable();
  }

  private readonly eventLoopDelay = monitorEventLoopDelay({ resolution: 10 });
  private lastElu = performance.eventLoopUtilization();

  // ==================== RUNTIME METRICS ====================

  @Get('system/metrics')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get process-level runtime CPU, memory, event-loop, and cache metrics' })
  getRuntimeMetrics() {
    const mem = process.memoryUsage();
    const cpu = process.cpuUsage();
    const elu = performance.eventLoopUtilization(this.lastElu);
    this.lastElu = performance.eventLoopUtilization();
    return {
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      memoryBytes: {
        rss: mem.rss,
        heapTotal: mem.heapTotal,
        heapUsed: mem.heapUsed,
        external: mem.external,
        arrayBuffers: mem.arrayBuffers,
      },
      cpuMicroseconds: {
        user: cpu.user,
        system: cpu.system,
      },
      eventLoopUtilization: Number(elu.utilization.toFixed(4)),
      eventLoopDelayMs: {
        resolutionMs: 10,
        p50: Number((this.eventLoopDelay.percentile(50) / 1e6).toFixed(2)),
        p95: Number((this.eventLoopDelay.percentile(95) / 1e6).toFixed(2)),
        max: Number((this.eventLoopDelay.max / 1e6).toFixed(2)),
      },
      argon2: this.argon2Limiter.getStats(),
      sessionCache: this.sessionService.getCacheStats(),
    };
  }

  // ==================== DASHBOARD ====================

  @Get('dashboard')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get live operational dashboard metrics for an event' })
  getDashboard(@Query('eventId', new ParseUUIDPipe()) eventId: string) {
    return this.eventsService.getDashboard(eventId);
  }

  // ==================== COMPETITIONS / EVENTS ====================

  @Get('events')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List all competitions' })
  listEvents() {
    return this.eventsService.listEvents();
  }

  @Post('events')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Create a new competition in DRAFT status' })
  createEvent(
    @Body() dto: CreateEventDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.eventsService.createEvent(dto, admin.id, req.correlationId);
  }

  @Get('events/:eventId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get competition details' })
  getEvent(@Param('eventId', new ParseUUIDPipe()) eventId: string) {
    return this.eventsService.getEvent(eventId);
  }

  @Patch('events/:eventId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Update unstarted competition configuration' })
  updateEvent(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Body() dto: UpdateEventDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.eventsService.updateEvent(eventId, dto, admin.id, req.correlationId);
  }

  @Get('events/:eventId/readiness')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Validate competition readiness checklist' })
  getEventReadiness(@Param('eventId', new ParseUUIDPipe()) eventId: string) {
    return this.readinessService.evaluateReadiness(eventId);
  }

  @Post('events/:eventId/prepare')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Transition DRAFT competition to READY after readiness validation' })
  async prepareEvent(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    await this.eventStateService.prepareEvent(eventId, admin.id, req.correlationId);
    return this.eventsService.getEvent(eventId);
  }

  @Post('events/:eventId/return-to-draft')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Return READY competition to DRAFT for configuration edits' })
  async returnToDraft(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Body() dto: OptionalReasonDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    await this.eventStateService.returnToDraft(eventId, admin.id, dto.reason, req.correlationId);
    return this.eventsService.getEvent(eventId);
  }

  private async invalidateEventStateCache(eventId: string): Promise<void> {
    await Promise.all([
      this.cache.del(`cryptix:event-meta:${eventId}`),
      this.cache.del(`cryptix:event-status:${eventId}`),
      this.cache.del('cryptix:event-status:latest'),
    ]);
  }

  @Post('events/:eventId/start')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Start a READY competition' })
  async startEvent(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    await this.eventStateService.startEvent(eventId, admin.id, req.correlationId);
    await this.invalidateEventStateCache(eventId);
    return this.eventsService.getEvent(eventId);
  }

  @Post('events/:eventId/pause')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Pause a LIVE competition with mandatory reason' })
  async pauseEvent(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Body() dto: MandatoryReasonDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    await this.eventStateService.pauseEvent(eventId, admin.id, dto.reason, req.correlationId);
    await this.invalidateEventStateCache(eventId);
    return this.eventsService.getEvent(eventId);
  }

  @Post('events/:eventId/resume')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Resume a PAUSED competition' })
  async resumeEvent(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    await this.eventStateService.resumeEvent(eventId, admin.id, req.correlationId);
    await this.invalidateEventStateCache(eventId);
    return this.eventsService.getEvent(eventId);
  }

  @Post('events/:eventId/end')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'End a LIVE or PAUSED competition with mandatory reason' })
  async endEvent(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Body() dto: MandatoryReasonDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    await this.eventStateService.endEvent(eventId, admin.id, dto.reason, req.correlationId);
    await this.invalidateEventStateCache(eventId);
    return this.eventsService.getEvent(eventId);
  }

  @Post('events/:eventId/cancel')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Cancel an unstarted competition with mandatory reason' })
  async cancelEvent(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Body() dto: MandatoryReasonDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    await this.eventStateService.cancelEvent(eventId, admin.id, dto.reason, req.correlationId);
    await this.invalidateEventStateCache(eventId);
    return this.eventsService.getEvent(eventId);
  }

  @Post('events/:eventId/reset')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Completely reset an event to DRAFT and wipe all teams, progress, and results',
  })
  async resetEvent(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Body() dto: MandatoryReasonDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    await this.eventStateService.resetEvent(eventId, admin.id, dto.reason, req.correlationId, false);
    await this.invalidateEventStateCache(eventId);
    await this.cache.del(`cryptix:leaderboard:${eventId}`);
    return this.eventsService.getEvent(eventId);
  }

  @Post('events/:eventId/hard-reset')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Hard reset an event to DRAFT and wipe all teams, progress, results, and audit logs',
  })
  async hardResetEvent(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Body() dto: OptionalReasonDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    await this.eventStateService.resetEvent(eventId, admin.id, dto.reason, req.correlationId, true);
    await this.invalidateEventStateCache(eventId);
    await this.cache.del(`cryptix:leaderboard:${eventId}`);
    return this.eventsService.getEvent(eventId);
  }

  // ==================== TEAMS ====================

  @Get('teams')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List and monitor teams for an event' })
  listTeams(@Query() query: AdminTeamsQueryDto) {
    return this.teamsService.listTeams(query);
  }

  @Post('teams')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Register a single team and generate one-time credential' })
  createTeam(
    @Body() dto: CreateTeamDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.teamsService.createTeam(dto, admin.id, req.correlationId);
  }

  @Post('teams/import/validate')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Validate CSV team import payload without mutating database' })
  validateTeamImport(@Body() dto: ImportTeamsDto) {
    return this.teamsService.validateImport(dto.eventId, dto.csvContent);
  }

  @Post('teams/import')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Atomically import teams from CSV and return one-time credentials' })
  importTeams(
    @Body() dto: ImportTeamsDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.teamsService.importTeams(dto.eventId, dto.csvContent, admin.id, req.correlationId);
  }

  @Get('teams/:teamId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get detailed team profile and submission/solve timeline' })
  getTeamDetail(@Param('teamId', new ParseUUIDPipe()) teamId: string) {
    return this.teamsService.getTeamDetail(teamId);
  }

  @Patch('teams/:teamId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Update unstarted team metadata' })
  updateTeam(
    @Param('teamId', new ParseUUIDPipe()) teamId: string,
    @Body() dto: UpdateTeamDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.teamsService.updateTeam(teamId, dto, admin.id, req.correlationId);
  }

  @Post('teams/:teamId/reset-credential')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Reset team credential, revoke sessions, and preserve progress' })
  resetTeamCredential(
    @Param('teamId', new ParseUUIDPipe()) teamId: string,
    @Body() dto: MandatoryReasonDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.teamsService.resetCredential(teamId, dto.reason, admin.id, req.correlationId);
  }

  @Post('teams/:teamId/revoke-sessions')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Revoke all active sessions for a team' })
  revokeTeamSessions(
    @Param('teamId', new ParseUUIDPipe()) teamId: string,
    @Body() dto: MandatoryReasonDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.teamsService.revokeSessions(teamId, dto.reason, admin.id, req.correlationId);
  }

  @Post('teams/:teamId/disqualify')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Disqualify a team and revoke active sessions' })
  disqualifyTeam(
    @Param('teamId', new ParseUUIDPipe()) teamId: string,
    @Body() dto: MandatoryReasonDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.teamsService.disqualifyTeam(teamId, dto.reason, admin.id, req.correlationId);
  }

  // ==================== CHALLENGES / CLUES ====================

  @Get('clues')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List challenges for an event' })
  listClues(@Query('eventId', new ParseUUIDPipe()) eventId: string) {
    return this.cluesService.listClues(eventId);
  }

  @Post('clues')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Create a challenge in DRAFT status' })
  createClue(
    @Body() dto: CreateClueDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.cluesService.createClue(dto, admin.id, req.correlationId);
  }

  @Post('clues/reorder')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Atomically reorder all challenges in an unstarted event' })
  reorderClues(
    @Body() dto: ReorderCluesDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.cluesService.reorderClues(dto.eventId, dto.clueIds, admin.id, req.correlationId);
  }

  @Get('clues/:clueId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get challenge details (without plaintext answers or digests)' })
  getClue(@Param('clueId', new ParseUUIDPipe()) clueId: string) {
    return this.cluesService.getClue(clueId);
  }

  @Patch('clues/:clueId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Update unstarted challenge and/or replace accepted answers' })
  updateClue(
    @Param('clueId', new ParseUUIDPipe()) clueId: string,
    @Body() dto: UpdateClueDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.cluesService.updateClue(clueId, dto, admin.id, req.correlationId);
  }

  @Delete('clues/:clueId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete challenge from an unstarted event with no history' })
  deleteClue(
    @Param('clueId', new ParseUUIDPipe()) clueId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.cluesService.deleteClue(clueId, admin.id, req.correlationId);
  }

  @Get('events/:eventId/question-control')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get Question Control Centre lifecycle and live per-question statistics' })
  getQuestionControl(@Param('eventId', new ParseUUIDPipe()) eventId: string) {
    return this.cluesService.getQuestionControlSummary(eventId);
  }

  @Post('events/:eventId/clues/:clueId/release')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Release next sequential published question to all eligible teams' })
  async releaseQuestion(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Param('clueId', new ParseUUIDPipe()) clueId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    const res = await this.cluesService.releaseClue(eventId, clueId, admin.id, req.correlationId);
    await this.invalidateQuestionReleaseCaches(eventId);
    return res;
  }

  @Post('events/:eventId/clues/:clueId/close')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Close currently released question (unsolved teams receive zero marks)' })
  async closeQuestion(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Param('clueId', new ParseUUIDPipe()) clueId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    const res = await this.cluesService.closeClue(eventId, clueId, admin.id, req.correlationId);
    await this.invalidateQuestionReleaseCaches(eventId);
    return res;
  }

  private async invalidateQuestionReleaseCaches(eventId: string): Promise<void> {
    await Promise.all([
      this.invalidateEventStateCache(eventId),
      this.cache.del(`cryptix:released-clue:${eventId}`),
      this.cache.del(`cryptix:released-clue-full:${eventId}`),
      this.cache.del(`cryptix:released-clue-id:${eventId}`),
    ]);
  }

  @Post('clues/:clueId/publish')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Publish a challenge prior to event start' })
  publishClue(
    @Param('clueId', new ParseUUIDPipe()) clueId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.cluesService.publishClue(clueId, admin.id, req.correlationId);
  }

  @Post('clues/:clueId/unpublish')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Return a challenge to DRAFT prior to event start' })
  unpublishClue(
    @Param('clueId', new ParseUUIDPipe()) clueId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.cluesService.unpublishClue(clueId, admin.id, req.correlationId);
  }

  @Post('clues/:clueId/test-answer')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Test a candidate answer against gameplay validation rules' })
  testClueAnswer(
    @Param('clueId', new ParseUUIDPipe()) clueId: string,
    @Body() dto: TestClueAnswerDto,
  ) {
    return this.cluesService.testAnswer(clueId, dto.answer);
  }

  // ==================== SUBMISSIONS, AUDIT & EXPORTS ====================

  @Get('submissions')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List read-only submission history with filters' })
  listSubmissions(@Query() query: AdminSubmissionsQueryDto) {
    return this.operationsService.listSubmissions(query);
  }

  @Get('submissions/:submissionId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get submission detail' })
  getSubmission(@Param('submissionId', new ParseUUIDPipe()) submissionId: string) {
    return this.operationsService.getSubmission(submissionId);
  }

  @Get('audit')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List read-only administrative and system audit logs' })
  listAuditLogs(@Query() query: AdminAuditQueryDto) {
    return this.operationsService.listAuditLogs(query);
  }

  @Get('events/:eventId/export')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Export safe operational CSV (formula-injection protected)' })
  async exportEventCsv(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Query('type') type: ExportType = 'team-progress',
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
    @Res() res: Response,
  ) {
    const allowed: ExportType[] = [
      'team-registration',
      'team-progress',
      'submissions',
      'summary',
      'timing-matrix',
      'per-question-results',
    ];
    const exportType: ExportType = allowed.includes(type) ? type : 'team-progress';
    const result = await this.operationsService.exportEventCsv(
      eventId,
      exportType,
      admin.id,
      req.correlationId,
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(result.csv);
  }

  // ==================== LEADERBOARD, INTEGRITY & OFFICIAL RESULTS ====================

  @Get('events/:eventId/leaderboard')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get administrative live or finalized leaderboard' })
  getLeaderboard(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Query('search') search?: string,
    @Query('teamStatus') teamStatus?: TeamStatus,
    @Query('qualificationStatus') qualificationStatus?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.leaderboardService.getAdminLeaderboard(eventId, {
      search,
      teamStatus,
      qualificationStatus,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Math.min(100, Number(pageSize)) : 50,
    });
  }

  @Get('events/:eventId/integrity')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Verify score integrity against immutable Solve records' })
  verifyScoreIntegrity(@Param('eventId', new ParseUUIDPipe()) eventId: string) {
    return this.scoreIntegrityService.verifyEventScoreIntegrity(eventId);
  }

  @Get('events/:eventId/results')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get official finalized/published results summary' })
  getOfficialResults(@Param('eventId', new ParseUUIDPipe()) eventId: string) {
    return this.leaderboardService.getAdminLeaderboard(eventId, { page: 1, pageSize: 100 });
  }

  @Post('events/:eventId/results/finalize')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Finalize immutable official rankings and qualification snapshot' })
  finalizeResults(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.resultFinalizationService.finalizeEventResults(eventId, {
      actorType: AuditActorType.ADMIN,
      adminId: admin.id,
      correlationId: req.correlationId,
    });
  }

  @Post('events/:eventId/results/publish')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Publish finalized official results to participants' })
  publishResults(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.resultFinalizationService.publishEventResults(
      eventId,
      admin.id,
      req.correlationId,
    );
  }

  @Get('events/:eventId/results/export')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Export immutable official competition results CSV' })
  async exportOfficialResultsCsv(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Query('type') type: OfficialExportType = 'leaderboard',
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
    @Res() res: Response,
  ) {
    const allowed: OfficialExportType[] = [
      'leaderboard',
      'qualified',
      'eliminated',
      'disqualified',
      'challenge-performance',
      'summary',
    ];
    const exportType: OfficialExportType = allowed.includes(type) ? type : 'leaderboard';
    const result = await this.resultFinalizationService.exportOfficialResultsCsv(
      eventId,
      exportType,
      admin.id,
      req.correlationId,
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(result.csv);
  }

  // ==================== V4 CONTENT & VARIANT MANAGEMENT ====================

  @Post('events/:eventId/content/import')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Import the 10-case NEXORA V4 production question bank and 40 field definitions' })
  importProductionContent(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
  ) {
    return this.contentGenerationService.importProductionBank(eventId, admin.id);
  }

  @Post('events/:eventId/variants/generate')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Generate deterministic team-specific evidence variants and protected digests' })
  generateVariants(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Query('regenerate') regenerate: string | undefined,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
  ) {
    return this.contentGenerationService.generateVariantsForEvent(eventId, admin.id, {
      regenerate: regenerate === 'true',
    });
  }

  @Post('events/:eventId/variants/generate-async')
  @HttpCode(HttpStatus.ACCEPTED)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Queue durable PostgreSQL-tracked variant generation job (202 Accepted)' })
  generateVariantsAsync(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Query('regenerate') regenerate: string | undefined,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
  ) {
    return this.contentGenerationService.enqueueAsyncVariantGeneration(eventId, admin.id, {
      regenerate: regenerate === 'true',
    });
  }

  @Post('events/:eventId/variants/verify')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Verify all variant evidence objects and SHA-256 checksums in private MinIO' })
  verifyVariants(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
  ) {
    return this.contentGenerationService.verifyEventResources(eventId, admin.id);
  }

  @Get('events/:eventId/variants')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List generated team-specific challenge variants and resource verification states' })
  listVariants(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Query('clueOrder') clueOrder?: string,
  ) {
    const orderNum = clueOrder ? Number(clueOrder) : undefined;
    return this.contentGenerationService.listVariants(
      eventId,
      orderNum && Number.isFinite(orderNum) ? orderNum : undefined,
    );
  }

  @Get('events/:eventId/variants/jobs')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List content generation jobs for an event' })
  listGenerationJobs(@Param('eventId', new ParseUUIDPipe()) eventId: string) {
    return this.contentGenerationService.listGenerationJobs(eventId);
  }

  @Get('events/:eventId/variants/resources/:resourceId/preview')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Generate short-lived signed preview URL for a variant evidence resource' })
  previewVariantResource(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Param('resourceId', new ParseUUIDPipe()) resourceId: string,
  ) {
    return this.contentGenerationService.getAdminResourcePreviewUrl(eventId, resourceId);
  }

  @Post('system/maintenance')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Enable or disable shared emergency maintenance recovery state' })
  async setEmergencyMaintenance(
    @Body() body: { enabled: boolean; reason?: string },
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    const previous = await this.cache.getEmergencyMaintenance();
    const state = {
      enabled: Boolean(body.enabled),
      reason: body.reason?.trim() || undefined,
      activatedAt: body.enabled ? new Date().toISOString() : undefined,
      activatedBy: admin.username,
    };
    await this.cache.setEmergencyMaintenance(state);

    let dbReconciliation: { eventId: string | null; action: string; restoredMs: number } = {
      eventId: null,
      action: 'SKIPPED_DB_UNREACHABLE',
      restoredMs: 0,
    };
    try {
      dbReconciliation = await this.eventStateService.reconcileMaintenanceOutage({
        enabled: state.enabled,
        outageStartedAt: previous.activatedAt ? new Date(previous.activatedAt) : undefined,
        adminId: admin.id,
        reason: state.reason,
        correlationId: req.correlationId,
      });
      if (dbReconciliation.eventId) {
        await this.cache.del(`cryptix:event-meta:${dbReconciliation.eventId}`);
        await this.cache.del(`cryptix:event-status:${dbReconciliation.eventId}`);
        await this.cache.del('cryptix:event-status:latest');
      }
    } catch {
      // PostgreSQL may be unavailable during emergency outage; Redis flag remains active.
    }

    return { ...state, dbReconciliation };
  }

  // ==================== SELF-SERVICE REGISTRATION & MEMBER MANAGEMENT ====================

  @Get('events/:eventId/registration')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get self-service registration overview, limits, and member rosters' })
  getRegistrationOverview(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Query('search') search?: string,
  ) {
    return this.registrationService.getRegistrationOverview(eventId, search);
  }

  @Patch('events/:eventId/registration/config')
  @ApiOperation({ summary: 'Configure registration lifecycle and team size/capacity limits' })
  updateRegistrationConfig(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Body() dto: UpdateRegistrationConfigDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.registrationService.updateRegistrationConfig(
      eventId,
      dto,
      admin.id,
      req.correlationId,
    );
  }

  @Post('events/:eventId/teams/:teamId/rotate-invite')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate confidential invitation code for a registered team' })
  rotateTeamInviteCode(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Param('teamId', new ParseUUIDPipe()) teamId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.registrationService.rotateTeamInviteCode(
      eventId,
      teamId,
      admin.id,
      req.correlationId,
    );
  }

  @Post('events/:eventId/members/:memberId/remove')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a team member prior to registration freeze' })
  removeMember(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Param('memberId', new ParseUUIDPipe()) memberId: string,
    @Body() body: MemberActionReasonDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.registrationService.removeMember(
      eventId,
      memberId,
      admin.id,
      body.reason,
      req.correlationId,
    );
  }

  @Post('events/:eventId/members/:memberId/deactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Deactivate a participant account and revoke active sessions' })
  deactivateMember(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Param('memberId', new ParseUUIDPipe()) memberId: string,
    @Body() body: MemberActionReasonDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.registrationService.deactivateMember(
      eventId,
      memberId,
      admin.id,
      body.reason,
      req.correlationId,
    );
  }

  @Post('events/:eventId/members/:memberId/reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset a participant member password and revoke active sessions' })
  resetMemberPassword(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Param('memberId', new ParseUUIDPipe()) memberId: string,
    @Body() body: ResetMemberPasswordDto,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
  ) {
    return this.registrationService.resetMemberPassword(
      eventId,
      memberId,
      body.newPassword,
      admin.id,
      req.correlationId,
    );
  }

  @Get('events/:eventId/registration/export')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Export registration teams and member rosters CSV' })
  async exportRegistrationCsv(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @CurrentAdmin() admin: ValidatedAdminSession['admin'],
    @Req() req: RequestWithCorrelation,
    @Res() res: Response,
  ) {
    const result = await this.registrationService.exportRegistrationsCsv(
      eventId,
      admin.id,
      req.correlationId,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(result.csv);
  }
}
