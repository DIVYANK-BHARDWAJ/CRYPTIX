import { chromium } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import * as fs from 'node:fs';
import * as path from 'node:path';

const FRONTEND_URL = 'https://cryptix-frontend.onrender.com';
const API_BASE = 'https://cryptix-api.onrender.com/api/v1';
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs', 'screenshots');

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

async function main() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const env = loadProdEnv();
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  const runId = Date.now().toString().slice(-6);
  const tempAdminUser = `cloud_ui_admin_${runId}`;
  const tempAdminPass = `CloudUiPass!${runId}`;
  let tempAdminId = '';
  let eventId = '';

  const browser = await chromium.launch({ headless: true });
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];

  try {
    const hash = await argon2.hash(tempAdminPass, { type: argon2.argon2id });
    const adminRow = await prisma.adminUser.create({
      data: { username: tempAdminUser, passwordHash: hash, isActive: true },
    });
    tempAdminId = adminRow.id;

    // Desktop Admin Context
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    adminPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`admin:${msg.text()}`);
    });
    adminPage.on('requestfailed', (req) => {
      failedRequests.push(`admin:${req.url()}:${req.failure()?.errorText ?? 'failed'}`);
    });

    await adminPage.goto(`${FRONTEND_URL}/`, { waitUntil: 'networkidle' });
    await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'cloud-01-landing.png'), fullPage: true });

    await adminPage.goto(`${FRONTEND_URL}/admin/login`, { waitUntil: 'networkidle' });
    await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'cloud-02-admin-login.png'), fullPage: true });

    await adminPage.getByPlaceholder('dev_superadmin').fill(tempAdminUser);
    await adminPage.getByPlaceholder('••••••••••••').fill(tempAdminPass);
    await adminPage.getByRole('button', { name: /Sign In to Command Console/i }).click();
    await adminPage.waitForURL('**/admin**', { timeout: 15000 });
    await adminPage.reload({ waitUntil: 'networkidle' }); // Verify session persists after refresh!
    if (!adminPage.url().includes('/admin') || adminPage.url().includes('/admin/login')) {
      throw new Error(`Admin session did not persist after refresh: ${adminPage.url()}`);
    }
    await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'cloud-03-admin-dashboard.png'), fullPage: true });

    // Create isolated synthetic event & open registration via API in browser (verifies cross-origin CSRF + cookies in real Chromium!)
    eventId = await adminPage.evaluate(async ({ apiBase, rid }) => {
      // Trigger CSRF header refresh via /auth/admin/me
      const meRes = await fetch(`${apiBase}/auth/admin/me`, { credentials: 'include' });
      const csrf = meRes.headers.get('X-CSRF-Token') || '';
      const evRes = await fetch(`${apiBase}/admin/events`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ name: `Cloud UI Verify ${rid}`, durationSeconds: 3600, expectedClueCount: 10, qualificationCount: 1 }),
      });
      if (!evRes.ok) throw new Error(`Create event in browser failed: ${evRes.status} ${await evRes.text()}`);
      const ev = (await evRes.json()) as { id: string };
      const regRes = await fetch(`${apiBase}/admin/events/${ev.id}/registration/config`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ registrationStatus: 'OPEN', minTeamSize: 1, maxTeamSize: 4 }),
      });
      if (!regRes.ok) throw new Error(`Open reg in browser failed: ${regRes.status}`);
      return ev.id;
    }, { apiBase: API_BASE, rid: runId });

    // Mobile Participant Context
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileCtx.newPage();
    mobilePage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`mobile:${msg.text()}`);
    });

    await mobilePage.goto(`${FRONTEND_URL}/play/register`, { waitUntil: 'networkidle' });
    await mobilePage.screenshot({ path: path.join(SCREENSHOT_DIR, 'cloud-04-mobile-register.png'), fullPage: true });

    await mobilePage.getByRole('link', { name: /Create Team/i }).click();
    await mobilePage.waitForURL('**/play/create-team');
    await mobilePage.locator('#create-team-name').fill(`Cloud Mobile ${runId}`);
    await mobilePage.locator('#create-full-name').fill('Mobile Lead');
    await mobilePage.locator('#create-email').fill(`mobile-${runId}@cloudverify.test`);
    await mobilePage.locator('#create-password').fill('MobilePass123!');
    await mobilePage.locator('#create-confirm-password').fill('MobilePass123!');
    await mobilePage.getByRole('button', { name: /Create Team/i }).click();
    await mobilePage.getByText('TEAM REGISTERED').waitFor({ timeout: 15000 });
    await mobilePage.screenshot({ path: path.join(SCREENSHOT_DIR, 'cloud-05-mobile-team-created.png'), fullPage: true });

    await mobilePage.getByRole('button', { name: /Continue to Waiting Lobby/i }).click();
    await mobilePage.waitForURL('**/play/lobby', { timeout: 10000 });
    await mobilePage.reload({ waitUntil: 'networkidle' }); // Verify participant session persists after refresh!
    if (!mobilePage.url().includes('/play/lobby')) {
      throw new Error(`Participant session did not persist after refresh: ${mobilePage.url()}`);
    }
    await mobilePage.screenshot({ path: path.join(SCREENSHOT_DIR, 'cloud-06-mobile-lobby.png'), fullPage: true });

    console.log(JSON.stringify({ liveBrowserPassed: true, consoleErrorsCount: consoleErrors.length, failedRequestsCount: failedRequests.length, consoleErrors, failedRequests }));
  } finally {
    await browser.close();
    if (eventId) {
      await prisma.session.deleteMany({ where: { team: { eventId } } });
      await prisma.teamMember.deleteMany({ where: { eventId } });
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
