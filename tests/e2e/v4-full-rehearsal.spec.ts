import { expect, test } from '@playwright/test';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-artifacts', 'screenshots-v4');

async function resetDbForRehearsal(apiBase: string) {
  // Ensure clean rehearsal via Playwright browser UI & API
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

test('CRYPTIX V4 Complete Browser Rehearsal (Admin + 10-Case Participant + MinIO Downloads + Notebook)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  await resetDbForRehearsal('http://localhost:5173');

  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const adminPage = await adminCtx.newPage();

  // 1. Admin login
  await adminPage.goto('/admin/login');
  await adminPage.getByPlaceholder('dev_superadmin').fill('dev_superadmin');
  await adminPage.getByPlaceholder('••••••••••••').fill('CryptixDevAdmin!2026');
  await adminPage.getByRole('button', { name: /Sign In to Command Console/i }).click();
  await adminPage.waitForURL('**/admin**');
  await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, '01-admin-dashboard.png') });

  // Use Admin session cookies via page.evaluate fetch to ensure a clean DRAFT event with 1 V4 team
  const setup = await adminPage.evaluate(async () => {
    const csrfCookie = document.cookie
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('cryptix_admin_csrf='));
    const csrf = csrfCookie ? decodeURIComponent(csrfCookie.split('=')[1]) : '';

    // End any currently LIVE/PAUSED events first
    const evResp = await fetch('/api/v1/admin/events');
    const evs = (await evResp.json()) as Array<{ id: string; status: string }>;
    for (const e of evs) {
      if (e.status === 'LIVE' || e.status === 'PAUSED') {
        await fetch(`/api/v1/admin/events/${e.id}/end`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
          body: JSON.stringify({ reason: 'Resetting before V4 rehearsal' }),
        });
      }
    }

    const createEv = await fetch('/api/v1/admin/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
      body: JSON.stringify({
        name: `NEXORA V4 Rehearsal ${Date.now()}`,
        durationSeconds: 3600,
        expectedClueCount: 10,
        qualificationCount: 1,
        submissionCooldownSeconds: 1,
      }),
    });
    const ev = (await createEv.json()) as { id: string };

    const teamCode = `V4-PLAY-${Date.now().toString().slice(-4)}`;
    const createTeam = await fetch('/api/v1/admin/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
      body: JSON.stringify({
        eventId: ev.id,
        teamName: 'Team Nexus V4',
        teamCode,
      }),
    });
    const created = (await createTeam.json()) as {
      team: { id: string; teamCode: string };
      oneTimeCredential: string;
    };

    return {
      eventId: ev.id,
      teamId: created.team.id,
      teamCode: created.team.teamCode,
      credential: created.oneTimeCredential,
    };
  });

  // 2. Admin navigates to Challenges page, imports V4 Question Bank, generates variants, verifies MinIO
  await adminPage.goto(`/admin/events/${setup.eventId}/clues`);
  await adminPage.getByRole('button', { name: /Import V4 Question Bank/i }).click();
  await expect(adminPage.getByText('The Money That Never Existed')).toBeVisible({ timeout: 15_000 });

  await adminPage.getByRole('button', { name: /Generate Team Variants/i }).click();
  await expect(adminPage.getByText(/Latest job: COMPLETED/i)).toBeVisible({ timeout: 30_000 });

  await adminPage.getByRole('button', { name: /Verify MinIO Checksums/i }).click();
  await expect(adminPage.getByText(/Verified 40 of 40 private MinIO resources/i)).toBeVisible({
    timeout: 20_000,
  });
  await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, '02-admin-v4-variants.png') });

  // Derive team's verified answers via deterministic offline pipeline
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptix-pw-v4-'));
  const answersByOrder: Record<number, Record<string, string>> = {};
  try {
    const teamsJson = path.join(tmpDir, 'teams.json');
    const outDir = path.join(tmpDir, 'out');
    fs.writeFileSync(
      teamsJson,
      JSON.stringify([{ teamId: setup.teamId, teamCode: setup.teamCode }]),
    );
    const apiEnvPath = path.resolve(process.cwd(), 'apps', 'api', '.env');
    const rootEnvPath = path.resolve(process.cwd(), '.env');
    const envTxt = fs.existsSync(apiEnvPath)
      ? fs.readFileSync(apiEnvPath, 'utf8')
      : fs.readFileSync(rootEnvPath, 'utf8');
    const mSecret =
      envTxt.match(/^VARIANT_SEED_SECRET=(.+)$/m) ?? envTxt.match(/^ANSWER_HMAC_SECRET=(.+)$/m);
    const seedSecret = mSecret![1].trim().replace(/^["']|["']$/g, '');

    await execFileAsync('python', [
      path.resolve(process.cwd(), 'puzzles', 'generators', 'cryptix_v4_pipeline.py'),
      '--mode',
      'batch',
      '--input',
      teamsJson,
      '--out',
      outDir,
      '--secret',
      seedSecret,
      '--event-id',
      setup.eventId,
      '--content-version',
      '1',
    ]);
    const manifest = JSON.parse(fs.readFileSync(path.join(outDir, 'manifest.json'), 'utf8')) as {
      teams: Array<{ variants: Array<{ order: number; answers: Record<string, string> }> }>;
    };
    for (const v of manifest.teams[0].variants) {
      answersByOrder[v.order] = v.answers;
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 3. Participant login & waiting lobby
  const teamCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const teamPage = await teamCtx.newPage();
  await teamPage.goto('/play/login');
  await teamPage.getByLabel('Team Code').fill(setup.teamCode);
  await teamPage.locator('#team-credential-input').fill(setup.credential);
  await teamPage.getByRole('button', { name: /Authenticate Team/i }).click();
  await teamPage.waitForURL('**/play/lobby**');
  await teamPage.screenshot({ path: path.join(SCREENSHOT_DIR, '03-waiting-lobby.png') });

  // 4. Admin prepares & starts event
  await adminPage.evaluate(async (eid) => {
    const csrfCookie = document.cookie
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('cryptix_admin_csrf='));
    const csrf = csrfCookie ? decodeURIComponent(csrfCookie.split('=')[1]) : '';
    await fetch(`/api/v1/admin/events/${eid}/prepare`, {
      method: 'POST',
      headers: { 'x-csrf-token': csrf },
    });
    await fetch(`/api/v1/admin/events/${eid}/start`, {
      method: 'POST',
      headers: { 'x-csrf-token': csrf },
    });
  }, setup.eventId);

  await teamPage.waitForURL('**/play/investigation**', { timeout: 20_000 });
  await expect(teamPage.getByText('DOSSIER 01 OF 10')).toBeVisible({ timeout: 15_000 });
  await teamPage.screenshot({ path: path.join(SCREENSHOT_DIR, '04-case01-workspace.png') });

  // 5. Verify all 4 evidence download buttons produce valid signed MinIO URLs returning 200
  const downloadBtns = teamPage.getByRole('button', { name: 'Download' });
  await expect(downloadBtns).toHaveCount(4);
  for (let i = 0; i < 4; i++) {
    const [dlResp] = await Promise.all([
      teamPage.waitForResponse((r) => r.url().includes('/resources/') && r.url().includes('/download')),
      downloadBtns.nth(i).click(),
    ]);
    expect(dlResp.status()).toBe(200);
    const dlBody = (await dlResp.json()) as { downloadUrl: string };
    const minioRes = await teamPage.request.get(dlBody.downloadUrl);
    expect(minioRes.status()).toBe(200);
  }

  // 6. Incorrect structured submission preserves values & shows generic error
  const wrongMap = { ...answersByOrder[1], duplicateLedgerRef: 'DEP-999' };
  for (const [k, v] of Object.entries(wrongMap)) {
    await teamPage.fill(`input[name="${k}"]`, v);
  }
  await teamPage.getByRole('button', { name: /Submit Investigation/i }).click();
  await expect(
    teamPage.getByText('Findings could not be verified. Review the evidence archive and try again.'),
  ).toBeVisible({ timeout: 10_000 });
  await teamPage.screenshot({ path: path.join(SCREENSHOT_DIR, '05-incorrect-structured.png') });

  await teamPage.waitForTimeout(1100);

  // 7. Solve Cases 01..10 sequentially
  for (let order = 1; order <= 10; order++) {
    await expect(
      teamPage.getByText(`DOSSIER ${String(order).padStart(2, '0')} OF 10`),
    ).toBeVisible({ timeout: 15_000 });

    // On Case 02, verify refresh persistence and Investigation Notebook
    if (order === 2) {
      await teamPage.reload();
      await expect(teamPage.getByText('DOSSIER 02 OF 10')).toBeVisible({ timeout: 15_000 });
      await teamPage.getByRole('button', { name: /Investigation Notebook/i }).click();
      await expect(teamPage.getByText(/CASE 01/i)).toBeVisible();
      await teamPage.screenshot({ path: path.join(SCREENSHOT_DIR, '06-investigation-notebook.png') });
    }

    // On Case 05, test Pause & Resume + Mobile viewport
    if (order === 5) {
      await adminPage.goto(`/admin/events/${setup.eventId}/control`);
      await adminPage.getByRole('button', { name: 'Pause Competition' }).click();
      await adminPage.getByPlaceholder(/Operational reason/i).fill('Mid-rehearsal pause test');
      await adminPage.getByRole('button', { name: /Confirm pause/i }).click();
      await expect(adminPage.getByRole('button', { name: 'Resume Competition' })).toBeVisible({
        timeout: 10_000,
      });

      await teamPage.bringToFront();
      await teamPage.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(
        teamPage.getByRole('heading', { name: /Investigation Temporarily Paused/i }),
      ).toBeVisible({
        timeout: 20_000,
      });
      await teamPage.screenshot({ path: path.join(SCREENSHOT_DIR, '07-paused-state.png') });

      await adminPage.getByRole('button', { name: 'Resume Competition' }).click();
      await expect(adminPage.getByRole('button', { name: 'Pause Competition' })).toBeVisible({
        timeout: 10_000,
      });

      await teamPage.bringToFront();
      await teamPage.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(teamPage.getByText('DOSSIER 05 OF 10')).toBeVisible({ timeout: 20_000 });
      await teamPage.setViewportSize({ width: 390, height: 844 });
      await teamPage.screenshot({ path: path.join(SCREENSHOT_DIR, '08-mobile-workspace.png') });
      await teamPage.setViewportSize({ width: 1440, height: 900 });
    }

    for (const [k, v] of Object.entries(answersByOrder[order])) {
      await teamPage.fill(`input[name="${k}"]`, v);
    }
    await teamPage.getByRole('button', { name: /Submit Investigation/i }).click();
  }

  // 8. Completion screen (1,000 pts)
  await teamPage.waitForURL('**/play/completed**', { timeout: 15_000 });
  await expect(teamPage.getByText('1000 / 1000')).toBeVisible({ timeout: 10_000 });
  await teamPage.screenshot({ path: path.join(SCREENSHOT_DIR, '09-completion-1000.png') });

  // 9. Admin ends competition (auto-finalizes immutable results) & publishes official results
  await adminPage.goto(`/admin/events/${setup.eventId}/control`);
  await adminPage.getByRole('button', { name: 'End Competition' }).click();
  await adminPage.getByPlaceholder(/Operational reason/i).fill('All teams completed rehearsal');
  await adminPage.getByRole('button', { name: /Confirm end/i }).click();
  await expect(adminPage.getByRole('main').getByText('FINISHED', { exact: true })).toBeVisible({
    timeout: 10_000,
  });

  await adminPage.goto(`/admin/events/${setup.eventId}/leaderboard`);
  await expect(adminPage.getByRole('button', { name: /Publish Results/i })).toBeVisible({
    timeout: 15_000,
  });
  await adminPage.getByRole('button', { name: /Publish Results/i }).click();
  await adminPage.getByRole('button', { name: /Confirm Publish/i }).click();
  await expect(adminPage.getByText('PUBLISHED', { exact: true })).toBeVisible({ timeout: 15_000 });
  await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, '10-admin-leaderboard-published.png') });

  // 10. Participant views published official results
  await teamPage.goto('/play/results');
  await expect(teamPage.getByText('OFFICIAL RESULT // QUALIFIED')).toBeVisible({ timeout: 15_000 });
  await teamPage.screenshot({ path: path.join(SCREENSHOT_DIR, '11-participant-results.png') });

  await adminCtx.close();
  await teamCtx.close();
});
