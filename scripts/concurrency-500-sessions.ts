import { PrismaClient, ClueStatus, EventStatus, RegistrationStatus, TeamMemberStatus, TeamStatus, AnswerNormalizationMode } from '@prisma/client';
import * as crypto from 'node:crypto';
import * as http from 'node:http';

const DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgresql://cryptix:cryptix_dev_password@localhost:5433/cryptix_test?schema=public';
const API_BASE = process.env.API_BASE || 'http://127.0.0.1:3001/api/v1';
const SESSION_SECRET =
  process.env.SESSION_SECRET || 'dev-session-secret-minimum-32-chars-change-me-please';
const ANSWER_HMAC_SECRET =
  process.env.ANSWER_HMAC_SECRET || 'dev-answer-hmac-secret-minimum-32-chars-change-me';

const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });

function hashToken(raw: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(raw, 'utf8').digest('hex');
}

function deriveCsrf(tokenHash: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(`csrf:${tokenHash}`, 'utf8').digest('base64url');
}

function computeAnswerDigest(clueId: string, answer: string): string {
  const payload = `${clueId}:${AnswerNormalizationMode.TRIM_CASE_INSENSITIVE}:${answer.trim().toLowerCase()}`;
  return crypto.createHmac('sha256', ANSWER_HMAC_SECRET).update(payload, 'utf8').digest('hex');
}

async function runScenario(teamsCount: number, membersPerTeam: number) {
  const totalSessions = teamsCount * membersPerTeam;
  const event = await prisma.event.create({
    data: {
      name: `Concurrency ${teamsCount}x${membersPerTeam} ${Date.now()}`,
      status: EventStatus.LIVE,
      registrationStatus: RegistrationStatus.FROZEN,
      minTeamSize: membersPerTeam,
      maxTeamSize: membersPerTeam,
      expectedClueCount: 2,
      durationSeconds: 3600,
      startedAt: new Date(),
      endsAt: new Date(Date.now() + 3600_000),
    },
  });

  const clue1 = await prisma.clue.create({
    data: {
      eventId: event.id,
      order: 1,
      title: 'Concurrency Case 1',
      questionText: 'Submit load-token-1',
      points: 100,
      status: ClueStatus.PUBLISHED,
    },
  });
  await prisma.clue.create({
    data: {
      eventId: event.id,
      order: 2,
      title: 'Concurrency Case 2',
      questionText: 'Submit load-token-2',
      points: 100,
      status: ClueStatus.PUBLISHED,
    },
  });
  await prisma.clueAnswer.create({
    data: {
      clueId: clue1.id,
      answerDigest: computeAnswerDigest(clue1.id, 'load-token-1'),
    },
  });

  const sessions: Array<{ teamId: string; rawToken: string; csrfToken: string }> = [];
  const expiresAt = new Date(Date.now() + 3600_000);

  for (let t = 0; t < teamsCount; t++) {
    const team = await prisma.team.create({
      data: {
        eventId: event.id,
        teamName: `LoadTeam-${teamsCount}-${t}`,
        teamCode: `LT-${teamsCount}-${t}`,
        participantCount: membersPerTeam,
        credentialHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy$dummy',
        status: TeamStatus.ACTIVE,
      },
    });

    const memberRows = [];
    for (let m = 0; m < membersPerTeam; m++) {
      const member = await prisma.teamMember.create({
        data: {
          eventId: event.id,
          teamId: team.id,
          fullName: `Member ${t}-${m}`,
          email: `load-${teamsCount}-${t}-${m}@cryptix.test`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy$dummy',
          status: TeamMemberStatus.ACTIVE,
          isCreator: m === 0,
        },
      });
      const rawToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = hashToken(rawToken);
      const csrfToken = deriveCsrf(tokenHash);
      memberRows.push({
        subjectType: 'TEAM' as const,
        teamId: team.id,
        teamMemberId: member.id,
        tokenHash,
        expiresAt,
      });
      sessions.push({ teamId: team.id, rawToken, csrfToken });
    }
    await prisma.session.createMany({ data: memberRows });
  }

  const agent = new http.Agent({ keepAlive: true, maxSockets: 150 });
  const latencies: number[] = [];
  let readOk = 0;
  let readErr = 0;
  let subCorrect = 0;
  let subStale = 0;
  let subErr = 0;

  const batchSize = 100;
  const start = Date.now();
  for (let i = 0; i < sessions.length; i += batchSize) {
    const batch = sessions.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (s) => {
        const t0 = performance.now();
        const meRes = await fetch(`${API_BASE}/clues/current`, {
          headers: {
            Cookie: `cryptix_team_session=${s.rawToken}`,
          },
          // @ts-expect-error Node fetch dispatcher/agent compatibility
          agent,
        });
        latencies.push(performance.now() - t0);
        if (meRes.status === 200) readOk++;
        else readErr++;

        const t1 = performance.now();
        const subRes = await fetch(`${API_BASE}/clues/answer`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: `cryptix_team_session=${s.rawToken}; cryptix_team_csrf=${s.csrfToken}`,
            'X-CSRF-Token': s.csrfToken,
          },
          body: JSON.stringify({
            clueId: clue1.id,
            answer: 'load-token-1',
            requestId: crypto.randomUUID(),
          }),
        });
        latencies.push(performance.now() - t1);
        if (subRes.status === 200) subCorrect++;
        else if (subRes.status === 409) subStale++;
        else subErr++;
      }),
    );
  }
  const durationMs = Date.now() - start;

  latencies.sort((a, b) => a - b);
  const p50 = latencies[Math.floor(latencies.length * 0.5)] ?? 0;
  const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;
  const max = latencies[latencies.length - 1] ?? 0;

  const wrongScores = await prisma.team.count({
    where: { eventId: event.id, score: { not: 100 } },
  });

  // Cleanup
  await prisma.session.deleteMany({ where: { team: { eventId: event.id } } });
  await prisma.solve.deleteMany({ where: { eventId: event.id } });
  await prisma.submission.deleteMany({ where: { eventId: event.id } });
  await prisma.teamMember.deleteMany({ where: { eventId: event.id } });
  await prisma.clueAnswer.deleteMany({ where: { clue: { eventId: event.id } } });
  await prisma.clue.deleteMany({ where: { eventId: event.id } });
  await prisma.team.deleteMany({ where: { eventId: event.id } });
  await prisma.event.deleteMany({ where: { id: event.id } });

  console.log(
    JSON.stringify({
      scenario: `${teamsCount}x${membersPerTeam}`,
      totalSessions,
      durationMs,
      readOk,
      readErr,
      subCorrect,
      subStale,
      subErr,
      wrongScores,
      p50Ms: Number(p50.toFixed(1)),
      p95Ms: Number(p95.toFixed(1)),
      maxMs: Number(max.toFixed(1)),
    }),
  );

  if (readErr > 0 || subErr > 0 || wrongScores > 0 || subCorrect !== teamsCount) {
    throw new Error(`Scenario ${teamsCount}x${membersPerTeam} failed integrity checks`);
  }
}

async function main() {
  try {
    await runScenario(125, 4);
    await runScenario(250, 2);
    await runScenario(500, 1);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
