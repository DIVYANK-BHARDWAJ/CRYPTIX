import { EventStatus } from '@prisma/client';
import { CompetitionClockService } from './competition-clock.service';
import { EventStateService } from './event-state.service';
import { ReadinessService } from './readiness.service';
import { ResultFinalizationService } from '../leaderboard/result-finalization.service';
import { PrismaService } from '../prisma/prisma.service';

describe('CompetitionClockService & EventStateService', () => {
  const clock = new CompetitionClockService();
  const stateService = new EventStateService(
    {} as PrismaService,
    clock,
    {} as ReadinessService,
    {} as ResultFinalizationService,
  );

  it('enforces strict deadline boundary (accepted < endsAt, rejected >= endsAt)', () => {
    const startedAt = new Date('2026-12-15T10:00:00.000Z');
    const endsAt = new Date('2026-12-15T11:00:00.000Z');
    const event = {
      status: EventStatus.LIVE,
      durationSeconds: 3600,
      startedAt,
      endsAt,
      pausedAt: null,
      completedAt: null,
      totalPausedMilliseconds: 0,
    };

    expect(clock.isDeadlinePassed(event, new Date('2026-12-15T10:59:59.999Z'))).toBe(false);
    expect(clock.isDeadlinePassed(event, new Date('2026-12-15T11:00:00.000Z'))).toBe(true);
    expect(clock.isDeadlinePassed(event, new Date('2026-12-15T11:00:00.001Z'))).toBe(true);
    expect(clock.computeRemainingMilliseconds(event, new Date('2026-12-15T10:30:00.000Z'))).toBe(
      1800_000,
    );
  });

  it('excludes authorized pause durations from active elapsed time', () => {
    const startedAt = new Date('2026-12-15T10:00:00.000Z');
    const endsAt = new Date('2026-12-15T11:05:00.000Z');
    const event = {
      status: EventStatus.LIVE,
      durationSeconds: 3600,
      startedAt,
      endsAt,
      pausedAt: null,
      completedAt: null,
      totalPausedMilliseconds: 300_000, // 5 minutes paused
    };

    const at = new Date('2026-12-15T10:35:00.000Z'); // 35 wall-clock minutes
    expect(clock.computeActiveElapsedMilliseconds(event, at)).toBe(1800_000); // 30 active minutes
  });

  it('validates legal event state transitions including READY -> DRAFT', () => {
    expect(stateService.isTransitionAllowed(EventStatus.DRAFT, EventStatus.READY)).toBe(true);
    expect(stateService.isTransitionAllowed(EventStatus.READY, EventStatus.DRAFT)).toBe(true);
    expect(stateService.isTransitionAllowed(EventStatus.READY, EventStatus.LIVE)).toBe(true);
    expect(stateService.isTransitionAllowed(EventStatus.LIVE, EventStatus.PAUSED)).toBe(true);
    expect(stateService.isTransitionAllowed(EventStatus.PAUSED, EventStatus.LIVE)).toBe(true);
    expect(stateService.isTransitionAllowed(EventStatus.FINISHED, EventStatus.LIVE)).toBe(false);
    expect(stateService.isTransitionAllowed(EventStatus.DRAFT, EventStatus.LIVE)).toBe(false);
  });
});
