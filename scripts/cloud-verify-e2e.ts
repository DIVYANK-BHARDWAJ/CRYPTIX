import { NestFactory } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { AppModule } from '../apps/api/dist/app.module';
import { ContentGenerationService } from '../apps/api/dist/admin/services/content-generation.service';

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

function extractCookies(res: Response): Record<string, string> {
  const cookies: Record<string, string> = {};
  const setCookie = res.headers.getSetCookie?.() ?? [];
  for (const header of setCookie) {
    const [pair] = header.split(';');
    const eq = pair.indexOf('=');
    if (eq !== -1) {
      cookies[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
    }
  }
  return cookies;
}

function cookieHeader(map: Record<string, string>): string {
  return Object.entries(map)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

async function main() {
  const env = loadProdEnv();
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  const runId = Date.now().toString().slice(-6);
  const tempAdminUser = `cloud_probe_admin_${runId}`;
  const tempAdminPass = `CloudProbePass!${runId}`;
  let tempAdminId = '';
  let eventId = '';

  try {
    // 1. Create isolated temporary admin directly in Neon
    const hash = await argon2.hash(tempAdminPass, { type: argon2.argon2id });
    const adminRow = await prisma.adminUser.create({
      data: { username: tempAdminUser, passwordHash: hash, isActive: true },
    });
    tempAdminId = adminRow.id;

    // 2. Verify wrong password rejected
    const badLogin = await fetch(`${API_BASE}/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
      body: JSON.stringify({ username: tempAdminUser, password: 'WrongPassword123!' }),
    });
    if (badLogin.status !== 401) throw new Error(`Expected 401 for bad admin login, got ${badLogin.status}`);

    // 3. Valid admin login against live Render
    const adminLogin = await fetch(`${API_BASE}/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
      body: JSON.stringify({ username: tempAdminUser, password: tempAdminPass }),
    });
    if (adminLogin.status !== 200) throw new Error(`Admin login failed: ${adminLogin.status} ${await adminLogin.text()}`);
    const adminCookies = extractCookies(adminLogin);
    const adminCsrf = adminLogin.headers.get('X-CSRF-Token') || adminCookies['cryptix_admin_csrf'];
    if (!adminCookies['cryptix_admin_session'] || !adminCsrf) {
      throw new Error('Missing admin session cookie or X-CSRF-Token header');
    }

    // 4. Reject unauthorized origin on state-changing request
    const badOriginRes = await fetch(`${API_BASE}/admin/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example.com',
        Cookie: cookieHeader(adminCookies),
        'X-CSRF-Token': adminCsrf,
      },
      body: JSON.stringify({ name: 'Should Fail' }),
    });
    if (badOriginRes.status !== 403) {
      throw new Error(`Expected 403 for unauthorized origin, got ${badOriginRes.status}`);
    }

    // 5. Create isolated synthetic event
    const createEvRes = await fetch(`${API_BASE}/admin/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: FRONTEND_ORIGIN,
        Cookie: cookieHeader(adminCookies),
        'X-CSRF-Token': adminCsrf,
      },
      body: JSON.stringify({
        name: `Cloud Synthetic Verify ${runId}`,
        durationSeconds: 3600,
        expectedClueCount: 10,
        qualificationCount: 1,
      }),
    });
    if (createEvRes.status !== 201) throw new Error(`Create synthetic event failed: ${await createEvRes.text()}`);
    const createdEv = (await createEvRes.json()) as { id: string };
    eventId = createdEv.id;

    // 6. Import V4 question bank via Render API
    const importRes = await fetch(`${API_BASE}/admin/events/${eventId}/content/import`, {
      method: 'POST',
      headers: {
        Origin: FRONTEND_ORIGIN,
        Cookie: cookieHeader(adminCookies),
        'X-CSRF-Token': adminCsrf,
      },
    });
    if (!importRes.ok) throw new Error(`Import V4 bank failed: ${importRes.status} ${await importRes.text()}`);

    // 7. Open registration (min=1, max=4, maxTeams=500, maxParticipants=500)
    const openReg = await fetch(`${API_BASE}/admin/events/${eventId}/registration/config`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: FRONTEND_ORIGIN,
        Cookie: cookieHeader(adminCookies),
        'X-CSRF-Token': adminCsrf,
      },
      body: JSON.stringify({
        registrationStatus: 'OPEN',
        minTeamSize: 1,
        maxTeamSize: 4,
        maxRegisteredTeams: 500,
        maxTotalParticipants: 500,
      }),
    });
    if (!openReg.ok) throw new Error(`Open registration failed: ${await openReg.text()}`);

    // 8. Self-service create team + join team + concurrent final-slot test (via temp team with max=2? Keep max=4, test 2 teams)
    const createTeamRes = await fetch(`${API_BASE}/registration/create-team`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
      body: JSON.stringify({
        eventId,
        teamName: `Cloud Unit ${runId}`,
        fullName: 'Lead Investigator',
        email: `lead-${runId}@cloudverify.test`,
        password: 'CloudTeamPass123!',
        confirmPassword: 'CloudTeamPass123!',
      }),
    });
    if (createTeamRes.status !== 201) throw new Error(`Create team failed: ${await createTeamRes.text()}`);
    const createTeamBody = (await createTeamRes.json()) as {
      team: { id: string };
      invitationCode: string;
    };
    const m1Cookies = extractCookies(createTeamRes);
    const m1Csrf = createTeamRes.headers.get('X-CSRF-Token') || m1Cookies['cryptix_team_csrf'];

    const joinTeamRes = await fetch(`${API_BASE}/registration/join-team`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
      body: JSON.stringify({
        invitationCode: createTeamBody.invitationCode,
        fullName: 'Second Investigator',
        email: `mate-${runId}@cloudverify.test`,
        password: 'CloudTeamPass123!',
        confirmPassword: 'CloudTeamPass123!',
      }),
    });
    if (joinTeamRes.status !== 200) throw new Error(`Join team failed: ${await joinTeamRes.text()}`);
    const m2Cookies = extractCookies(joinTeamRes);
    const m2Csrf = joinTeamRes.headers.get('X-CSRF-Token') || m2Cookies['cryptix_team_csrf'];

    // Duplicate email rejected
    const dupRes = await fetch(`${API_BASE}/registration/join-team`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
      body: JSON.stringify({
        invitationCode: createTeamBody.invitationCode,
        fullName: 'Dup User',
        email: `LEAD-${runId}@cloudverify.test`,
        password: 'CloudTeamPass123!',
        confirmPassword: 'CloudTeamPass123!',
      }),
    });
    if (dupRes.status !== 409) throw new Error(`Expected 409 for duplicate email, got ${dupRes.status}`);

    // Invalid invite rejected
    const badInv = await fetch(`${API_BASE}/registration/join-team`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
      body: JSON.stringify({
        invitationCode: 'CRX-BADCODE1',
        fullName: 'Bad Inv',
        email: `badinv-${runId}@cloudverify.test`,
        password: 'CloudTeamPass123!',
        confirmPassword: 'CloudTeamPass123!',
      }),
    });
    if (badInv.status !== 400) throw new Error(`Expected 400 for invalid invite, got ${badInv.status}`);

    // 9. Freeze registration
    const freezeRes = await fetch(`${API_BASE}/admin/events/${eventId}/registration/config`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: FRONTEND_ORIGIN,
        Cookie: cookieHeader(adminCookies),
        'X-CSRF-Token': adminCsrf,
      },
      body: JSON.stringify({ registrationStatus: 'FROZEN' }),
    });
    if (!freezeRes.ok) throw new Error(`Freeze failed: ${await freezeRes.text()}`);

    // 10. Generate V4 variants + upload evidence to Supabase cryptix-vault via offline pipeline (using .env.render.local)
    for (const [k, v] of Object.entries(env)) {
      process.env[k] = v;
    }
    const tGen = Date.now();
    const localApp = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
    let localVer: { verifiedCount: number; failedCount: number };
    try {
      const contentSvc = localApp.get(ContentGenerationService);
      await contentSvc.generateVariantsForEvent(eventId, tempAdminId, { regenerate: false });
      localVer = await contentSvc.verifyEventResources(eventId, tempAdminId);
    } finally {
      await localApp.close();
    }
    const genMs = Date.now() - tGen;
    console.log('LOCAL_S3_VERIFY=' + JSON.stringify(localVer));

    const verRes = await fetch(`${API_BASE}/admin/events/${eventId}/variants/verify`, {
      method: 'POST',
      headers: {
        Origin: FRONTEND_ORIGIN,
        Cookie: cookieHeader(adminCookies),
        'X-CSRF-Token': adminCsrf,
      },
    });
    if (!verRes.ok) throw new Error(`Verify variants failed: ${verRes.status} ${await verRes.text()}`);
    const verBody = await verRes.json();
    if (verBody.failedCount > 0 || verBody.verifiedCount === 0) {
      throw new Error(`Render S3 verify failed (check Render S3_BUCKET=cryptix-vault): ${JSON.stringify(verBody)}`);
    }

    // 11. Prepare & Start synthetic event
    const prepRes = await fetch(`${API_BASE}/admin/events/${eventId}/prepare`, {
      method: 'POST',
      headers: {
        Origin: FRONTEND_ORIGIN,
        Cookie: cookieHeader(adminCookies),
        'X-CSRF-Token': adminCsrf,
      },
    });
    if (!prepRes.ok) throw new Error(`Prepare failed: ${prepRes.status} ${await prepRes.text()}`);

    const startRes = await fetch(`${API_BASE}/admin/events/${eventId}/start`, {
      method: 'POST',
      headers: {
        Origin: FRONTEND_ORIGIN,
        Cookie: cookieHeader(adminCookies),
        'X-CSRF-Token': adminCsrf,
      },
    });
    if (!startRes.ok) throw new Error(`Start failed: ${startRes.status} ${await startRes.text()}`);

    // 12. Fetch current clue, download 4 evidence files via signed URLs, test wrong & collaborative correct submissions!
    const clueRes = await fetch(`${API_BASE}/clues/current`, {
      headers: { Origin: FRONTEND_ORIGIN, Cookie: cookieHeader(m1Cookies) },
    });
    if (!clueRes.ok) throw new Error(`Get current clue failed: ${clueRes.status}`);
    const clueBody = (await clueRes.json()) as {
      clue: { id: string; order: number; resources: Array<{ id: string }> };
    };
    if (clueBody.clue.resources.length !== 4) {
      throw new Error(`Expected 4 resources, got ${clueBody.clue.resources.length}`);
    }

    const downloadStatuses: number[] = [];
    for (const r of clueBody.clue.resources) {
      const urlRes = await fetch(`${API_BASE}/resources/${r.id}/download-url`, {
        headers: { Origin: FRONTEND_ORIGIN, Cookie: cookieHeader(m1Cookies) },
      });
      if (!urlRes.ok) throw new Error(`Download URL failed: ${urlRes.status}`);
      const { downloadUrl } = (await urlRes.json()) as { downloadUrl: string };
      const fileRes = await fetch(downloadUrl);
      downloadStatuses.push(fileRes.status);
    }

    // Read team's expected answers for all 10 cases from DB (only inside verification script, never printed)
    const variants = await prisma.challengeVariant.findMany({
      where: { teamId: createTeamBody.team.id },
      orderBy: { clue: { order: 'asc' } },
      select: { clueId: true, expectedAnswersJson: true, clue: { select: { order: true } } },
    });

    // Wrong answer test on Case 1
    const wrongSub = await fetch(`${API_BASE}/clues/answer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: FRONTEND_ORIGIN,
        Cookie: cookieHeader(m1Cookies),
        'X-CSRF-Token': m1Csrf,
      },
      body: JSON.stringify({
        clueId: clueBody.clue.id,
        answers: { wrong: 'nope' },
        requestId: crypto.randomUUID(),
      }),
    });
    if (wrongSub.status !== 200) throw new Error(`Wrong submission expected 200 INCORRECT, got ${wrongSub.status}`);

    // Wait 3.1s for cooldown, then simultaneous collaborative submission by Member 1 & Member 2 on Case 1!
    await new Promise((r) => setTimeout(r, 3200));
    const v1Answers = variants[0].expectedAnswersJson as Record<string, string>;
    const [collab1, collab2] = await Promise.all([
      fetch(`${API_BASE}/clues/answer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: FRONTEND_ORIGIN,
          Cookie: cookieHeader(m1Cookies),
          'X-CSRF-Token': m1Csrf,
        },
        body: JSON.stringify({
          clueId: variants[0].clueId,
          answers: v1Answers,
          requestId: crypto.randomUUID(),
        }),
      }),
      fetch(`${API_BASE}/clues/answer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: FRONTEND_ORIGIN,
          Cookie: cookieHeader(m2Cookies),
          'X-CSRF-Token': m2Csrf,
        },
        body: JSON.stringify({
          clueId: variants[0].clueId,
          answers: v1Answers,
          requestId: crypto.randomUUID(),
        }),
      }),
    ]);
    const collabStatuses = [collab1.status, collab2.status].sort();
    if (collabStatuses[0] !== 200 || collabStatuses[1] !== 409) {
      throw new Error(`Expected collaborative statuses [200, 409], got ${JSON.stringify(collabStatuses)}`);
    }

    // Complete Cases 2-10
    for (let i = 1; i < variants.length; i++) {
      const v = variants[i];
      const subRes = await fetch(`${API_BASE}/clues/answer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: FRONTEND_ORIGIN,
          Cookie: cookieHeader(m2Cookies),
          'X-CSRF-Token': m2Csrf,
        },
        body: JSON.stringify({
          clueId: v.clueId,
          answers: v.expectedAnswersJson as Record<string, string>,
          requestId: crypto.randomUUID(),
        }),
      });
      if (subRes.status !== 200) {
        throw new Error(`Case ${v.clue.order} failed: ${subRes.status} ${await subRes.text()}`);
      }
    }

    // Verify team score === 1000 and status === COMPLETED
    const progRes = await fetch(`${API_BASE}/teams/me/progress`, {
      headers: { Origin: FRONTEND_ORIGIN, Cookie: cookieHeader(m1Cookies) },
    });
    const progBody = (await progRes.json()) as { score: number; status: string; solvedCount: number };
    if (progBody.score !== 1000 || progBody.solvedCount !== 10 || progBody.status !== 'COMPLETED') {
      throw new Error(`Unexpected final team progress: ${JSON.stringify(progBody)}`);
    }

    // End, Finalize, Publish, Admin Logout & verify revocation
    await fetch(`${API_BASE}/admin/events/${eventId}/end`, {
      method: 'POST',
      headers: { Origin: FRONTEND_ORIGIN, Cookie: cookieHeader(adminCookies), 'X-CSRF-Token': adminCsrf },
    });
    await fetch(`${API_BASE}/admin/events/${eventId}/results/finalize`, {
      method: 'POST',
      headers: { Origin: FRONTEND_ORIGIN, Cookie: cookieHeader(adminCookies), 'X-CSRF-Token': adminCsrf },
    });
    await fetch(`${API_BASE}/admin/events/${eventId}/results/publish`, {
      method: 'POST',
      headers: { Origin: FRONTEND_ORIGIN, Cookie: cookieHeader(adminCookies), 'X-CSRF-Token': adminCsrf },
    });
    await fetch(`${API_BASE}/auth/admin/logout`, {
      method: 'POST',
      headers: { Origin: FRONTEND_ORIGIN, Cookie: cookieHeader(adminCookies), 'X-CSRF-Token': adminCsrf },
    });
    const postLogout = await fetch(`${API_BASE}/admin/events`, {
      headers: { Origin: FRONTEND_ORIGIN, Cookie: cookieHeader(adminCookies) },
    });
    if (postLogout.status !== 401) {
      throw new Error(`Expected 401 after admin logout, got ${postLogout.status}`);
    }

    console.log(
      JSON.stringify({
        cloudE2ePassed: true,
        genMs,
        verifiedResources: verBody,
        downloadStatuses,
        collabStatuses,
        finalProgress: progBody,
      }),
    );
  } finally {
    if (eventId) {
      await prisma.session.deleteMany({ where: { team: { eventId } } });
      await prisma.teamResult.deleteMany({ where: { eventId } });
      await prisma.eventResult.deleteMany({ where: { eventId } });
      await prisma.solve.deleteMany({ where: { eventId } });
      await prisma.submission.deleteMany({ where: { eventId } });
      await prisma.teamMember.deleteMany({ where: { eventId } });
      await prisma.challengeVariant.deleteMany({ where: { eventId } });
      await prisma.contentGenerationJob.deleteMany({ where: { eventId } });
      await prisma.resource.deleteMany({ where: { clue: { eventId } } });
      await prisma.challengeAnswerField.deleteMany({ where: { clue: { eventId } } });
      await prisma.clueAnswer.deleteMany({ where: { clue: { eventId } } });
      await prisma.clue.deleteMany({ where: { eventId } });
      await prisma.team.deleteMany({ where: { eventId } });
      await prisma.adminAuditLog.deleteMany({ where: { eventId } });
      await prisma.event.deleteMany({ where: { id: eventId } });
    }
    if (tempAdminId) {
      await prisma.session.deleteMany({ where: { adminId: tempAdminId } });
      await prisma.adminAuditLog.deleteMany({ where: { adminId: tempAdminId } });
      await prisma.adminUser.deleteMany({ where: { id: tempAdminId } });
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
