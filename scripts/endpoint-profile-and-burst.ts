import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import { PrismaClient, ClueStatus, EventStatus, TeamStatus } from '@prisma/client';

const envTxt = fs.readFileSync(path.resolve(process.cwd(), 'apps/api/.env'), 'utf8');
for (const line of envTxt.split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.+)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
}

const DB_URL =
  'postgresql://cryptix:cryptix_dev_password@localhost:5433/cryptix_test?schema=public';
const SHARED_NAT_IP = '203.0.113.77';

interface EndpointStat {
  endpoint: string;
  count: number;
  ok: number;
  rateLimited: number;
  err5xx: number;
  other4xx: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
}

function pct(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(2));
}

function summarize(endpoint: string, latencies: number[], ok: number, rateLimited: number, err5xx: number, other4xx: number): EndpointStat {
  const s = [...latencies].sort((a, b) => a - b);
  return {
    endpoint,
    count: latencies.length,
    ok,
    rateLimited,
    err5xx,
    other4xx,
    p50Ms: pct(s, 50),
    p95Ms: pct(s, 95),
    p99Ms: pct(s, 99),
    maxMs: s.length ? Number(s[s.length - 1].toFixed(2)) : 0,
  };
}

function extractCookies(res: Response): { sessionCookie: string; csrf: string } {
  const setCookies = res.headers.getSetCookie?.() ?? [];
  const pairs: string[] = [];
  let csrf = '';
  for (const c of setCookies) {
    const kv = c.split(';')[0];
    pairs.push(kv);
    if (kv.startsWith('cryptix_team_csrf=') || kv.startsWith('cryptix_admin_csrf=')) {
      csrf = decodeURIComponent(kv.split('=')[1]);
    }
  }
  return { sessionCookie: pairs.join('; '), csrf };
}

async function timedFetch(url: string, init?: RequestInit) {
  const t0 = performance.now();
  const res = await fetch(url, init);
  const ms = performance.now() - t0;
  return { res, ms };
}

