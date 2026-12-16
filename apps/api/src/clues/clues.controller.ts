import { Controller, Get, HttpStatus, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ClueReleaseStatus, ClueStatus, EventStatus, TeamStatus } from '@prisma/client';
import {
  AnswerFieldInputType as SharedInputType,
  AnswerFieldValidationType as SharedValidationType,
  ClueDifficulty as SharedClueDifficulty,
  CRYPTIX_ERROR_CODES,
  CurrentClueResponse,
  CurrentClueState,
  EventStatus as SharedEventStatus,
  GameplayStateResponse,
  ResourceDownloadUrlResponse,
} from '@cryptix/shared';
import { PrismaService } from '../prisma/prisma.service';
import { SharedCacheService } from '../common/cache/shared-cache.service';
import { TeamAuthGuard } from '../auth/guards/team-auth.guard';
import { CurrentTeam } from '../auth/decorators/current-subject.decorator';
import { ValidatedTeamSession } from '../auth/session.service';
import { CompetitionClockService } from '../events/competition-clock.service';
import { CryptixHttpException } from '../common/exceptions/cryptix.exception';
import { EvidenceStorageService } from '../resources/evidence-storage.service';

@ApiTags('Clues')
@Controller('clues')
@UseGuards(TeamAuthGuard)
export class CluesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: CompetitionClockService,
    private readonly evidenceStorage: EvidenceStorageService,
    private readonly cache: SharedCacheService,
  ) {}

  @Get('state')
  @Throttle({ default: { limit: 180, ttl: 60000 } })
  @ApiOperation({ summary: 'Lightweight consolidated gameplay state and revisions for adaptive polling' })
  async getGameplayState(
    @CurrentTeam() authTeam: ValidatedTeamSession['team'],
  ): Promise<GameplayStateResponse> {
    const serverNow = new Date();
    const solvedCount = authTeam.solvedCount ?? 0;

    const eventRaw = await this.cache.getOrSet(
      `cryptix:event-meta:${authTeam.eventId}`,
      1500,
      async () => {
        const ev = await this.prisma.event.findUnique({
          where: { id: authTeam.eventId },
          select: {
            id: true,
            status: true,
            version: true,
            durationSeconds: true,
            expectedClueCount: true,
            startedAt: true,
            endsAt: true,
            pausedAt: true,
            completedAt: true,
            totalPausedMilliseconds: true,
          },
        });
        if (!ev) return null;
        return {
          ...ev,
          startedAt: ev.startedAt ? ev.startedAt.toISOString() : null,
          endsAt: ev.endsAt ? ev.endsAt.toISOString() : null,
          pausedAt: ev.pausedAt ? ev.pausedAt.toISOString() : null,
          completedAt: ev.completedAt ? ev.completedAt.toISOString() : null,
        };
      },
    );

    const event = eventRaw
      ? {
          ...eventRaw,
          startedAt: eventRaw.startedAt ? new Date(eventRaw.startedAt) : null,
          endsAt: eventRaw.endsAt ? new Date(eventRaw.endsAt) : null,
          pausedAt: eventRaw.pausedAt ? new Date(eventRaw.pausedAt) : null,
          completedAt: eventRaw.completedAt ? new Date(eventRaw.completedAt) : null,
        }
      : null;

    if (!event) {
      return {
        state: 'CANCELLED',
        eventRevision: 0,
        teamRevision: `${authTeam.currentClueOrder}:${authTeam.score}:${authTeam.status}`,
        notebookRevision: solvedCount,
        currentClueOrder: authTeam.currentClueOrder,
        releasedClueId: null,
        releasedClueOrder: null,
        releasedAt: null,
        questionElapsedMilliseconds: 0,
        solvedCurrentQuestion: false,
        team: {
          teamName: authTeam.teamName,
          score: authTeam.score,
          solvedCount,
          status: authTeam.status,
        },
        timing: {
          serverNow: serverNow.toISOString(),
          remainingMilliseconds: 0,
          startedAt: null,
          endsAt: null,
          eventStatus: SharedEventStatus.CANCELLED,
        },
      };
    }

    const timingDto = this.clockService.buildTimingDto(event, serverNow);
    const baseState = this.resolveState(authTeam.status, event.status, serverNow, event.endsAt);

    let state: CurrentClueState = baseState;
    let releasedClueId: string | null = null;
    let releasedClueOrder: number | null = null;
    let releasedAtIso: string | null = null;
    let questionElapsedMilliseconds = 0;
    let solvedCurrentQuestion = false;

    if (baseState === 'ACTIVE') {
      const releasedClue = await this.cache.getOrSet(
        `cryptix:released-clue:${event.id}`,
        1500,
        async () => {
          const c = await this.prisma.clue.findFirst({
            where: {
              eventId: event.id,
              releaseStatus: ClueReleaseStatus.RELEASED,
              status: ClueStatus.PUBLISHED,
            },
            select: { id: true, order: true, releasedAt: true },
          });
          return c
            ? { id: c.id, order: c.order, releasedAt: c.releasedAt?.toISOString() ?? null }
            : null;
        },
      );

      if (!releasedClue) {
        state = 'WAITING_FOR_QUESTION';
      } else {
        releasedClueId = releasedClue.id;
        releasedClueOrder = releasedClue.order;
        releasedAtIso = releasedAtIso ?? releasedClue.releasedAt;
        if (releasedClue.releasedAt) {
          questionElapsedMilliseconds = Math.max(
            0,
            serverNow.getTime() - new Date(releasedClue.releasedAt).getTime(),
          );
        }
        const existingSolve = await this.prisma.solve.findUnique({
          where: {
            teamId_clueId: {
              teamId: authTeam.id,
              clueId: releasedClue.id,
            },
          },
          select: { id: true },
        });
        if (existingSolve) {
          solvedCurrentQuestion = true;
          state = 'SOLVED_WAITING';
        }
      }
    }

    return {
      state,
      eventRevision: event.version ?? 1,
      teamRevision: `${releasedClueId ?? 'none'}:${authTeam.score}:${authTeam.status}:${solvedCurrentQuestion ? 1 : 0}`,
      notebookRevision: solvedCount,
      currentClueOrder: releasedClueOrder ?? authTeam.currentClueOrder,
      releasedClueId,
      releasedClueOrder,
      releasedAt: releasedAtIso,
      questionElapsedMilliseconds,
      solvedCurrentQuestion,
      team: {
        teamName: authTeam.teamName,
        score: authTeam.score,
        solvedCount,
        status: authTeam.status,
      },
      timing: {
        serverNow: timingDto.serverNow,
        remainingMilliseconds: timingDto.remainingMilliseconds,
        startedAt: timingDto.startedAt,
        endsAt: timingDto.endsAt,
        eventStatus: timingDto.status,
      },
    };
  }

  @Get('current')
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @ApiOperation({ summary: 'Retrieve the authenticated team current authorized clue' })
  async getCurrentClue(
    @CurrentTeam() authTeam: ValidatedTeamSession['team'],
  ): Promise<CurrentClueResponse> {
    const serverNow = new Date();
    const solvedCount = authTeam.solvedCount ?? 0;

    const eventRaw = await this.cache.getOrSet(
      `cryptix:event-meta:${authTeam.eventId}`,
      1500,
      async () => {
        const ev = await this.prisma.event.findUnique({
          where: { id: authTeam.eventId },
          select: {
            id: true,
            status: true,
            version: true,
            durationSeconds: true,
            expectedClueCount: true,
            startedAt: true,
            endsAt: true,
            pausedAt: true,
            completedAt: true,
            totalPausedMilliseconds: true,
          },
        });
        if (!ev) return null;
        return {
          ...ev,
          startedAt: ev.startedAt ? ev.startedAt.toISOString() : null,
          endsAt: ev.endsAt ? ev.endsAt.toISOString() : null,
          pausedAt: ev.pausedAt ? ev.pausedAt.toISOString() : null,
          completedAt: ev.completedAt ? ev.completedAt.toISOString() : null,
        };
      },
    );

    const event = eventRaw
      ? {
          ...eventRaw,
          startedAt: eventRaw.startedAt ? new Date(eventRaw.startedAt) : null,
          endsAt: eventRaw.endsAt ? new Date(eventRaw.endsAt) : null,
          pausedAt: eventRaw.pausedAt ? new Date(eventRaw.pausedAt) : null,
          completedAt: eventRaw.completedAt ? new Date(eventRaw.completedAt) : null,
        }
      : null;

    if (!event) {
      return {
        status: 'CANCELLED',
        team: {
          teamName: authTeam.teamName,
          score: authTeam.score,
          solvedCount,
        },
        clue: null,
        timing: {
          serverNow: serverNow.toISOString(),
          remainingMilliseconds: 0,
          startedAt: null,
          endsAt: null,
          eventStatus: SharedEventStatus.CANCELLED,
        },
      };
    }

    const timingDto = this.clockService.buildTimingDto(event, serverNow);
    const state = this.resolveState(authTeam.status, event.status, serverNow, event.endsAt);

    if (state !== 'ACTIVE') {
      return {
        status: state,
        team: {
          teamName: authTeam.teamName,
          score: authTeam.score,
          solvedCount,
        },
        clue: null,
        timing: {
          serverNow: timingDto.serverNow,
          remainingMilliseconds: timingDto.remainingMilliseconds,
          startedAt: timingDto.startedAt,
          endsAt: timingDto.endsAt,
          eventStatus: timingDto.status,
        },
      };
    }

    const [clue, totalPublishedClues] = await Promise.all([
      this.cache.getOrSet(
        `cryptix:released-clue-full:${event.id}`,
        1500,
        () =>
          this.prisma.clue.findFirst({
            where: {
              eventId: event.id,
              releaseStatus: ClueReleaseStatus.RELEASED,
              status: ClueStatus.PUBLISHED,
            },
            select: {
              id: true,
              order: true,
              title: true,
              questionText: true,
              points: true,
              difficulty: true,
              answerFields: {
                select: {
                  id: true,
                  fieldKey: true,
                  label: true,
                  inputType: true,
                  validationType: true,
                  displayOrder: true,
                  required: true,
                  unit: true,
                  roundingHint: true,
                },
                orderBy: { displayOrder: 'asc' },
              },
              resources: {
                select: {
                  id: true,
                  displayName: true,
                  originalFileName: true,
                  mimeType: true,
                  fileSizeBytes: true,
                },
                orderBy: { createdAt: 'asc' },
              },
            },
          }),
      ),
      this.cache.getOrSet(
        `cryptix:clue-count:${event.id}`,
        5000,
        () =>
          this.prisma.clue.count({
            where: {
              eventId: event.id,
              status: ClueStatus.PUBLISHED,
            },
          }),
      ),
    ]);

    let effectiveStatus: CurrentClueState = clue ? 'ACTIVE' : 'WAITING_FOR_QUESTION';
    if (clue) {
      const existingSolve = await this.prisma.solve.findUnique({
        where: {
          teamId_clueId: {
            teamId: authTeam.id,
            clueId: clue.id,
          },
        },
        select: { id: true },
      });
      if (existingSolve) {
        effectiveStatus = 'SOLVED_WAITING';
      }
    }

    const variant =
      clue && clue.answerFields.length > 0
        ? await this.cache.getOrSet(
            `cryptix:variant:${clue.id}:${authTeam.id}`,
            300_000,
            () =>
              this.prisma.challengeVariant.findFirst({
                where: { clueId: clue.id, teamId: authTeam.id },
                select: {
                  id: true,
                  questionTextOverride: true,
                  resources: {
                    select: {
                      id: true,
                      displayName: true,
                      originalFileName: true,
                      mimeType: true,
                      fileSizeBytes: true,
                    },
                    orderBy: { originalFileName: 'asc' },
                  },
                },
              }),
          )
        : null;

    return {
      status: effectiveStatus,
      team: {
        teamName: authTeam.teamName,
        score: authTeam.score,
        solvedCount,
      },
      clue:
        clue && effectiveStatus === 'ACTIVE'
          ? {
            id: clue.id,
            order: clue.order,
            totalClues: totalPublishedClues || event.expectedClueCount,
            title: clue.title,
            questionText: variant?.questionTextOverride ?? clue.questionText,
            points: clue.points,
            difficulty: clue.difficulty as unknown as SharedClueDifficulty,
            answerFields: clue.answerFields.map((f) => ({
              id: f.id,
              fieldKey: f.fieldKey,
              label: f.label,
              inputType: f.inputType as unknown as SharedInputType,
              validationType: f.validationType as unknown as SharedValidationType,
              displayOrder: f.displayOrder,
              required: f.required,
              unit: f.unit,
              roundingHint: f.roundingHint,
            })),
            resources:
              variant && variant.resources.length > 0
                ? variant.resources
                : clue.resources,
          }
        : null,
      timing: {
        serverNow: timingDto.serverNow,
        remainingMilliseconds: timingDto.remainingMilliseconds,
        startedAt: timingDto.startedAt,
        endsAt: timingDto.endsAt,
        eventStatus: timingDto.status,
      },
    };
  }

  @Get('current/resources/download-all')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({
    summary: 'Generate short-lived signed download URLs for all resources of the current clue',
  })
  async downloadAllCurrentResources(
    @CurrentTeam() authTeam: ValidatedTeamSession['team'],
  ): Promise<{ resources: ResourceDownloadUrlResponse[] }> {
    const serverNow = new Date();
    const [eventRaw, team] = await Promise.all([
      this.cache.getOrSet(`cryptix:event-meta:${authTeam.eventId}`, 5000, async () => {
        const ev = await this.prisma.event.findUnique({
          where: { id: authTeam.eventId },
          select: { id: true, status: true, endsAt: true },
        });
        return ev ? { ...ev, endsAt: ev.endsAt?.toISOString() ?? null } : null;
      }),
      this.prisma.team.findUnique({
        where: { id: authTeam.id },
        select: { id: true, status: true, currentClueOrder: true },
      }),
    ]);

    if (!eventRaw || !team) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
        'Event or team not found',
        HttpStatus.NOT_FOUND,
      );
    }
    const eventEndsAt = eventRaw.endsAt ? new Date(eventRaw.endsAt) : null;
    if (team.status === TeamStatus.DISQUALIFIED) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_DISQUALIFIED,
        'Team is disqualified from downloading evidence',
        HttpStatus.FORBIDDEN,
      );
    }
    if (eventRaw.status !== EventStatus.LIVE) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_NOT_STARTED,
        'Evidence downloads are only available while the competition is live',
        HttpStatus.CONFLICT,
      );
    }
    if (
      team.status === TeamStatus.COMPLETED ||
      team.status === TeamStatus.EXPIRED ||
      (eventEndsAt && serverNow.getTime() >= eventEndsAt.getTime())
    ) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_COMPLETED,
        'Competition deadline has passed or team has concluded active gameplay',
        HttpStatus.CONFLICT,
      );
    }

    const currentClue = await this.cache.getOrSet(
      `cryptix:released-clue-id:${eventRaw.id}`,
      1500,
      () =>
        this.prisma.clue.findFirst({
          where: {
            eventId: eventRaw.id,
            releaseStatus: ClueReleaseStatus.RELEASED,
            status: ClueStatus.PUBLISHED,
          },
          select: { id: true },
        }),
    );

    if (!currentClue) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.CLUE_NOT_FOUND,
        'Current clue not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const variant = await this.cache.getOrSet(
      `cryptix:variant-dl:${currentClue.id}:${team.id}`,
      300_000,
      () =>
        this.prisma.challengeVariant.findUnique({
          where: {
            teamId_clueId: {
              teamId: team.id,
              clueId: currentClue.id,
            },
          },
          select: {
            resources: {
              select: {
                id: true,
                storageKey: true,
                originalFileName: true,
                mimeType: true,
              },
              orderBy: { originalFileName: 'asc' },
            },
          },
        }),
    );

    if (!variant || variant.resources.length === 0) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.RESOURCE_NOT_FOUND,
        'No evidence resources found for current clue',
        HttpStatus.NOT_FOUND,
      );
    }

    return {
      resources: variant.resources.map((vr) => {
        const { downloadUrl, expiresInSeconds } =
          this.evidenceStorage.createSignedDownloadUrl({
            storageKey: vr.storageKey,
            downloadFileName: vr.originalFileName,
            mimeType: vr.mimeType,
          });
        return {
          resourceId: vr.id,
          downloadUrl,
          fileName: vr.originalFileName,
          mimeType: vr.mimeType,
          expiresInSeconds,
        };
      }),
    };
  }

  @Get('current/resources/:resourceId/download')
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @ApiOperation({ summary: 'Generate short-lived signed download URL for an authorized current clue resource' })
  async downloadCurrentResource(
    @CurrentTeam() authTeam: ValidatedTeamSession['team'],
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
  ): Promise<ResourceDownloadUrlResponse> {
    const serverNow = new Date();
    const [event, team] = await Promise.all([
      this.prisma.event.findUnique({
        where: { id: authTeam.eventId },
        select: {
          id: true,
          status: true,
          durationSeconds: true,
          startedAt: true,
          endsAt: true,
          pausedAt: true,
          completedAt: true,
          totalPausedMilliseconds: true,
        },
      }),
      this.prisma.team.findUnique({
        where: { id: authTeam.id },
        select: { id: true, status: true, currentClueOrder: true },
      }),
    ]);

    if (!event || !team) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Team or event not found',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (team.status === TeamStatus.DISQUALIFIED) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_DISQUALIFIED,
        'Team is disqualified from downloading evidence',
        HttpStatus.FORBIDDEN,
      );
    }

    if (event.status !== EventStatus.LIVE || this.clockService.isDeadlinePassed(event, serverNow)) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_NOT_STARTED,
        'Evidence downloads are only available while the competition is live',
        HttpStatus.CONFLICT,
      );
    }

    if (team.status === TeamStatus.COMPLETED || team.status === TeamStatus.EXPIRED) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_COMPLETED,
        'Team has already concluded active gameplay',
        HttpStatus.CONFLICT,
      );
    }

    const currentClue = await this.prisma.clue.findFirst({
      where: {
        eventId: event.id,
        releaseStatus: ClueReleaseStatus.RELEASED,
        status: ClueStatus.PUBLISHED,
      },
      select: { id: true },
    });

    if (!currentClue) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.CLUE_NOT_FOUND,
        'Current clue not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const variant = await this.prisma.challengeVariant.findUnique({
      where: { teamId_clueId: { teamId: team.id, clueId: currentClue.id } },
      select: { id: true },
    });

    if (!variant) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.RESOURCE_NOT_FOUND,
        'Resource not found for current authorized variant',
        HttpStatus.NOT_FOUND,
      );
    }

    const variantResource = await this.prisma.variantResource.findFirst({
      where: { id: resourceId, variantId: variant.id },
      select: {
        id: true,
        storageKey: true,
        originalFileName: true,
        mimeType: true,
      },
    });

    if (!variantResource) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.RESOURCE_NOT_FOUND,
        'Resource not found or does not belong to your current challenge',
        HttpStatus.NOT_FOUND,
      );
    }

    const { downloadUrl, expiresInSeconds } = this.evidenceStorage.createSignedDownloadUrl({
      storageKey: variantResource.storageKey,
      downloadFileName: variantResource.originalFileName,
      mimeType: variantResource.mimeType,
    });

    return {
      resourceId: variantResource.id,
      downloadUrl,
      fileName: variantResource.originalFileName,
      mimeType: variantResource.mimeType,
      expiresInSeconds,
    };
  }

  private resolveState(
    teamStatus: TeamStatus,
    eventStatus: EventStatus,
    serverNow: Date,
    endsAt: Date | null,
  ): CurrentClueState {
    if (teamStatus === TeamStatus.DISQUALIFIED) return 'DISQUALIFIED';
    if (eventStatus === EventStatus.CANCELLED) return 'CANCELLED';
    if (eventStatus === EventStatus.DRAFT || eventStatus === EventStatus.READY) return 'WAITING';
    if (eventStatus === EventStatus.PAUSED) return 'PAUSED';
    if (teamStatus === TeamStatus.COMPLETED) return 'FINISHED';
    if (eventStatus === EventStatus.FINISHED) return 'FINISHED';
    if (teamStatus === TeamStatus.EXPIRED) return 'EXPIRED';
    if (endsAt && serverNow.getTime() >= endsAt.getTime()) return 'EXPIRED';
    return 'ACTIVE';
  }
}
