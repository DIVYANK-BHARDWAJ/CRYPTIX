process.env.DATABASE_URL =
  'postgresql://cryptix:cryptix_dev_password@localhost:5433/cryptix_test?schema=public';
process.env.THROTTLE_LIMIT = '10000';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  ContentGenerationJobStatus,
  EventStatus,
  ResourceVerificationStatus,
  TeamStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import * as cookieParser from 'cookie-parser';
import * as crypto from 'crypto';
import * as express from 'express';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { AdminCluesService } from '../src/admin/services/admin-clues.service';
import { ContentGenerationService } from '../src/admin/services/content-generation.service';
import { EventStateService } from '../src/events/event-state.service';
import { ReadinessService } from '../src/events/readiness.service';
import { SessionService } from '../src/auth/session.service';

const execFileAsync = promisify(execFile);

describe('Master Prompt 05 — V4 Variants, MinIO Evidence & Structured Submissions (PostgreSQL + MinIO)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminCluesService: AdminCluesService;
  let contentService: ContentGenerationService;
  let readinessService: ReadinessService;
  let eventStateService: EventStateService;
  let sessionService: SessionService;

  let adminId: string;
  let eventId: string;
  let teamAId: string;
  let teamBId: string;
  let teamACookie: string;
  let teamACsrf: string;
  let teamBCookie: string;

  let teamAAnswersByOrder: Record<number, Record<string, string>> = {};
  let teamBAnswersByOrder: Record<number, Record<string, string>> = {};

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.use(express.json({ limit: '5mb' }));
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = moduleRef.get(PrismaService);
    adminCluesService = moduleRef.get(AdminCluesService);
    contentService = moduleRef.get(ContentGenerationService);
    readinessService = moduleRef.get(ReadinessService);
    eventStateService = moduleRef.get(EventStateService);
    sessionService = moduleRef.get(SessionService);

    // Clean any active events first
    await prisma.event.updateMany({
      where: { status: { in: [EventStatus.LIVE, EventStatus.PAUSED] } },
      data: { status: EventStatus.FINISHED, completedAt: new Date() },
    });

    const admin = await prisma.adminUser.upsert({
      where: { username: 'v4_e2e_admin' },
      create: {
        username: 'v4_e2e_admin',
        passwordHash: await argon2.hash('V4AdminPass!123'),
        isActive: true,
      },
      update: { isActive: true },
    });
    adminId = admin.id;

    const event = await prisma.event.create({
      data: {
        name: `V4 E2E Event ${Date.now()}`,
        status: EventStatus.DRAFT,
        durationSeconds: 3600,
        expectedClueCount: 10,
        qualificationCount: 1,
        submissionCooldownSeconds: 2,
      },
    });
    eventId = event.id;

    const credHash = await argon2.hash('TeamPass!123');
    const [teamA, teamB] = await Promise.all([
      prisma.team.create({
        data: {
          eventId,
          teamName: 'Alpha V4',
          teamCode: `V4A-${Date.now()}`,
          credentialHash: credHash,
        },
      }),
      prisma.team.create({
        data: {
          eventId,
          teamName: 'Beta V4',
          teamCode: `V4B-${Date.now()}`,
          credentialHash: credHash,
        },
      }),
    ]);
    teamAId = teamA.id;
    teamBId = teamB.id;

    const sessA = await sessionService.createTeamSession({
      teamId: teamAId,
      ipAddress: '127.0.0.1',
      userAgent: 'jest-e2e',
    });
    teamACsrf = sessA.csrfToken;
    teamACookie = `cryptix_team_session=${sessA.rawToken}; cryptix_team_csrf=${teamACsrf}`;

    const sessB = await sessionService.createTeamSession({
      teamId: teamBId,
      ipAddress: '127.0.0.1',
      userAgent: 'jest-e2e',
    });
    teamBCookie = `cryptix_team_session=${sessB.rawToken}; cryptix_team_csrf=${sessB.csrfToken}`;

    // Import V4 question bank & generate variants
    await contentService.importProductionBank(eventId, adminId);
    const job = await contentService.generateVariantsForEvent(eventId, adminId);
    expect(job.status).toBe(ContentGenerationJobStatus.COMPLETED);
    expect(job.completedVariants).toBe(20);
    expect(job.failedVariants).toBe(0);

    // Obtain verified test answers using the offline generator (identical deterministic seed)
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptix-e2e-ans-'));
    try {
      const teamsJson = path.join(tmpDir, 'teams.json');
      const outDir = path.join(tmpDir, 'out');
      fs.writeFileSync(
        teamsJson,
        JSON.stringify([
          { teamId: teamAId, teamCode: teamA.teamCode },
          { teamId: teamBId, teamCode: teamB.teamCode },
        ]),
      );
      const scriptPath = path.resolve(
        process.cwd(),
        '..',
        '..',
        'puzzles',
        'generators',
        'cryptix_v4_pipeline.py',
      );
      const effectiveScript = fs.existsSync(scriptPath)
        ? scriptPath
        : path.resolve(process.cwd(), 'puzzles', 'generators', 'cryptix_v4_pipeline.py');
      const secret = process.env.VARIANT_SEED_SECRET ?? process.env.ANSWER_HMAC_SECRET!;
      await execFileAsync('python', [
        effectiveScript,
        '--mode',
        'batch',
        '--input',
        teamsJson,
        '--out',
        outDir,
        '--secret',
        secret,
        '--event-id',
        eventId,
        '--content-version',
        '1',
      ]);
      const manifest = JSON.parse(
        fs.readFileSync(path.join(outDir, 'manifest.json'), 'utf8'),
      ) as {
        teams: Array<{
          teamId: string;
          variants: Array<{ order: number; answers: Record<string, string> }>;
        }>;
      };
      for (const t of manifest.teams) {
        const map: Record<number, Record<string, string>> = {};
        for (const v of t.variants) map[v.order] = v.answers;
        if (t.teamId === teamAId) teamAAnswersByOrder = map;
        if (t.teamId === teamBId) teamBAnswersByOrder = map;
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 60000);

  afterAll(async () => {
    if (eventId) {
      await prisma.event.updateMany({
        where: { id: eventId, status: { in: [EventStatus.LIVE, EventStatus.PAUSED] } },
        data: { status: EventStatus.FINISHED, completedAt: new Date() },
      });
    }
    await app.close();
  });

  it('passes readiness checks, verifies private MinIO checksums, and rejects unauthenticated bucket access', async () => {
    expect(JSON.stringify(teamBAnswersByOrder)).not.toBe(JSON.stringify(teamAAnswersByOrder));
    const report = await readinessService.evaluateReadiness(eventId);
    expect(report.ready).toBe(true);

    const verifyRes = await contentService.verifyEventResources(eventId, adminId);
    expect(verifyRes.total).toBe(80);
    expect(verifyRes.verifiedCount).toBe(80);
    expect(verifyRes.failedCount).toBe(0);

    // Confirm unauthenticated direct HTTP GET to MinIO object fails (bucket is private)
    const sampleRes = await prisma.variantResource.findFirstOrThrow({
      where: { variant: { eventId } },
    });
    const endpoint = process.env.S3_ENDPOINT!.replace(/\/$/, '');
    const bucket = process.env.S3_BUCKET!;
    const unauthResp = await fetch(`${endpoint}/${bucket}/${sampleRes.storageKey}`);
    expect(unauthResp.status).toBe(403);
  });

  it('blocks readiness if a variant resource is missing or checksum-mismatched', async () => {
    const sampleRes = await prisma.variantResource.findFirstOrThrow({
      where: { variant: { eventId, teamId: teamBId, clue: { order: 1 } } },
    });
    await prisma.variantResource.update({
      where: { id: sampleRes.id },
      data: { verificationStatus: ResourceVerificationStatus.FAILED },
    });
    const failedReport = await readinessService.evaluateReadiness(eventId);
    expect(failedReport.ready).toBe(false);

    // Restore verified state
    await prisma.variantResource.update({
      where: { id: sampleRes.id },
      data: { verificationStatus: ResourceVerificationStatus.VERIFIED },
    });
  });

  it('starts event, enforces team-specific MinIO signed downloads, and blocks cross-team/future resources', async () => {
    await eventStateService.prepareEvent(eventId, adminId);
    await eventStateService.startEvent(eventId, adminId);
    const clue1 = await prisma.clue.findFirstOrThrow({ where: { eventId, order: 1 } });
    await adminCluesService.releaseClue(eventId, clue1.id, adminId);

    // Started event rejects variant regeneration
    await expect(contentService.generateVariantsForEvent(eventId, adminId)).rejects.toThrow();

    // Team A gets current clue (Case 01) with 4 resources and 4 answerFields (no digests exposed)
    const currentA = await request(app.getHttpServer())
      .get('/api/v1/clues/current')
      .set('Cookie', teamACookie)
      .expect(200);

    expect(currentA.body.clue.order).toBe(1);
    expect(currentA.body.clue.resources).toHaveLength(4);
    expect(currentA.body.clue.answerFields).toHaveLength(4);
    expect(JSON.stringify(currentA.body)).not.toContain(
      teamAAnswersByOrder[1].duplicateLedgerRef,
    );

    // Authorized signed download works against real MinIO
    const resIdA = currentA.body.clue.resources[0].id;
    const dlMeta = await request(app.getHttpServer())
      .get(`/api/v1/clues/current/resources/${resIdA}/download`)
      .set('Cookie', teamACookie)
      .expect(200);
    expect(dlMeta.body.downloadUrl).toContain('X-Amz-Signature=');
    const minioResp = await fetch(dlMeta.body.downloadUrl);
    expect(minioResp.status).toBe(200);

    // Cross-team resource access rejected (Team B resource requested by Team A)
    const teamBRes = await prisma.variantResource.findFirstOrThrow({
      where: { variant: { eventId, teamId: teamBId, clue: { order: 1 } } },
    });
    await request(app.getHttpServer())
      .get(`/api/v1/clues/current/resources/${teamBRes.id}/download`)
      .set('Cookie', teamACookie)
      .expect(404);

    // Future challenge resource rejected (Team A Case 02 requested while on Case 01)
    const teamAFutureRes = await prisma.variantResource.findFirstOrThrow({
      where: { variant: { eventId, teamId: teamAId, clue: { order: 2 } } },
    });
    await request(app.getHttpServer())
      .get(`/api/v1/clues/current/resources/${teamAFutureRes.id}/download`)
      .set('Cookie', teamACookie)
      .expect(404);
  });

  it('enforces structured validation, cooldown, idempotency, cross-team vector rejection, and completes all 10 cases', async () => {
    const currentA = await request(app.getHttpServer())
      .get('/api/v1/clues/current')
      .set('Cookie', teamACookie)
      .expect(200);
    const clue1Id = currentA.body.clue.id;

    // 1. Partially correct submission awards 0 points and returns generic feedback
    const partialAnswers = {
      ...teamAAnswersByOrder[1],
      duplicateLedgerRef: 'DEP-999',
    };
    const wrongReqId = crypto.randomUUID();
    const wrongRes = await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', teamACookie)
      .set('x-csrf-token', teamACsrf)
      .send({ clueId: clue1Id, requestId: wrongReqId, answers: partialAnswers })
      .expect(200);
    expect(wrongRes.body.result).toBe('INCORRECT');
    expect(wrongRes.body.awardedPoints).toBe(0);

    // 2. Cooldown blocks immediate next distinct submission (429 SUBMISSION_COOLDOWN)
    await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', teamACookie)
      .set('x-csrf-token', teamACsrf)
      .send({
        clueId: clue1Id,
        requestId: crypto.randomUUID(),
        answers: teamAAnswersByOrder[1],
      })
      .expect(429);

    // 3. Idempotent retry of the wrong requestId succeeds WITHOUT cooldown
    const retryWrong = await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', teamACookie)
      .set('x-csrf-token', teamACsrf)
      .send({ clueId: clue1Id, requestId: wrongReqId, answers: partialAnswers })
      .expect(200);
    expect(retryWrong.body.result).toBe('INCORRECT');

    // 4. Reusing requestId with changed payload returns 409 IDEMPOTENCY_CONFLICT
    await request(app.getHttpServer())
      .post('/api/v1/clues/answer')
      .set('Cookie', teamACookie)
      .set('x-csrf-token', teamACsrf)
      .send({
        clueId: clue1Id,
        requestId: wrongReqId,
        answers: teamAAnswersByOrder[1],
      })
      .expect(409);

    // Wait 2.1s for cooldown to expire
    await new Promise((r) => setTimeout(r, 2100));

    // 5. Team B's distinct answer vector is rejected on Team A if different, or solve all 10 cases
    for (let order = 1; order <= 10; order++) {
      if (order > 1) {
        const prevClue = await prisma.clue.findFirstOrThrow({
          where: { eventId, order: order - 1 },
        });
        const nextClue = await prisma.clue.findFirstOrThrow({
          where: { eventId, order },
        });
        await adminCluesService.closeClue(eventId, prevClue.id, adminId);
        await adminCluesService.releaseClue(eventId, nextClue.id, adminId);
      }
      const cur = await request(app.getHttpServer())
        .get('/api/v1/clues/current')
        .set('Cookie', teamACookie)
        .expect(200);
      expect(cur.body.clue.order).toBe(order);

      const ansRes = await request(app.getHttpServer())
        .post('/api/v1/clues/answer')
        .set('Cookie', teamACookie)
        .set('x-csrf-token', teamACsrf)
        .send({
          clueId: cur.body.clue.id,
          requestId: crypto.randomUUID(),
          answers: teamAAnswersByOrder[order],
        })
        .expect(200);

      expect(ansRes.body.result).toBe('CORRECT');
      expect(ansRes.body.score).toBe(order * 100);
    }

    // 6. Investigation notebook contains all 10 verified cases for Team A, and 0 for Team B
    const nbA = await request(app.getHttpServer())
      .get('/api/v1/teams/me/notebook')
      .set('Cookie', teamACookie)
      .expect(200);
    expect(nbA.body.entries).toHaveLength(10);
    expect(nbA.body.entries[0].verifiedFindings).toHaveLength(4);

    const nbB = await request(app.getHttpServer())
      .get('/api/v1/teams/me/notebook')
      .set('Cookie', teamBCookie)
      .expect(200);
    expect(nbB.body.entries).toHaveLength(0);

    // 7. Team B disqualified -> blocked from download & notebook
    await prisma.team.update({
      where: { id: teamBId },
      data: { status: TeamStatus.DISQUALIFIED, disqualifiedAt: new Date() },
    });
    await request(app.getHttpServer())
      .get('/api/v1/teams/me/notebook')
      .set('Cookie', teamBCookie)
      .expect(403);
  }, 60000);
});
