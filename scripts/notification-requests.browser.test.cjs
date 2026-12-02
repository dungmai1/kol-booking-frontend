const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, expect } = require('@playwright/test');

test('notification list shares the header count across filtering and marking all read', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addInitScript(() => localStorage.setItem('kol_access_token', 'fixture'));
  let counts = 0, writes = 0, filtered = 0;
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url());
    let data = {};
    if (url.pathname.endsWith('/users/me')) data = { id: 3, email: 'viewer@example.test', role: 'ADMIN', emailVerified: true, status: 'ACTIVE' };
    if (url.pathname.endsWith('/unread-count')) { counts++; data = { count: 2 }; }
    if (url.pathname.endsWith('/read-all')) writes++;
    if (url.pathname.endsWith('/notifications/me')) {
      if (url.searchParams.has('unreadOnly')) filtered++;
      data = { content: [], totalPages: 1, totalElements: 0 };
    }
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto((process.env.KOL_TEST_ORIGIN || 'http://localhost:3000') + '/notifications');
  await expect(page.getByText('Bạn có 2 thông báo chưa đọc')).toBeVisible();
  await page.getByRole('button', { name: /^Chưa đọc/ }).click();
  await expect.poll(() => filtered).toBe(1);
  await page.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }).click();
  await expect(page.getByText('Bạn đã đọc tất cả thông báo')).toBeVisible();
  await expect.poll(() => filtered).toBe(2);
  assert.equal(writes, 1);
  assert.equal(counts, 1);
});
