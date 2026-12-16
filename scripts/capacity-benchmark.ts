import {
  AnswerNormalizationMode,
  ClueStatus,
  EventStatus,
  PrismaClient,
  RegistrationStatus,
  TeamMemberStatus,
  TeamStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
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
        return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')];
      }),
  );
}

function stats(arr: number[]) {
  if (arr.length === 0) {
    return { count: 0, p50: 0, p90: 0, p95: 0, p99: 0, max: 0 };
  }
  const s = [...arr].sort((a, b) => a - b);
  const pick = (p: number) => Number(s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1));
  return {
    count: s.length,
    p50: pick(0.5),
    p90: pick(0.9),
    p95: pick(0.95),
    p99: pick(0.99),
    max: pick(1),
  };
}

function extractCookies(res: Response): Record<string, string> {
  const cookies: Record<string, string> = {};
  const setCookie = res.headers.getSetCookie?.() ?? [];
  for (const header of setCookie) {
    const [pair] = header.split(';');
    const eq = pair.indexOf('=');
    if (eq !== -1) cookies[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
  }
  return cookies;
}

function cookieHeader(map: Record<string, string>): string {
  return Object.entries(map).map(([k, v]) => `${k}=${v}`).join('; ');
}

function classifyTier(readP95: number, subP95: number, errPct: number, integrityErrors: number): string {
  if (integrityErrors > 0) return 'FAIL_INTEGRITY';
  if (errPct >= 1.0 || readP95 > 10000 || subP95 > 10000) return 'FAIL_SATURATED';
  if (readP95 < 300 && subP95 < 500 && errPct < 0.1) return 'TIER_A';
  if (readP95 < 1500 && subP95 < 2000 && errPct < 0.1) return 'TIER_B';
  return 'TIER_C';
}

async function cleanupEvent(prisma: PrismaClient, eventId: string) {
  await prisma.teamResult.deleteMany({ where: { eventId } });
  await prisma.eventResult.deleteMany({ where: { eventId } });
  await prisma.solve.deleteMany({ where: { eventId } });
  await prisma.submission.deleteMany({ where: { eventId } });
  await prisma.session.deleteMany({ where: { team: { eventId } } });
  await prisma.challengeVariant.deleteMany({ where: { eventId } });
  await prisma.contentGenerationJob.deleteMany({ where: { eventId } });
  await prisma.teamMember.deleteMany({ where: { eventId } });
  await prisma.team.deleteMany({ where: { eventId } });
  await prisma.eventPause.deleteMany({ where: { eventId } });
  await prisma.clueAnswer.deleteMany({ where: { clue: { eventId } } });
  await prisma.challengeAnswerField.deleteMany({ where: { clue: { eventId } } });
  await prisma.resource.deleteMany({ where: { clue: { eventId } } });
  await prisma.clue.deleteMany({ where: { eventId } });
  await prisma.adminAuditLog.deleteMany({ where: { eventId } });
  await prisma.event.deleteMany({ where: { id: eventId } });
}

interface SynthTeam {
  teamId: string;
  teamCode: string;
  sessions: Array<{ rawToken: string; csrfToken: string }>;
}

async function createSyntheticEvent(
  prisma: PrismaClient,
  env: Record<string, string>,
  label: string,
  usersCount: number,
  teamsCount: number,
  clueCount = 2,
) {
  const runId = `${label}_${Date.now().toString().slice(-5)}`;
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
      name: `Bench ${runId}`,
      status: EventStatus.LIVE,
      registrationStatus: RegistrationStatus.FROZEN,
      minTeamSize: 1,
      maxTeamSize: 4,
      expectedClueCount: clueCount,
      durationSeconds: 3600,
      startedAt: new Date(),
      endsAt: new Date(Date.now() + 3600_000),
      submissionCooldownSeconds: 0,
    },
  });

  const clues: Array<{ id: string; order: number; answer: string }> = [];
  for (let c = 1; c <= clueCount; c++) {
    const ans = `bench-ans-${c}`;
    const clue = await prisma.clue.create({
      data: {
        eventId: event.id,
        order: c,
        title: `Bench Case ${c}`,
        questionText: `Submit ${ans}`,
        points: 100,
        status: ClueStatus.PUBLISHED,
      },
    });
    await prisma.clueAnswer.create({
      data: { clueId: clue.id, answerDigest: computeDigest(clue.id, ans) },
    });
    clues.push({ id: clue.id, order: c, answer: ans });
  }

  const teams: SynthTeam[] = [];
  const expiresAt = new Date(Date.now() + 3600_000);
  const perTeamBase = Math.floor(usersCount / teamsCount);
  let remainder = usersCount % teamsCount;

  const allUsers: Array<{ teamId: string; teamCode: string; rawToken: string; csrfToken: string }> = [];
  for (let t = 0; t < teamsCount; t++) {
    const memberCount = perTeamBase + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
    const team = await prisma.team.create({
      data: {
        eventId: event.id,
        teamName: `BM-${runId}-${t}`,
        teamCode: `BM-${runId}-${t}`,
        participantCount: memberCount,
        credentialHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy$dummy',
        status: TeamStatus.ACTIVE,
      },
    });
    const tSessions: Array<{ rawToken: string; csrfToken: string }> = [];
    const sessRows = [];
    for (let m = 0; m < memberCount; m++) {
      const member = await prisma.teamMember.create({
        data: {
          eventId: event.id,
          teamId: team.id,
          fullName: `Bench User ${t}-${m}`,
          email: `bm-${runId}-${t}-${m}@bench.test`,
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
      tSessions.push({ rawToken, csrfToken });
      allUsers.push({ teamId: team.id, teamCode: team.teamCode, rawToken, csrfToken });
    }
    await prisma.session.createMany({ data: sessRows });
    teams.push({ teamId: team.id, teamCode: team.teamCode, sessions: tSessions });
  }

  return { event, clues, teams, allUsers };
}

async function runSingleMixedStage(
  prisma: PrismaClient,
  env: Record<string, string>,
  usersCount: number,
  teamsCount: number,
  label: string,
) {
  const { event, clues, allUsers } = await createSyntheticEvent(prisma, env, label, usersCount, teamsCount, 2);
  const clue1 = clues[0];

  const readLat: number[] = [];
  const subLat: number[] = [];
  let readOk = 0;
  let read429 = 0;
  let readErr = 0;
  let subCorrect = 0;
  let subWrong = 0;
  let subStale = 0;
  let sub429 = 0;
  let subErr = 0;

  const tStart = Date.now();
  try {
    await Promise.all(
      allUsers.map(async (u, idx) => {
        // Stagger start across 1500ms window
        await new Promise((r) => setTimeout(r, (idx % 15) * 100));
        const cookie = `cryptix_team_session=${u.rawToken}; cryptix_team_csrf=${u.csrfToken}`;

        for (const ep of ['/auth/team/me', '/event/status', '/clues/current', '/teams/me/progress', '/teams/me/notebook']) {
          const t0 = performance.now();
          try {
            const r = await fetch(`${API_BASE}${ep}`, {
              headers: { Origin: FRONTEND_ORIGIN, Cookie: cookie },
              signal: AbortSignal.timeout(15000),
            });
            readLat.push(performance.now() - t0);
            if (r.status === 200) readOk++;
            else if (r.status === 429) read429++;
            else readErr++;
          } catch {
            readLat.push(performance.now() - t0);
            readErr++;
          }
        }

        // Incorrect attempt
        const tw = performance.now();
        try {
          const wr = await fetch(`${API_BASE}/clues/answer`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Origin: FRONTEND_ORIGIN,
              Cookie: cookie,
              'X-CSRF-Token': u.csrfToken,
            },
            body: JSON.stringify({ clueId: clue1.id, answer: 'wrong-guess', requestId: crypto.randomUUID() }),
            signal: AbortSignal.timeout(15000),
          });
          subLat.push(performance.now() - tw);
          if (wr.status === 200) subWrong++;
          else if (wr.status === 409) subStale++;
          else if (wr.status === 429) sub429++;
          else subErr++;
        } catch {
          subLat.push(performance.now() - tw);
          subErr++;
        }

        // Correct attempt + idempotent duplicate retry
        const reqId = crypto.randomUUID();
        const tc = performance.now();
        try {
          const sr = await fetch(`${API_BASE}/clues/answer`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Origin: FRONTEND_ORIGIN,
              Cookie: cookie,
              'X-CSRF-Token': u.csrfToken,
            },
            body: JSON.stringify({ clueId: clue1.id, answer: clue1.answer, requestId: reqId }),
            signal: AbortSignal.timeout(15000),
          });
          subLat.push(performance.now() - tc);
          if (sr.status === 200) subCorrect++;
          else if (sr.status === 409) subStale++;
          else if (sr.status === 429) sub429++;
          else subErr++;
        } catch {
          subLat.push(performance.now() - tc);
          subErr++;
        }
      }),
    );

    const durationMs = Date.now() - tStart;

    // Reconcile PostgreSQL integrity: Team.score must equal (Solve count * 100)
    const dbTeams = await prisma.team.findMany({
      where: { eventId: event.id },
      select: { id: true, score: true, currentClueOrder: true, _count: { select: { solves: true } } },
    });
    let integrityErrors = 0;
    let teamsSolved = 0;
    for (const dt of dbTeams) {
      if (dt._count.solves > 0) teamsSolved++;
      if (dt.score !== dt._count.solves * 100 || dt.currentClueOrder !== dt._count.solves + 1) {
        integrityErrors++;
      }
    }

    const totalReqs = readLat.length + subLat.length;
    const unexpectedErr = readErr + subErr + read429 + sub429;
    const errPct = totalReqs > 0 ? Number(((unexpectedErr / totalReqs) * 100).toFixed(2)) : 0;
    const rStats = stats(readLat);
    const sStats = stats(subLat);
    const classification = classifyTier(rStats.p95, sStats.p95, errPct, integrityErrors);

    return {
      label,
      users: usersCount,
      teams: teamsCount,
      durationMs,
      totalRequests: totalReqs,
      successfulRequests: readOk + subCorrect + subWrong + subStale,
      unexpectedErrors: unexpectedErr,
      read429,
      sub429,
      errPct,
      rps: Number((totalReqs / (durationMs / 1000)).toFixed(2)),
      read: rStats,
      sub: sStats,
      teamsSolved,
      integrityErrors,
      classification,
      pass: classification === 'TIER_A' || classification === 'TIER_B',
    };
  } finally {
    await cleanupEvent(prisma, event.id);
  }
}

