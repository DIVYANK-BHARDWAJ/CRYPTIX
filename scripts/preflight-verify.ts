import { PrismaClient } from '@prisma/client';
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

async function main() {
  const env = loadProdEnv();
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  const runId = Date.now().toString().slice(-6);
  const adminUser = `cap_preflight_${runId}`;
  const adminPass = `CapPreflight!${runId}`;
  let adminId = '';
  let eventId = '';

  try {
    // 1. Frontend & Health
    const [fe, live, ready] = await Promise.all([
      fetch(FRONTEND_ORIGIN),
      fetch(`${API_BASE}/health/live`),
      fetch(`${API_BASE}/health/ready`),
    ]);
    console.log('Health:', { fe: fe.status, live: live.status, ready: ready.status, readyBody: await ready.json() });

    // 2. Create temp admin & login
    const hash = await argon2.hash(adminPass, { type: argon2.argon2id });
    const admin = await prisma.adminUser.create({ data: { username: adminUser, passwordHash: hash, isActive: true } });
    adminId = admin.id;

    const loginRes = await fetch(`${API_BASE}/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
      body: JSON.stringify({ username: adminUser, password: adminPass }),
    });
    if (loginRes.status !== 200) throw new Error(`Admin login failed: ${loginRes.status}`);
    const adminCookies = extractCookies(loginRes);
    const adminCsrf = loginRes.headers.get('X-CSRF-Token') || adminCookies['cryptix_admin_csrf'];
    const adminHeaders = {
      'Content-Type': 'application/json',
      Origin: FRONTEND_ORIGIN,
      Cookie: cookieHeader(adminCookies),
      'X-CSRF-Token': adminCsrf,
    };

    // 3. Create synthetic event
    const evRes = await fetch(`${API_BASE}/admin/events`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ name: `Preflight Cap ${runId}`, durationSeconds: 3600, expectedClueCount: 10 }),
    });
    if (evRes.status !== 201 && evRes.status !== 200) throw new Error(`Create event failed: ${evRes.status} ${await evRes.text()}`);
    const ev = (await evRes.json()) as { id: string };
    eventId = ev.id;

    // 4. Import V4 question bank via API
    const impRes = await fetch(`${API_BASE}/admin/events/${eventId}/content/import`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({}),
    });
    if (impRes.status !== 200 && impRes.status !== 201) throw new Error(`Import V4 failed: ${impRes.status} ${await impRes.text()}`);
    const impBody = (await impRes.json()) as { importedClues: number; clues: Array<{ id: string; order: number; title: string }> };
    console.log('Import V4:', { importedClues: impBody.importedClues });

    // 5. Test unpublish & republish on Q01
    const q1 = impBody.clues.find((c) => c.order === 1)!;
    const unpub = await fetch(`${API_BASE}/admin/clues/${q1.id}/unpublish`, { method: 'POST', headers: adminHeaders, body: '{}' });
    const repub = await fetch(`${API_BASE}/admin/clues/${q1.id}/publish`, { method: 'POST', headers: adminHeaders, body: '{}' });
    console.log('Unpublish/Republish:', { totalClues: impBody.clues.length, unpub: unpub.status, repub: repub.status });

    // 6. Create 1 synthetic team & generate V4 variants via deployed Render backend
    const teamRes = await fetch(`${API_BASE}/admin/teams`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ eventId, teamName: `Preflight Team ${runId}`, teamCode: `PF-${runId}`, participantCount: 1 }),
    });
    if (teamRes.status !== 200 && teamRes.status !== 201) throw new Error(`Create team failed: ${teamRes.status} ${await teamRes.text()}`);
    const teamCreated = (await teamRes.json()) as { team: { id: string; teamCode: string }; oneTimeCredential: string };

    const tGen0 = performance.now();
    const genRes = await fetch(`${API_BASE}/admin/events/${eventId}/variants/generate`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(60000),
    });
    const genMs = Math.round(performance.now() - tGen0);
    if (genRes.status !== 200 && genRes.status !== 201) throw new Error(`Variant gen failed: ${genRes.status} ${await genRes.text()}`);
    console.log('Variant Gen (1 team, 10 variants, 40 resources):', { status: genRes.status, genMs, body: await genRes.json() });

    // 7. Verify S3 checksums via deployed API
    const verifyRes = await fetch(`${API_BASE}/admin/events/${eventId}/variants/verify`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(60000),
    });
    console.log('Verify S3:', verifyRes.status, await verifyRes.json());

    // 8. Prepare & start event, login as team, download 4 Q01 resources
    const prepRes = await fetch(`${API_BASE}/admin/events/${eventId}/prepare`, { method: 'POST', headers: adminHeaders, body: '{}' });
    const startRes = await fetch(`${API_BASE}/admin/events/${eventId}/start`, { method: 'POST', headers: adminHeaders, body: '{}' });
    console.log('Prepare/Start:', { prep: prepRes.status, start: startRes.status });

    const teamLoginRes = await fetch(`${API_BASE}/auth/team/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
      body: JSON.stringify({
        teamCode: teamCreated.team.teamCode,
        credential: teamCreated.oneTimeCredential,
      }),
    });
    if (teamLoginRes.status !== 200) throw new Error(`Team login failed: ${teamLoginRes.status}`);
    const teamCookies = extractCookies(teamLoginRes);
    const clueCurRes = await fetch(`${API_BASE}/clues/current`, {
      headers: { Origin: FRONTEND_ORIGIN, Cookie: cookieHeader(teamCookies) },
    });
    const curClue = (await clueCurRes.json()) as { clue: { resources: Array<{ id: string; originalFileName: string }> } };
    const batchSignRes = await fetch(`${API_BASE}/clues/current/resources/download-all`, {
      headers: { Origin: FRONTEND_ORIGIN, Cookie: cookieHeader(teamCookies) },
    });
    const batchBody = (await batchSignRes.json()) as { resources: Array<{ fileName: string }> };
    console.log('Q01 Batch Sign-All:', { status: batchSignRes.status, count: batchBody.resources?.length ?? 0 });

    const dlResults = [];
    for (const r of curClue.clue.resources) {
      const signRes = await fetch(`${API_BASE}/clues/current/resources/${r.id}/download`, {
        headers: { Origin: FRONTEND_ORIGIN, Cookie: cookieHeader(teamCookies) },
      });
      const signBody = (await signRes.json()) as { url?: string; downloadUrl?: string };
      const objRes = await fetch(signBody.url ?? signBody.downloadUrl ?? '');
      const buf = await objRes.arrayBuffer();
      dlResults.push({ file: r.originalFileName, signStatus: signRes.status, s3Status: objRes.status, bytes: buf.byteLength });
    }
    console.log('Q01 Signed Downloads:', dlResults);
  } finally {
    if (eventId) {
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
    if (adminId) {
      await prisma.session.deleteMany({ where: { adminId } });
      await prisma.adminAuditLog.deleteMany({ where: { adminId } });
      await prisma.adminUser.deleteMany({ where: { id: adminId } });
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
