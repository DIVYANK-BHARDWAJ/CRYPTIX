import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  AuditActorType,
  ClueReleaseStatus,
  ClueStatus,
  EventStatus,
  Prisma,
  TeamStatus,
} from '@prisma/client';
import { CRYPTIX_ERROR_CODES } from '@cryptix/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CryptixHttpException } from '../common/exceptions/cryptix.exception';
import { ResultFinalizationService } from '../leaderboard/result-finalization.service';
import { CompetitionClockService } from './competition-clock.service';
import { ReadinessService } from './readiness.service';

const LEGAL_TRANSITIONS: Record<EventStatus, EventStatus[]> = {
  [EventStatus.DRAFT]: [EventStatus.READY, EventStatus.CANCELLED],
  [EventStatus.READY]: [EventStatus.DRAFT, EventStatus.LIVE, EventStatus.CANCELLED],
  [EventStatus.LIVE]: [EventStatus.PAUSED, EventStatus.FINISHED],
  [EventStatus.PAUSED]: [EventStatus.LIVE, EventStatus.FINISHED],
  [EventStatus.FINISHED]: [],
  [EventStatus.CANCELLED]: [],
};

@Injectable()
export class EventStateService {
  private readonly logger = new Logger(EventStateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: CompetitionClockService,
    private readonly readinessService: ReadinessService,
    private readonly resultFinalizationService: ResultFinalizationService,
  ) {}

  isTransitionAllowed(from: EventStatus, to: EventStatus): boolean {
    return LEGAL_TRANSITIONS[from]?.includes(to) ?? false;
  }

