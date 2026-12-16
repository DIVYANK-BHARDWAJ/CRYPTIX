import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { SessionSubjectType, TeamMemberStatus, TeamStatus } from '@prisma/client';
import { SessionService } from './session.service';

describe('SessionService bounded cache', () => {
  it('caches validated team sessions for short TTL and invalidates on write/revoke', async () => {
    const mockSessionRow = {
      id: 'sess-1',
      subjectType: SessionSubjectType.TEAM,
      teamMemberId: 'mem-1',
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      team: {
        id: 'team-1',
        eventId: 'event-1',
        teamName: 'Alpha',
        teamCode: 'CRX-ALPHA1',
        status: TeamStatus.ACTIVE,
        currentClueOrder: 1,
        score: 0,
        startedAt: new Date(),
        completedAt: null,
        _count: { solves: 0 },
      },
      teamMember: {
        id: 'mem-1',
        fullName: 'Alice',
        email: 'alice@nexora.test',
        isCreator: true,
        status: TeamMemberStatus.ACTIVE,
        registeredAt: new Date(),
      },
    };

    const findUnique = vi.fn().mockResolvedValue(mockSessionRow);
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = { session: { findUnique, updateMany } } as never;
    const config = {
      get: (key: string) => {
        if (key === 'SESSION_SECRET') return 'test-secret-0123456789abcdef0123456789';
        if (key === 'SESSION_TTL_HOURS') return 24;
        if (key === 'NODE_ENV') return 'test';
        if (key === 'COOKIE_SAME_SITE') return 'lax';
        if (key === 'FRONTEND_URL') return 'http://localhost:5173';
        return undefined;
      },
    } as unknown as ConfigService<never, true>;

    const service = new SessionService(prisma, config);
    const rawToken = 'abcdefghijklmnopqrstuvwxyz0123456789';

    const first = await service.validateTeamSession(rawToken);
    const second = await service.validateTeamSession(rawToken);
    expect(first?.team.teamCode).toBe('CRX-ALPHA1');
    expect(second?.team.teamCode).toBe('CRX-ALPHA1');
    expect(findUnique).toHaveBeenCalledTimes(1);

    service.invalidateTeamCache('team-1');
    await service.validateTeamSession(rawToken);
    expect(findUnique).toHaveBeenCalledTimes(2);

    await service.revokeByRawToken(rawToken);
    await service.validateTeamSession(rawToken);
    expect(findUnique).toHaveBeenCalledTimes(3);
  });
});
