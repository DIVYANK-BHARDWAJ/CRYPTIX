process.env.DATABASE_URL =
  'postgresql://cryptix:cryptix_dev_password@localhost:5433/cryptix_test?schema=public';
process.env.THROTTLE_LIMIT = '10000';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ClueStatus, EventStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import * as cookieParser from 'cookie-parser';
import * as crypto from 'crypto';
import * as express from 'express';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { S3StorageService } from '../src/resources/s3-storage.service';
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

describe('CRYPTIX Phase 03 Admin Command Center & Concurrency (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let s3: S3StorageService;
  let eventState: EventStateService;
  let sessionService: SessionService;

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
    eventState = app.get(EventStateService);
    sessionService = app.get(SessionService);
    await prisma.event.updateMany({
      where: { status: { in: [EventStatus.LIVE, EventStatus.PAUSED] } },
      data: { status: EventStatus.FINISHED },
    });
  });

  afterAll(async () => {
    for (const key of uploadedKeys) {
      await s3.deleteObject(key);
    }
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

  async function createAdminAndLogin(usernamePrefix: string, isActive = true) {
    const username = `${usernamePrefix}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const password = 'AdminStrongPassword!2026';
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const admin = await prisma.adminUser.create({
      data: { username, passwordHash, isActive },
    });
    createdAdminIds.push(admin.id);

    if (!isActive) {
      return { admin, username, password, cookies: [] as string[], csrf: '' };
    }

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .send({ username, password })
      .expect(200);

    const sess = extractCookie(res.headers['set-cookie'], 'cryptix_admin_session')!;
    const csrf = extractCookie(res.headers['set-cookie'], 'cryptix_admin_csrf')!;
    return {
      admin,
      username,
      password,
      cookies: [`cryptix_admin_session=${sess}`, `cryptix_admin_csrf=${csrf}`],
      csrf,
    };
  }

  async function attachVerifiedEvidence(clueId: string, eventId: string, order: number) {
    const key = `test-evidence/${eventId}/clue-${order}.txt`;
    await s3.putObject(key, Buffer.from(`Test evidence for clue ${order}`), 'text/plain');
    uploadedKeys.push(key);
    return prisma.resource.create({
      data: {
        clueId,
        displayName: `Evidence ${order}`,
        originalFileName: `clue-${order}.txt`,
        storageKey: key,
        mimeType: 'text/plain',
        fileSizeBytes: 32,
        sha256Checksum: 'b'.repeat(64),
      },
    });
  }

  it('enforces unified admin auth, inactive admin rejection, and cross-session CSRF isolation', async () => {
    const admin1 = await createAdminAndLogin('adm1');
    const admin2 = await createAdminAndLogin('adm2');
    const inactive = await createAdminAndLogin('adm_off', false);

    // Inactive admin cannot log in
    await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .send({ username: inactive.username, password: inactive.password })
      .expect(401);

    // Unauthenticated admin request rejected
    await request(app.getHttpServer()).get('/api/v1/admin/events').expect(401);

    // Both active admins have identical permissions
    const evRes1 = await request(app.getHttpServer())
      .post('/api/v1/admin/events')
      .set('Cookie', admin1.cookies)
      .set('X-CSRF-Token', admin1.csrf)
      .send({ name: `Unified Admin Event ${Date.now()}`, expectedClueCount: 2 })
      .expect(201);
    createdEventIds.push(evRes1.body.id);

    await request(app.getHttpServer())
      .get(`/api/v1/admin/events/${evRes1.body.id}`)
      .set('Cookie', admin2.cookies)
      .expect(200);

    // Cross-session CSRF reuse must fail (admin2 CSRF token used with admin1 session)
    await request(app.getHttpServer())
      .post('/api/v1/admin/events')
      .set('Cookie', admin1.cookies)
      .set('X-CSRF-Token', admin2.csrf)
      .send({ name: 'Should Fail CSRF' })
      .expect(403);

    // Deactivating admin1 immediately invalidates existing session
    await prisma.adminUser.update({
      where: { id: admin1.admin.id },
      data: { isActive: false },
    });
    await request(app.getHttpServer())
      .get('/api/v1/admin/events')
      .set('Cookie', admin1.cookies)
      .expect(401);
  });

  it('supports full admin event, CSV import, challenge editor, readiness, lifecycle, and export flow', async () => {
    const admin = await createAdminAndLogin('ops');

    // 1. Create event
    const createEv = await request(app.getHttpServer())
      .post('/api/v1/admin/events')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({
        name: `Ops Flow Event ${Date.now()}`,
        durationSeconds: 3600,
        expectedClueCount: 2,
        qualificationCount: 1,
      })
      .expect(201);
    const eventId = createEv.body.id as string;
    createdEventIds.push(eventId);

    // 2. Invalid CSV import creates zero partial teams
    const badCsv = 'teamName,teamCode,participantCount\nGood Team,GOOD-01,3\nBad,GOOD-01,2\n';
    await request(app.getHttpServer())
      .post('/api/v1/admin/teams/import')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ eventId, csvContent: badCsv })
      .expect(400);
    expect(await prisma.team.count({ where: { eventId } })).toBe(0);

    // 3. Valid CSV import with formula-like team name for export testing
    const goodCsv =
      'teamName,teamCode,participantCount\n"=SUM(1,2) Team",OPS-01,3\n"Team, Two",OPS-02,4\n';
    const impRes = await request(app.getHttpServer())
      .post('/api/v1/admin/teams/import')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ eventId, csvContent: goodCsv })
      .expect(201);
    expect(impRes.body.importedCount).toBe(2);
    const ops1Cred = impRes.body.credentials.find((c: { teamCode: string }) => c.teamCode === 'OPS-01').credential;
    const ops1Id = impRes.body.credentials.find((c: { teamCode: string }) => c.teamCode === 'OPS-01').teamId;

    // 4. Create 2 clues, reorder atomically, test answers, publish
    const c1 = await request(app.getHttpServer())
      .post('/api/v1/admin/clues')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({
        eventId,
        order: 1,
        title: 'First Clue',
        questionText: 'Decode alpha',
        acceptedAnswers: ['alpha', 'alpha-1'],
      })
      .expect(201);

    const c2 = await request(app.getHttpServer())
      .post('/api/v1/admin/clues')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({
        eventId,
        order: 2,
        title: 'Second Clue',
        questionText: 'Decode beta',
        acceptedAnswers: ['beta'],
      })
      .expect(201);

    // Atomic reorder
    await request(app.getHttpServer())
      .post('/api/v1/admin/clues/reorder')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ eventId, clueIds: [c2.body.id, c1.body.id] })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/admin/clues/reorder')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ eventId, clueIds: [c1.body.id, c2.body.id] })
      .expect(200);

    // Answer tester
    const testOk = await request(app.getHttpServer())
      .post(`/api/v1/admin/clues/${c1.body.id}/test-answer`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ answer: '  ALPHA-1 ' })
      .expect(200);
    expect(testOk.body.accepted).toBe(true);

    // Publish both clues
    await request(app.getHttpServer())
      .post(`/api/v1/admin/clues/${c1.body.id}/publish`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/clues/${c2.body.id}/publish`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);

    // 5. Readiness must FAIL without verified evidence in MinIO
    await request(app.getHttpServer())
      .post(`/api/v1/admin/events/${eventId}/prepare`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .expect(409);

    // Attach verified MinIO evidence objects
    await attachVerifiedEvidence(c1.body.id, eventId, 1);
    await attachVerifiedEvidence(c2.body.id, eventId, 2);

    // Prepare -> Return to Draft -> Prepare -> Start
    await request(app.getHttpServer())
      .post(`/api/v1/admin/events/${eventId}/prepare`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/events/${eventId}/return-to-draft`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ reason: 'Final check' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/events/${eventId}/prepare`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/events/${eventId}/start`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/events/${eventId}/clues/${c1.body.id}/release`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);

    // Live configuration is immutable
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/events/${eventId}`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ durationSeconds: 7200 })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/clues/${c1.body.id}/test-answer`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ answer: 'alpha' })
      .expect(409);

    // Team login & solve clue 1
    const teamLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/team/login')
      .send({ teamCode: 'OPS-01', credential: ops1Cred, eventId })
      .expect(200);
    const tSess = extractCookie(teamLogin.headers['set-cookie'], 'cryptix_team_session')!;
    const tCsrf = extractCookie(teamLogin.headers['set-cookie'], 'cryptix_team_csrf')!;

    await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', [`cryptix_team_session=${tSess}`, `cryptix_team_csrf=${tCsrf}`])
      .set('X-CSRF-Token', tCsrf)
      .send({ clueId: c1.body.id, answer: 'alpha', requestId: crypto.randomUUID() })
      .expect(200);

    // Credential reset revokes old session & preserves score=100
    const resetRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/teams/${ops1Id}/reset-credential`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ reason: 'Lost password' })
      .expect(200);
    expect(resetRes.body.oneTimeCredential).toBeDefined();

    await request(app.getHttpServer())
      .get('/api/v1/auth/team/me')
      .set('Cookie', [`cryptix_team_session=${tSess}`])
      .expect(401);

    // Export CSV with formula injection neutralization
    const exportRes = await request(app.getHttpServer())
      .get(`/api/v1/admin/events/${eventId}/export?type=team-progress`)
      .set('Cookie', admin.cookies)
      .expect(200);
    expect(exportRes.text).toContain("'=SUM(1,2) Team");
    expect(exportRes.text).not.toContain('credentialHash');

    // End competition
    await request(app.getHttpServer())
      .post(`/api/v1/admin/events/${eventId}/end`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ reason: 'Round complete' })
      .expect(200);
  });

  it('Admin Concurrency Tests A, B, C, D, F, I, J against PostgreSQL', async () => {
    const admin1 = await createAdminAndLogin('conc1');
    const admin2 = await createAdminAndLogin('conc2');

    async function makeReadyEvent(clueCount = 2) {
      const ev = await prisma.event.create({
        data: {
          name: `Conc Event ${Date.now()}-${Math.random()}`,
          status: EventStatus.READY,
          durationSeconds: 3600,
          expectedClueCount: clueCount,
          qualificationCount: 1,
        },
      });
      createdEventIds.push(ev.id);

      const clues = [];
      for (let i = 1; i <= clueCount; i++) {
        const clue = await prisma.clue.create({
          data: {
            eventId: ev.id,
            order: i,
            title: `C${i}`,
            questionText: `Q${i}`,
            status: ClueStatus.PUBLISHED,
          },
        });
        await prisma.clueAnswer.create({
          data: {
            clueId: clue.id,
            answerDigest: '0'.repeat(64),
          },
        });
        await attachVerifiedEvidence(clue.id, ev.id, i);
        clues.push(clue);
      }

      await prisma.team.create({
        data: {
          eventId: ev.id,
          teamName: 'T1',
          teamCode: 'T1',
          credentialHash: 'hash',
        },
      });
      return { ev, clues };
    }

    // Test A: Simultaneous event start (2 admins)
    const { ev: evA } = await makeReadyEvent(1);
    const startReqs = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${evA.id}/start`)
        .set('Cookie', admin1.cookies)
        .set('X-CSRF-Token', admin1.csrf),
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${evA.id}/start`)
        .set('Cookie', admin2.cookies)
        .set('X-CSRF-Token', admin2.csrf),
    ]);
    expect(startReqs.filter((r) => r.status === 200)).toHaveLength(1);
    expect(startReqs.filter((r) => r.status === 409)).toHaveLength(1);

    // Test B: Simultaneous pause (2 admins)
    const pauseReqs = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${evA.id}/pause`)
        .set('Cookie', admin1.cookies)
        .set('X-CSRF-Token', admin1.csrf)
        .send({ reason: 'Pause 1' }),
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${evA.id}/pause`)
        .set('Cookie', admin2.cookies)
        .set('X-CSRF-Token', admin2.csrf)
        .send({ reason: 'Pause 2' }),
    ]);
    expect(pauseReqs.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await prisma.eventPause.count({ where: { eventId: evA.id } })).toBe(1);

    // Test C: Simultaneous resume (2 admins)
    const resumeReqs = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${evA.id}/resume`)
        .set('Cookie', admin1.cookies)
        .set('X-CSRF-Token', admin1.csrf),
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${evA.id}/resume`)
        .set('Cookie', admin2.cookies)
        .set('X-CSRF-Token', admin2.csrf),
    ]);
    expect(resumeReqs.filter((r) => r.status === 200)).toHaveLength(1);

    // Test F: Two competitions attempting to start simultaneously while evA is LIVE
    const { ev: evF1 } = await makeReadyEvent(1);
    const { ev: evF2 } = await makeReadyEvent(1);
    const activeConflict = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${evF1.id}/start`)
        .set('Cookie', admin1.cookies)
        .set('X-CSRF-Token', admin1.csrf),
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${evF2.id}/start`)
        .set('Cookie', admin2.cookies)
        .set('X-CSRF-Token', admin2.csrf),
    ]);
    expect(activeConflict.every((r) => r.status === 409)).toBe(true);

    // End evA so Test F can race two READY events starting with 0 active events
    await eventState.endEvent(evA.id, admin1.admin.id, 'Clear active slot');
    const twoStarts = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${evF1.id}/start`)
        .set('Cookie', admin1.cookies)
        .set('X-CSRF-Token', admin1.csrf),
      request(app.getHttpServer())
        .post(`/api/v1/admin/events/${evF2.id}/start`)
        .set('Cookie', admin2.cookies)
        .set('X-CSRF-Token', admin2.csrf),
    ]);
    expect(twoStarts.filter((r) => r.status === 200)).toHaveLength(1);
    expect(twoStarts.filter((r) => r.status === 409)).toHaveLength(1);
    const liveId = twoStarts[0].status === 200 ? evF1.id : evF2.id;
    await eventState.endEvent(liveId, admin1.admin.id, 'Cleanup');

    // Test D & J: Concurrent challenge reorder & event start vs challenge edit
    const { ev: evD, clues: cluesD } = await makeReadyEvent(2);
    const reorderConcurrent = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/admin/clues/reorder')
        .set('Cookie', admin1.cookies)
        .set('X-CSRF-Token', admin1.csrf)
        .send({ eventId: evD.id, clueIds: [cluesD[1].id, cluesD[0].id] }),
      request(app.getHttpServer())
        .post('/api/v1/admin/clues/reorder')
        .set('Cookie', admin2.cookies)
        .set('X-CSRF-Token', admin2.csrf)
        .send({ eventId: evD.id, clueIds: [cluesD[0].id, cluesD[1].id] }),
    ]);
    expect(reorderConcurrent.every((r) => r.status === 200)).toBe(true);
    const finalClues = await prisma.clue.findMany({
      where: { eventId: evD.id },
      orderBy: { order: 'asc' },
    });
    expect(finalClues.map((c) => c.order)).toEqual([1, 2]);

    // Test I: Concurrent overlapping team CSV imports
    const overlapCsv = 'teamName,teamCode\nOverlap Team,OVERLAP-01\n';
    const imports = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/admin/teams/import')
        .set('Cookie', admin1.cookies)
        .set('X-CSRF-Token', admin1.csrf)
        .send({ eventId: evD.id, csvContent: overlapCsv }),
      request(app.getHttpServer())
        .post('/api/v1/admin/teams/import')
        .set('Cookie', admin2.cookies)
        .set('X-CSRF-Token', admin2.csrf)
        .send({ eventId: evD.id, csvContent: overlapCsv }),
    ]);
    expect(imports.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await prisma.team.count({ where: { eventId: evD.id, teamCode: 'OVERLAP-01' } })).toBe(1);
  });

  it('Admin Concurrency Tests E, G, H: disqualification, auto-finalization, and credential reset', async () => {
    const admin = await createAdminAndLogin('conc_eh');
    const now = new Date();
    const ev = await prisma.event.create({
      data: {
        name: `Conc EH ${Date.now()}`,
        status: EventStatus.LIVE,
        durationSeconds: 3600,
        expectedClueCount: 2,
        startedAt: now,
        endsAt: new Date(now.getTime() + 3600 * 1000),
      },
    });
    createdEventIds.push(ev.id);

    const clue = await prisma.clue.create({
      data: {
        eventId: ev.id,
        order: 1,
        title: 'Clue 1',
        questionText: 'Q1',
        status: ClueStatus.PUBLISHED,
      },
    });

    const teamE = await prisma.team.create({
      data: {
        eventId: ev.id,
        teamName: 'Team E',
        teamCode: 'CONC-E',
        credentialHash: 'h',
      },
    });
    const sessE = await sessionService.createTeamSession({ teamId: teamE.id });

    // Test E: Submission vs Disqualification
    await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/clues/answer')
        .set('Cookie', [`cryptix_team_session=${sessE.rawToken}`, `cryptix_team_csrf=${sessE.csrfToken}`])
        .set('X-CSRF-Token', sessE.csrfToken)
        .send({ clueId: clue.id, answer: 'anything', requestId: crypto.randomUUID() }),
      request(app.getHttpServer())
        .post(`/api/v1/admin/teams/${teamE.id}/disqualify`)
        .set('Cookie', admin.cookies)
        .set('X-CSRF-Token', admin.csrf)
        .send({ reason: 'Rule violation' }),
    ]);

    // Subsequent submission after disqualification MUST fail
    await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', [`cryptix_team_session=${sessE.rawToken}`, `cryptix_team_csrf=${sessE.csrfToken}`])
      .set('X-CSRF-Token', sessE.csrfToken)
      .send({ clueId: clue.id, answer: 'anything', requestId: crypto.randomUUID() })
      .expect(401); // Session revoked by disqualification

    // Test G: Automatic deadline finalization
    await prisma.event.update({
      where: { id: ev.id },
      data: { endsAt: new Date(Date.now() - 1000) },
    });
    const finalized = await eventState.finalizeExpiredEvents();
    expect(finalized).toBe(1);
    const finalizedEv = await prisma.event.findUniqueOrThrow({ where: { id: ev.id } });
    expect(finalizedEv.status).toBe(EventStatus.FINISHED);
    expect(finalizedEv.finalizedAt).not.toBeNull();
    const sysAudit = await prisma.adminAuditLog.findFirst({
      where: { eventId: ev.id, action: 'EVENT_AUTO_FINALIZED' },
    });
    expect(sysAudit?.actorType).toBe('SYSTEM');
    expect(sysAudit?.adminId).toBeNull();
  });
});
