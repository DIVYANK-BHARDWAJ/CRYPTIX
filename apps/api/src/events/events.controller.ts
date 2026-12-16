import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ClueStatus, ResultStatus } from '@prisma/client';
import { EventStatus as SharedEventStatus, EventStatusResponse } from '@cryptix/shared';
import { PrismaService } from '../prisma/prisma.service';
import { SharedCacheService } from '../common/cache/shared-cache.service';
import { CompetitionClockService } from './competition-clock.service';

@ApiTags('Event')
@Controller('event')
export class EventsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: CompetitionClockService,
    private readonly cache: SharedCacheService,
  ) {}

  @Get('status')
  @Throttle({ default: { limit: 3000, ttl: 60000 } })
  @ApiOperation({ summary: 'Get authoritative event status and server-synchronized timing' })
  @ApiQuery({ name: 'eventId', required: false, type: String })
  async getEventStatus(@Query('eventId') eventId?: string): Promise<EventStatusResponse> {
    const serverNow = new Date();
    const selectFields = {
      id: true,
      name: true,
      participantInstructions: true,
      expectedClueCount: true,
      status: true,
      durationSeconds: true,
      startedAt: true,
      endsAt: true,
      pausedAt: true,
      completedAt: true,
      totalPausedMilliseconds: true,
      result: { select: { status: true } },
    } as const;

    const cacheKey = `cryptix:event-status:${eventId ?? 'latest'}`;
    const cached = await this.cache.getOrSet(cacheKey, 1500, async () => {
      const ev = eventId
        ? await this.prisma.event.findUnique({
            where: { id: eventId },
            select: selectFields,
          })
        : await this.prisma.event.findFirst({
            where: { status: { not: 'CANCELLED' } },
            orderBy: [{ createdAt: 'desc' }],
            select: selectFields,
          });
      if (!ev) return null;
      const pointsAgg = await this.prisma.clue.aggregate({
        where: { eventId: ev.id, status: ClueStatus.PUBLISHED },
        _sum: { points: true },
      });
      return {
        event: {
          ...ev,
          startedAt: ev.startedAt ? ev.startedAt.toISOString() : null,
          endsAt: ev.endsAt ? ev.endsAt.toISOString() : null,
          pausedAt: ev.pausedAt ? ev.pausedAt.toISOString() : null,
          completedAt: ev.completedAt ? ev.completedAt.toISOString() : null,
        },
        maximumPossibleScore: pointsAgg._sum.points ?? ev.expectedClueCount * 100,
      };
    });

    if (!cached) {
      return {
        eventId: null,
        eventName: null,
        participantInstructions: null,
        expectedClueCount: 10,
        maximumPossibleScore: 1000,
        resultsPublished: false,
        timing: {
          status: SharedEventStatus.DRAFT,
          serverNow: serverNow.toISOString(),
          startedAt: null,
          endsAt: null,
          remainingMilliseconds: 0,
          durationSeconds: 3600,
          totalPausedMilliseconds: 0,
        },
      };
    }

    const ev = {
      ...cached.event,
      startedAt: cached.event.startedAt ? new Date(cached.event.startedAt) : null,
      endsAt: cached.event.endsAt ? new Date(cached.event.endsAt) : null,
      pausedAt: cached.event.pausedAt ? new Date(cached.event.pausedAt) : null,
      completedAt: cached.event.completedAt ? new Date(cached.event.completedAt) : null,
    };

    return {
      eventId: ev.id,
      eventName: ev.name,
      participantInstructions: ev.participantInstructions,
      expectedClueCount: ev.expectedClueCount,
      maximumPossibleScore: cached.maximumPossibleScore,
      resultsPublished: ev.result?.status === ResultStatus.PUBLISHED,
      timing: this.clockService.buildTimingDto(ev, serverNow),
    };
  }
}
