process.env.DATABASE_URL =
  'postgresql://cryptix:cryptix_dev_password@localhost:5433/cryptix_test?schema=public';

import { Body, Controller, Get, INestApplication, Post, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsString, MinLength } from 'class-validator';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { Public } from '../src/common/decorators/auth.decorators';

class TestValidationDto {
  @IsString()
  @MinLength(3)
  code!: string;
}

@Controller('test-probe')
@Public()
class TestProbeController {
  @Post('validate')
  validate(@Body() dto: TestValidationDto) {
    return { ok: true, code: dto.code };
  }

  @Get('boom')
  boom() {
    throw new Error('Synthetic unhandled failure');
  }
}

describe('CRYPTIX API Foundation (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestProbeController],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /api/v1/health/live returns 200 and correlation ID header', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .expect(200);

    expect(res.body.status).toBe('ok');
    expect(res.headers['x-correlation-id']).toBeDefined();
  });

  it('GET /api/v1/health/ready verifies PostgreSQL connectivity', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200);

    expect(res.body.status).toBe('ok');
    expect(res.body.checks.database.status).toBe('up');
  });

  it('enforces DTO validation and rejects non-whitelisted fields', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/test-probe/validate')
      .send({ code: 'a', extraField: 'blocked' })
      .expect(400);

    expect(res.body.errorCode).toBe('VALIDATION_ERROR');
    expect(res.body.correlationId).toBeDefined();
  });

  it('formats unhandled errors via GlobalExceptionFilter', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/test-probe/boom')
      .expect(500);

    expect(res.body.statusCode).toBe(500);
    expect(res.body.correlationId).toBeDefined();
  });

  it('enforces PostgreSQL unique constraints on Event, Team, Clue, and Solve', async () => {
    const event = await prisma.event.create({
      data: {
        name: `Constraint Test Event ${Date.now()}`,
        durationSeconds: 3600,
        expectedClueCount: 10,
      },
    });

    try {
      const team = await prisma.team.create({
        data: {
          eventId: event.id,
          teamName: 'Team One',
          teamCode: 'T-001',
          credentialHash: 'hash-1',
        },
      });

      await expect(
        prisma.team.create({
          data: {
            eventId: event.id,
            teamName: 'Team One Duplicate Code',
            teamCode: 'T-001',
            credentialHash: 'hash-2',
          },
        }),
      ).rejects.toThrow();

      const clue = await prisma.clue.create({
        data: {
          eventId: event.id,
          order: 1,
          title: 'Clue 1',
          questionText: 'Test clue',
        },
      });

      await expect(
        prisma.clue.create({
          data: {
            eventId: event.id,
            order: 1,
            title: 'Duplicate Order Clue',
            questionText: 'Should fail',
          },
        }),
      ).rejects.toThrow();

      const submission = await prisma.submission.create({
        data: {
          eventId: event.id,
          teamId: team.id,
          clueId: clue.id,
          requestId: 'req-1',
          submittedAnswer: 'alpha',
          normalizedAnswer: 'alpha',
          isCorrect: true,
          resultStatus: 'CORRECT',
          submittedAt: new Date(),
          elapsedMilliseconds: 1000,
        },
      });

      await expect(
        prisma.submission.create({
          data: {
            eventId: event.id,
            teamId: team.id,
            clueId: clue.id,
            requestId: 'req-1',
            submittedAnswer: 'alpha',
            normalizedAnswer: 'alpha',
            isCorrect: true,
            resultStatus: 'CORRECT',
            submittedAt: new Date(),
            elapsedMilliseconds: 1000,
          },
        }),
      ).rejects.toThrow();

      await prisma.solve.create({
        data: {
          eventId: event.id,
          teamId: team.id,
          clueId: clue.id,
          submissionId: submission.id,
          awardedPoints: 100,
          firstCorrectAt: new Date(),
          elapsedMilliseconds: 1000,
        },
      });

      const sub2 = await prisma.submission.create({
        data: {
          eventId: event.id,
          teamId: team.id,
          clueId: clue.id,
          requestId: 'req-2',
          submittedAnswer: 'alpha',
          normalizedAnswer: 'alpha',
          isCorrect: true,
          resultStatus: 'CORRECT',
          submittedAt: new Date(),
          elapsedMilliseconds: 1200,
        },
      });

      await expect(
        prisma.solve.create({
          data: {
            eventId: event.id,
            teamId: team.id,
            clueId: clue.id,
            submissionId: sub2.id,
            awardedPoints: 100,
            firstCorrectAt: new Date(),
            elapsedMilliseconds: 1200,
          },
        }),
      ).rejects.toThrow();

      // Foreign-key Restrict: cannot delete an Event while Teams/Clues/Solves exist
      await expect(
        prisma.event.delete({ where: { id: event.id } }),
      ).rejects.toThrow();
    } finally {
      await prisma.solve.deleteMany({ where: { eventId: event.id } });
      await prisma.submission.deleteMany({ where: { eventId: event.id } });
      await prisma.clue.deleteMany({ where: { eventId: event.id } });
      await prisma.team.deleteMany({ where: { eventId: event.id } });
      await prisma.event.delete({ where: { id: event.id } });
    }
  });

  it('rejects cross-event Submission and invalid Session identity at PostgreSQL level', async () => {
    const eventA = await prisma.event.create({
      data: { name: `Cross Event A ${Date.now()}` },
    });
    const eventB = await prisma.event.create({
      data: { name: `Cross Event B ${Date.now()}` },
    });

    try {
      const teamA = await prisma.team.create({
        data: {
          eventId: eventA.id,
          teamName: 'Team A',
          teamCode: 'CROSS-A',
          credentialHash: 'hash-a',
        },
      });
      const clueB = await prisma.clue.create({
        data: {
          eventId: eventB.id,
          order: 1,
          title: 'Clue B',
          questionText: 'Belongs to Event B',
        },
      });

      // Composite FK must block linking Team from Event A with Clue from Event B
      await expect(
        prisma.submission.create({
          data: {
            eventId: eventA.id,
            teamId: teamA.id,
            clueId: clueB.id,
            requestId: 'cross-event-req',
            submittedAnswer: 'x',
            normalizedAnswer: 'x',
            isCorrect: false,
            resultStatus: 'INCORRECT',
            submittedAt: new Date(),
            elapsedMilliseconds: 500,
          },
        }),
      ).rejects.toThrow();

      // CHECK constraint must block Session with subjectType=TEAM and missing teamId
      await expect(
        prisma.session.create({
          data: {
            subjectType: 'TEAM',
            tokenHash: 'a'.repeat(64),
            expiresAt: new Date(Date.now() + 60_000),
          },
        }),
      ).rejects.toThrow();
    } finally {
      await prisma.clue.deleteMany({ where: { eventId: eventB.id } });
      await prisma.team.deleteMany({ where: { eventId: eventA.id } });
      await prisma.event.deleteMany({ where: { id: { in: [eventA.id, eventB.id] } } });
    }
  });
});
