import { Injectable } from '@nestjs/common';
import { EventStatus } from '@prisma/client';
import { CompetitionTimingDto, EventStatus as SharedEventStatus } from '@cryptix/shared';

export interface ClockEventSnapshot {
  status: EventStatus;
  durationSeconds: number;
  startedAt: Date | null;
  endsAt: Date | null;
  pausedAt: Date | null;
  completedAt: Date | null;
  totalPausedMilliseconds: number;
}

@Injectable()
export class CompetitionClockService {
  /**
   * Computes whether the authoritative acceptance timestamp is strictly
   * earlier than the effective deadline. At the exact deadline (serverNow >= endsAt),
   * the event is considered expired.
   */
  isDeadlinePassed(event: ClockEventSnapshot, serverNow: Date): boolean {
    if (!event.endsAt) {
      return false;
    }
    return serverNow.getTime() >= event.endsAt.getTime();
  }

  getEffectiveStatus(event: ClockEventSnapshot, serverNow: Date): SharedEventStatus {
    if (event.status === EventStatus.LIVE && this.isDeadlinePassed(event, serverNow)) {
      return SharedEventStatus.FINISHED;
    }
    return event.status as unknown as SharedEventStatus;
  }

  computeRemainingMilliseconds(event: ClockEventSnapshot, serverNow: Date): number {
    if (event.status === EventStatus.DRAFT || event.status === EventStatus.READY) {
      return event.durationSeconds * 1000;
    }
    if (event.status === EventStatus.FINISHED || event.status === EventStatus.CANCELLED) {
      return 0;
    }
    if (event.status === EventStatus.PAUSED && event.endsAt && event.pausedAt) {
      return Math.max(0, event.endsAt.getTime() - event.pausedAt.getTime());
    }
    if (event.endsAt) {
      return Math.max(0, event.endsAt.getTime() - serverNow.getTime());
    }
    return 0;
  }

  computeActiveElapsedMilliseconds(event: ClockEventSnapshot, atTime: Date): number {
    if (!event.startedAt) {
      return 0;
    }

    let currentPauseMs = 0;
    if (event.status === EventStatus.PAUSED && event.pausedAt) {
      currentPauseMs = Math.max(0, atTime.getTime() - event.pausedAt.getTime());
    }

    const rawElapsed = atTime.getTime() - event.startedAt.getTime();
    return Math.max(0, rawElapsed - event.totalPausedMilliseconds - currentPauseMs);
  }

  buildTimingDto(event: ClockEventSnapshot, serverNow: Date): CompetitionTimingDto {
    const effectiveStatus = this.getEffectiveStatus(event, serverNow);
    return {
      status: effectiveStatus,
      serverNow: serverNow.toISOString(),
      startedAt: event.startedAt ? event.startedAt.toISOString() : null,
      endsAt: event.endsAt ? event.endsAt.toISOString() : null,
      remainingMilliseconds: this.computeRemainingMilliseconds(event, serverNow),
      durationSeconds: event.durationSeconds,
      totalPausedMilliseconds: event.totalPausedMilliseconds,
    };
  }
}