  private async verifyTransactionalReadiness(
    tx: Prisma.TransactionClient,
    eventId: string,
  ): Promise<void> {
    const event = await tx.event.findUnique({
      where: { id: eventId },
      include: {
        clues: {
          where: { status: ClueStatus.PUBLISHED },
          orderBy: { order: 'asc' },
          include: {
            answers: { select: { id: true } },
            answerFields: { select: { id: true } },
            resources: { select: { id: true } },
          },
        },
        teams: {
          where: { status: { not: TeamStatus.DISQUALIFIED } },
          select: { id: true },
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

    if (
      event.teams.length === 0 ||
      event.qualificationCount < 1 ||
      event.qualificationCount > event.teams.length
    ) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.READINESS_FAILED,
        'Team registration or qualification count is invalid',
        HttpStatus.CONFLICT,
      );
    }

    if (
      event.clues.length !== event.expectedClueCount ||
      !event.clues.every((c, idx) => c.order === idx + 1)
    ) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.READINESS_FAILED,
        'Published challenges must match expectedClueCount with contiguous orders',
        HttpStatus.CONFLICT,
      );
    }

    const usesStructuredVariants = event.clues.some((c) => c.answerFields.length > 0);
    if (usesStructuredVariants) {
      const invalidStructured = event.clues.find(
        (c) =>
          c.title.trim().length === 0 ||
          c.questionText.trim().length === 0 ||
          c.points <= 0 ||
          c.answerFields.length === 0,
      );
      if (invalidStructured) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.READINESS_FAILED,
          `Challenge ${invalidStructured.order} is missing required content or answer fields`,
          HttpStatus.CONFLICT,
        );
      }
      const verifiedVariantCount = await tx.challengeVariant.count({
        where: {
          eventId,
          verified: true,
          teamId: { in: event.teams.map((t) => t.id) },
          clueId: { in: event.clues.map((c) => c.id) },
        },
      });
      const expectedCount = event.teams.length * event.clues.length;
      if (verifiedVariantCount !== expectedCount) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.READINESS_FAILED,
          `Verified team variants (${verifiedVariantCount}/${expectedCount}) are incomplete`,
          HttpStatus.CONFLICT,
        );
      }
    } else {
      const invalidClue = event.clues.find(
        (c) =>
          c.title.trim().length === 0 ||
          c.questionText.trim().length === 0 ||
          c.points <= 0 ||
          c.answers.length === 0 ||
          c.resources.length === 0,
      );
      if (invalidClue) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.READINESS_FAILED,
          `Challenge ${invalidClue.order} is missing required content, answers, or evidence`,
          HttpStatus.CONFLICT,
        );
      }
    }
  }

  async prepareEvent(eventId: string, adminId: string, correlationId?: string): Promise<void> {
    const readiness = await this.readinessService.evaluateReadiness(eventId);
    if (!readiness.ready) {
      const failures = readiness.checks.filter((c) => c.blocking && c.status === 'FAIL');
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.READINESS_FAILED,
        `Event failed readiness checks: ${failures.map((f) => f.message).join('; ')}`,
        HttpStatus.CONFLICT,
        { checks: failures },
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
          'Event not found',
          HttpStatus.NOT_FOUND,
        );
      }
      if (!this.isTransitionAllowed(event.status, EventStatus.READY)) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.INVALID_EVENT_TRANSITION,
          `Cannot prepare event from ${event.status}`,
          HttpStatus.CONFLICT,
        );
      }

      await this.verifyTransactionalReadiness(tx, eventId);

      await tx.event.update({
        where: { id: eventId },
        data: { status: EventStatus.READY, version: { increment: 1 } },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'EVENT_PREPARED',
          targetType: 'Event',
          targetId: eventId,
          correlationId,
        },
      });
    });
  }

  async returnToDraft(
    eventId: string,
    adminId: string,
    reason?: string,
    correlationId?: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
          'Event not found',
          HttpStatus.NOT_FOUND,
        );
      }
      if (event.status !== EventStatus.READY) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.INVALID_EVENT_TRANSITION,
          `Cannot return event to DRAFT from ${event.status}`,
          HttpStatus.CONFLICT,
        );
      }

      await tx.event.update({
        where: { id: eventId },
        data: { status: EventStatus.DRAFT, version: { increment: 1 } },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'EVENT_RETURNED_TO_DRAFT',
          targetType: 'Event',
          targetId: eventId,
          reason,
          correlationId,
        },
      });
    });
  }

  async startEvent(eventId: string, adminId: string, correlationId?: string): Promise<void> {
    const readiness = await this.readinessService.evaluateReadiness(eventId);
    if (!readiness.ready) {
      const failures = readiness.checks.filter((c) => c.blocking && c.status === 'FAIL');
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.READINESS_FAILED,
        `Event failed readiness checks: ${failures.map((f) => f.message).join('; ')}`,
        HttpStatus.CONFLICT,
        { checks: failures },
      );
    }

    const now = new Date();
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
        const event = await tx.event.findUnique({ where: { id: eventId } });
        if (!event) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
            'Event not found',
            HttpStatus.NOT_FOUND,
          );
        }
        if (event.status !== EventStatus.READY || event.startedAt !== null) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.EVENT_ALREADY_STARTED,
            `Cannot start event from ${event.status}`,
            HttpStatus.CONFLICT,
          );
        }

        await this.verifyTransactionalReadiness(tx, eventId);

        const endsAt = new Date(now.getTime() + event.durationSeconds * 1000);
        await tx.event.update({
          where: { id: eventId },
          data: {
            status: EventStatus.LIVE,
            startedAt: now,
            endsAt,
            version: { increment: 1 },
          },
        });

        await tx.adminAuditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            adminId,
            eventId,
            action: 'EVENT_STARTED',
            targetType: 'Event',
            targetId: eventId,
            changes: { startedAt: now.toISOString(), endsAt: endsAt.toISOString() },
            correlationId,
          },
        });
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.ACTIVE_EVENT_CONFLICT,
          'Another competition is already LIVE or PAUSED',
          HttpStatus.CONFLICT,
        );
      }
      throw err;
    }
  }

  async pauseEvent(
    eventId: string,
    adminId: string,
    reason?: string,
    correlationId?: string,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
          'Event not found',
          HttpStatus.NOT_FOUND,
        );
      }
      if (event.status !== EventStatus.LIVE) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.INVALID_EVENT_TRANSITION,
          `Cannot pause event from ${event.status}`,
          HttpStatus.CONFLICT,
        );
      }
      if (this.clockService.isDeadlinePassed(event, now)) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_EXPIRED,
          'Cannot pause an event whose deadline has already passed',
          HttpStatus.CONFLICT,
        );
      }

      await tx.event.update({
        where: { id: eventId },
        data: {
          status: EventStatus.PAUSED,
          pausedAt: now,
          version: { increment: 1 },
        },
      });

      await tx.eventPause.create({
        data: {
          eventId,
          pausedAt: now,
          pausedBy: adminId,
          reason,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'EVENT_PAUSED',
          targetType: 'Event',
          targetId: eventId,
          reason,
          correlationId,
        },
      });
    });
  }

  async resumeEvent(eventId: string, adminId: string, correlationId?: string): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
          'Event not found',
          HttpStatus.NOT_FOUND,
        );
      }
      if (event.status !== EventStatus.PAUSED || !event.pausedAt || !event.endsAt) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.INVALID_EVENT_TRANSITION,
          `Cannot resume event from ${event.status}`,
          HttpStatus.CONFLICT,
        );
      }

      const pauseDurationMs = Math.max(0, now.getTime() - event.pausedAt.getTime());
      const newEndsAt = new Date(event.endsAt.getTime() + pauseDurationMs);

      await tx.event.update({
        where: { id: eventId },
        data: {
          status: EventStatus.LIVE,
          pausedAt: null,
          endsAt: newEndsAt,
          totalPausedMilliseconds: event.totalPausedMilliseconds + pauseDurationMs,
          version: { increment: 1 },
        },
      });

      await tx.eventPause.updateMany({
        where: { eventId, resumedAt: null },
        data: { resumedAt: now, resumedBy: adminId },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'EVENT_RESUMED',
          targetType: 'Event',
          targetId: eventId,
          changes: { pauseDurationMs, newEndsAt: newEndsAt.toISOString() },
          correlationId,
        },
      });
    });
  }

  async endEvent(
    eventId: string,
    adminId: string,
    reason?: string,
    correlationId?: string,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
          'Event not found',
          HttpStatus.NOT_FOUND,
        );
      }
      if (!this.isTransitionAllowed(event.status, EventStatus.FINISHED)) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_ALREADY_FINISHED,
          `Cannot end event from ${event.status}`,
          HttpStatus.CONFLICT,
        );
      }

      let extraPauseMs = 0;
      if (event.status === EventStatus.PAUSED && event.pausedAt) {
        extraPauseMs = Math.max(0, now.getTime() - event.pausedAt.getTime());
        await tx.eventPause.updateMany({
          where: { eventId, resumedAt: null },
          data: { resumedAt: now, resumedBy: adminId },
        });
      }

      await tx.event.update({
        where: { id: eventId },
        data: {
          status: EventStatus.FINISHED,
          pausedAt: null,
          completedAt: now,
          finalizedAt: now,
          totalPausedMilliseconds: event.totalPausedMilliseconds + extraPauseMs,
          version: { increment: 1 },
        },
      });

      await tx.team.updateMany({
        where: {
          eventId,
          status: { in: [TeamStatus.REGISTERED, TeamStatus.ACTIVE] },
        },
        data: { status: TeamStatus.EXPIRED },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'EVENT_ENDED',
          targetType: 'Event',
          targetId: eventId,
          reason,
          correlationId,
        },
      });
    });

    // Automatic idempotent result generation (preserves FINISHED state even if generation fails)
    try {
      await this.resultFinalizationService.finalizeEventResults(eventId, {
        actorType: AuditActorType.ADMIN,
        adminId,
        correlationId,
      });
    } catch (err) {
      this.logger.error(
        `Automatic result finalization failed for event ${eventId}: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
    }
  }

  async cancelEvent(
    eventId: string,
    adminId: string,
    reason: string,
    correlationId?: string,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
          'Event not found',
          HttpStatus.NOT_FOUND,
        );
      }
      if (event.status !== EventStatus.DRAFT && event.status !== EventStatus.READY) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.INVALID_EVENT_TRANSITION,
          `Only unstarted events (DRAFT or READY) can be cancelled; current status is ${event.status}`,
          HttpStatus.CONFLICT,
        );
      }

      await tx.event.update({
        where: { id: eventId },
        data: {
          status: EventStatus.CANCELLED,
          pausedAt: null,
          completedAt: now,
          version: { increment: 1 },
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'EVENT_CANCELLED',
          targetType: 'Event',
          targetId: eventId,
          reason,
          correlationId,
        },
      });
    });
  }

  /**
   * Completely resets an event back to DRAFT and wipes all teams, members,
   * sessions, submissions, solves, variants, results, and pauses while preserving
   * the event configuration and its challenge bank.
   */
  async resetEvent(
    eventId: string,
    adminId: string,
    reason?: string,
    correlationId?: string,
    wipeAuditLogs = false,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
          'Event not found',
          HttpStatus.NOT_FOUND,
        );
      }

      // Delete in strict dependency order to satisfy ON DELETE RESTRICT FKs.
      await tx.teamResult.deleteMany({ where: { eventId } });
      await tx.eventResult.deleteMany({ where: { eventId } });
      await tx.solve.deleteMany({ where: { eventId } });
      await tx.submission.deleteMany({ where: { eventId } });
      await tx.session.deleteMany({ where: { team: { eventId } } });
      await tx.challengeVariant.deleteMany({ where: { eventId } });
      await tx.contentGenerationJob.deleteMany({ where: { eventId } });
      await tx.teamMember.deleteMany({ where: { eventId } });
      await tx.team.deleteMany({ where: { eventId } });
      await tx.eventPause.deleteMany({ where: { eventId } });
      await tx.clue.updateMany({
        where: { eventId },
        data: {
          releaseStatus: ClueReleaseStatus.LOCKED,
          releasedAt: null,
          closedAt: null,
          releasedByAdminId: null,
          closedByAdminId: null,
        },
      });
      if (wipeAuditLogs) {
        await tx.adminAuditLog.deleteMany({ where: { eventId } });
      }

      await tx.event.update({
        where: { id: eventId },
        data: {
          status: EventStatus.DRAFT,
          registrationStatus: 'CLOSED',
          startedAt: null,
          endsAt: null,
          pausedAt: null,
          completedAt: null,
          finalizedAt: null,
          totalPausedMilliseconds: 0,
          version: { increment: 1 },
        },
      });

      if (!wipeAuditLogs) {
        await tx.adminAuditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            adminId,
            eventId,
            action: 'EVENT_RESET',
            targetType: 'Event',
            targetId: eventId,
            reason,
            correlationId,
            changes: {
              previousStatus: event.status,
              wipedTeamsAndProgress: true,
            },
          },
        });
      }
    });
  }

  /**
   * Idempotent automatic deadline finalization.
   * Transitions expired LIVE events to FINISHED without touching PAUSED events.
   */
  async finalizeExpiredEvents(): Promise<number> {
    const now = new Date();
    const candidates = await this.prisma.event.findMany({
      where: {
        status: EventStatus.LIVE,
        endsAt: { lte: now },
      },
      select: { id: true },
    });

    let finalizedCount = 0;
    for (const candidate of candidates) {
      const didFinalize = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${candidate.id}::uuid FOR UPDATE`;
        const event = await tx.event.findUnique({ where: { id: candidate.id } });
        if (
          !event ||
          event.status !== EventStatus.LIVE ||
          !event.endsAt ||
          !this.clockService.isDeadlinePassed(event, now)
        ) {
          return false;
        }

        await tx.event.update({
          where: { id: event.id },
          data: {
            status: EventStatus.FINISHED,
            completedAt: event.endsAt,
            finalizedAt: now,
            version: { increment: 1 },
          },
        });

        await tx.team.updateMany({
          where: {
            eventId: event.id,
            status: { in: [TeamStatus.REGISTERED, TeamStatus.ACTIVE] },
          },
          data: { status: TeamStatus.EXPIRED },
        });

        await tx.adminAuditLog.create({
          data: {
            actorType: AuditActorType.SYSTEM,
            adminId: null,
            eventId: event.id,
            action: 'EVENT_AUTO_FINALIZED',
            targetType: 'Event',
            targetId: event.id,
            changes: {
              effectiveEndAt: event.endsAt.toISOString(),
              reconciledAt: now.toISOString(),
            },
            reason: 'Authoritative deadline reached',
          },
        });

        return true;
      });

      if (didFinalize) {
        finalizedCount++;
        try {
          await this.resultFinalizationService.finalizeEventResults(candidate.id, {
            actorType: AuditActorType.SYSTEM,
          });
        } catch (err) {
          this.logger.error(
            `Automatic result finalization failed for expired event ${candidate.id}: ${
              err instanceof Error ? err.message : 'unknown'
            }`,
          );
        }
      }
    }

    return finalizedCount;
  }

  /**
   * Durably records emergency maintenance outage intervals in PostgreSQL so
   * competition deadlines are fairly restored across database/cache restarts.
   */
  async reconcileMaintenanceOutage(params: {
    enabled: boolean;
    outageStartedAt?: Date;
    adminId: string;
    reason?: string;
    correlationId?: string;
  }): Promise<{ eventId: string | null; action: 'PAUSED' | 'RESUMED' | 'EXTENDED' | 'NONE'; restoredMs: number }> {
    const now = new Date();
    const activeEvent = await this.prisma.event.findFirst({
      where: { status: { in: [EventStatus.LIVE, EventStatus.PAUSED] } },
      select: { id: true, status: true },
    });
    if (!activeEvent) {
      return { eventId: null, action: 'NONE', restoredMs: 0 };
    }

    if (params.enabled) {
      if (activeEvent.status === EventStatus.LIVE) {
        await this.pauseEvent(
          activeEvent.id,
          params.adminId,
          params.reason ?? 'Emergency maintenance recovery',
          params.correlationId,
        );
        return { eventId: activeEvent.id, action: 'PAUSED', restoredMs: 0 };
      }
      return { eventId: activeEvent.id, action: 'NONE', restoredMs: 0 };
    }

    if (activeEvent.status === EventStatus.PAUSED) {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${activeEvent.id}::uuid FOR UPDATE`;
        const ev = await tx.event.findUnique({ where: { id: activeEvent.id } });
        if (!ev || ev.status !== EventStatus.PAUSED || !ev.pausedAt || !ev.endsAt) return;
        const pauseDurationMs = Math.max(0, now.getTime() - ev.pausedAt.getTime());
        await tx.event.update({
          where: { id: ev.id },
          data: {
            status: EventStatus.LIVE,
            pausedAt: null,
            endsAt: new Date(ev.endsAt.getTime() + pauseDurationMs),
            totalPausedMilliseconds: ev.totalPausedMilliseconds + pauseDurationMs,
            version: { increment: 1 },
          },
        });
        await tx.eventPause.updateMany({
          where: { eventId: ev.id, resumedAt: null },
          data: { resumedAt: now, resumedBy: params.adminId },
        });
      });
      return { eventId: activeEvent.id, action: 'RESUMED', restoredMs: 0 };
    }

    // DB was unreachable during outage start, so event remained LIVE; credit outage duration now.
    if (activeEvent.status === EventStatus.LIVE && params.outageStartedAt) {
      const outageMs = Math.max(0, now.getTime() - params.outageStartedAt.getTime());
      if (outageMs > 0) {
        await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${activeEvent.id}::uuid FOR UPDATE`;
          const ev = await tx.event.findUnique({ where: { id: activeEvent.id } });
          if (!ev || ev.status !== EventStatus.LIVE || !ev.endsAt) return;
          await tx.eventPause.create({
            data: {
              eventId: ev.id,
              pausedAt: params.outageStartedAt!,
              resumedAt: now,
              pausedBy: params.adminId,
              resumedBy: params.adminId,
              reason: params.reason ?? 'Durable outage recovery reconciliation',
            },
          });
          await tx.event.update({
            where: { id: ev.id },
            data: {
              endsAt: new Date(ev.endsAt.getTime() + outageMs),
              totalPausedMilliseconds: ev.totalPausedMilliseconds + outageMs,
              version: { increment: 1 },
            },
          });
        });
        return { eventId: activeEvent.id, action: 'EXTENDED', restoredMs: outageMs };
      }
    }

    return { eventId: activeEvent.id, action: 'NONE', restoredMs: 0 };
  }
}
