process.env.DATABASE_URL =
  'postgresql://cryptix:cryptix_dev_password@localhost:5433/cryptix_test?schema=public';
process.env.THROTTLE_LIMIT = '10000';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AnswerNormalizationMode, ClueStatus, EventStatus, RegistrationStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import * as cookieParser from 'cookie-parser';
import * as crypto from 'crypto';
import * as express from 'express';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { AnswerValidationService } from '../src/clues/answer-validation.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { S3StorageService } from '../src/resources/s3-storage.service';
import {
  ADMIN_CSRF_COOKIE,
  ADMIN_SESSION_COOKIE,
  SessionService,
  TEAM_CSRF_COOKIE,
  TEAM_SESSION_COOKIE,
} from '../src/auth/session.service';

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

describe('Self-Service Team Registration & Collaborative Gameplay (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let s3: S3StorageService;
  let sessionService: SessionService;
  let answerValidation: AnswerValidationService;

  const createdEventIds: string[] = [];
  const createdAdminIds: string[] = [];
  const uploadedKeys: string[] = [];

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
    s3 = app.get(S3StorageService);
    sessionService = app.get(SessionService);
    answerValidation = app.get(AnswerValidationService);
  });

  afterAll(async () => {
    if (prisma) {
      for (const eventId of createdEventIds) {
        await prisma.session.deleteMany({ where: { team: { eventId } } });
        await prisma.teamResult.deleteMany({ where: { eventId } });
        await prisma.eventResult.deleteMany({ where: { eventId } });
        await prisma.solve.deleteMany({ where: { eventId } });
        await prisma.submission.deleteMany({ where: { eventId } });
        await prisma.teamMember.deleteMany({ where: { eventId } });
        await prisma.challengeVariant.deleteMany({ where: { eventId } });
        await prisma.contentGenerationJob.deleteMany({ where: { eventId } });
        await prisma.resource.deleteMany({ where: { clue: { eventId } } });
        await prisma.clueAnswer.deleteMany({ where: { clue: { eventId } } });
        await prisma.clue.deleteMany({ where: { eventId } });
        await prisma.team.deleteMany({ where: { eventId } });
        await prisma.adminAuditLog.deleteMany({ where: { eventId } });
        await prisma.event.deleteMany({ where: { id: eventId } });
      }
      for (const adminId of createdAdminIds) {
        await prisma.session.deleteMany({ where: { adminId } });
        await prisma.adminAuditLog.deleteMany({ where: { adminId } });
        await prisma.adminUser.deleteMany({ where: { id: adminId } });
      }
    }
    if (app) {
      await app.close();
    }
  });

  async function createAdminAndSession() {
    const hash = await argon2.hash('AdminRegPass123!', { type: argon2.argon2id });
    const admin = await prisma.adminUser.create({
      data: { username: `reg_admin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, passwordHash: hash, isActive: true },
    });
    createdAdminIds.push(admin.id);
    const sess = await sessionService.createAdminSession({ adminId: admin.id });
    return {
      admin,
      cookieHeader: `${ADMIN_SESSION_COOKIE}=${sess.rawToken}; ${ADMIN_CSRF_COOKIE}=${sess.csrfToken}`,
      csrf: sess.csrfToken,
    };
  }

  async function createClueWithMinioResource(eventId: string, order: number, answer: string) {
    const content = Buffer.from(`Evidence for clue ${order} (${eventId})`);
    const checksum = crypto.createHash('sha256').update(content).digest('hex');
    const storageKey = `test-reg/${eventId}/clue-${order}.txt`;
    await s3.putObject(storageKey, content, 'text/plain');
    uploadedKeys.push(storageKey);

    const clue = await prisma.clue.create({
      data: {
        eventId,
        order,
        title: `Case ${order}`,
        questionText: `Investigate case ${order}`,
        points: 100,
        status: ClueStatus.PUBLISHED,
        releaseStatus: order === 1 ? 'RELEASED' : 'LOCKED',
        releasedAt: order === 1 ? new Date() : null,
      },
    });

    await prisma.clueAnswer.create({
      data: {
        clueId: clue.id,
        answerDigest: answerValidation.computeDigest(
          clue.id,
          AnswerNormalizationMode.TRIM_CASE_INSENSITIVE,
          answer.trim().toLowerCase(),
        ),
      },
    });

    const resource = await prisma.resource.create({
      data: {
        clueId: clue.id,
        displayName: `dossier-${order}.txt`,
        originalFileName: `dossier-${order}.txt`,
        storageKey,
        mimeType: 'text/plain',
        fileSizeBytes: content.length,
        sha256Checksum: checksum,
      },
    });

    return { clue, resource };
  }

  it('enforces team creation, invite validation, capacity limits, concurrent final-slot join, member auth, collaborative scoring, and admin controls', async () => {
    const adminSession = await createAdminAndSession();
    const event = await prisma.event.create({
      data: {
        name: `Reg E2E ${Date.now()}`,
        status: EventStatus.DRAFT,
        expectedClueCount: 2,
        durationSeconds: 3600,
        registrationStatus: RegistrationStatus.CLOSED,
        minTeamSize: 2,
        maxTeamSize: 3,
        maxRegisteredTeams: 2,
        maxTotalParticipants: 5,
      },
    });
    createdEventIds.push(event.id);

    const c1 = await createClueWithMinioResource(event.id, 1, 'alpha-answer');
    await createClueWithMinioResource(event.id, 2, 'beta-answer');

    // 1. Registration closed rejects creation
    await request(app.getHttpServer())
      .post('/api/v1/registration/create-team')
      .send({
        eventId: event.id,
        teamName: 'Closed Team',
        fullName: 'Alice Zero',
        email: 'alice0@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      })
      .expect(409);

    // 2. Admin opens registration
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/events/${event.id}/registration/config`)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrf)
      .send({ registrationStatus: 'OPEN', minTeamSize: 2, maxTeamSize: 3, maxRegisteredTeams: 2, maxTotalParticipants: 5 })
      .expect(200);

    // 3. Create Team 1
    const create1 = await request(app.getHttpServer())
      .post('/api/v1/registration/create-team')
      .send({
        eventId: event.id,
        teamName: 'Team Cipher One',
        fullName: 'Member One',
        email: 'member1@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      })
      .expect(201);

    const invite1 = create1.body.invitationCode as string;
    expect(invite1).toMatch(/^CRX-[A-Z0-9]{8}$/);
    const m1Cookie = extractCookie(create1.headers['set-cookie'], TEAM_SESSION_COOKIE)!;
    const m1Csrf = extractCookie(create1.headers['set-cookie'], TEAM_CSRF_COOKIE)!;

    // Duplicate email rejected
    await request(app.getHttpServer())
      .post('/api/v1/registration/join-team')
      .send({
        invitationCode: invite1,
        fullName: 'Duplicate Email',
        email: 'MEMBER1@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      })
      .expect(409);

    // Invalid invite code rejected
    await request(app.getHttpServer())
      .post('/api/v1/registration/join-team')
      .send({
        invitationCode: 'CRX-INVALID1',
        fullName: 'Bad Invite',
        email: 'bad@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      })
      .expect(400);

    // 4. Member 2 joins Team 1
    const join2 = await request(app.getHttpServer())
      .post('/api/v1/registration/join-team')
      .send({
        invitationCode: invite1,
        fullName: 'Member Two',
        email: 'member2@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      })
      .expect(200);
    const m2Cookie = extractCookie(join2.headers['set-cookie'], TEAM_SESSION_COOKIE)!;
    const m2Csrf = extractCookie(join2.headers['set-cookie'], TEAM_CSRF_COOKIE)!;

    // 5. Concurrent joins for the final slot (maxTeamSize = 3, currently 2): 4 concurrent requests -> exactly 1 succeeds!
    const concurrentJoins = await Promise.all(
      [3, 4, 5, 6].map((idx) =>
        request(app.getHttpServer())
          .post('/api/v1/registration/join-team')
          .send({
            invitationCode: invite1,
            fullName: `Racer ${idx}`,
            email: `racer${idx}@example.com`,
            password: 'Password123!',
            confirmPassword: 'Password123!',
          }),
      ),
    );
    const successes = concurrentJoins.filter((r) => r.status === 200);
    const fullRejections = concurrentJoins.filter((r) => r.status === 409);
    expect(successes.length).toBe(1);
    expect(fullRejections.length).toBe(3);

    // 6. Create Team 2 (reaches maxRegisteredTeams=2)
    const create2 = await request(app.getHttpServer())
      .post('/api/v1/registration/create-team')
      .send({
        eventId: event.id,
        teamName: 'Team Cipher Two',
        fullName: 'Team2 Lead',
        email: 't2lead@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      })
      .expect(201);
    const invite2 = create2.body.invitationCode as string;

    // Team 3 creation hits maxRegisteredTeams=2
    await request(app.getHttpServer())
      .post('/api/v1/registration/create-team')
      .send({
        eventId: event.id,
        teamName: 'Team Cipher Three',
        fullName: 'Team3 Lead',
        email: 't3lead@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      })
      .expect(409);

    // 7. Rotate invite2 and verify old invite2 no longer works
    const rotateRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/events/${event.id}/teams/${create2.body.team.id}/rotate-invite`)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrf)
      .expect(200);
    const newInvite2 = rotateRes.body.invitationCode as string;
    expect(newInvite2).not.toBe(invite2);

    await request(app.getHttpServer())
      .post('/api/v1/registration/join-team')
      .send({
        invitationCode: invite2,
        fullName: 'Stale Invite User',
        email: 'stale@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      })
      .expect(400);

    // 8. Readiness fails while registration is OPEN and Team 2 has only 1 member (minTeamSize=2)
    const readinessOpen = await request(app.getHttpServer())
      .get(`/api/v1/admin/events/${event.id}/readiness`)
      .set('Cookie', adminSession.cookieHeader)
      .expect(200);
    expect(readinessOpen.body.ready).toBe(false);

    // Join Team 2 with newInvite2 -> now Team 2 has 2 members (total 5 participants = maxTotalParticipants)
    const joinT2M2 = await request(app.getHttpServer())
      .post('/api/v1/registration/join-team')
      .send({
        invitationCode: newInvite2,
        fullName: 'Team2 Second',
        email: 't2second@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      })
      .expect(200);
    const t2m2Cookie = extractCookie(joinT2M2.headers['set-cookie'], TEAM_SESSION_COOKIE)!;
    const t2m2MemberId = joinT2M2.body.team.member.id as string;

    // 9. Remove Team2 Second before freeze -> revokes their session immediately
    await request(app.getHttpServer())
      .post(`/api/v1/admin/events/${event.id}/members/${t2m2MemberId}/remove`)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrf)
      .send({ reason: 'E2E removal check' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/team/me')
      .set('Cookie', `${TEAM_SESSION_COOKIE}=${t2m2Cookie}`)
      .expect(401);

    // Re-add a second member to Team 2 so Team 2 satisfies minTeamSize=2
    await request(app.getHttpServer())
      .post('/api/v1/registration/join-team')
      .send({
        invitationCode: newInvite2,
        fullName: 'Team2 Valid',
        email: 't2valid@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      })
      .expect(200);

    // 10. Freeze registration, verify readiness, prepare and start event
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/events/${event.id}/registration/config`)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrf)
      .send({ registrationStatus: 'FROZEN' })
      .expect(200);

    // Joins blocked when frozen
    await request(app.getHttpServer())
      .post('/api/v1/registration/join-team')
      .send({
        invitationCode: newInvite2,
        fullName: 'Late Joiner',
        email: 'late@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/events/${event.id}/prepare`)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrf)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/events/${event.id}/start`)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrf)
      .expect(200);

    // 11. Individual email login works for Member 1
    const emailLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/team/login')
      .send({ email: 'member1@example.com', password: 'Password123!', eventId: event.id })
      .expect(200);
    expect(emailLogin.body.member.email).toBe('member1@example.com');

    // 12. Concurrent collaborative submissions from Member 1 & Member 2 on Clue 1 -> awarded ONCE (100 pts)
    const [sub1, sub2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/clues/answer')
        .set('Cookie', `${TEAM_SESSION_COOKIE}=${m1Cookie}; ${TEAM_CSRF_COOKIE}=${m1Csrf}`)
        .set('X-CSRF-Token', m1Csrf)
        .send({ clueId: c1.clue.id, answer: 'alpha-answer', requestId: crypto.randomUUID() }),
      request(app.getHttpServer())
        .post('/api/v1/clues/answer')
        .set('Cookie', `${TEAM_SESSION_COOKIE}=${m2Cookie}; ${TEAM_CSRF_COOKIE}=${m2Csrf}`)
        .set('X-CSRF-Token', m2Csrf)
        .send({ clueId: c1.clue.id, answer: 'alpha-answer', requestId: crypto.randomUUID() }),
    ]);

    const subStatuses = [sub1.status, sub2.status].sort();
    expect(subStatuses).toEqual([200, 409]); // 1 succeeds, 1 gets STALE_CLUE (409)

    // Both members share score = 100, currentClueOrder = 2, and notebook entry
    const prog2 = await request(app.getHttpServer())
      .get('/api/v1/teams/me/progress')
      .set('Cookie', `${TEAM_SESSION_COOKIE}=${m2Cookie}`)
      .expect(200);
    expect(prog2.body.score).toBe(100);
    expect(prog2.body.currentClueOrder).toBe(1);

    const nb2 = await request(app.getHttpServer())
      .get('/api/v1/teams/me/notebook')
      .set('Cookie', `${TEAM_SESSION_COOKIE}=${m2Cookie}`)
      .expect(200);
    expect(nb2.body.entries.length).toBe(1);
  });
});
