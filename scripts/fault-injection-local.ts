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

async function main() {
  const prisma = new PrismaClient({ datasources: { db: { url: DB_URL } } });
  const hmacSecret = process.env.ANSWER_HMAC_SECRET!;
  const url1 = 'http://127.0.0.1:3001/api/v1';
  const url2 = 'http://127.0.0.1:3002/api/v1';

  await prisma.event.updateMany({
    where: { status: { in: [EventStatus.LIVE, EventStatus.PAUSED] } },
    data: { status: EventStatus.FINISHED, completedAt: new Date() },
  });

  const now = new Date();
  const initialEndsAt = new Date(now.getTime() + 3600 * 1000);
  const event = await prisma.event.create({
    data: {
      name: `Fault Injection Event ${Date.now()}`,
      status: EventStatus.LIVE,
      durationSeconds: 3600,
      expectedClueCount: 2,
      qualificationCount: 2,
      submissionCooldownSeconds: 0,
      startedAt: now,
      endsAt: initialEndsAt,
    },
  });

  const clue1 = await prisma.clue.create({
    data: {
      eventId: event.id,
      order: 1,
      title: 'Fault Case 01',
      questionText: 'Fault test 1',
      points: 100,
      status: ClueStatus.PUBLISHED,
    },
  });
  const clue2 = await prisma.clue.create({
    data: {
      eventId: event.id,
      order: 2,
      title: 'Fault Case 02',
      questionText: 'Fault test 2',
      points: 100,
      status: ClueStatus.PUBLISHED,
    },
  });

  await prisma.clueAnswer.create({
    data: {
      clueId: clue1.id,
      answerDigest: crypto.createHmac('sha256', hmacSecret).update('fault-1').digest('hex'),
    },
  });
  await prisma.clueAnswer.create({
    data: {
      clueId: clue2.id,
      answerDigest: crypto.createHmac('sha256', hmacSecret).update('fault-2').digest('hex'),
    },
  });

  const adminUser = `fault_admin_${Date.now()}`;
  const adminPass = 'FaultAdmin!2026';
  await prisma.adminUser.create({
    data: {
      username: adminUser,
      passwordHash: await argon2.hash(adminPass, { type: argon2.argon2id }),
      isActive: true,
    },
  });

  const teamCred = 'FaultTeam!2026';
  const teamHash = await argon2.hash(teamCred, { type: argon2.argon2id });
  const team1 = await prisma.team.create({
    data: {
      eventId: event.id,
      teamName: 'Fault Team 1',
      teamCode: `FLT-1-${Date.now().toString().slice(-4)}`,
      credentialHash: teamHash,
      currentClueOrder: 1,
      status: TeamStatus.ACTIVE,
      startedAt: now,
    },
  });

  const adminLogin = await fetch(`${url1}/auth/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminUser, password: adminPass }),
  });
  const adminAuth = extractCookies(adminLogin);

  const teamLogin = await fetch(`${url1}/auth/team/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ teamCode: team1.teamCode, credential: teamCred, eventId: event.id }),
  });
  const teamAuth = extractCookies(teamLogin);

  // 1. Submit clue 1 on instance 1
  const sub1 = await fetch(`${url1}/clues/answer`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: teamAuth.sessionCookie,
      'x-csrf-token': teamAuth.csrf,
    },
    body: JSON.stringify({ clueId: clue1.id, answer: 'fault-1', requestId: crypto.randomUUID() }),
  });

  // 2. Enable emergency maintenance on instance 1 -> verify durable DB pause & 503 on instance 1
  const maintOn = await fetch(`${url1}/admin/system/maintenance`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: adminAuth.sessionCookie,
      'x-csrf-token': adminAuth.csrf,
    },
    body: JSON.stringify({ enabled: true, reason: 'Simulated DB/infra outage' }),
  });
  const maintOnJson = (await maintOn.json()) as {
    enabled: boolean;
    dbReconciliation: { action: string };
  };

  const blockedDuringMaint = await fetch(`${url1}/clues/answer`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: teamAuth.sessionCookie,
      'x-csrf-token': teamAuth.csrf,
    },
    body: JSON.stringify({ clueId: clue2.id, answer: 'fault-2', requestId: crypto.randomUUID() }),
  });

  await new Promise((r) => setTimeout(r, 1200));

  // 3. Disable emergency maintenance -> verify durable timer restoration (endsAt extended + EventPause closed)
  const maintOff = await fetch(`${url1}/admin/system/maintenance`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: adminAuth.sessionCookie,
      'x-csrf-token': adminAuth.csrf,
    },
    body: JSON.stringify({ enabled: false, reason: 'Recovered' }),
  });
  const maintOffJson = (await maintOff.json()) as {
    enabled: boolean;
    dbReconciliation: { action: string };
  };

  const evAfter = await prisma.event.findUnique({ where: { id: event.id } });
  const pauses = await prisma.eventPause.findMany({ where: { eventId: event.id } });

  // 4. Verify gameplay resumes cleanly on instance 2 (replica continuity)
  const sub2 = await fetch(`${url2}/clues/answer`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: teamAuth.sessionCookie,
      'x-csrf-token': teamAuth.csrf,
    },
    body: JSON.stringify({ clueId: clue2.id, answer: 'fault-2', requestId: crypto.randomUUID() }),
  });

  const teamAfter = await prisma.team.findUnique({ where: { id: team1.id } });

  console.log(
    JSON.stringify(
      {
        sub1Status: sub1.status,
        maintOnAction: maintOnJson.dbReconciliation.action,
        blockedStatusDuringMaint: blockedDuringMaint.status,
        maintOffAction: maintOffJson.dbReconciliation.action,
        durablePauseRecords: pauses.length,
        totalPausedMilliseconds: evAfter?.totalPausedMilliseconds ?? 0,
        endsAtExtendedMs: evAfter?.endsAt ? evAfter.endsAt.getTime() - initialEndsAt.getTime() : 0,
        sub2Replica2Status: sub2.status,
        finalTeamScore: teamAfter?.score ?? 0,
        finalTeamStatus: teamAfter?.status ?? null,
      },
      null,
      2,
    ),
  );

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