async function runLadder(prisma: PrismaClient, env: Record<string, string>) {
  const stages = [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100];
  const results = [];
  for (const n of stages) {
    const res = await runSingleMixedStage(prisma, env, n, n, `ladder_${n}`);
    results.push(res);
    console.log('STAGE_RESULT', JSON.stringify(res));
    if (res.errPct > 1.0 || res.read.p95 > 10000 || res.sub.p95 > 10000 || res.integrityErrors > 0) {
      console.log(`ABORT_LADDER at ${n} users (classification=${res.classification})`);
      break;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return results;
}

async function runBoundary(prisma: PrismaClient, env: Record<string, string>, users: number, repeats: number) {
  const results = [];
  for (let i = 1; i <= repeats; i++) {
    const res = await runSingleMixedStage(prisma, env, users, users, `boundary_${users}_r${i}`);
    results.push(res);
    console.log('BOUNDARY_RESULT', JSON.stringify(res));
    await new Promise((r) => setTimeout(r, 2000));
  }
  return results;
}

async function runCategories(prisma: PrismaClient, env: Record<string, string>) {
  const out: Record<string, unknown> = {};

  // A. Public frontend visitors (50 concurrent)
  {
    const lat: number[] = [];
    let ok = 0;
    let err = 0;
    const t0 = Date.now();
    await Promise.all(
      Array.from({ length: 50 }, async () => {
        const s = performance.now();
        try {
          const r = await fetch(FRONTEND_ORIGIN, { signal: AbortSignal.timeout(15000) });
          lat.push(performance.now() - s);
          if (r.status === 200) ok++;
          else err++;
        } catch {
          lat.push(performance.now() - s);
          err++;
        }
      }),
    );
    out.categoryA_frontend50 = { durationMs: Date.now() - t0, ok, err, latency: stats(lat) };
    console.log('CAT_A', JSON.stringify(out.categoryA_frontend50));
  }

  // C. Simultaneous Registration (5, 10, 20, 30 concurrent)
  out.categoryC_registration = [];
  for (const regN of [5, 10, 20, 30]) {
    const ev = await prisma.event.create({
      data: {
        name: `RegBench ${regN} ${Date.now()}`,
        status: EventStatus.DRAFT,
        registrationStatus: RegistrationStatus.OPEN,
        minTeamSize: 1,
        maxTeamSize: 4,
        maxTotalParticipants: regN,
        expectedClueCount: 10,
      },
    });
    const lat: number[] = [];
    let ok = 0;
    let rejected = 0;
    let err = 0;
    const t0 = Date.now();
    try {
      await Promise.all(
        Array.from({ length: regN + 2 }, async (_, idx) => {
          const s = performance.now();
          try {
            const r = await fetch(`${API_BASE}/registration/create-team`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
              body: JSON.stringify({
                eventId: ev.id,
                teamName: `RegTeam-${regN}-${idx}`,
                fullName: `RegUser ${idx}`,
                email: `reg-${regN}-${idx}-${Date.now()}@bench.test`,
                password: 'BenchPassword!2026',
                confirmPassword: 'BenchPassword!2026',
              }),
              signal: AbortSignal.timeout(25000),
            });
            lat.push(performance.now() - s);
            if (r.status === 201 || r.status === 200) ok++;
            else if (r.status === 409 || r.status === 400 || r.status === 429) rejected++;
            else err++;
          } catch {
            lat.push(performance.now() - s);
            err++;
          }
        }),
      );
      const countInDb = await prisma.teamMember.count({ where: { eventId: ev.id } });
      const rec = {
        attempted: regN + 2,
        cap: regN,
        ok,
        rejectedCap: rejected,
        err,
        countInDb,
        durationMs: Date.now() - t0,
        latency: stats(lat),
      };
      (out.categoryC_registration as unknown[]).push(rec);
      console.log('CAT_C', JSON.stringify(rec));
    } finally {
      await cleanupEvent(prisma, ev.id);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }

  // D. Simultaneous Logins with real Argon2id (5, 10, 20, 30, 50 concurrent)
  out.categoryD_logins = [];
  for (const loginN of [5, 10, 20, 30, 50]) {
    const pw = 'LoginBench!2026';
    const pwHash = await argon2.hash(pw, { type: argon2.argon2id });
    const ev = await prisma.event.create({
      data: {
        name: `LoginBench ${loginN} ${Date.now()}`,
        status: EventStatus.LIVE,
        registrationStatus: RegistrationStatus.FROZEN,
        expectedClueCount: 1,
        startedAt: new Date(),
        endsAt: new Date(Date.now() + 3600_000),
      },
    });
    const creds: Array<{ teamCode: string }> = [];
    for (let i = 0; i < loginN; i++) {
      const teamCode = `LB-${loginN}-${i}-${Date.now().toString().slice(-4)}`;
      await prisma.team.create({
        data: {
          eventId: ev.id,
          teamName: teamCode,
          teamCode,
          credentialHash: pwHash,
          status: TeamStatus.ACTIVE,
        },
      });
      creds.push({ teamCode });
    }

    const lat: number[] = [];
    let ok = 0;
    let err429 = 0;
    let err = 0;
    const t0 = Date.now();
    try {
      await Promise.all(
        creds.map(async (c) => {
          const s = performance.now();
          try {
            const r = await fetch(`${API_BASE}/auth/team/login`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
              body: JSON.stringify({ teamCode: c.teamCode, credential: pw }),
              signal: AbortSignal.timeout(25000),
            });
            lat.push(performance.now() - s);
            if (r.status === 200) ok++;
            else if (r.status === 429) err429++;
            else err++;
          } catch {
            lat.push(performance.now() - s);
            err++;
          }
        }),
      );
      const rec = { concurrency: loginN, ok, err429, err, durationMs: Date.now() - t0, latency: stats(lat) };
      (out.categoryD_logins as unknown[]).push(rec);
      console.log('CAT_D', JSON.stringify(rec));
    } finally {
      await cleanupEvent(prisma, ev.id);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }

  // I. Collaborative team gameplay (50 users across 50, 25, and 13 teams)
  out.categoryI_collaborative = [];
  for (const [u, t] of [
    [50, 50],
    [50, 25],
    [50, 13],
  ]) {
    const rec = await runSingleMixedStage(prisma, env, u, t, `collab_${u}u_${t}t`);
    (out.categoryI_collaborative as unknown[]).push(rec);
    console.log('CAT_I', JSON.stringify(rec));
    await new Promise((r) => setTimeout(r, 2000));
  }

  return out;
}

async function runSustained(prisma: PrismaClient, env: Record<string, string>, usersCount: number, minutes: number) {
  const { event, clues, allUsers } = await createSyntheticEvent(prisma, env, `sustained_${usersCount}u_${minutes}m`, usersCount, usersCount, 2);
  const readLat: number[] = [];
  const subLat: number[] = [];
  let readOk = 0;
  let readErr = 0;
  let subOk = 0;
  let subErr = 0;
  const perMinute: Array<{ minute: number; reads: number; readP95: number; err: number }> = [];

  const endAt = Date.now() + minutes * 60_000;
  let currentMinute = 0;
  let minLat: number[] = [];
  let minErr = 0;

  try {
    const workers = allUsers.map(async (u, idx) => {
      await new Promise((r) => setTimeout(r, (idx % 40) * 100));
      const cookie = `cryptix_team_session=${u.rawToken}; cryptix_team_csrf=${u.csrfToken}`;
      let tick = 0;
      // Match Phase 08 adaptive polling cadence (42aeb57):
      // /clues/current every ~10s, /event/status every ~15s, /teams/me/progress every ~20s, /auth/team/me every ~45s
      while (Date.now() < endAt) {
        const eps = ['/clues/current'];
        if (tick % 2 === 0) eps.push('/teams/me/progress');
        if (tick === 0 || tick % 3 === 0) eps.push('/event/status');
        if (tick % 4 === 0) eps.push('/auth/team/me');

        for (const ep of eps) {
          const t0 = performance.now();
          try {
            const r = await fetch(`${API_BASE}${ep}`, {
              headers: { Origin: FRONTEND_ORIGIN, Cookie: cookie },
              signal: AbortSignal.timeout(15000),
            });
            const ms = performance.now() - t0;
            readLat.push(ms);
            minLat.push(ms);
            if (r.status === 200) readOk++;
            else {
              readErr++;
              minErr++;
            }
          } catch {
            const ms = performance.now() - t0;
            readLat.push(ms);
            minLat.push(ms);
            readErr++;
            minErr++;
          }
        }

        if (tick === 2) {
          const t1 = performance.now();
          try {
            const sr = await fetch(`${API_BASE}/clues/answer`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Origin: FRONTEND_ORIGIN,
                Cookie: cookie,
                'X-CSRF-Token': u.csrfToken,
              },
              body: JSON.stringify({ clueId: clues[0].id, answer: clues[0].answer, requestId: crypto.randomUUID() }),
              signal: AbortSignal.timeout(15000),
            });
            subLat.push(performance.now() - t1);
            if (sr.status === 200) subOk++;
            else subErr++;
          } catch {
            subLat.push(performance.now() - t1);
            subErr++;
          }
        }

        tick++;
        await new Promise((r) => setTimeout(r, 9500 + (idx % 10) * 200));
      }
    });

    const ticker = setInterval(() => {
      currentMinute++;
      const s = stats(minLat);
      const snap = { minute: currentMinute, reads: s.count, readP95: s.p95, err: minErr };
      perMinute.push(snap);
      console.log('SUSTAINED_MIN', JSON.stringify(snap));
      minLat = [];
      minErr = 0;
    }, 60_000);

    await Promise.all(workers);
    clearInterval(ticker);

    const dbTeams = await prisma.team.findMany({
      where: { eventId: event.id },
      select: { score: true, _count: { select: { solves: true } } },
    });
    const integrityErrors = dbTeams.filter((t) => t.score !== t._count.solves * 100).length;

    const summary = {
      users: usersCount,
      minutes,
      readOk,
      readErr,
      subOk,
      subErr,
      integrityErrors,
      read: stats(readLat),
      sub: stats(subLat),
      perMinute,
    };
    console.log('SUSTAINED_SUMMARY', JSON.stringify(summary));
    return summary;
  } finally {
    await cleanupEvent(prisma, event.id);
  }
}

