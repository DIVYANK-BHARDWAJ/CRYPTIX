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
  return Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))].toFixed(1));
}

async function main() {
  const minsArg = process.argv.find((a) => a.startsWith('--minutes='));
  const durationMinutes = minsArg ? Number(minsArg.split('=')[1]) : 3;
  const usersCount = 50;
  const membersPerTeam = 2;
  const teamsCount = usersCount / membersPerTeam;

  const env = loadProdEnv();
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  const runId = `end_${Date.now().toString().slice(-5)}`;

  const hashToken = (raw: string) =>
    crypto.createHmac('sha256', env.SESSION_SECRET).update(raw, 'utf8').digest('hex');
  const deriveCsrf = (tokenHash: string) =>
    crypto.createHmac('sha256', env.SESSION_SECRET).update(`csrf:${tokenHash}`, 'utf8').digest('base64url');
  const computeDigest = (clueId: string, ans: string) =>
    crypto
      .createHmac('sha256', env.ANSWER_HMAC_SECRET)
      .update(`${clueId}:${AnswerNormalizationMode.TRIM_CASE_INSENSITIVE}:${ans.trim().toLowerCase()}`, 'utf8')
      .digest('hex');

  const event = await prisma.event.create({
    data: {
      name: `Cloud Endurance ${runId}`,
      status: EventStatus.LIVE,
      registrationStatus: RegistrationStatus.FROZEN,
      minTeamSize: 1,
      maxTeamSize: 4,
      expectedClueCount: 2,
      durationSeconds: 7200,
      startedAt: new Date(),
      endsAt: new Date(Date.now() + 7200_000),
      submissionCooldownSeconds: 0,
    },
  });

  const clue1 = await prisma.clue.create({
    data: {
      eventId: event.id,
      order: 1,
      title: 'Endurance Case 01',
      questionText: 'Endurance check',
      points: 100,
      status: ClueStatus.PUBLISHED,
    },
  });
  await prisma.clue.create({
    data: {
      eventId: event.id,
      order: 2,
      title: 'Endurance Case 02',
      questionText: 'Endurance check 2',
      points: 100,
      status: ClueStatus.PUBLISHED,
    },
  });
  await prisma.clueAnswer.create({
    data: { clueId: clue1.id, answerDigest: computeDigest(clue1.id, 'endurance-1') },
  });

  const sessions: Array<{ rawToken: string; csrfToken: string }> = [];
  const expiresAt = new Date(Date.now() + 7200_000);

  for (let t = 0; t < teamsCount; t++) {
    const team = await prisma.team.create({
      data: {
        eventId: event.id,
        teamName: `EN-${runId}-${t}`,
        teamCode: `EN-${runId}-${t}`,
        participantCount: membersPerTeam,
        credentialHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy$dummy',
        status: TeamStatus.ACTIVE,
      },
    });
    const rows = [];
    for (let m = 0; m < membersPerTeam; m++) {
      const member = await prisma.teamMember.create({
        data: {
          eventId: event.id,
          teamId: team.id,
          fullName: `Endurance ${t}-${m}`,
          email: `en-${runId}-${t}-${m}@load.test`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy$dummy',
          status: TeamMemberStatus.ACTIVE,
          isCreator: m === 0,
        },
      });
      const rawToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = hashToken(rawToken);
      const csrfToken = deriveCsrf(tokenHash);
      rows.push({
        subjectType: 'TEAM' as const,
        teamId: team.id,
        teamMemberId: member.id,
        tokenHash,
        expiresAt,
      });
      sessions.push({ rawToken, csrfToken });
    }
    await prisma.session.createMany({ data: rows });
  }

  const latencies: number[] = [];
  let totalOk = 0;
  let total429 = 0;
  let totalErr = 0;
  const endAt = Date.now() + durationMinutes * 60_000;
  let waves = 0;

  try {
    while (Date.now() < endAt) {
      waves++;
      await Promise.all(
        sessions.map(async (s, idx) => {
          await new Promise((r) => setTimeout(r, (idx % 25) * 200));
          const cookie = `cryptix_team_session=${s.rawToken}; cryptix_team_csrf=${s.csrfToken}`;
          for (const ep of ['/event/status', '/clues/current', '/teams/me/progress']) {
            const t0 = performance.now();
            try {
              const res = await fetch(`${API_BASE}${ep}`, {
                headers: { Origin: FRONTEND_ORIGIN, Cookie: cookie },
                signal: AbortSignal.timeout(15000),
              });
              latencies.push(performance.now() - t0);
              if (res.status === 200) totalOk++;
              else if (res.status === 429) total429++;
              else totalErr++;
            } catch {
              latencies.push(performance.now() - t0);
              totalErr++;
            }
          }
        }),
      );
      await new Promise((r) => setTimeout(r, 3000));
    }
  } finally {
    await prisma.session.deleteMany({ where: { team: { eventId: event.id } } });
    await prisma.teamMember.deleteMany({ where: { eventId: event.id } });
    await prisma.clueAnswer.deleteMany({ where: { clue: { eventId: event.id } } });
    await prisma.clue.deleteMany({ where: { eventId: event.id } });
    await prisma.team.deleteMany({ where: { eventId: event.id } });
    await prisma.event.deleteMany({ where: { id: event.id } });
    await prisma.$disconnect();
  }

  latencies.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      durationMinutes,
      users: usersCount,
      teams: teamsCount,
      waves,
      totalRequests: latencies.length,
      totalOk,
      total429,
      totalErr,
      p50Ms: pct(latencies, 0.5),
      p95Ms: pct(latencies, 0.95),
      maxMs: pct(latencies, 1),
    }),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
