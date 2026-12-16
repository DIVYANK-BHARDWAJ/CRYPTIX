import { expect, test } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import * as crypto from 'node:crypto';
import * as path from 'node:path';

async function putMinioText(key: string, body: string) {
  const endpoint = process.env.S3_ENDPOINT || 'http://127.0.0.1:9000';
  const bucket = process.env.S3_BUCKET || 'cryptix-evidence';
  const accessKey = process.env.S3_ACCESS_KEY_ID || 'cryptix_minio';
  const secretKey = process.env.S3_SECRET_ACCESS_KEY || 'cryptix_minio_secret_2026';
  const region = process.env.S3_REGION || 'us-east-1';
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = crypto.createHash('sha256').update(body, 'utf8').digest('hex');
  const url = new URL(`${endpoint.replace(/\/$/, '')}/${bucket}/${key}`);
  const canonicalHeaders = `host:${url.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = `PUT\n${url.pathname}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${crypto.createHash('sha256').update(canonicalRequest).digest('hex')}`;
  const hmac = (k: Buffer | string, d: string) => crypto.createHmac('sha256', k).update(d).digest();
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretKey}`, dateStamp), region), 's3'), 'aws4_request');
  const sig = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');
  const res = await fetch(url.toString(), {
    method: 'PUT',
    headers: {
      'Content-Type': 'text/plain',
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      Authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${sig}`,
    },
    body,
  });
  if (!res.ok) throw new Error(`MinIO PUT failed: ${res.status}`);
  return payloadHash;
}

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs', 'screenshots');

test.describe('CRYPTIX Self-Service Registration & Collaborative Gameplay (Browser)', () => {
  test('creator creates team, teammate joins in separate browser, admin freezes & starts, both share progress', async ({
    browser,
  }) => {
    const prismaDirect = new PrismaClient();
    await prismaDirect.event.updateMany({
      where: { status: { in: ['LIVE', 'PAUSED'] } },
      data: { status: 'FINISHED' },
    });
    await prismaDirect.$disconnect();
    const adminCtx = await browser.newContext();
    const creatorCtx = await browser.newContext();
    const mateCtx = await browser.newContext();

    const adminPage = await adminCtx.newPage();
    const creatorPage = await creatorCtx.newPage();
    const matePage = await mateCtx.newPage();

    const runId = Date.now().toString().slice(-6);
    const eventName = `Collab Reg Event ${runId}`;

    // 1. Admin login & create event + 1 clue + open registration
    await adminPage.goto('/admin/login');
    await adminPage.getByPlaceholder('dev_superadmin').fill('dev_superadmin');
    await adminPage.getByPlaceholder('••••••••••••').fill('CryptixDevAdmin!2026');
    await adminPage.getByRole('button', { name: /Sign In to Command Console/i }).click();
    await adminPage.waitForURL('**/admin**');

    const { eventId: createdEventId, clueId: createdClueId } = await adminPage.evaluate(async (name) => {
      const csrf = document.cookie
        .split(';')
        .map((c) => c.trim())
        .find((c) => c.startsWith('cryptix_admin_csrf='))
        ?.split('=')[1];
      const evRes = await fetch('/api/v1/admin/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf ?? '' },
        body: JSON.stringify({
          name,
          durationSeconds: 3600,
          expectedClueCount: 1,
          qualificationCount: 1,
        }),
      });
      const ev = (await evRes.json()) as { id: string };

      const clueRes = await fetch('/api/v1/admin/clues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf ?? '' },
        body: JSON.stringify({
          eventId: ev.id,
          order: 1,
          title: 'Collaborative Case 01',
          questionText: 'Submit collab-token-1 to verify shared team progression.',
          points: 100,
          acceptedAnswers: ['collab-token-1'],
        }),
      });
      if (!clueRes.ok) throw new Error(`Create clue failed: ${await clueRes.text()}`);
      const clue = (await clueRes.json()) as { id: string };
      const pubRes = await fetch(`/api/v1/admin/clues/${clue.id}/publish`, {
        method: 'POST',
        headers: { 'x-csrf-token': csrf ?? '' },
      });
      if (!pubRes.ok) throw new Error(`Publish clue failed: ${await pubRes.text()}`);

      await fetch(`/api/v1/admin/events/${ev.id}/registration/config`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf ?? '' },
        body: JSON.stringify({
          registrationStatus: 'OPEN',
          minTeamSize: 2,
          maxTeamSize: 4,
        }),
      });
      return { eventId: ev.id, clueId: clue.id };
    }, eventName);

    const prismaRes = new PrismaClient();
    const dbClue = await prismaRes.clue.findFirstOrThrow({
      where: { eventId: createdEventId, order: 1 },
      select: { id: true },
    });
    const resourceRows = [];
    for (let i = 1; i <= 4; i++) {
      const storageKey = `collab-e2e/${createdEventId}/evidence-${i}.txt`;
      const content = `Evidence File ${i} for ${createdEventId}`;
      const sha256Checksum = await putMinioText(storageKey, content);
      resourceRows.push({
        clueId: dbClue.id,
        displayName: `Evidence File ${i}`,
        originalFileName: `evidence-${i}.txt`,
        storageKey,
        mimeType: 'text/plain',
        fileSizeBytes: Buffer.byteLength(content),
        sha256Checksum,
      });
    }
    await prismaRes.resource.createMany({ data: resourceRows });
    await prismaRes.$disconnect();

    // 2. Creator opens /play/register -> /play/create-team
    await creatorPage.goto('/play/register');
    await expect(creatorPage.getByText('Participant Access Gateway')).toBeVisible();
    await creatorPage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'reg-01-gateway.png'),
      fullPage: true,
    });

    await creatorPage.getByRole('link', { name: /Create Team/i }).click();
    await creatorPage.waitForURL('**/play/create-team');
    await creatorPage.locator('#create-team-name').fill(`Collab Unit ${runId}`);
    await creatorPage.locator('#create-full-name').fill('Creator Alpha');
    await creatorPage.locator('#create-email').fill(`creator-${runId}@nexora.test`);
    await creatorPage.locator('#create-password').fill('CollabPass123!');
    await creatorPage.locator('#create-confirm-password').fill('CollabPass123!');
    await creatorPage.getByRole('button', { name: /Create Team/i }).click();

    await expect(creatorPage.getByText('TEAM REGISTERED')).toBeVisible({ timeout: 10_000 });
    const inviteCode = (await creatorPage.locator('span.tracking-widest').textContent())?.trim() ?? '';
    expect(inviteCode).toMatch(/^CRX-[A-Z0-9]{8}$/);
    await creatorPage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'reg-02-team-created.png'),
      fullPage: true,
    });

    await creatorPage.getByRole('button', { name: /Continue to Waiting Lobby/i }).click();
    await creatorPage.waitForURL('**/play/lobby');

    // 3. Teammate joins via /play/join-team in separate browser context
    await matePage.goto('/play/join-team');
    await matePage.locator('#join-invite-code').fill(inviteCode);
    await matePage.locator('#join-full-name').fill('Teammate Beta');
    await matePage.locator('#join-email').fill(`mate-${runId}@nexora.test`);
    await matePage.locator('#join-password').fill('CollabPass123!');
    await matePage.locator('#join-confirm-password').fill('CollabPass123!');
    await matePage.getByRole('button', { name: /Join Team/i }).click();
    await matePage.waitForURL('**/play/team');

    await expect(matePage.getByText('2 / 4')).toBeVisible();
    await expect(matePage.getByText('ELIGIBLE')).toBeVisible();
    await matePage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'reg-03-team-roster.png'),
      fullPage: true,
    });
    await matePage.getByRole('link', { name: /Open Waiting Lobby/i }).click();
    await matePage.waitForURL('**/play/lobby');
    await expect(matePage.getByText(/Team Roster \(2\/4/i)).toBeVisible();
    await matePage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'reg-04-lobby-roster.png'),
      fullPage: true,
    });

    // 4. Admin freezes registration, prepares & starts event
    await adminPage.evaluate(async (evId) => {
      const csrf = document.cookie
        .split(';')
        .map((c) => c.trim())
        .find((c) => c.startsWith('cryptix_admin_csrf='))
        ?.split('=')[1];
      const freezeRes = await fetch(`/api/v1/admin/events/${evId}/registration/config`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf ?? '' },
        body: JSON.stringify({ registrationStatus: 'FROZEN' }),
      });
      if (!freezeRes.ok) throw new Error(`Freeze failed: ${freezeRes.status}`);
      const prepRes = await fetch(`/api/v1/admin/events/${evId}/prepare`, {
        method: 'POST',
        headers: { 'x-csrf-token': csrf ?? '' },
      });
      if (!prepRes.ok) throw new Error(`Prepare failed: ${await prepRes.text()}`);
      const startRes = await fetch(`/api/v1/admin/events/${evId}/start`, {
        method: 'POST',
        headers: { 'x-csrf-token': csrf ?? '' },
      });
      if (!startRes.ok) throw new Error(`Start failed: ${await startRes.text()}`);
    }, createdEventId);

    // 5. Both members enter investigation workspace; Creator solves -> Teammate sees completion
    await creatorPage.reload();
    await creatorPage.waitForURL('**/play/investigation', { timeout: 15_000 });
    await matePage.reload();
    await matePage.waitForURL('**/play/investigation', { timeout: 15_000 });

    await creatorPage.getByLabel(/Submit Your Findings/i).fill('collab-token-1');
    await creatorPage.getByRole('button', { name: /Submit Investigation/i }).click();
    await creatorPage.waitForURL('**/play/completed', { timeout: 15_000 });

    await matePage.reload();
    await matePage.waitForURL('**/play/completed', { timeout: 15_000 });
    await expect(matePage.getByText(/100/)).toBeVisible();

    await adminCtx.close();
    await creatorCtx.close();
    await mateCtx.close();
  });
});
