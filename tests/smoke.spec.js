import { test, expect } from '@playwright/test';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';

test.describe('Timecard smoke', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BASE + '/?r=' + Date.now() + '#/login');
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.reload({ waitUntil: 'load' });
  });

  test('employee clocks in', async ({ page }) => {
    await page.click('button[data-user="employee"]');
    await page.click('#loginSubmit');
    await expect(page).toHaveURL(/#\/dashboard/);

    // clock in requires a photo
    const buffer = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.click('button:has-text("Clock in")'),
    ]);
    await chooser.setFiles({ name: 'photo.png', mimeType: 'image/png', buffer });
    await expect(page.locator('text=Clocked in at')).toBeVisible({ timeout: 10000 });
  });

  test('manager approves leave', async ({ page }) => {
    await page.click('button[data-user="manager"]');
    await page.click('#loginSubmit');
    await expect(page).toHaveURL(/#\/dashboard/);

    await page.goto(BASE + '/?r=' + Date.now() + '#/leave');
    const teamTab = page.locator('button:has-text("Team requests")');
    if (await teamTab.count()) await teamTab.click();

    const approve = page.locator('button:has-text("Approve")').first();
    if (await approve.count()) {
      await approve.click();
      await page.click('#decideConfirm');
      await expect(page.locator('text=Leave approved')).toBeVisible({ timeout: 10000 });
    }
  });
});