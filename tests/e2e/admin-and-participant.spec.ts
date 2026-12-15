import { expect, test } from '@playwright/test';

test.describe('CRYPTIX Phase 03 Browser E2E Verification', () => {
  test('Admin Command Center login, event creation, CSV import, clue editor, and unified access', async ({
    browser,
  }) => {
    const consoleErrors: string[] = [];
    const serverErrors: string[] = [];

    const context = await browser.newContext();
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Initial unauthenticated /auth/admin/me check on /admin/login returns 401
        if (!text.includes('status of 401 (Unauthorized)')) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => {
      consoleErrors.push(err.message);
    });
    page.on('response', (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Admin login as dev_superadmin
    await page.goto('/admin/login');
    await page.getByPlaceholder('dev_superadmin').fill('dev_superadmin');
    await page.getByPlaceholder('••••••••••••').fill('CryptixDevAdmin!2026');
    await page.getByRole('button', { name: /Sign In to Command Console/i }).click();

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('complementary').getByText('COMMAND CENTER')).toBeVisible();
    await expect(page.getByRole('complementary').getByText('dev_superadmin')).toBeVisible();

    // Verify unified admin model: no role labels like SUPER_ADMIN or VIEWER
    await expect(page.locator('body')).not.toContainText('SUPER_ADMIN');
    await expect(page.locator('body')).not.toContainText('EVENT_ADMIN');

    // 2. Navigate to Competitions -> New Competition
    await page.getByRole('link', { name: 'Competitions' }).click();
    await expect(page).toHaveURL(/\/admin\/events/);
    await page.getByRole('link', { name: /New Competition/i }).click();
    await expect(page).toHaveURL(/\/admin\/events\/new/);

    const eventName = `PW E2E Event ${Date.now()}`;
    await page.getByPlaceholder('CRYPTIX 2026 Elimination Round').fill(eventName);
    await page.getByRole('button', { name: 'Create Competition' }).click();

    await expect(page).toHaveURL(/\/admin\/events\/[^/]+\/control$/);
    await expect(page.getByText('Competition Readiness Checklist')).toBeVisible();

    // 3. Navigate to Teams and perform CSV import
    await page.getByRole('link', { name: 'Teams' }).click();
    await expect(page).toHaveURL(/\/admin\/events\/[^/]+\/teams$/);
    await page.getByRole('button', { name: /Bulk CSV Import/i }).click();

    const csvPayload =
      'teamName,teamCode,participantCount\nPW Team One,PW-01,3\nPW Team Two,PW-02,4\n';
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'teams.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csvPayload, 'utf8'),
    });

    await expect(page.getByText('Valid: 2')).toBeVisible();
    await page.getByRole('button', { name: /Confirm Import \(2 Teams\)/i }).click();
    await expect(page.getByText(/Imported 2 teams/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Download Credentials CSV/i })).toBeVisible();

    // 4. Navigate to Challenges -> New Challenge -> Test Answer -> Publish
    await page.getByRole('link', { name: 'Challenges' }).click();
    await expect(page).toHaveURL(/\/admin\/events\/[^/]+\/clues$/);
    await page.getByRole('link', { name: /New Challenge/i }).click();

    const inputs = page.locator('form input[type="text"]');
    await inputs.first().fill('Playwright Forensic Challenge');
    await page.locator('form textarea').first().fill('Decode the test cipher.');
    await page.getByPlaceholder('primary-answer\nalternative-variant').fill('pw-secret\npw-alt');
    await page.getByRole('button', { name: 'Create Challenge' }).click();

    await expect(page).toHaveURL(/\/admin\/events\/[^/]+\/clues\/[^/]+$/);
    await page.getByPlaceholder('Enter candidate answer...').fill('  PW-ALT  ');
    await page.getByRole('button', { name: 'Test Answer' }).click();
    await expect(page.getByText(/ACCEPTED/)).toBeVisible();

    // 5. Verify second admin (dev_viewer) sees identical Command Center capabilities
    const context2 = await browser.newContext();
    const page2 = await context2.newPage();
    await page2.goto('/admin/login');
    await page2.getByPlaceholder('dev_superadmin').fill('dev_viewer');
    await page2.getByPlaceholder('••••••••••••').fill('CryptixDevAdmin!2026');
    await page2.getByRole('button', { name: /Sign In to Command Console/i }).click();
    await expect(page2).toHaveURL(/\/admin$/);
    await expect(page2.getByRole('link', { name: 'Event Control', exact: true })).toBeVisible();

    await context2.close();
    await context.close();

    expect(serverErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
