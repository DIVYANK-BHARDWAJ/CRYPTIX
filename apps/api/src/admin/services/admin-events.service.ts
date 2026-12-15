import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditActorType, ClueStatus, EventStatus, TeamStatus } from '@prisma/client';
import {
  AdminDashboardResponse,
  AdminEventDto,
  AuditActorType as SharedAuditActorType,
  CRYPTIX_ERROR_CODES,
  EventStatus as SharedEventStatus,
} from '@cryptix/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { CryptixHttpException } from '../../common/exceptions/cryptix.exception';
import { CompetitionClockService } from '../../events/competition-clock.service';
import { ReadinessService } from '../../events/readiness.service';
import { CreateEventDto, UpdateEventDto } from '../dto/admin.dto';

const RECENT_ACTIVITY_THRESHOLD_SECONDS = 300;

@Injectable()
export class AdminEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: CompetitionClockService,
    private readonly readinessService: ReadinessService,
  ) {}

  toEventDto(event: {
    id: string;
    name: string;
    description: string | null;
    participantInstructions: string | null;
    status: EventStatus;
    durationSeconds: number;
    expectedClueCount: number;
    qualificationCount: number;
    participantRankVisible: boolean;
    startedAt: Date | null;
    endsAt: Date | null;
    pausedAt: Date | null;
    completedAt: Date | null;
    finalizedAt: Date | null;
    totalPausedMilliseconds: number;
    createdAt: Date;
    updatedAt: Date;
    version: number;
    _count?: { teams?: number; clues?: number };
  }): AdminEventDto {
    return {
      id: event.id,
      name: event.name,
      description: event.description,
      participantInstructions: event.participantInstructions,
      status: event.status as unknown as SharedEventStatus,
      durationSeconds: event.durationSeconds,
      expectedClueCount: event.expectedClueCount,
      qualificationCount: event.qualificationCount,
      participantRankVisible: event.participantRankVisible,
      startedAt: event.startedAt ? event.startedAt.toISOString() : null,
      endsAt: event.endsAt ? event.endsAt.toISOString() : null,
      pausedAt: event.pausedAt ? event.pausedAt.toISOString() : null,
      completedAt: event.completedAt ? event.completedAt.toISOString() : null,
      finalizedAt: event.finalizedAt ? event.finalizedAt.toISOString() : null,
      totalPausedMilliseconds: event.totalPausedMilliseconds,
      createdAt: event.createdAt.toISOString(),
      updatedAt: event.updatedAt.toISOString(),
      version: event.version,
      ...(event._count
        ? { teamCount: event._count.teams, clueCount: event._count.clues }
        : {}),
    };
  }

  async listEvents(): Promise<AdminEventDto[]> {
    const events = await this.prisma.event.findMany({
      orderBy: [{ createdAt: 'desc' }],
      include: {
        _count: {
          select: { teams: true, clues: true },
        },
      },
      take: 100,
    });
    return events.map((e) => this.toEventDto(e));
  }

  async getEvent(eventId: string): Promise<AdminEventDto> {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: {
        _count: {
          select: { teams: true, clues: true },
        },
      },
    });
    if (!event) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
        'Event not found',
        HttpStatus.NOT_FOUND,
      );
    }
    return this.toEventDto(event);
  }

  async createEvent(
    dto: CreateEventDto,
    adminId: string,
    correlationId?: string,
  ): Promise<AdminEventDto> {
    return this.prisma.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: {
          name: dto.name.trim(),
          description: dto.description?.trim() ?? null,
          participantInstructions: dto.participantInstructions?.trim() ?? null,
          durationSeconds: dto.durationSeconds ?? 3600,
          expectedClueCount: dto.expectedClueCount ?? 10,
          qualificationCount: dto.qualificationCount ?? 1,
          submissionCooldownSeconds: dto.submissionCooldownSeconds ?? 3,
          status: EventStatus.DRAFT,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId: event.id,
          action: 'EVENT_CREATED',
          targetType: 'Event',
          targetId: event.id,
          changes: {
            name: event.name,
            durationSeconds: event.durationSeconds,
            expectedClueCount: event.expectedClueCount,
            qualificationCount: event.qualificationCount,
          },
          correlationId,
        },
      });

      return this.toEventDto(event);
    });
  }

  async updateEvent(
    eventId: string,
    dto: UpdateEventDto,
    adminId: string,
    correlationId?: string,
  ): Promise<AdminEventDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
      const existing = await tx.event.findUnique({ where: { id: eventId } });
      if (!existing) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
          'Event not found',
          HttpStatus.NOT_FOUND,
        );
      }

      if (existing.status !== EventStatus.DRAFT && existing.status !== EventStatus.READY) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_CONFIGURATION_LOCKED,
          `Event configuration is immutable in status ${existing.status}`,
          HttpStatus.CONFLICT,
        );
      }

      // If READY event is modified, automatically return to DRAFT so readiness must be re-validated
      const nextStatus = existing.status === EventStatus.READY ? EventStatus.DRAFT : existing.status;

      const updated = await tx.event.update({
        where: { id: eventId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
          ...(dto.participantInstructions !== undefined
            ? { participantInstructions: dto.participantInstructions.trim() }
            : {}),
          ...(dto.durationSeconds !== undefined ? { durationSeconds: dto.durationSeconds } : {}),
          ...(dto.expectedClueCount !== undefined
            ? { expectedClueCount: dto.expectedClueCount }
            : {}),
          ...(dto.qualificationCount !== undefined
            ? { qualificationCount: dto.qualificationCount }
            : {}),
          status: nextStatus,
          version: { increment: 1 },
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'EVENT_UPDATED',
          targetType: 'Event',
          targetId: eventId,
          changes: {
            previousStatus: existing.status,
            newStatus: nextStatus,
            updatedFields: Object.keys(dto),
          },
          correlationId,
        },
      });

      return this.toEventDto(updated);
    });
  }

  async getDashboard(eventId: string): Promise<AdminDashboardResponse> {
    const serverNow = new Date();
    const recentThreshold = new Date(
      serverNow.getTime() - RECENT_ACTIVITY_THRESHOLD_SECONDS * 1000,
    );

    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
    });
    if (!event) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
        'Event not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const [
      teamStatusCounts,
      startedTeams,
      recentlyActiveTeams,
      submissionCounts,
      clueStatusCounts,
      clues,
      solveCountsByClue,
      recentAuditRows,
      readiness,
      allSolves,
      incorrectByClue,
      teamScoresAndOrder,
    ] = await Promise.all([
      this.prisma.team.groupBy({
        by: ['status'],
        where: { eventId },
        _count: { _all: true },
      }),
      this.prisma.team.count({
        where: { eventId, startedAt: { not: null } },
      }),
      this.prisma.team.count({
        where: {
          eventId,
          lastActiveAt: { gte: recentThreshold },
          status: { not: TeamStatus.DISQUALIFIED },
        },
      }),
      this.prisma.submission.groupBy({
        by: ['isCorrect'],
        where: { eventId },
        _count: { _all: true },
      }),
      this.prisma.clue.groupBy({
        by: ['status'],
        where: { eventId },
        _count: { _all: true },
      }),
      this.prisma.clue.findMany({
        where: { eventId, status: { not: ClueStatus.ARCHIVED } },
        orderBy: { order: 'asc' },
        select: { id: true, order: true, title: true },
      }),
      this.prisma.solve.groupBy({
        by: ['clueId'],
        where: { eventId },
        _count: { _all: true },
      }),
      this.prisma.adminAuditLog.findMany({
        where: { eventId },
        orderBy: { occurredAt: 'desc' },
        take: 15,
        include: { admin: { select: { username: true } } },
      }),
      this.readinessService.evaluateReadiness(eventId),
      this.prisma.solve.findMany({
        where: { eventId },
        orderBy: [{ teamId: 'asc' }, { clue: { order: 'asc' } }],
        select: {
          teamId: true,
          clueId: true,
          elapsedMilliseconds: true,
        },
      }),
      this.prisma.submission.groupBy({
        by: ['clueId'],
        where: { eventId, isCorrect: false },
        _count: { _all: true },
      }),
      this.prisma.team.findMany({
        where: { eventId, status: { not: TeamStatus.DISQUALIFIED } },
        select: { score: true, currentClueOrder: true, startedAt: true },
      }),
    ]);

    const teamByStatus = new Map(
      teamStatusCounts.map((r) => [r.status, r._count._all]),
    );
    const totalTeams = Array.from(teamByStatus.values()).reduce((a, b) => a + b, 0);
    const disqualifiedTeams = teamByStatus.get(TeamStatus.DISQUALIFIED) ?? 0;
    const completedTeams = teamByStatus.get(TeamStatus.COMPLETED) ?? 0;
    const expiredTeams = teamByStatus.get(TeamStatus.EXPIRED) ?? 0;

    const subByCorrect = new Map(
      submissionCounts.map((r) => [r.isCorrect, r._count._all]),
    );
    const correctSubmissions = subByCorrect.get(true) ?? 0;
    const incorrectSubmissions = subByCorrect.get(false) ?? 0;

    const clueByStatus = new Map(
      clueStatusCounts.map((r) => [r.status, r._count._all]),
    );

    const solvesMap = new Map(
      solveCountsByClue.map((r) => [r.clueId, r._count._all]),
    );
    const incorrectMap = new Map(
      incorrectByClue.map((r) => [r.clueId, r._count._all]),
    );

    // Compute individual challenge solve durations & medians
    const durationsByClue = new Map<string, number[]>();
    const prevElapsedByTeam = new Map<string, number>();
    for (const s of allSolves) {
      const prev = prevElapsedByTeam.get(s.teamId) ?? 0;
      const duration = Math.max(0, s.elapsedMilliseconds - prev);
      prevElapsedByTeam.set(s.teamId, s.elapsedMilliseconds);
      const list = durationsByClue.get(s.clueId) ?? [];
      list.push(duration);
      durationsByClue.set(s.clueId, list);
    }

    const challengeMetrics = clues.map((c) => {
      const solveCount = solvesMap.get(c.id) ?? 0;
      const incorrectCount = incorrectMap.get(c.id) ?? 0;
      // Only teams that started and reached at least this clue's order
      const reachedCount = teamScoresAndOrder.filter(
        (t) => t.startedAt !== null && t.currentClueOrder >= c.order,
      ).length;
      const completionRatePct =
        reachedCount > 0 ? Math.round((solveCount / reachedCount) * 100) : 0;
      const durations = (durationsByClue.get(c.id) ?? []).sort((a, b) => a - b);
      const medianSolveDurationMs =
        durations.length > 0 ? durations[Math.floor(durations.length / 2)] : null;
      return {
        clueId: c.id,
        order: c.order,
        title: c.title,
        reachedCount,
        solveCount,
        incorrectCount,
        completionRatePct,
        medianSolveDurationMs,
      };
    });

    const scoreBuckets = [
      { bucket: '0', min: 0, max: 0 },
      { bucket: '1-300', min: 1, max: 300 },
      { bucket: '301-600', min: 301, max: 600 },
      { bucket: '601-999', min: 601, max: 999 },
      { bucket: '1000+', min: 1000, max: Number.MAX_SAFE_INTEGER },
    ];
    const scoreDistribution = scoreBuckets.map((b) => ({
      bucket: b.bucket,
      count: teamScoresAndOrder.filter((t) => t.score >= b.min && t.score <= b.max).length,
    }));

    return {
      event: this.toEventDto(event),
      timing: this.clockService.buildTimingDto(event, serverNow),
      recentActivityThresholdSeconds: RECENT_ACTIVITY_THRESHOLD_SECONDS,
      metrics: {
        totalTeams,
        eligibleTeams: totalTeams - disqualifiedTeams,
        startedTeams,
        recentlyActiveTeams,
        completedTeams,
        disqualifiedTeams,
        expiredTeams,
        totalSubmissions: correctSubmissions + incorrectSubmissions,
        correctSubmissions,
        incorrectSubmissions,
        publishedClues: clueByStatus.get(ClueStatus.PUBLISHED) ?? 0,
        draftClues: clueByStatus.get(ClueStatus.DRAFT) ?? 0,
      },
      clueCompletion: clues.map((c) => ({
        clueId: c.id,
        order: c.order,
        title: c.title,
        solveCount: solvesMap.get(c.id) ?? 0,
      })),
      recentAudit: recentAuditRows.map((a) => ({
        id: a.id,
        actorType: a.actorType as unknown as SharedAuditActorType,
        adminId: a.adminId,
        adminUsername: a.admin?.username ?? null,
        eventId: a.eventId,
        action: a.action,
        targetType: a.targetType,
        targetId: a.targetId,
        changes: a.changes,
        reason: a.reason,
        correlationId: a.correlationId,
        occurredAt: a.occurredAt.toISOString(),
      })),
      readiness,
      analytics: {
        scoreDistribution,
        challengeMetrics,
      },
    };
  }
}
