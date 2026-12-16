process.env.DATABASE_URL =
  'postgresql://cryptix:cryptix_dev_password@localhost:5433/cryptix_test?schema=public';
process.env.THROTTLE_LIMIT = '10000';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  AnswerNormalizationMode,
  ClueDifficulty,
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

describe('CRYPTIX Phase 02 Competition Engine, Security & Concurrency (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let answerValidation: AnswerValidationService;
  let eventStateService: EventStateService;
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
    eventStateService = app.get(EventStateService);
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
      await prisma.resource.deleteMany({ where: { clue: { eventId } } });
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

  async function createTestEventWithClues(clueCount = 3, durationSeconds = 3600) {
    await prisma.event.updateMany({ where: { status: { in: [EventStatus.LIVE, EventStatus.PAUSED] } }, data: { status: EventStatus.FINISHED } });
    const now = new Date();
    const event = await prisma.event.create({
      data: {
        name: `Test Event ${Date.now()}-${Math.random()}`,
        status: EventStatus.LIVE,
        durationSeconds,
        expectedClueCount: clueCount,
        submissionCooldownSeconds: 0,
        startedAt: now,
        endsAt: new Date(now.getTime() + durationSeconds * 1000),
      },
    });
    createdEventIds.push(event.id);

    const clues = [];
    for (let i = 1; i <= clueCount; i++) {
      const clue = await prisma.clue.create({
        data: {
          eventId: event.id,
          order: i,
          title: `Challenge ${i}`,
          questionText: `Question ${i}`,
          difficulty: ClueDifficulty.MEDIUM,
          points: 100,
          answerNormalizationMode: AnswerNormalizationMode.TRIM_CASE_INSENSITIVE,
          status: ClueStatus.PUBLISHED,
          releaseStatus: i === 1 ? 'RELEASED' : 'LOCKED',
          releasedAt: i === 1 ? now : null,
        },
      });
      const digest = answerValidation.computeDigest(
        clue.id,
        AnswerNormalizationMode.TRIM_CASE_INSENSITIVE,
        `answer-${i}`,
      );
      await prisma.clueAnswer.create({
        data: {
          clueId: clue.id,
          answerDigest: digest,
          normalizationMode: AnswerNormalizationMode.TRIM_CASE_INSENSITIVE,
        },
      });
      await prisma.resource.create({
        data: {
          clueId: clue.id,
          displayName: `Evidence ${i}`,
          originalFileName: `evidence-${i}.txt`,
          storageKey: `private-key/${event.id}/${i}.txt`,
          mimeType: 'text/plain',
          fileSizeBytes: 512,
          sha256Checksum: 'a'.repeat(64),
        },
      });
      clues.push(clue);
    }
    return { event, clues };
  }

  async function createTestTeam(
    eventId: string,
    teamCode: string,
    credential = 'SecretCred!2026',
    status: TeamStatus = TeamStatus.REGISTERED,
  ) {
    const credentialHash = await argon2.hash(credential, { type: argon2.argon2id });
    return prisma.team.create({
      data: {
        eventId,
        teamName: `Team ${teamCode}`,
        teamCode,
        credentialHash,
        status,
      },
    });
  }

  async function loginTeamHelper(teamCode: string, credential: string, eventId: string) {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/team/login')
      .send({ teamCode, credential, eventId })
      .expect(200);
    const session = extractCookie(res.headers['set-cookie'], 'cryptix_team_session')!;
    const csrf = extractCookie(res.headers['set-cookie'], 'cryptix_team_csrf')!;
    return { res, session, csrf };
  }

  it('handles team/admin auth, session isolation, CSRF, rotation, and restart persistence', async () => {
    const { event } = await createTestEventWithClues(2);
    const team = await createTestTeam(event.id, 'AUTH-01');
    const disqTeam = await createTestTeam(
      event.id,
      'DISQ-01',
      'SecretCred!2026',
      TeamStatus.DISQUALIFIED,
    );

    const adminPassHash = await argon2.hash('AdminPass!2026', { type: argon2.argon2id });
    const admin = await prisma.adminUser.create({
      data: {
        username: `admin_${Date.now()}`,
        passwordHash: adminPassHash,
        isActive: true,
      },
    });
    createdAdminIds.push(admin.id);

    // Invalid team login
    await request(app.getHttpServer())
      .post('/api/v1/auth/team/login')
      .send({ teamCode: 'AUTH-01', credential: 'WrongPassword', eventId: event.id })
      .expect(401);

    // Disqualified team login rejected
    await request(app.getHttpServer())
      .post('/api/v1/auth/team/login')
      .send({ teamCode: 'DISQ-01', credential: 'SecretCred!2026', eventId: event.id })
      .expect(403);

    // Valid team login + session rotation on re-login
    const firstLogin = await loginTeamHelper('AUTH-01', 'SecretCred!2026', event.id);
    const secondLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/team/login')
      .set('Cookie', [`cryptix_team_session=${firstLogin.session}`])
      .send({ teamCode: 'AUTH-01', credential: 'SecretCred!2026', eventId: event.id })
      .expect(200);
    const rotatedSession = extractCookie(secondLogin.headers['set-cookie'], 'cryptix_team_session')!;
    const rotatedCsrf = extractCookie(secondLogin.headers['set-cookie'], 'cryptix_team_csrf')!;

    // Old rotated session must be rejected
    await request(app.getHttpServer())
      .get('/api/v1/auth/team/me')
      .set('Cookie', [`cryptix_team_session=${firstLogin.session}`])
      .expect(401);

    // Team session cannot access admin API
    await request(app.getHttpServer())
      .get('/api/v1/auth/admin/me')
      .set('Cookie', [`cryptix_team_session=${rotatedSession}`])
      .expect(401);

    // CSRF missing on state-changing team request must fail with 403
    await request(app.getHttpServer())
      .post('/api/v1/auth/team/logout')
      .set('Cookie', [`cryptix_team_session=${rotatedSession}`, `cryptix_team_csrf=${rotatedCsrf}`])
      .expect(403);

    // Admin login & cross-role isolation
    await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .send({ username: admin.username, password: 'WrongAdminPassword' })
      .expect(401);

    const adminLoginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .send({ username: admin.username, password: 'AdminPass!2026' })
      .expect(200);
    const adminSession = extractCookie(adminLoginRes.headers['set-cookie'], 'cryptix_admin_session')!;

    // Admin session cannot impersonate a team
    await request(app.getHttpServer())
      .get('/api/v1/clues/current')
      .set('Cookie', [`cryptix_admin_session=${adminSession}`])
      .expect(401);

    // Tampered session token rejected
    await request(app.getHttpServer())
      .get('/api/v1/auth/team/me')
      .set('Cookie', [`cryptix_team_session=${rotatedSession}tampered`])
      .expect(401);

    // Revoked session rejected
    await request(app.getHttpServer())
      .post('/api/v1/auth/team/logout')
      .set('Cookie', [`cryptix_team_session=${rotatedSession}`, `cryptix_team_csrf=${rotatedCsrf}`])
      .set('X-CSRF-Token', rotatedCsrf)
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/v1/auth/team/me')
      .set('Cookie', [`cryptix_team_session=${rotatedSession}`])
      .expect(401);

    // Session survives backend restart (new Nest app instance)
    const login3 = await loginTeamHelper('AUTH-01', 'SecretCred!2026', event.id);
    const secondModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const secondApp = secondModule.createNestApplication();
    secondApp.setGlobalPrefix('api/v1');
    secondApp.use(cookieParser());
    await secondApp.init();
    try {
      const meAfterRestart = await request(secondApp.getHttpServer())
        .get('/api/v1/auth/team/me')
        .set('Cookie', [`cryptix_team_session=${login3.session}`])
        .expect(200);
      expect(meAfterRestart.body.id).toBe(team.id);
    } finally {
      await secondApp.close();
    }
    expect(disqTeam.status).toBe(TeamStatus.DISQUALIFIED);
  });

  it('enforces sequential progression, idempotency, security boundaries, and completion', async () => {
    const { event, clues } = await createTestEventWithClues(2);
    const team = await createTestTeam(event.id, 'FLOW-01');
    const { session, csrf } = await loginTeamHelper('FLOW-01', 'SecretCred!2026', event.id);
    const cookieHeader = [`cryptix_team_session=${session}`, `cryptix_team_csrf=${csrf}`];

    // Current clue does NOT expose future clues, storageKey, or answer digests
    const clue1Res = await request(app.getHttpServer())
      .get('/api/v1/clues/current')
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(clue1Res.body.status).toBe('ACTIVE');
    expect(clue1Res.body.clue.id).toBe(clues[0].id);
    expect(clue1Res.body.clue.order).toBe(1);
    expect(JSON.stringify(clue1Res.body)).not.toContain(clues[1].id);
    expect(JSON.stringify(clue1Res.body)).not.toContain('storageKey');
    expect(JSON.stringify(clue1Res.body)).not.toContain('answerDigest');

    // Forged teamId rejected by ValidationPipe
    await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        clueId: clues[0].id,
        answer: 'answer-1',
        requestId: crypto.randomUUID(),
        teamId: '00000000-0000-0000-0000-000000000000',
      })
      .expect(400);

    // Oversized answer rejected
    await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        clueId: clues[0].id,
        answer: 'x'.repeat(513),
        requestId: crypto.randomUUID(),
      })
      .expect(400);

    // Future clue submission rejected as STALE_CLUE
    const futureRes = await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        clueId: clues[1].id,
        answer: 'answer-2',
        requestId: crypto.randomUUID(),
      })
      .expect(409);
    expect(futureRes.body.errorCode).toBe('STALE_CLUE');

    // Wrong answer keeps team at order 1 and score 0
    const wrongRes = await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        clueId: clues[0].id,
        answer: 'wrong-answer',
        requestId: crypto.randomUUID(),
      })
      .expect(200);
    expect(wrongRes.body.result).toBe('INCORRECT');
    expect(wrongRes.body.score).toBe(0);
    expect(wrongRes.body.currentClueOrder).toBe(1);

    // Correct answer advances once
    const reqId1 = crypto.randomUUID();
    const correctRes = await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        clueId: clues[0].id,
        answer: '  ANSWER-1  ',
        requestId: reqId1,
      })
      .expect(200);
    expect(correctRes.body.result).toBe('CORRECT');
    expect(correctRes.body.score).toBe(100);
    expect(correctRes.body.currentClueOrder).toBe(1);

    const waitingRes = await request(app.getHttpServer())
      .get('/api/v1/clues/current')
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(waitingRes.body.status).toBe('SOLVED_WAITING');

    // Idempotent retry returns exact same outcome without duplicating points
    const retryRes = await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        clueId: clues[0].id,
        answer: '  ANSWER-1  ',
        requestId: reqId1,
      })
      .expect(200);
    expect(retryRes.body.submissionId).toBe(correctRes.body.submissionId);
    expect(retryRes.body.score).toBe(100);

    // Reusing requestId with different payload -> 409 IDEMPOTENCY_CONFLICT
    const conflictRes = await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        clueId: clues[0].id,
        answer: 'different-answer',
        requestId: reqId1,
      })
      .expect(409);
    expect(conflictRes.body.errorCode).toBe('IDEMPOTENCY_CONFLICT');

    // Admin closes clue 1 and releases clue 2
    await prisma.clue.update({
      where: { id: clues[0].id },
      data: { releaseStatus: 'CLOSED', closedAt: new Date() },
    });
    await prisma.clue.update({
      where: { id: clues[1].id },
      data: { releaseStatus: 'RELEASED', releasedAt: new Date() },
    });

    // Second clue solve
    const reqId2 = crypto.randomUUID();
    const finishRes = await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        clueId: clues[1].id,
        answer: 'answer-2',
        requestId: reqId2,
      })
      .expect(200);
    expect(finishRes.body.result).toBe('CORRECT');
    expect(finishRes.body.score).toBe(200);

    // Completed team cannot score again with a new requestId
    await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        clueId: clues[1].id,
        answer: 'answer-2',
        requestId: crypto.randomUUID(),
      })
      .expect(409);

    // Idempotent retry after completion still recovers original FINISHED outcome (Test G)
    const recoverRes = await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        clueId: clues[1].id,
        answer: 'answer-2',
        requestId: reqId2,
      })
      .expect(200);
    expect(recoverRes.body.result).toBe('CORRECT');
    expect(recoverRes.body.submissionId).toBe(finishRes.body.submissionId);

    // Verify Team.score === sum of immutable Solve records
    const progressRes = await request(app.getHttpServer())
      .get('/api/v1/teams/me/progress')
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(progressRes.body.score).toBe(200);
    expect(progressRes.body.solvedCount).toBe(2);

    const solves = await prisma.solve.findMany({ where: { teamId: team.id } });
    const solveSum = solves.reduce((acc, s) => acc + s.awardedPoints, 0);
    expect(solveSum).toBe(200);
  });

  it('enforces database-level cross-team Solve->Submission FK and deadline boundaries', async () => {
    const { event, clues } = await createTestEventWithClues(2);
    const teamA = await createTestTeam(event.id, 'FK-A');
    const teamB = await createTestTeam(event.id, 'FK-B');

    const subA = await prisma.submission.create({
      data: {
        eventId: event.id,
        teamId: teamA.id,
        clueId: clues[0].id,
        requestId: crypto.randomUUID(),
        submittedAnswer: 'answer-1',
        normalizedAnswer: 'answer-1',
        isCorrect: true,
        resultStatus: 'CORRECT',
        submittedAt: new Date(),
        elapsedMilliseconds: 100,
      },
    });

    // Cross-team Solve referencing Team A's submission for Team B must fail at DB level
    await expect(
      prisma.solve.create({
        data: {
          eventId: event.id,
          teamId: teamB.id,
          clueId: clues[0].id,
          submissionId: subA.id,
          awardedPoints: 100,
          firstCorrectAt: new Date(),
          elapsedMilliseconds: 100,
        },
      }),
    ).rejects.toThrow();

    // Deadline boundary: set endsAt to now -> submission at or after deadline must fail
    await prisma.event.update({
      where: { id: event.id },
      data: { endsAt: new Date(Date.now() - 1) },
    });
    const { session, csrf } = await loginTeamHelper('FK-B', 'SecretCred!2026', event.id);
    const expiredRes = await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', [`cryptix_team_session=${session}`, `cryptix_team_csrf=${csrf}`])
      .set('X-CSRF-Token', csrf)
      .send({
        clueId: clues[0].id,
        answer: 'answer-1',
        requestId: crypto.randomUUID(),
      })
      .expect(409);
    expect(expiredRes.body.errorCode).toBe('EVENT_EXPIRED');
  });

  it('Concurrency Test A: 20 simultaneous correct submissions from same team with distinct requestIds', async () => {
    const { event, clues } = await createTestEventWithClues(3);
    const team = await createTestTeam(event.id, 'CONC-A');
    const { session, csrf } = await loginTeamHelper('CONC-A', 'SecretCred!2026', event.id);

    const requests = Array.from({ length: 20 }, () =>
      request(app.getHttpServer())
        .post('/api/v1/clues/answer')
        .set('Cookie', [`cryptix_team_session=${session}`, `cryptix_team_csrf=${csrf}`])
        .set('X-CSRF-Token', csrf)
        .send({
          clueId: clues[0].id,
          answer: 'answer-1',
          requestId: crypto.randomUUID(),
        }),
    );

    const responses = await Promise.all(requests);
    const successes = responses.filter((r) => r.status === 200);
    const staleRejects = responses.filter(
      (r) => r.status === 409 && r.body.errorCode === 'STALE_CLUE',
    );

    expect(successes).toHaveLength(1);
    expect(staleRejects).toHaveLength(19);

    const refreshedTeam = await prisma.team.findUniqueOrThrow({ where: { id: team.id } });
    const solveCount = await prisma.solve.count({ where: { teamId: team.id } });
    expect(refreshedTeam.score).toBe(100);
    expect(refreshedTeam.currentClueOrder).toBe(1);
    expect(solveCount).toBe(1);
  });

  it('Concurrency Test B: 20 simultaneous identical submissions with same requestId', async () => {
    const { event, clues } = await createTestEventWithClues(3);
    const team = await createTestTeam(event.id, 'CONC-B');
    const { session, csrf } = await loginTeamHelper('CONC-B', 'SecretCred!2026', event.id);
    const sharedReqId = crypto.randomUUID();

    const requests = Array.from({ length: 20 }, () =>
      request(app.getHttpServer())
        .post('/api/v1/clues/answer')
        .set('Cookie', [`cryptix_team_session=${session}`, `cryptix_team_csrf=${csrf}`])
        .set('X-CSRF-Token', csrf)
        .send({
          clueId: clues[0].id,
          answer: 'answer-1',
          requestId: sharedReqId,
        }),
    );

    const responses = await Promise.all(requests);
    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(res.body.result).toBe('CORRECT');
    }

    const submissionCount = await prisma.submission.count({ where: { teamId: team.id } });
    const solveCount = await prisma.solve.count({ where: { teamId: team.id } });
    const refreshedTeam = await prisma.team.findUniqueOrThrow({ where: { id: team.id } });

    expect(submissionCount).toBe(1);
    expect(solveCount).toBe(1);
    expect(refreshedTeam.score).toBe(100);
    expect(refreshedTeam.currentClueOrder).toBe(1);
  });

  it('Concurrency Test C: 50 independent teams submitting simultaneously', async () => {
    const { event, clues } = await createTestEventWithClues(3);
    const credentialHash = await argon2.hash('SharedDevCred!2026', { type: argon2.argon2id });

    const teams = await Promise.all(
      Array.from({ length: 50 }, (_, idx) =>
        prisma.team.create({
          data: {
            eventId: event.id,
            teamName: `Team ${idx + 1}`,
            teamCode: `T50-${String(idx + 1).padStart(2, '0')}`,
            credentialHash,
          },
        }),
      ),
    );

    const sessions = await Promise.all(
      teams.map((t) =>
        sessionService.createTeamSession({ teamId: t.id }),
      ),
    );

    const responses = await Promise.all(
      sessions.map((s) =>
        request(app.getHttpServer())
          .post('/api/v1/clues/answer')
          .set('Cookie', [`cryptix_team_session=${s.rawToken}`, `cryptix_team_csrf=${s.csrfToken}`])
          .set('X-CSRF-Token', s.csrfToken)
          .send({
            clueId: clues[0].id,
            answer: 'answer-1',
            requestId: crypto.randomUUID(),
          }),
      ),
    );

    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(res.body.result).toBe('CORRECT');
      expect(res.body.score).toBe(100);
    }

    const totalSolves = await prisma.solve.count({ where: { eventId: event.id } });
    expect(totalSolves).toBe(50);
  });

  it('Concurrency Test D & E: races submissions against admin pause and force-end', async () => {
    const admin = await prisma.adminUser.create({
      data: {
        username: `race_admin_${Date.now()}`,
        passwordHash: 'unused',
      },
    });
    createdAdminIds.push(admin.id);

    // Test D: Race against pause
    const { event: eventD, clues: cluesD } = await createTestEventWithClues(2);
    const teamD = await createTestTeam(eventD.id, 'RACE-D');
    const sessD = await sessionService.createTeamSession({ teamId: teamD.id });

    const [subResD] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/clues/answer')
        .set('Cookie', [`cryptix_team_session=${sessD.rawToken}`, `cryptix_team_csrf=${sessD.csrfToken}`])
        .set('X-CSRF-Token', sessD.csrfToken)
        .send({
          clueId: cluesD[0].id,
          answer: 'answer-1',
          requestId: crypto.randomUUID(),
        }),
      eventStateService.pauseEvent(eventD.id, admin.id, 'Race test pause'),
    ]);

    expect([200, 409]).toContain(subResD.status);
    // Any submission AFTER pause must fail with EVENT_PAUSED
    const afterPause = await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', [`cryptix_team_session=${sessD.rawToken}`, `cryptix_team_csrf=${sessD.csrfToken}`])
      .set('X-CSRF-Token', sessD.csrfToken)
      .send({
        clueId: cluesD[0].id,
        answer: 'answer-1',
        requestId: crypto.randomUUID(),
      })
      .expect(409);
    expect(afterPause.body.errorCode).toBe('EVENT_PAUSED');

    // Test E: Race against end
    const { event: eventE, clues: cluesE } = await createTestEventWithClues(2);
    const teamE = await createTestTeam(eventE.id, 'RACE-E');
    const sessE = await sessionService.createTeamSession({ teamId: teamE.id });

    const [subResE] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/clues/answer')
        .set('Cookie', [`cryptix_team_session=${sessE.rawToken}`, `cryptix_team_csrf=${sessE.csrfToken}`])
        .set('X-CSRF-Token', sessE.csrfToken)
        .send({
          clueId: cluesE[0].id,
          answer: 'answer-1',
          requestId: crypto.randomUUID(),
        }),
      eventStateService.endEvent(eventE.id, admin.id, 'Race test end'),
    ]);

    expect([200, 409]).toContain(subResE.status);
    const afterEnd = await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', [`cryptix_team_session=${sessE.rawToken}`, `cryptix_team_csrf=${sessE.csrfToken}`])
      .set('X-CSRF-Token', sessE.csrfToken)
      .send({
        clueId: cluesE[0].id,
        answer: 'answer-1',
        requestId: crypto.randomUUID(),
      })
      .expect(409);
    expect(afterEnd.body.errorCode).toBe('EVENT_FINISHED');
  });

  it('Concurrency Test F: rolls back completely on mid-transaction failure', async () => {
    const { event, clues } = await createTestEventWithClues(2);
    const team = await createTestTeam(event.id, 'ROLLBACK-F');

    await expect(
      prisma.$transaction(async (tx) => {
        const sub = await tx.submission.create({
          data: {
            eventId: event.id,
            teamId: team.id,
            clueId: clues[0].id,
            requestId: crypto.randomUUID(),
            submittedAnswer: 'answer-1',
            normalizedAnswer: 'answer-1',
            isCorrect: true,
            resultStatus: 'CORRECT',
            submittedAt: new Date(),
            elapsedMilliseconds: 100,
          },
        });
        await tx.solve.create({
          data: {
            eventId: event.id,
            teamId: team.id,
            clueId: clues[0].id,
            submissionId: sub.id,
            awardedPoints: 100,
            firstCorrectAt: new Date(),
            elapsedMilliseconds: 100,
          },
        });
        throw new Error('Simulated crash before team progress update');
      }),
    ).rejects.toThrow('Simulated crash');

    expect(await prisma.submission.count({ where: { teamId: team.id } })).toBe(0);
    expect(await prisma.solve.count({ where: { teamId: team.id } })).toBe(0);
    const freshTeam = await prisma.team.findUniqueOrThrow({ where: { id: team.id } });
    expect(freshTeam.score).toBe(0);
    expect(freshTeam.currentClueOrder).toBe(1);
  });
});
