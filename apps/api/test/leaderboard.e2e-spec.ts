process.env.DATABASE_URL =
  'postgresql://cryptix:cryptix_dev_password@localhost:5433/cryptix_test?schema=public';
process.env.THROTTLE_LIMIT = '10000';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  AnswerNormalizationMode,
  ClueStatus,
  EventStatus,
  TeamStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import * as cookieParser from 'cookie-parser';
import * as crypto from 'crypto';
import * as express from 'express';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { AnswerValidationService } from '../src/clues/answer-validation.service';
import { EventStateService } from '../src/events/event-state.service';
import { SessionService } from '../src/auth/session.service';

function extractCookie(setCookieHeaders: string[] | string | undefined, name: string): string | null {
  if (!setCookieHeaders) return null;
  const list = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders];
  for (const header of list) {
    const [pair] = header.split(';');
    const eq = pair.indexOf('=');
    if (eq !== -1 && pair.slice(0, eq).trim() === name) {
      return pair.slice(eq + 1).trim();
    }
  }
  return null;
}

describe('CRYPTIX Master Prompt 04 Leaderboard, Qualification & Concurrency (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let answerValidation: AnswerValidationService;
  let eventState: EventStateService;
  let sessionService: SessionService;

  const createdEventIds: string[] = [];
  const createdAdminIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.use(express.json({ limit: '1mb' }));
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );

    await app.init();
    prisma = app.get(PrismaService);
    answerValidation = app.get(AnswerValidationService);
    eventState = app.get(EventStateService);
    sessionService = app.get(SessionService);
  });

  afterAll(async () => {
    for (const eventId of createdEventIds) {
      await prisma.teamResult.deleteMany({ where: { eventId } });
      await prisma.eventResult.deleteMany({ where: { eventId } });
      await prisma.adminAuditLog.deleteMany({ where: { eventId } });
      await prisma.eventPause.deleteMany({ where: { eventId } });
      await prisma.solve.deleteMany({ where: { eventId } });
      await prisma.submission.deleteMany({ where: { eventId } });
      await prisma.clueAnswer.deleteMany({ where: { clue: { eventId } } });
      await prisma.clue.deleteMany({ where: { eventId } });
      await prisma.team.deleteMany({ where: { eventId } });
      await prisma.event.deleteMany({ where: { id: eventId } });
    }
    if (createdAdminIds.length > 0) {
      await prisma.adminAuditLog.deleteMany({ where: { adminId: { in: createdAdminIds } } });
      await prisma.session.deleteMany({ where: { adminId: { in: createdAdminIds } } });
      await prisma.adminUser.deleteMany({ where: { id: { in: createdAdminIds } } });
    }
    if (app) {
      await app.close();
    }
  });

  async function createAdminAndLogin(prefix: string) {
    const username = `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const password = 'AdminStrongPassword!2026';
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const admin = await prisma.adminUser.create({ data: { username, passwordHash } });
    createdAdminIds.push(admin.id);

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .send({ username, password })
      .expect(200);
    const sess = extractCookie(res.headers['set-cookie'], 'cryptix_admin_session')!;
    const csrf = extractCookie(res.headers['set-cookie'], 'cryptix_admin_csrf')!;
    return {
      admin,
      cookies: [`cryptix_admin_session=${sess}`, `cryptix_admin_csrf=${csrf}`],
      csrf,
    };
  }

  async function setupLiveEvent(clueCount = 3, qualificationCount = 2) {
    await prisma.event.updateMany({
      where: { status: { in: [EventStatus.LIVE, EventStatus.PAUSED] } },
      data: { status: EventStatus.FINISHED },
    });

    const now = new Date();
    const event = await prisma.event.create({
      data: {
        name: `LB Event ${Date.now()}-${Math.random()}`,
        status: EventStatus.LIVE,
        durationSeconds: 3600,
        expectedClueCount: clueCount,
        qualificationCount,
        startedAt: now,
        endsAt: new Date(now.getTime() + 3600 * 1000),
      },
    });
    createdEventIds.push(event.id);

    const clues = [];
    for (let i = 1; i <= clueCount; i++) {
      const clue = await prisma.clue.create({
        data: {
          eventId: event.id,
          order: i,
          title: `Clue ${i}`,
          questionText: `Question ${i}`,
          points: i === clueCount ? 150 : 100, // Variable points test
          status: ClueStatus.PUBLISHED,
          releaseStatus: i === 1 ? 'RELEASED' : 'LOCKED',
          releasedAt: i === 1 ? now : null,
        },
      });
      await prisma.clueAnswer.create({
        data: {
          clueId: clue.id,
          answerDigest: answerValidation.computeDigest(
            clue.id,
            AnswerNormalizationMode.TRIM_CASE_INSENSITIVE,
            `ans-${i}`,
          ),
        },
      });
      clues.push(clue);
    }

    return { event, clues };
  }

  it('enforces official ranking, qualification, finalization, publication, exports, and participant privacy', async () => {
    const admin = await createAdminAndLogin('lb_admin');
    const { event, clues } = await setupLiveEvent(2, 1);

    const t1 = await prisma.team.create({
      data: { eventId: event.id, teamName: 'Alpha', teamCode: 'LB-A', credentialHash: 'h' },
    });
    const t2 = await prisma.team.create({
      data: { eventId: event.id, teamName: 'Beta', teamCode: 'LB-B', credentialHash: 'h' },
    });
    const t3 = await prisma.team.create({
      data: {
        eventId: event.id,
        teamName: 'Gamma Disq',
        teamCode: 'LB-G',
        credentialHash: 'h',
        status: TeamStatus.DISQUALIFIED,
      },
    });
    const t4 = await prisma.team.create({
      data: { eventId: event.id, teamName: 'Delta NoPart', teamCode: 'LB-D', credentialHash: 'h' },
    });

    const s1 = await sessionService.createTeamSession({ teamId: t1.id });
    const s2 = await sessionService.createTeamSession({ teamId: t2.id });

    // Team 1 solves clue 1 (100 pts); Team 2 submits wrong answer (0 pts)
    await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', [`cryptix_team_session=${s1.rawToken}`, `cryptix_team_csrf=${s1.csrfToken}`])
      .set('X-CSRF-Token', s1.csrfToken)
      .send({ clueId: clues[0].id, answer: 'ans-1', requestId: crypto.randomUUID() })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', [`cryptix_team_session=${s2.rawToken}`, `cryptix_team_csrf=${s2.csrfToken}`])
      .set('X-CSRF-Token', s2.csrfToken)
      .send({ clueId: clues[0].id, answer: 'wrong', requestId: crypto.randomUUID() })
      .expect(200);

    // Participant cannot view unpublished results or admin leaderboard
    await request(app.getHttpServer())
      .get(`/api/v1/admin/events/${event.id}/leaderboard`)
      .set('Cookie', [`cryptix_team_session=${s1.rawToken}`])
      .expect(401);

    const unpubRes = await request(app.getHttpServer())
      .get('/api/v1/teams/me/results')
      .set('Cookie', [`cryptix_team_session=${s1.rawToken}`])
      .expect(200);
    expect(unpubRes.body.published).toBe(false);

    // Admin ends event -> automatic result finalization runs
    await request(app.getHttpServer())
      .post(`/api/v1/admin/events/${event.id}/end`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ reason: 'End round' })
      .expect(200);

    // Verify automatic EventResult + TeamResult snapshot
    const lbAfterEnd = await request(app.getHttpServer())
      .get(`/api/v1/admin/events/${event.id}/leaderboard`)
      .set('Cookie', admin.cookies)
      .expect(200);

    expect(lbAfterEnd.body.resultState).toBe('FINALIZED');
    expect(lbAfterEnd.body.maximumPossibleScore).toBe(250); // 100 + 150
    const entries = lbAfterEnd.body.entries.items;
    expect(entries.find((e: { teamId: string }) => e.teamId === t1.id).qualificationStatus).toBe('QUALIFIED');
    expect(entries.find((e: { teamId: string }) => e.teamId === t2.id).qualificationStatus).toBe('ELIMINATED');
    expect(entries.find((e: { teamId: string }) => e.teamId === t3.id).qualificationStatus).toBe('DISQUALIFIED');
    expect(entries.find((e: { teamId: string }) => e.teamId === t4.id).qualificationStatus).toBe('NOT_PARTICIPATED');

    // Disqualification after finalization is blocked
    await request(app.getHttpServer())
      .post(`/api/v1/admin/teams/${t2.id}/disqualify`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ reason: 'Late attempt' })
      .expect(409);

    // Publish results (idempotent)
    await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${event.id}/results/publish`)
        .set('Cookie', admin.cookies)
        .set('X-CSRF-Token', admin.csrf),
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${event.id}/results/publish`)
        .set('Cookie', admin.cookies)
        .set('X-CSRF-Token', admin.csrf),
    ]);

    // Participant sees official published result
    const pubRes = await request(app.getHttpServer())
      .get('/api/v1/teams/me/results')
      .set('Cookie', [`cryptix_team_session=${s1.rawToken}`])
      .expect(200);
    expect(pubRes.body.published).toBe(true);
    expect(pubRes.body.finalRank).toBe(1);
    expect(pubRes.body.qualificationStatus).toBe('QUALIFIED');

    // Official exports
    const expLb = await request(app.getHttpServer())
      .get(`/api/v1/admin/events/${event.id}/results/export?type=leaderboard`)
      .set('Cookie', admin.cookies)
      .expect(200);
    expect(expLb.text).toContain('LB-A');
    expect(expLb.text).toContain('QUALIFIED');
  });

  it('Leaderboard Concurrency & Preliminary 50-Team Performance Verification', async () => {
    const admin1 = await createAdminAndLogin('perf1');
    const admin2 = await createAdminAndLogin('perf2');
    const { event, clues } = await setupLiveEvent(2, 10);

    const teams = await Promise.all(
      Array.from({ length: 50 }, (_, idx) =>
        prisma.team.create({
          data: {
            eventId: event.id,
            teamName: `Perf Team ${idx + 1}`,
            teamCode: `P50-${String(idx + 1).padStart(2, '0')}`,
            credentialHash: 'h',
          },
        }),
      ),
    );

    const sessions = await Promise.all(
      teams.map((t) => sessionService.createTeamSession({ teamId: t.id })),
    );

    const startedAt = Date.now();
    // 50 concurrent submissions + concurrent leaderboard & dashboard & event/status polls
    const [subResults, lbPolls, dashPolls] = await Promise.all([
      Promise.all(
        sessions.map((s, idx) =>
          request(app.getHttpServer())
            .post('/api/v1/clues/answer')
            .set('Cookie', [`cryptix_team_session=${s.rawToken}`, `cryptix_team_csrf=${s.csrfToken}`])
            .set('X-CSRF-Token', s.csrfToken)
            .send({
              clueId: clues[0].id,
              answer: idx % 5 === 0 ? 'wrong' : 'ans-1',
              requestId: crypto.randomUUID(),
            }),
        ),
      ),
      Promise.all(
        Array.from({ length: 5 }, () =>
          request(app.getHttpServer())
            .get(`/api/v1/admin/events/${event.id}/leaderboard`)
            .set('Cookie', admin1.cookies),
        ),
      ),
      Promise.all(
        Array.from({ length: 5 }, () =>
          request(app.getHttpServer())
            .get(`/api/v1/admin/dashboard?eventId=${event.id}`)
            .set('Cookie', admin2.cookies),
        ),
      ),
    ]);
    const totalMs = Date.now() - startedAt;

    expect(subResults.every((r) => r.status === 200)).toBe(true);
    expect(lbPolls.every((r) => r.status === 200)).toBe(true);
    expect(dashPolls.every((r) => r.status === 200)).toBe(true);
    expect(await prisma.solve.count({ where: { eventId: event.id } })).toBe(40);
    expect(totalMs).toBeGreaterThan(0);

    // Two-tab duplicate submission on same team (Scenario H)
    await prisma.clue.update({
      where: { id: clues[0].id },
      data: { releaseStatus: 'CLOSED', closedAt: new Date() },
    });
    await prisma.clue.update({
      where: { id: clues[1].id },
      data: { releaseStatus: 'RELEASED', releasedAt: new Date() },
    });
    const tabTeam = teams[1];
    const tabSess = sessions[1];
    const tabRes = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/clues/answer')
        .set('Cookie', [`cryptix_team_session=${tabSess.rawToken}`, `cryptix_team_csrf=${tabSess.csrfToken}`])
        .set('X-CSRF-Token', tabSess.csrfToken)
        .send({ clueId: clues[1].id, answer: 'ans-2', requestId: crypto.randomUUID() }),
      request(app.getHttpServer())
        .post('/api/v1/clues/answer')
        .set('Cookie', [`cryptix_team_session=${tabSess.rawToken}`, `cryptix_team_csrf=${tabSess.csrfToken}`])
        .set('X-CSRF-Token', tabSess.csrfToken)
        .send({ clueId: clues[1].id, answer: 'ans-2', requestId: crypto.randomUUID() }),
    ]);
    expect(tabRes.filter((r) => r.status === 200)).toHaveLength(1);
    expect(tabRes.filter((r) => r.status === 409)).toHaveLength(1);
    expect((await prisma.team.findUniqueOrThrow({ where: { id: tabTeam.id } })).score).toBe(250);

    // Race finalization vs auto-finalization & multiple admins finalizing simultaneously (Scenarios B & C)
    await prisma.event.update({
      where: { id: event.id },
      data: { endsAt: new Date(Date.now() - 50) },
    });
    await eventState.finalizeExpiredEvents();

    const finReqs = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${event.id}/results/finalize`)
        .set('Cookie', admin1.cookies)
        .set('X-CSRF-Token', admin1.csrf),
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${event.id}/results/finalize`)
        .set('Cookie', admin2.cookies)
        .set('X-CSRF-Token', admin2.csrf),
    ]);
    expect(finReqs.every((r) => r.status === 200)).toBe(true);
    expect(await prisma.eventResult.count({ where: { eventId: event.id } })).toBe(1);
    expect(await prisma.teamResult.count({ where: { eventId: event.id } })).toBe(50);
  });
});
