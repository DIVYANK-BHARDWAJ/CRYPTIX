import { chromium } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

const OUT_DIR = path.resolve(process.cwd(), 'test-artifacts/ui-obsidian-gold');
const BASE_URL = 'http://localhost:5173';

async function checkLayout(page: import('@playwright/test').Page, name: string) {
  const info = await page.evaluate(() => {
    const iw = window.innerWidth;
    const sw = document.documentElement.scrollWidth;
    const offenders: string[] = [];
    if (sw > iw) {
      for (const el of Array.from(document.querySelectorAll('*'))) {
        const r = el.getBoundingClientRect();
        if (r.right > iw + 1) {
          offenders.push(`${el.tagName}.${String(el.className).slice(0, 40)} right=${Math.round(r.right)}`);
          if (offenders.length >= 5) break;
        }
      }
    }
    return { iw, sw, offenders };
  });
  if (info.sw > info.iw) {
    throw new Error(`Horizontal overflow on ${name}: ${info.sw} > ${info.iw} (${info.offenders.join('; ')})`);
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const consoleErrors: string[] = [];

  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const adminPage = await adminCtx.newPage();
  adminPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`admin: ${msg.text()}`);
  });

  const teamCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const teamPage = await teamCtx.newPage();
  teamPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`team: ${msg.text()}`);
  });

  // 1. Landing & Participant Login (Desktop + Mobile)
  await teamPage.goto(`${BASE_URL}/`);
  await teamPage.waitForLoadState('networkidle');
  await checkLayout(teamPage, 'landing-desktop');
  await teamPage.screenshot({ path: path.join(OUT_DIR, '00-landing-desktop.png'), fullPage: true });

  await teamPage.goto(`${BASE_URL}/play/login`);
  await teamPage.waitForLoadState('networkidle');
  await checkLayout(teamPage, '01-participant-login-desktop');
  await teamPage.screenshot({ path: path.join(OUT_DIR, '01-participant-login-desktop.png'), fullPage: true });

  await teamPage.setViewportSize({ width: 390, height: 844 });
  await checkLayout(teamPage, '01-participant-login-mobile');
  await teamPage.screenshot({ path: path.join(OUT_DIR, '01b-participant-login-mobile.png'), fullPage: true });
  await teamPage.setViewportSize({ width: 1440, height: 900 });

  // 2. Admin Login
  await adminPage.goto(`${BASE_URL}/admin/login`);
  await adminPage.waitForLoadState('networkidle');
  await checkLayout(adminPage, '02-admin-login');
  await adminPage.screenshot({ path: path.join(OUT_DIR, '02-admin-login.png'), fullPage: true });

  await adminPage.getByPlaceholder('dev_superadmin').fill('dev_superadmin');
  await adminPage.getByPlaceholder('••••••••••••').fill('CryptixDevAdmin!2026');
  await adminPage.getByRole('button', { name: /Sign In to Command Console/i }).click();
  await adminPage.waitForURL('**/admin**');

  // Create fresh 2-clue event with V4 bank? No, quick 2-clue legacy event with 4 resources for fast UI capture
  const setup = await adminPage.evaluate(async () => {
    const csrfCookie = document.cookie
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('cryptix_admin_csrf='));
    const csrf = csrfCookie ? decodeURIComponent(csrfCookie.split('=')[1]) : '';

    const evResp = await fetch('/api/v1/admin/events');
    const evs = (await evResp.json()) as Array<{ id: string; status: string }>;
    for (const e of evs) {
      if (e.status === 'LIVE' || e.status === 'PAUSED') {
        await fetch(`/api/v1/admin/events/${e.id}/end`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
          body: JSON.stringify({ reason: 'Reset before Obsidian Gold screenshot capture' }),
        });
      }
    }

    const createEv = await fetch('/api/v1/admin/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
      body: JSON.stringify({
        name: `NEXORA Obsidian Gold Showcase`,
        durationSeconds: 3600,
        expectedClueCount: 10,
        qualificationCount: 1,
        submissionCooldownSeconds: 0,
      }),
    });
    const ev = (await createEv.json()) as { id: string };

    const teamCode = `GOLD-${Date.now().toString().slice(-4)}`;
    const createTeam = await fetch('/api/v1/admin/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
      body: JSON.stringify({
        eventId: ev.id,
        teamName: 'Obsidian Vanguard',
        teamCode,
      }),
    });
    const created = (await createTeam.json()) as {
      team: { id: string; teamCode: string };
      oneTimeCredential: string;
    };

    return {
      eventId: ev.id,
      teamCode: created.team.teamCode,
      credential: created.oneTimeCredential,
      csrf,
    };
  });

  // Import V4 bank, generate variants, verify MinIO
  await adminPage.goto(`${BASE_URL}/admin/events/${setup.eventId}/clues`);
  await adminPage.getByRole('button', { name: /Import V4 Question Bank/i }).click();
  await adminPage.getByText('The Money That Never Existed').waitFor({ timeout: 15_000 });
  await adminPage.screenshot({ path: path.join(OUT_DIR, '15-admin-challenges.png'), fullPage: true });

  await adminPage.getByRole('button', { name: /Generate Team Variants/i }).click();
  await adminPage.getByText(/Latest job: COMPLETED/i).waitFor({ timeout: 30_000 });
  await adminPage.getByRole('button', { name: /Verify MinIO Checksums/i }).click();
  await adminPage.getByText(/Verified 40 of 40 private MinIO resources/i).waitFor({ timeout: 30_000 });
  await adminPage.screenshot({ path: path.join(OUT_DIR, '16-admin-evidence-verification.png'), fullPage: true });

  // Prepare event
  await adminPage.goto(`${BASE_URL}/admin/events/${setup.eventId}/control`);
  await adminPage.waitForLoadState('networkidle');
  await adminPage.getByRole('button', { name: 'Prepare Event' }).click();
  await adminPage.getByRole('button', { name: 'Start Competition' }).waitFor({ timeout: 10_000 });
  await adminPage.screenshot({ path: path.join(OUT_DIR, '17-admin-event-controls.png'), fullPage: true });

  // 3. Team Login -> Waiting Lobby
  await teamPage.getByLabel('Team Code').fill(setup.teamCode);
  await teamPage.locator('#team-credential-input').fill(setup.credential);
  await teamPage.getByRole('button', { name: /Authenticate Team/i }).click();
  await teamPage.waitForURL('**/play/lobby');
  await teamPage.waitForLoadState('networkidle');
  await checkLayout(teamPage, '03-waiting-lobby');
  await teamPage.screenshot({ path: path.join(OUT_DIR, '03-waiting-lobby.png'), fullPage: true });

  // Start Competition
  await adminPage.getByRole('button', { name: 'Start Competition' }).click();
  await adminPage.getByRole('button', { name: /Confirm Start/i }).click();
  await adminPage.getByRole('button', { name: 'Pause Competition' }).waitFor({ timeout: 10_000 });

  // 4-6. Investigation Workspace, Evidence Archive, Structured Findings Form (Desktop + Mobile)
  await teamPage.waitForURL('**/play/investigation', { timeout: 20_000 });
  await teamPage.getByText('DOSSIER 01 OF 10').waitFor({ timeout: 15_000 });
  await checkLayout(teamPage, '04-investigation-workspace-desktop');
  await teamPage.screenshot({ path: path.join(OUT_DIR, '04-investigation-workspace-desktop.png'), fullPage: true });

  await teamPage.setViewportSize({ width: 390, height: 844 });
  await checkLayout(teamPage, '04b-investigation-workspace-mobile');
  await teamPage.screenshot({ path: path.join(OUT_DIR, '04b-investigation-workspace-mobile.png'), fullPage: true });
  await teamPage.setViewportSize({ width: 1440, height: 900 });

  // 7. Incorrect submission state
  const inputs = teamPage.locator('form input[type="text"]');
  const cnt = await inputs.count();
  for (let i = 0; i < cnt; i++) {
    await inputs.nth(i).fill('WRONG');
  }
  await teamPage.getByRole('button', { name: /Submit Investigation/i }).click();
  await teamPage.getByText(/Findings could not be verified/i).waitFor({ timeout: 10_000 });
  await teamPage.screenshot({ path: path.join(OUT_DIR, '07-incorrect-submission.png'), fullPage: true });

  // 20. Paused competition state
  await adminPage.getByRole('button', { name: 'Pause Competition' }).click();
  await adminPage.getByPlaceholder(/reason/i).fill('UI showcase pause');
  await adminPage.getByRole('button', { name: /Confirm pause/i }).click();
  await adminPage.getByRole('button', { name: 'Resume Competition' }).waitFor({ timeout: 10_000 });
  await teamPage.reload();
  await teamPage.getByRole('heading', { name: /Investigation Temporarily Paused/i }).waitFor({ timeout: 15_000 });
  await teamPage.screenshot({ path: path.join(OUT_DIR, '20-paused-state.png'), fullPage: true });

  await adminPage.getByRole('button', { name: 'Resume Competition' }).click();
  await adminPage.getByRole('button', { name: 'Pause Competition' }).waitFor({ timeout: 10_000 });

  // 13-14. Admin Dashboard & Team Management
  await adminPage.goto(`${BASE_URL}/admin`);
  await adminPage.waitForLoadState('networkidle');
  await adminPage.screenshot({ path: path.join(OUT_DIR, '13-admin-dashboard.png'), fullPage: true });

  await adminPage.goto(`${BASE_URL}/admin/events/${setup.eventId}/teams`);
  await adminPage.waitForLoadState('networkidle');
  await adminPage.screenshot({ path: path.join(OUT_DIR, '14-admin-teams.png'), fullPage: true });

  // 10. Leaderboard, End, Finalize, Publish -> Completion & Results
  await adminPage.goto(`${BASE_URL}/admin/events/${setup.eventId}/control`);
  await adminPage.getByRole('button', { name: 'End Competition' }).click();
  await adminPage.getByPlaceholder(/reason/i).fill('Showcase complete');
  await adminPage.getByRole('button', { name: /Confirm end/i }).click();
  await adminPage.waitForTimeout(800);

  await adminPage.goto(`${BASE_URL}/admin/events/${setup.eventId}/leaderboard`);
  await adminPage.waitForLoadState('networkidle');
  await adminPage.screenshot({ path: path.join(OUT_DIR, '10-admin-leaderboard.png'), fullPage: true });

  await adminPage.getByRole('button', { name: /Publish Results to Participants/i }).click();
  await adminPage.getByRole('button', { name: /Confirm Publish/i }).click();
  await adminPage.waitForTimeout(500);

  await teamPage.goto(`${BASE_URL}/play/completed`);
  await teamPage.waitForLoadState('networkidle');
  await teamPage.screenshot({ path: path.join(OUT_DIR, '11-completion-screen.png'), fullPage: true });

  await teamPage.goto(`${BASE_URL}/play/results`);
  await teamPage.waitForLoadState('networkidle');
  await teamPage.screenshot({ path: path.join(OUT_DIR, '12-published-results.png'), fullPage: true });

  // 19. Maintenance state screenshot via API toggle
  await adminPage.evaluate(async (csrf) => {
    await fetch('/api/v1/admin/system/maintenance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
      body: JSON.stringify({ enabled: true, reason: 'Scheduled maintenance check' }),
    });
  }, setup.csrf);

  const maintRes = await teamPage.evaluate(async () => {
    const r = await fetch('/api/v1/clues/current');
    return { status: r.status, body: await r.text() };
  });

  await adminPage.evaluate(async (csrf) => {
    await fetch('/api/v1/admin/system/maintenance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
      body: JSON.stringify({ enabled: false, reason: 'Maintenance check complete' }),
    });
  }, setup.csrf);

  console.log(
    JSON.stringify(
      {
        capturedScreenshots: fs.readdirSync(OUT_DIR).sort(),
        consoleErrors,
        maintenanceApiCheck: maintRes,
      },
      null,
      2,
    ),
  );

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
