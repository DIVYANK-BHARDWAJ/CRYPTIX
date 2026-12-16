import {
  AnswerNormalizationMode,
  ClueStatus,
  EventStatus,
  PrismaClient,
  RegistrationStatus,
  TeamMemberStatus,
  TeamStatus,
} from '@prisma/client';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

const API_BASE = 'https://cryptix-api.onrender.com/api/v1';
const FRONTEND_ORIGIN = 'https://cryptix-frontend.onrender.com';

function loadProdEnv(): Record<string, string> {
  const raw = fs.readFileSync(path.resolve(process.cwd(), '.env.render.local'), 'utf8');
  return Object.fromEntries(
    raw
      .split(/\r?\n/)
      .filter((l) => l && !l.startsWith('#') && l.includes('='))
      .map((l) => {
        const i = l.indexOf('=');
        return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
      }),
  );
}

function pct(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return Number(sorted[idx].toFixed(1));
}

async function runStage(
  prisma: PrismaClient,
  env: Record<string, string>,
  usersCount: number,
  membersPerTeam = 2,
) {
  const teamsCount = Math.ceil(usersCount / membersPerTeam);
  const runId = `${usersCount}_${Date.now().toString().slice(-5)}`;
  const sessionSecret = env.SESSION_SECRET;
  const answerSecret = env.ANSWER_HMAC_SECRET;

  const hashToken = (raw: string) =>
    crypto.createHmac('sha256', sessionSecret).update(raw, 'utf8').digest('hex');
  const deriveCsrf = (tokenHash: string) =>
    crypto.createHmac('sha256', sessionSecret).update(`csrf:${tokenHash}`, 'utf8').digest('base64url');
  const computeDigest = (clueId: string, ans: string) =>
    crypto
      .createHmac('sha256', answerSecret)
      .update(`${clueId}:${AnswerNormalizationMode.TRIM_CASE_INSENSITIVE}:${ans.trim().toLowerCase()}`, 'utf8')
      .digest('hex');

  const event = await prisma.event.create({
    data: {
      name: `Cloud Load ${runId}`,
      status: EventStatus.LIVE,
      registrationStatus: RegistrationStatus.FROZEN,
      minTeamSize: 1,
      maxTeamSize: 4,
      expectedClueCount: 2,
      durationSeconds: 3600,
      startedAt: new Date(),
      endsAt: new Date(Date.now() + 3600_000),
      submissionCooldownSeconds: 0,
    },
  });

  const clue1 = await prisma.clue.create({
    data: {
      eventId: event.id,
      order: 1,
      title: 'Load Case 01',
      questionText: 'Submit cloud-load-1',
      points: 100,
      status: ClueStatus.PUBLISHED,
    },
  });
  await prisma.clue.create({
    data: {
      eventId: event.id,
      order: 2,
      title: 'Load Case 02',
      questionText: 'Submit cloud-load-2',
      points: 100,
      status: ClueStatus.PUBLISHED,
    },
  });
  await prisma.clueAnswer.create({
    data: { clueId: clue1.id, answerDigest: computeDigest(clue1.id, 'cloud-load-1') },
  });

  const sessions: Array<{ teamId: string; rawToken: string; csrfToken: string }> = [];
  const expiresAt = new Date(Date.now() + 3600_000);

  for (let t = 0; t < teamsCount; t++) {
    const team = await prisma.team.create({
      data: {
        eventId: event.id,
        teamName: `CL-${runId}-${t}`,
        teamCode: `CL-${runId}-${t}`,
        participantCount: membersPerTeam,
        credentialHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy$dummy',
        status: TeamStatus.ACTIVE,
      },
    });
    const sessRows = [];
    for (let m = 0; m < membersPerTeam && sessions.length < usersCount; m++) {
      const member = await prisma.teamMember.create({
        data: {
          eventId: event.id,
          teamId: team.id,
          fullName: `Load User ${t}-${m}`,
          email: `cl-${runId}-${t}-${m}@load.test`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy$dummy',
          status: TeamMemberStatus.ACTIVE,
          isCreator: m === 0,
        },
      });
      const rawToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = hashToken(rawToken);
      const csrfToken = deriveCsrf(tokenHash);
      sessRows.push({
        subjectType: 'TEAM' as const,
        teamId: team.id,
        teamMemberId: member.id,
        tokenHash,
        expiresAt,
      });
      sessions.push({ teamId: team.id, rawToken, csrfToken });
    }
    await prisma.session.createMany({ data: sessRows });
  }

  const readLat: number[] = [];
  const subLat: number[] = [];
  let readOk = 0;
  let read429 = 0;
  let readErr = 0;
  let subCorrect = 0;
  let subStale = 0;
  let sub429 = 0;
  let subErr = 0;

  const tStart = Date.now();
  // Realistic mixed wave: event status + current clue + progress + roster + notebook + answer submission
  await Promise.all(
    sessions.map(async (s, idx) => {
      // Slight jitter 0-1500ms to avoid artificial single-millisecond socket stampede
      await new Promise((r) => setTimeout(r, (idx % 15) * 100));
      const cookie = `cryptix_team_session=${s.rawToken}; cryptix_team_csrf=${s.csrfToken}`;

      for (const ep of ['/event/status', '/clues/current', '/teams/me/progress', '/teams/me/roster']) {
        const t0 = performance.now();
        try {
          const r = await fetch(`${API_BASE}${ep}`, {
            headers: { Origin: FRONTEND_ORIGIN, Cookie: cookie },
            signal: AbortSignal.timeout(15000),
          });
          readLat.push(performance.now() - t0);
          if (r.status === 200) readOk++;
          else if (r.status === 429) read429++;
          else {
            readErr++;
            if (readErr <= 3) console.error('READ_ERR', ep, r.status, await r.text());
          }
        } catch (e) {
          readLat.push(performance.now() - t0);
          readErr++;
          if (readErr <= 3) console.error('READ_EX', ep, e instanceof Error ? e.message : e);
        }
      }

      const t1 = performance.now();
      try {
        const sr = await fetch(`${API_BASE}/clues/answer`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: FRONTEND_ORIGIN,
            Cookie: cookie,
            'X-CSRF-Token': s.csrfToken,
          },
          body: JSON.stringify({
            clueId: clue1.id,
            answer: 'cloud-load-1',
            requestId: crypto.randomUUID(),
          }),
          signal: AbortSignal.timeout(15000),
        });
        subLat.push(performance.now() - t1);
        if (sr.status === 200) subCorrect++;
        else if (sr.status === 409) subStale++;
        else if (sr.status === 429) sub429++;
        else subErr++;
      } catch {
        subLat.push(performance.now() - t1);
        subErr++;
      }
    }),
  );
  const durationMs = Date.now() - tStart;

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

  readLat.sort((a, b) => a - b);
  subLat.sort((a, b) => a - b);

  const summary = {
    users: usersCount,
    teams: teamsCount,
    durationMs,
    readRequests: readLat.length,
    readOk,
    read429,
    readErr,
    readP50Ms: pct(readLat, 0.5),
    readP95Ms: pct(readLat, 0.95),
    readMaxMs: pct(readLat, 1),
    subRequests: subLat.length,
    subCorrect,
    subStale,
    sub429,
    subErr,
    subP50Ms: pct(subLat, 0.5),
    subP95Ms: pct(subLat, 0.95),
    subMaxMs: pct(subLat, 1),
    wrongScores,
  };
  console.log(JSON.stringify(summary));
  return summary;
}

async function main() {
  const env = loadProdEnv();
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    for (const n of [10, 25, 50, 100]) {
      const res = await runStage(prisma, env, n, 2);
      if (res.readErr > 2 || res.subErr > 2 || res.wrongScores > 0) {
        console.error(`Stopping progressive load test at ${n} users due to errors`);
        break;
      }
      await new Promise((r) => setTimeout(r, 3000));
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
