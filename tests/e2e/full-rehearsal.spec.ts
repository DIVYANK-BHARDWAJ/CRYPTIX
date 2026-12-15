import { expect, test } from '@playwright/test';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-artifacts/screenshots');

function loadEnv(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq !== -1 && !(t.slice(0, eq).trim() in process.env)) {
      process.env[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
    }
  }
}

loadEnv(path.resolve(process.cwd(), '.env'));

async function putMinioTestObject(storageKey: string, body: string): Promise<void> {
  const endpoint = (process.env.S3_ENDPOINT || 'http://localhost:9000').replace(/\/$/, '');
  const region = process.env.S3_REGION || 'us-east-1';
  const bucket = process.env.S3_BUCKET || 'cryptix-evidence';
  const accessKey = process.env.S3_ACCESS_KEY_ID || 'cryptix_minio_admin';
  const secretKey = process.env.S3_SECRET_ACCESS_KEY || 'cryptix_minio_secret_password';

  const url = new URL(`${endpoint}/${bucket}/${storageKey}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = crypto.createHash('sha256').update(body).digest('hex');

  const canonicalHeaders =
    `host:${url.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = ['PUT', url.pathname, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex'),
  ].join('\n');

  const hmac = (k: Buffer | string, d: string) => crypto.createHmac('sha256', k).update(d).digest();
  const sigKey = hmac(hmac(hmac(hmac(`AWS4${secretKey}`, dateStamp), region), 's3'), 'aws4_request');
  const sig = crypto.createHmac('sha256', sigKey).update(stringToSign).digest('hex');

  const res = await fetch(url.toString(), {
    method: 'PUT',
    headers: {
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${sig}`,
      'Content-Type': 'text/plain',
    },
    body,
  });
  if (!res.ok) throw new Error(`MinIO PUT failed: ${res.status}`);
}

test.describe('CRYPTIX Master Prompt 04 Complete Browser Rehearsal', () => {
  test('executes full 10-challenge organizer + participant lifecycle and captures screenshots', async ({
    browser,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();

    const teamCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const teamPage = await teamCtx.newPage();

    // 1. Capture Landing Page
    await teamPage.goto('/');
    await expect(teamPage.getByText('Every piece of evidence tells a story.')).toBeVisible();
    await teamPage.screenshot({ path: path.join(SCREENSHOT_DIR, '01-landing.png'), fullPage: true });

    // 2. Admin login & create 10-challenge event
    await adminPage.goto('/admin/login');
    await adminPage.getByPlaceholder('dev_superadmin').fill('dev_superadmin');
    await adminPage.getByPlaceholder('••••••••••••').fill('CryptixDevAdmin!2026');
    await adminPage.getByRole('button', { name: /Sign In to Command Console/i }).click();
    await expect(adminPage).toHaveURL(/\/admin$/);

    await adminPage.getByRole('link', { name: 'Competitions' }).click();
    await adminPage.getByRole('link', { name: /New Competition/i }).click();
    const evName = `Rehearsal Round ${Date.now()}`;
    await adminPage.getByPlaceholder('CRYPTIX 2026 Elimination Round').fill(evName);
    await adminPage.locator('input[type="number"]').nth(2).fill('1');
    await adminPage.getByRole('button', { name: 'Create Competition' }).click();
    await expect(adminPage).toHaveURL(/\/admin\/events\/[^/]+\/control$/);
    const eventId = adminPage.url().split('/events/')[1].split('/')[0];

    // 3. Import 2 teams via CSV
    await adminPage.getByRole('link', { name: 'Teams' }).click();
    await adminPage.getByRole('button', { name: /Bulk CSV Import/i }).click();
    const runTag = Date.now().toString().slice(-5);
    const rehCode1 = `REH-${runTag}-1`;
    const rehCode2 = `REH-${runTag}-2`;
    const csv = `teamName,teamCode,participantCount\nRehearsal Alpha,${rehCode1},3\nRehearsal Beta,${rehCode2},3\n`;
    await adminPage.locator('input[type="file"]').setInputFiles({
      name: 'teams.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf8'),
    });
    await expect(adminPage.getByText('Valid: 2')).toBeVisible();

    const importResPromise = adminPage.waitForResponse(
      (r) => r.url().includes('/admin/teams/import') && r.request().method() === 'POST',
    );
    await adminPage.getByRole('button', { name: /Confirm Import \(2 Teams\)/i }).click();
    const importRes = await importResPromise;
    const importBody = (await importRes.json()) as {
      credentials: Array<{ teamCode: string; credential: string }>;
    };
    const reh01Cred = importBody.credentials.find((c) => c.teamCode === rehCode1)!.credential;

    // 4. Create 10 challenges + upload verified MinIO fixtures via Prisma/API
    const adminCsrf = (await adminCtx.cookies()).find((c) => c.name === 'cryptix_admin_csrf')!.value;
    for (let i = 1; i <= 10; i++) {
      const createClueRes = await adminPage.request.post('http://localhost:5173/api/v1/admin/clues', {
        headers: { 'X-CSRF-Token': adminCsrf },
        data: {
          eventId,
          order: i,
          title: `Rehearsal Dossier ${String(i).padStart(2, '0')}`,
          questionText: `Examine artifact ${i} and submit the verification token.`,
          points: 100,
          acceptedAnswers: [`token-${i}`],
        },
      });
      expect(createClueRes.status()).toBe(201);
      const clue = (await createClueRes.json()) as { id: string };

      await adminPage.request.post(`http://localhost:5173/api/v1/admin/clues/${clue.id}/publish`, {
        headers: { 'X-CSRF-Token': adminCsrf },
      });

      // Attach 4 resource rows directly in cryptix_dev for readiness verification
      const { PrismaClient } = await import('@prisma/client');
      const p = new PrismaClient();
      for (let r = 1; r <= 4; r++) {
        const key = `rehearsal/${eventId}/clue-${i}-res-${r}.txt`;
        await putMinioTestObject(key, `Rehearsal evidence ${i}-${r}`);
        await p.resource.create({
          data: {
            clueId: clue.id,
            displayName: `Dossier-${i}-Artifact-${r}.txt`,
            originalFileName: `clue-${i}-res-${r}.txt`,
            storageKey: key,
            mimeType: 'text/plain',
            fileSizeBytes: 2048,
            sha256Checksum: 'c'.repeat(64),
          },
        });
      }
      await p.$disconnect();
    }

    // Ensure no other LIVE event blocks start in cryptix_dev
    const { PrismaClient } = await import('@prisma/client');
    const prismaDirect = new PrismaClient();
    await prismaDirect.event.updateMany({
      where: { id: { not: eventId }, status: { in: ['LIVE', 'PAUSED'] } },
      data: { status: 'FINISHED' },
    });
    await prismaDirect.$disconnect();

    // 5. Prepare event in Event Control UI
    await adminPage.goto(`/admin/events/${eventId}/control`);
    await expect(adminPage.getByRole('button', { name: 'Prepare Event' })).toBeEnabled();
    await adminPage.getByRole('button', { name: 'Prepare Event' }).click();
    await expect(adminPage.getByRole('button', { name: 'Start Competition' })).toBeVisible();

    // 6. Participant Login -> Waiting Lobby
    await teamPage.goto('/play/login');
    await teamPage.screenshot({ path: path.join(SCREENSHOT_DIR, '02-team-login.png'), fullPage: true });
    await teamPage.getByLabel('Team Code').fill(rehCode1);
    await teamPage.locator('#team-credential-input').fill(reh01Cred);
    await teamPage.getByRole('button', { name: /Authenticate Team/i }).click();

    await expect(teamPage).toHaveURL(/\/play\/lobby$/);
    await expect(teamPage.getByText('Investigation Staging Lobby')).toBeVisible();
    await teamPage.screenshot({ path: path.join(SCREENSHOT_DIR, '03-waiting-lobby.png'), fullPage: true });

    // 7. Admin starts competition -> Participant auto-transitions to /play/investigation
    await adminPage.getByRole('button', { name: 'Start Competition' }).click();
    await adminPage.getByRole('button', { name: /Confirm start/i }).click();

    await expect(teamPage).toHaveURL(/\/play\/investigation$/, { timeout: 15_000 });
    await expect(teamPage.getByText('Rehearsal Dossier 01')).toBeVisible();
    await teamPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '04-investigation-workspace.png'),
      fullPage: true,
    });

    // 8. Wrong answer then correct answer
    await teamPage.getByLabel(/Submit Decoded Answer/i).fill('wrong-guess');
    await teamPage.getByRole('button', { name: /Submit Investigation/i }).click();
    await expect(teamPage.getByText(/Investigation could not be verified/i)).toBeVisible();
    await teamPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '05-incorrect-feedback.png'),
      fullPage: true,
    });

    await teamPage.waitForTimeout(3100);
    await teamPage.getByLabel(/Submit Decoded Answer/i).fill('token-1');
    await teamPage.getByRole('button', { name: /Submit Investigation/i }).click();
    await expect(teamPage.getByText(/Evidence verified/i)).toBeVisible();
    await expect(teamPage.getByText('Rehearsal Dossier 02')).toBeVisible();
    await teamPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '06-correct-feedback.png'),
      fullPage: true,
    });

    // 9. Pause & Resume
    await adminPage.getByRole('button', { name: 'Pause Competition' }).click();
    await adminPage.getByPlaceholder(/Operational reason/i).fill('Rehearsal pause');
    await adminPage.getByRole('button', { name: /Confirm pause/i }).click();
    await expect(adminPage.getByRole('button', { name: 'Resume Competition' })).toBeVisible();

    await teamPage.bringToFront();
    await teamPage.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(
      teamPage.getByRole('heading', { name: 'Investigation Temporarily Paused' }),
    ).toBeVisible({
      timeout: 20_000,
    });
    await teamPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '07-paused-competition.png'),
      fullPage: true,
    });

    await adminPage.bringToFront();
    await adminPage.getByRole('button', { name: 'Resume Competition' }).click();
    await expect(adminPage.getByRole('button', { name: 'Pause Competition' })).toBeVisible();

    await teamPage.bringToFront();
    await teamPage.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(teamPage.getByText('Rehearsal Dossier 02')).toBeVisible({ timeout: 20_000 });

    // Mobile viewport screenshot
    await teamPage.setViewportSize({ width: 390, height: 844 });
    await teamPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '11-mobile-investigation.png'),
      fullPage: true,
    });
    await teamPage.setViewportSize({ width: 1440, height: 900 });

    // 10. Solve remaining clues 2..10
    for (let i = 2; i <= 10; i++) {
      await expect(teamPage.getByText(`Rehearsal Dossier ${String(i).padStart(2, '0')}`)).toBeVisible();
      await teamPage.getByLabel(/Submit Decoded Answer/i).fill(`token-${i}`);
      await teamPage.getByRole('button', { name: /Submit Investigation/i }).click();
    }

    await expect(teamPage).toHaveURL(/\/play\/completed$/, { timeout: 15_000 });
    await expect(teamPage.getByText('All Required Evidence Verified')).toBeVisible();
    await teamPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '08-completion-screen.png'),
      fullPage: true,
    });

    // 11. Admin ends competition -> views Leaderboard -> publishes results
    await adminPage.getByRole('button', { name: 'End Competition' }).click();
    await adminPage.getByPlaceholder(/Operational reason/i).fill('Rehearsal complete');
    await adminPage.getByRole('button', { name: /Confirm end/i }).click();

    await adminPage.getByRole('link', { name: 'Leaderboard' }).click();
    await expect(adminPage.getByText('FINALIZED', { exact: true })).toBeVisible({ timeout: 10_000 });
    await adminPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '09-admin-leaderboard.png'),
      fullPage: true,
    });

    await adminPage.getByRole('button', { name: /Publish Results/i }).click();
    await adminPage.getByRole('button', { name: 'Confirm Publish' }).click();
    await expect(adminPage.getByText('PUBLISHED', { exact: true })).toBeVisible();

    // 12. Participant views published official results
    await teamPage.goto('/play/results');
    await expect(teamPage.getByText(/OFFICIAL RESULT \/\/ QUALIFIED/i)).toBeVisible();
    await teamPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '10-participant-results.png'),
      fullPage: true,
    });

    await adminCtx.close();
    await teamCtx.close();
  });
});