async function main() {
  const prisma = new PrismaClient({ datasources: { db: { url: DB_URL } } });
  const hmacSecret = process.env.ANSWER_HMAC_SECRET!;
  const urls = ['http://127.0.0.1:3001/api/v1', 'http://127.0.0.1:3002/api/v1'];

  await prisma.event.updateMany({
    where: { status: { in: [EventStatus.LIVE, EventStatus.PAUSED] } },
    data: { status: EventStatus.FINISHED, completedAt: new Date() },
  });

  const now = new Date();
  const event = await prisma.event.create({
    data: {
      name: `Profile & Burst Event ${Date.now()}`,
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
      title: 'Profile Case 01',
      questionText: 'Profile challenge 1',
      points: 100,
      status: ClueStatus.PUBLISHED,
    },
  });
  const clue2 = await prisma.clue.create({
    data: {
      eventId: event.id,
      order: 2,
      title: 'Profile Case 02',
      questionText: 'Profile challenge 2',
      points: 100,
      status: ClueStatus.PUBLISHED,
    },
  });

  const res1 = await prisma.resource.create({
    data: {
      clueId: clue1.id,
      displayName: 'Case01_Report.pdf',
      originalFileName: 'Case01_Report.pdf',
      storageKey: `profile/${event.id}/case01.pdf`,
      mimeType: 'application/pdf',
      fileSizeBytes: 3100,
      sha256Checksum: 'a'.repeat(64),
    },
  });

  const answer1 = 'profile-ans-1';
  const digest1 = crypto.createHmac('sha256', hmacSecret).update(answer1).digest('hex');
  await prisma.clueAnswer.create({ data: { clueId: clue1.id, answerDigest: digest1 } });

  const answer2 = 'profile-ans-2';
  const digest2 = crypto.createHmac('sha256', hmacSecret).update(answer2).digest('hex');
  await prisma.clueAnswer.create({ data: { clueId: clue2.id, answerDigest: digest2 } });

  const adminUser = `prof_admin_${Date.now()}`;
  const adminPass = 'AdminProf!2026';
  const adminHash = await argon2.hash(adminPass, { type: argon2.argon2id });
  await prisma.adminUser.create({
    data: { username: adminUser, passwordHash: adminHash, isActive: true },
  });

  const credSecret = 'ProfTeamCred!2026';
  const credHash = await argon2.hash(credSecret, { type: argon2.argon2id });
  const totalTeams = 500;
  await prisma.team.createMany({
    data: Array.from({ length: totalTeams }, (_, i) => ({
      eventId: event.id,
      teamName: `Profile Team ${i + 1}`,
      teamCode: `PROF-${String(i + 1).padStart(4, '0')}`,
      credentialHash: credHash,
      currentClueOrder: 1,
      status: TeamStatus.ACTIVE,
      startedAt: now,
    })),
  });

  const dbTeams = await prisma.team.findMany({
    where: { eventId: event.id },
    orderBy: { teamCode: 'asc' },
    select: { id: true, teamCode: true },
  });

  // 1. Login all 500 teams behind a SINGLE simulated college NAT IP (batches of 25 to avoid saturating local Argon2 queue)
  const loginLat: number[] = [];
  let loginOk = 0, login429 = 0, login5xx = 0, loginOther = 0;
  const authTeams: Array<{ id: string; teamCode: string; cookie: string; csrf: string }> = [];

  for (let b = 0; b < dbTeams.length; b += 25) {
    const batch = dbTeams.slice(b, b + 25);
    await Promise.all(
      batch.map(async (t, idx) => {
        const base = urls[(b + idx) % urls.length];
        const { res, ms } = await timedFetch(`${base}/auth/team/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': SHARED_NAT_IP,
          },
          body: JSON.stringify({ teamCode: t.teamCode, credential: credSecret, eventId: event.id }),
        });
        loginLat.push(ms);
        if (res.status >= 500) login5xx++;
        else if (res.status === 429) login429++;
        else if (res.status < 400) {
          loginOk++;
          const { sessionCookie, csrf } = extractCookies(res);
          authTeams.push({ id: t.id, teamCode: t.teamCode, cookie: sessionCookie, csrf });
        } else loginOther++;
      }),
    );
  }

  // 2. Deliberate brute-force abuse test on ONE teamCode from SHARED_NAT_IP
  let abuseBlocked = 0;
  for (let i = 0; i < 20; i++) {
    const { res } = await timedFetch(`${urls[0]}/auth/team/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': SHARED_NAT_IP },
      body: JSON.stringify({ teamCode: 'PROF-0001', credential: 'wrong-pass', eventId: event.id }),
    });
    if (res.status === 429) abuseBlocked++;
  }

  // Admin login
  const adminLoginRes = await fetch(`${urls[0]}/auth/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminUser, password: adminPass }),
  });
  const adminAuth = extractCookies(adminLoginRes);

  const profileEndpoint = async (
    name: string,
    requests: Array<() => Promise<{ res: Response; ms: number }>>,
  ) => {
    const lats: number[] = [];
    let ok = 0, rl = 0, e5 = 0, o4 = 0;
    for (let i = 0; i < requests.length; i += 100) {
      const chunk = requests.slice(i, i + 100);
      await Promise.all(
        chunk.map(async (fn) => {
          const { res, ms } = await fn();
          lats.push(ms);
          if (res.status >= 500) e5++;
          else if (res.status === 429) rl++;
          else if (res.status < 400) ok++;
          else o4++;
        }),
      );
    }
    return summarize(name, lats, ok, rl, e5, o4);
  };

  const endpointStats: EndpointStat[] = [];
  endpointStats.push(summarize('POST /auth/team/login (500 teams, 1 NAT IP)', loginLat, loginOk, login429, login5xx, loginOther));

  // Session validation (/auth/team/me)
  endpointStats.push(
    await profileEndpoint(
      'GET /auth/team/me (500 teams, 1 NAT IP)',
      authTeams.map((t, i) => () =>
        timedFetch(`${urls[i % urls.length]}/auth/team/me`, {
          headers: { Cookie: t.cookie, 'X-Forwarded-For': SHARED_NAT_IP },
        }),
      ),
    ),
  );

  // Event status (/event/status) - unauthenticated NAT burst
  endpointStats.push(
    await profileEndpoint(
      'GET /event/status (500 reqs, 1 NAT IP)',
      authTeams.map((_, i) => () =>
        timedFetch(`${urls[i % urls.length]}/event/status`, {
          headers: { 'X-Forwarded-For': SHARED_NAT_IP },
        }),
      ),
    ),
  );

  // Current challenge (/clues/current)
  endpointStats.push(
    await profileEndpoint(
      'GET /clues/current (500 teams, 1 NAT IP)',
      authTeams.map((t, i) => () =>
        timedFetch(`${urls[i % urls.length]}/clues/current`, {
          headers: { Cookie: t.cookie, 'X-Forwarded-For': SHARED_NAT_IP },
        }),
      ),
    ),
  );

  // Signed download authorization (endpoint is /clues/resources/:id/download)
  endpointStats.push(
    await profileEndpoint(
      'GET /clues/resources/:id/download (500 teams, 1 NAT IP)',
      authTeams.map((t, i) => () =>
        timedFetch(`${urls[i % urls.length]}/clues/resources/${res1.id}/download`, {
          headers: { Cookie: t.cookie, 'X-Forwarded-For': SHARED_NAT_IP },
        }),
      ),
    ),
  );

  // Incorrect answer submission
  endpointStats.push(
    await profileEndpoint(
      'POST /clues/answer [incorrect] (500 teams)',
      authTeams.map((t, i) => () =>
        timedFetch(`${urls[i % urls.length]}/clues/answer`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: t.cookie,
            'x-csrf-token': t.csrf,
            'X-Forwarded-For': SHARED_NAT_IP,
          },
          body: JSON.stringify({
            clueId: clue1.id,
            answer: 'wrong-answer',
            requestId: crypto.randomUUID(),
          }),
        }),
      ),
    ),
  );

  // Correct answer submission + idempotent retry
  const retryIds = authTeams.map(() => crypto.randomUUID());
  endpointStats.push(
    await profileEndpoint(
      'POST /clues/answer [correct] (500 teams)',
      authTeams.map((t, i) => () =>
        timedFetch(`${urls[i % urls.length]}/clues/answer`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: t.cookie,
            'x-csrf-token': t.csrf,
            'X-Forwarded-For': SHARED_NAT_IP,
          },
          body: JSON.stringify({
            clueId: clue1.id,
            answer: answer1,
            requestId: retryIds[i],
          }),
        }),
      ),
    ),
  );

  endpointStats.push(
    await profileEndpoint(
      'POST /clues/answer [idempotent retry] (500 teams)',
      authTeams.map((t, i) => () =>
        timedFetch(`${urls[i % urls.length]}/clues/answer`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: t.cookie,
            'x-csrf-token': t.csrf,
            'X-Forwarded-For': SHARED_NAT_IP,
          },
          body: JSON.stringify({
            clueId: clue1.id,
            answer: answer1,
            requestId: retryIds[i],
          }),
        }),
      ),
    ),
  );

  // Notebook
  endpointStats.push(
    await profileEndpoint(
      'GET /teams/me/notebook (500 teams)',
      authTeams.map((t, i) => () =>
        timedFetch(`${urls[i % urls.length]}/teams/me/notebook`, {
          headers: { Cookie: t.cookie, 'X-Forwarded-For': SHARED_NAT_IP },
        }),
      ),
    ),
  );

  // Admin endpoints (20 requests each)
  endpointStats.push(
    await profileEndpoint(
      'GET /admin/events/:id/leaderboard (20 reqs)',
      Array.from({ length: 20 }, (_, i) => () =>
        timedFetch(`${urls[i % urls.length]}/admin/events/${event.id}/leaderboard?page=1&pageSize=50`, {
          headers: { Cookie: adminAuth.sessionCookie },
        }),
      ),
    ),
  );

  endpointStats.push(
    await profileEndpoint(
      'GET /admin/dashboard (5 reqs)',
      Array.from({ length: 5 }, (_, i) => () =>
        timedFetch(`${urls[i % urls.length]}/admin/dashboard?eventId=${event.id}`, {
          headers: { Cookie: adminAuth.sessionCookie },
        }),
      ),
    ),
  );

  const pauseRes = await timedFetch(`${urls[0]}/admin/events/${event.id}/pause`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminAuth.sessionCookie, 'x-csrf-token': adminAuth.csrf },
    body: JSON.stringify({ reason: 'Profiling pause' }),
  });
  const resumeRes = await timedFetch(`${urls[1]}/admin/events/${event.id}/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminAuth.sessionCookie, 'x-csrf-token': adminAuth.csrf },
    body: JSON.stringify({ reason: 'Profiling resume' }),
  });
  endpointStats.push(summarize('POST /admin/events/:id/pause', [pauseRes.ms], pauseRes.res.ok ? 1 : 0, 0, pauseRes.res.status >= 500 ? 1 : 0, 0));
  endpointStats.push(summarize('POST /admin/events/:id/resume', [resumeRes.ms], resumeRes.res.ok ? 1 : 0, 0, resumeRes.res.status >= 500 ? 1 : 0, 0));

  // Repeat burst stages (100, 250, 500, 750, 1000 VUs) with legitimate mixed competition ops behind SHARED_NAT_IP
  const burstStages = [];
  for (const concurrency of [100, 250, 500, 750, 1000]) {
    const lats: number[] = [];
    let ok = 0, rl = 0, e5 = 0;
    const t0 = Date.now();
    await Promise.all(
      Array.from({ length: concurrency }, async (_, i) => {
        const base = urls[i % urls.length];
        const t = authTeams[i % authTeams.length];
        const rStart = performance.now();
        try {
          const [r1, r2, r3] = await Promise.all([
            fetch(`${base}/event/status`, { headers: { 'X-Forwarded-For': SHARED_NAT_IP } }),
            fetch(`${base}/clues/current`, { headers: { Cookie: t.cookie, 'X-Forwarded-For': SHARED_NAT_IP } }),
            fetch(`${base}/teams/me/notebook`, { headers: { Cookie: t.cookie, 'X-Forwarded-For': SHARED_NAT_IP } }),
          ]);
          lats.push(performance.now() - rStart);
          for (const r of [r1, r2, r3]) {
            if (r.status >= 500) e5++;
            else if (r.status === 429) rl++;
            else if (r.status < 400) ok++;
          }
        } catch {
          e5++;
        }
      }),
    );
    lats.sort((a, b) => a - b);
    burstStages.push({
      concurrency,
      totalDurationMs: Date.now() - t0,
      okResponses: ok,
      rateLimited: rl,
      serverErrors5xx: e5,
      p50Ms: pct(lats, 50),
      p95Ms: pct(lats, 95),
      p99Ms: pct(lats, 99),
    });
  }

  // Finalize & export
  const endRes = await timedFetch(`${urls[0]}/admin/events/${event.id}/end`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminAuth.sessionCookie, 'x-csrf-token': adminAuth.csrf },
    body: JSON.stringify({ reason: 'Profile complete' }),
  });
  const finRes = await timedFetch(`${urls[0]}/admin/events/${event.id}/results/finalize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminAuth.sessionCookie, 'x-csrf-token': adminAuth.csrf },
    body: JSON.stringify({}),
  });
  const expRes = await timedFetch(`${urls[0]}/admin/events/${event.id}/results/export?type=leaderboard`, {
    headers: { Cookie: adminAuth.sessionCookie },
  });
  endpointStats.push(summarize('POST /admin/events/:id/results/finalize', [finRes.ms], finRes.res.ok ? 1 : 0, 0, finRes.res.status >= 500 ? 1 : 0, 0));
  endpointStats.push(summarize('GET /admin/events/:id/results/export', [expRes.ms], expRes.res.ok ? 1 : 0, 0, expRes.res.status >= 500 ? 1 : 0, 0));

  // Verify exact score integrity
  const teamsCheck = await prisma.team.findMany({
    where: { eventId: event.id },
    select: { id: true, score: true },
  });
  const solveSums = await prisma.solve.groupBy({
    by: ['teamId'],
    where: { eventId: event.id },
    _sum: { awardedPoints: true },
  });
  const sumMap = new Map(solveSums.map((s) => [s.teamId, s._sum.awardedPoints ?? 0]));
  const mismatches = teamsCheck.filter((t) => t.score !== (sumMap.get(t.id) ?? 0)).length;

  const healthDetailsRes = await fetch(`${urls[0]}/health/details`, {
    headers: { Cookie: adminAuth.sessionCookie },
  });
  const healthDetails = await healthDetailsRes.json();

  console.log(JSON.stringify({
    abuseBlockedOnSingleTeamCode: abuseBlocked,
    endStatus: endRes.res.status,
    integrityMismatches: mismatches,
    endpointStats,
    burstStages,
    healthDetails,
  }, null, 2));

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
