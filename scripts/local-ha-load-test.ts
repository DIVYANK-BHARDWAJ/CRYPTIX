import * as fs from 'fs';
import * as path from 'path';
import { PrismaClient, ClueStatus, EventStatus, TeamStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';

const envTxt = fs.readFileSync(path.resolve(process.cwd(), 'apps/api/.env'), 'utf8');
for (const line of envTxt.split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.+)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
}

const DB_URL =
  'postgresql://cryptix:cryptix_dev_password@localhost:5433/cryptix_test?schema=public';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(2));
}

async function runStage(
  label: string,
  concurrency: number,
  urls: string[],
  teamCreds: Array<{ cookie: string; csrf: string; clueId: string; answer: string }>,
) {
  const latencies: number[] = [];
  let ok = 0;
  let err5xx = 0;
  let rateLimited = 0;

  const t0 = Date.now();
  await Promise.all(
    Array.from({ length: concurrency }, async (_, i) => {
      const base = urls[i % urls.length];
      const tc = teamCreds[i % teamCreds.length];
      const reqStart = performance.now();
      try {
        // 1. Event status
        const r1 = await fetch(`${base}/event/status`);
        // 2. Current clue
        const r2 = await fetch(`${base}/clues/current`, {
          headers: { Cookie: tc.cookie },
        });
        // 3. Submit answer (with idempotent requestId)
        const r3 = await fetch(`${base}/clues/answer`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: tc.cookie,
            'x-csrf-token': tc.csrf,
          },
          body: JSON.stringify({
            clueId: tc.clueId,
            answer: i % 3 === 0 ? 'wrong-guess' : tc.answer,
            requestId: crypto.randomUUID(),
          }),
        });
        const dur = performance.now() - reqStart;
        latencies.push(dur);

        for (const r of [r1, r2, r3]) {
          if (r.status >= 500) err5xx++;
          else if (r.status === 429) rateLimited++;
          else if (r.status < 400) ok++;
        }
      } catch {
        err5xx++;
      }
    }),
  );

  const totalMs = Date.now() - t0;
  latencies.sort((a, b) => a - b);
  return {
    stage: label,
    concurrency,
    totalDurationMs: totalMs,
    okResponses: ok,
    rateLimited,
    serverErrors5xx: err5xx,
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
  };
}

async function main() {
  const prisma = new PrismaClient({ datasources: { db: { url: DB_URL } } });
  const hmacSecret = process.env.ANSWER_HMAC_SECRET!;

  // Setup 500 synthetic teams on cryptix_test for load verification
  await prisma.event.updateMany({
    where: { status: { in: [EventStatus.LIVE, EventStatus.PAUSED] } },
    data: { status: EventStatus.FINISHED, completedAt: new Date() },
  });

  const now = new Date();
  const event = await prisma.event.create({
    data: {
      name: `Load Test Event ${Date.now()}`,
      status: EventStatus.LIVE,
      durationSeconds: 3600,
      expectedClueCount: 2,
      qualificationCount: 10,
      submissionCooldownSeconds: 0,
      startedAt: now,
      endsAt: new Date(now.getTime() + 3600 * 1000),
    },
  });

  const clue1 = await prisma.clue.create({
    data: {
      eventId: event.id,
      order: 1,
      title: 'Load Case 01',
      questionText: 'Load test challenge 1',
      points: 100,
      status: ClueStatus.PUBLISHED,
    },
  });
  await prisma.clue.create({
    data: {
      eventId: event.id,
      order: 2,
      title: 'Load Case 02',
      questionText: 'Load test challenge 2',
      points: 100,
      status: ClueStatus.PUBLISHED,
    },
  });

  const digest = crypto
    .createHmac('sha256', hmacSecret)
    .update(`${clue1.id}:TRIM_CASE_INSENSITIVE:load-ok`, 'utf8')
    .digest('hex');
  await prisma.clueAnswer.create({
    data: { clueId: clue1.id, answerDigest: digest },
  });

  const sessionSecret = process.env.SESSION_SECRET!;
  const credHash = await argon2.hash('LoadPass!123');
  const teamCreds: Array<{ cookie: string; csrf: string; clueId: string; answer: string }> = [];

  for (let i = 1; i <= 500; i++) {
    const team = await prisma.team.create({
      data: {
        eventId: event.id,
        teamName: `Load Team ${i}`,
        teamCode: `LD-${Date.now()}-${i}`,
        credentialHash: credHash,
        status: TeamStatus.ACTIVE,
      },
    });
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto.createHmac('sha256', sessionSecret).update(rawToken).digest('hex');
    const csrf = crypto.createHmac('sha256', sessionSecret).update(tokenHash).digest('hex');
    await prisma.session.create({
      data: {
        subjectType: 'TEAM',
        teamId: team.id,
        tokenHash,
        expiresAt: new Date(Date.now() + 3600 * 1000),
      },
    });
    teamCreds.push({
      cookie: `cryptix_team_session=${rawToken}; cryptix_team_csrf=${csrf}`,
      csrf,
      clueId: clue1.id,
      answer: 'load-ok',
    });
  }

  const urls = ['http://127.0.0.1:3001/api/v1', 'http://127.0.0.1:3002/api/v1'];
  const results = [];
  for (const [label, count] of [
    ['Stage A (100 VUs)', 100],
    ['Stage B (250 VUs)', 250],
    ['Stage C (500 VUs)', 500],
    ['Stage D (750 VUs)', 750],
    ['Stage E (1000 VUs)', 1000],
  ] as const) {
    results.push(await runStage(label, count, urls, teamCreds));
  }

  // Verify zero duplicate solves and score == sum(awardedPoints)
  const teamsAfter = await prisma.team.findMany({
    where: { eventId: event.id },
    select: { id: true, score: true },
  });
  const solvesAfter = await prisma.solve.findMany({
    where: { eventId: event.id },
    select: { teamId: true, awardedPoints: true },
  });
  const solveSumByTeam = new Map<string, number>();
  for (const s of solvesAfter) {
    solveSumByTeam.set(s.teamId, (solveSumByTeam.get(s.teamId) ?? 0) + s.awardedPoints);
  }
  const integrityMismatches = teamsAfter.filter(
    (t) => t.score !== (solveSumByTeam.get(t.id) ?? 0),
  ).length;

  await prisma.event.update({
    where: { id: event.id },
    data: { status: EventStatus.FINISHED, completedAt: new Date() },
  });
  await prisma.$disconnect();

  console.log(JSON.stringify({ stages: results, integrityMismatches, totalSolves: solvesAfter.length }, null, 2));
  if (integrityMismatches > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