async function main() {
  const env = loadProdEnv();
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  const suiteArg = process.argv.find((a) => a.startsWith('--suite='))?.split('=')[1] ?? 'ladder';
  const usersArg = Number(process.argv.find((a) => a.startsWith('--users='))?.split('=')[1] ?? 25);
  const repeatsArg = Number(process.argv.find((a) => a.startsWith('--repeats='))?.split('=')[1] ?? 3);
  const minsArg = Number(process.argv.find((a) => a.startsWith('--minutes='))?.split('=')[1] ?? 5);

  try {
    // Cleanup any stray Preflight Cap or RegBench events
    const stray = await prisma.event.findMany({
      where: { OR: [{ name: { startsWith: 'Preflight Cap' } }, { name: { startsWith: 'RegBench' } }] },
      select: { id: true },
    });
    for (const s of stray) await cleanupEvent(prisma, s.id);

    if (suiteArg === 'ladder') await runLadder(prisma, env);
    else if (suiteArg === 'boundary') await runBoundary(prisma, env, usersArg, repeatsArg);
    else if (suiteArg === 'categories') await runCategories(prisma, env);
    else if (suiteArg === 'sustained') await runSustained(prisma, env, usersArg, minsArg);
    else if (suiteArg === 'consolidated') {
      // Phase 08.1 5 req/min/device consolidated /clues/state sustained test
      const { event, clues, allUsers } = await createSyntheticEvent(
        prisma,
        env,
        `cons_${usersArg}u_${minsArg}m`,
        usersArg,
        usersArg,
        2,
      );
      const readLat: number[] = [];
      const subLat: number[] = [];
      let readOk = 0;
      let readErr = 0;
      let subOk = 0;
      let subErr = 0;
      const errBreakdown: Record<string, number> = {};
      const errSamples: string[] = [];
      const recordErr = (kind: string, detail: string) => {
        errBreakdown[kind] = (errBreakdown[kind] ?? 0) + 1;
        if (errSamples.length < 10) errSamples.push(`${new Date().toISOString()} ${kind}: ${detail}`);
      };
      const perMinute: Array<{ minute: number; reads: number; readP95: number; err: number }> = [];
      const endAt = Date.now() + minsArg * 60_000;
      let currentMinute = 0;
      let minLat: number[] = [];
      let minErr = 0;

      // Also create temp admin to sample /admin/system/metrics
      const aPass = `MetAdmin!${Date.now().toString().slice(-5)}`;
      const aHash = await argon2.hash(aPass, { type: argon2.argon2id });
      const aRow = await prisma.adminUser.create({
        data: { username: `met_admin_${Date.now().toString().slice(-5)}`, passwordHash: aHash, isActive: true },
      });
      let aCookie = '';
      try {
        const al = await fetch(`${API_BASE}/auth/admin/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
          body: JSON.stringify({ username: aRow.username, password: aPass }),
        });
        const ac = extractCookies(al);
        aCookie = cookieHeader(ac);

        const workers = allUsers.map(async (u, idx) => {
          await new Promise((r) => setTimeout(r, (idx % 60) * 180));
          const cookie = `cryptix_team_session=${u.rawToken}; cryptix_team_csrf=${u.csrfToken}`;
          // Initial page mount fetches /clues/current once
          for (const ep of ['/clues/current', '/teams/me/progress']) {
            const t0 = performance.now();
            try {
              const r = await fetch(`${API_BASE}${ep}`, {
                headers: { Origin: FRONTEND_ORIGIN, Cookie: cookie },
                signal: AbortSignal.timeout(15000),
              });
              const ms = performance.now() - t0;
              readLat.push(ms);
              minLat.push(ms);
              if (r.status === 200) readOk++;
              else {
                readErr++;
                minErr++;
                recordErr(`http_${r.status}`, ep);
              }
            } catch (e) {
              const ms = performance.now() - t0;
              readLat.push(ms);
              minLat.push(ms);
              readErr++;
              minErr++;
              const msg = e instanceof Error ? `${e.name}:${e.message}` : String(e);
              recordErr(msg.includes('ENOTFOUND') ? 'dns_enotfound' : msg.includes('Timeout') ? 'timeout' : 'fetch_ex', msg);
            }
          }

          let tick = 0;
          while (Date.now() < endAt) {
            const t0 = performance.now();
            try {
              const r = await fetch(`${API_BASE}/clues/state`, {
                headers: { Origin: FRONTEND_ORIGIN, Cookie: cookie },
                signal: AbortSignal.timeout(15000),
              });
              const ms = performance.now() - t0;
              readLat.push(ms);
              minLat.push(ms);
              if (r.status === 200) readOk++;
              else {
                readErr++;
                minErr++;
                recordErr(`http_${r.status}`, '/clues/state');
              }
            } catch (e) {
              const ms = performance.now() - t0;
              readLat.push(ms);
              minLat.push(ms);
              readErr++;
              minErr++;
              const msg = e instanceof Error ? `${e.name}:${e.message}` : String(e);
              recordErr(msg.includes('ENOTFOUND') ? 'dns_enotfound' : msg.includes('Timeout') ? 'timeout' : 'fetch_ex', msg);
            }

            if (tick === 2) {
              const t1 = performance.now();
              try {
                const sr = await fetch(`${API_BASE}/clues/answer`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Origin: FRONTEND_ORIGIN,
                    Cookie: cookie,
                    'X-CSRF-Token': u.csrfToken,
                  },
                  body: JSON.stringify({ clueId: clues[0].id, answer: clues[0].answer, requestId: crypto.randomUUID() }),
                  signal: AbortSignal.timeout(15000),
                });
                subLat.push(performance.now() - t1);
                if (sr.status === 200) subOk++;
                else subErr++;
              } catch {
                subLat.push(performance.now() - t1);
                subErr++;
              }
            }
            tick++;
            await new Promise((r) => setTimeout(r, 11500 + (idx % 12) * 120));
          }
        });

        const ticker = setInterval(() => {
          currentMinute++;
          const s = stats(minLat);
          const snap = { minute: currentMinute, reads: s.count, readP95: s.p95, err: minErr };
          perMinute.push(snap);
          console.log('CONS_MIN', JSON.stringify(snap));
          minLat = [];
          minErr = 0;
        }, 60_000);

        await Promise.all(workers);
        clearInterval(ticker);

        const mRes = await fetch(`${API_BASE}/admin/system/metrics`, {
          headers: { Origin: FRONTEND_ORIGIN, Cookie: aCookie },
        });
        const metrics = mRes.status === 200 ? await mRes.json() : null;
        const dbTeams = await prisma.team.findMany({
          where: { eventId: event.id },
          select: { score: true, _count: { select: { solves: true } } },
        });
        const integrityErrors = dbTeams.filter((t) => t.score !== t._count.solves * 100).length;
        console.log(
          'CONS_SUMMARY',
          JSON.stringify({
            users: usersArg,
            minutes: minsArg,
            readOk,
            readErr,
            subOk,
            subErr,
            errBreakdown,
            errSamples,
            integrityErrors,
            read: stats(readLat),
            sub: stats(subLat),
            perMinute,
            metrics,
          }),
        );
      } finally {
        await prisma.session.deleteMany({ where: { adminId: aRow.id } });
        await prisma.adminAuditLog.deleteMany({ where: { adminId: aRow.id } });
        await prisma.adminUser.deleteMany({ where: { id: aRow.id } });
        await cleanupEvent(prisma, event.id);
      }
    }
    else if (suiteArg === 'ev_and_admin') {
      // Evidence generation capacity (1, 5, 13 teams) + Evidence download (10, 25 users) + Admin under load
      const runId = Date.now().toString().slice(-5);
      const adminUser = `bench_admin_${runId}`;
      const adminPass = `BenchAdmin!${runId}`;
      const aHash = await argon2.hash(adminPass, { type: argon2.argon2id });
      const adminRow = await prisma.adminUser.create({ data: { username: adminUser, passwordHash: aHash, isActive: true } });
      let evId = '';
      try {
        const aLogin = await fetch(`${API_BASE}/auth/admin/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
          body: JSON.stringify({ username: adminUser, password: adminPass }),
        });
        const aCookies = extractCookies(aLogin);
        const aCsrf = aLogin.headers.get('X-CSRF-Token') || aCookies['cryptix_admin_csrf'];
        const aHeaders = {
          'Content-Type': 'application/json',
          Origin: FRONTEND_ORIGIN,
          Cookie: cookieHeader(aCookies),
          'X-CSRF-Token': aCsrf,
        };

        for (const nTeams of [1, 5, 13]) {
          const evRes = await fetch(`${API_BASE}/admin/events`, {
            method: 'POST',
            headers: aHeaders,
            body: JSON.stringify({ name: `EvGen ${nTeams} ${runId}`, durationSeconds: 3600, expectedClueCount: 10 }),
          });
          const ev = (await evRes.json()) as { id: string };
          evId = ev.id;
          await fetch(`${API_BASE}/admin/events/${evId}/content/import`, { method: 'POST', headers: aHeaders, body: '{}' });

          for (let t = 0; t < nTeams; t++) {
            await fetch(`${API_BASE}/admin/teams`, {
              method: 'POST',
              headers: aHeaders,
              body: JSON.stringify({ eventId: evId, teamName: `EG-${nTeams}-${t}`, teamCode: `EG-${nTeams}-${t}-${runId}`, participantCount: 1 }),
            });
          }

          const tGen0 = performance.now();
          const genRes = await fetch(`${API_BASE}/admin/events/${evId}/variants/generate`, {
            method: 'POST',
            headers: aHeaders,
            body: '{}',
            signal: AbortSignal.timeout(120000),
          });
          const genMs = Math.round(performance.now() - tGen0);
          const genBody = await genRes.json();

          const tVer0 = performance.now();
          const verRes = await fetch(`${API_BASE}/admin/events/${evId}/variants/verify`, {
            method: 'POST',
            headers: aHeaders,
            body: '{}',
            signal: AbortSignal.timeout(120000),
          });
          const verMs = Math.round(performance.now() - tVer0);
          const verBody = await verRes.json();

          console.log('EV_GEN', JSON.stringify({ teams: nTeams, genStatus: genRes.status, genMs, genBody, verStatus: verRes.status, verMs, verBody }));

          if (nTeams === 13) {
            // Also test 13 teams downloading all 4 Q01 resources concurrently + Admin monitoring concurrently!
            await fetch(`${API_BASE}/admin/events/${evId}/prepare`, { method: 'POST', headers: aHeaders, body: '{}' });
            await fetch(`${API_BASE}/admin/events/${evId}/start`, { method: 'POST', headers: aHeaders, body: '{}' });

            const dbTeams = await prisma.team.findMany({ where: { eventId: evId }, select: { id: true, teamCode: true } });
            const hashToken = (raw: string) => crypto.createHmac('sha256', env.SESSION_SECRET).update(raw, 'utf8').digest('hex');
            const deriveCsrf = (tokenHash: string) => crypto.createHmac('sha256', env.SESSION_SECRET).update(`csrf:${tokenHash}`, 'utf8').digest('base64url');
            const expiresAt = new Date(Date.now() + 3600_000);
            const tSessions: Array<{ cookie: string }> = [];
            for (const dt of dbTeams) {
              const rawToken = crypto.randomBytes(32).toString('base64url');
              const tokenHash = hashToken(rawToken);
              const csrf = deriveCsrf(tokenHash);
              await prisma.session.create({ data: { subjectType: 'TEAM', teamId: dt.id, tokenHash, expiresAt } });
              tSessions.push({ cookie: `cryptix_team_session=${rawToken}; cryptix_team_csrf=${csrf}` });
            }

            const signLat: number[] = [];
            const s3Lat: number[] = [];
            let dlOk = 0;
            let dlErr = 0;
            let totalBytes = 0;

            const adminLat: number[] = [];
            let adminOk = 0;
            let adminErr = 0;

            await Promise.all([
              ...tSessions.map(async (ts) => {
                try {
                  const cur = await fetch(`${API_BASE}/clues/current`, { headers: { Origin: FRONTEND_ORIGIN, Cookie: ts.cookie } });
                  const curBody = (await cur.json()) as { clue: { resources: Array<{ id: string }> } };
                  for (const r of curBody.clue.resources) {
                    const s0 = performance.now();
                    const sr = await fetch(`${API_BASE}/clues/current/resources/${r.id}/download`, {
                      headers: { Origin: FRONTEND_ORIGIN, Cookie: ts.cookie },
                      signal: AbortSignal.timeout(15000),
                    });
                    signLat.push(performance.now() - s0);
                    if (sr.status !== 200) { dlErr++; continue; }
                    const sb = (await sr.json()) as { downloadUrl: string };
                    const d0 = performance.now();
                    const dr = await fetch(sb.downloadUrl, { signal: AbortSignal.timeout(15000) });
                    const buf = await dr.arrayBuffer();
                    s3Lat.push(performance.now() - d0);
                    if (dr.status === 200) { dlOk++; totalBytes += buf.byteLength; } else dlErr++;
                  }
                } catch {
                  dlErr++;
                }
              }),
              (async () => {
                for (const ep of [
                  `/admin/events/${evId}/dashboard`,
                  `/admin/teams?eventId=${evId}`,
                  `/admin/leaderboard?eventId=${evId}`,
                  `/admin/audit?eventId=${evId}`,
                  `/admin/submissions?eventId=${evId}`,
                ]) {
                  const a0 = performance.now();
                  try {
                    const ar = await fetch(`${API_BASE}${ep}`, { headers: aHeaders, signal: AbortSignal.timeout(15000) });
                    adminLat.push(performance.now() - a0);
                    if (ar.status === 200) adminOk++;
                    else adminErr++;
                  } catch {
                    adminLat.push(performance.now() - a0);
                    adminErr++;
                  }
                }
              })(),
            ]);
            console.log('EV_DL_13T', JSON.stringify({ dlOk, dlErr, totalBytes, sign: stats(signLat), s3: stats(s3Lat) }));
            console.log('ADMIN_CONCURRENT', JSON.stringify({ adminOk, adminErr, admin: stats(adminLat) }));
          }

          await cleanupEvent(prisma, evId);
          evId = '';
        }
      } finally {
        if (evId) await cleanupEvent(prisma, evId);
        await prisma.session.deleteMany({ where: { adminId: adminRow.id } });
        await prisma.adminAuditLog.deleteMany({ where: { adminId: adminRow.id } });
        await prisma.adminUser.deleteMany({ where: { id: adminRow.id } });
      }
    }
    else if (suiteArg === 'reg') {
      for (const regN of [5, 10, 20, 30]) {
        const ev = await prisma.event.create({
          data: {
            name: `RegBench ${regN} ${Date.now()}`,
            status: EventStatus.DRAFT,
            registrationStatus: RegistrationStatus.OPEN,
            minTeamSize: 1,
            maxTeamSize: 4,
            maxTotalParticipants: regN,
            expectedClueCount: 10,
          },
        });
        const lat: number[] = [];
        let ok = 0;
        let rejectedCap = 0;
        let err429 = 0;
        let err = 0;
        const t0 = Date.now();
        try {
          await Promise.all(
            Array.from({ length: regN + 2 }, async (_, idx) => {
              const s = performance.now();
              try {
                const r = await fetch(`${API_BASE}/registration/create-team`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
                  body: JSON.stringify({
                    eventId: ev.id,
                    teamName: `RegTeam-${regN}-${idx}`,
                    fullName: `RegUser ${idx}`,
                    email: `reg-${regN}-${idx}-${Date.now()}@bench.test`,
                    password: 'BenchPassword!2026',
                    confirmPassword: 'BenchPassword!2026',
                  }),
                  signal: AbortSignal.timeout(25000),
                });
                lat.push(performance.now() - s);
                if (r.status === 201 || r.status === 200) ok++;
                else if (r.status === 409 || r.status === 400) rejectedCap++;
                else if (r.status === 429) err429++;
                else err++;
              } catch {
                lat.push(performance.now() - s);
                err++;
              }
            }),
          );
          const countInDb = await prisma.teamMember.count({ where: { eventId: ev.id } });
          console.log(
            'CAT_C',
            JSON.stringify({
              attempted: regN + 2,
              cap: regN,
              ok,
              rejectedCap,
              err429,
              err,
              countInDb,
              durationMs: Date.now() - t0,
              latency: stats(lat),
            }),
          );
        } finally {
          await cleanupEvent(prisma, ev.id);
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
