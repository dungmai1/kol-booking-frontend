// Fixtures that used to crash a whole page. Run against a build: KOL_TEST_ORIGIN=http://localhost:3000
const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, expect } = require('@playwright/test');

const origin = process.env.KOL_TEST_ORIGIN || 'http://localhost:3000';
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const ok = (route, data) => route.fulfill({
  json: { success: true, data },
  headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
});
const empty = { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 };

async function open(t, path, answer, { admin = false } = {}) {
  const context = await browser.newContext(admin ? { storageState: { cookies: [], origins: [{ origin, localStorage: [
    { name: 'kol_access_token', value: 'a' }, { name: 'kol_refresh_token', value: 'r' },
  ] }] } } : {});
  t.after(() => context.close());
  await context.route('**/api/v1/**', (route) => {
    const p = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (p === '/users/me') {
      return ok(route, { userId: 1, id: 1, email: 'admin@example.test', role: 'ADMIN', status: 'ACTIVE', emailVerified: true });
    }
    const data = answer(p);
    return ok(route, data === undefined ? empty : data);
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(origin + path);
  return { page, errors };
}

test('/kol/[id] renders when a portfolio item has no media URL', async (t) => {
  const item = (id, mediaType, mediaUrl) => ({ id, title: `Mục ${id}`, mediaType, mediaUrl, campaignName: null });
  const kol = {
    id: 9, userId: 17, slug: 'mai', displayName: 'Mai An', avatarUrl: null, coverUrl: null, bio: 'Giới thiệu', status: 'APPROVED',
    maxFollowerCount: 0, avgRating: 0, reviewCount: 0, categories: [], channels: [], pricingPackages: [],
    portfolio: [item(1, 'VIDEO', null), item(2, 'IMAGE', null), item(3, 'VIDEO', '   '), item(4, 'VIDEO', 'https://videos.example.test/clip')],
  };
  const { page, errors } = await open(t, '/kol/mai', (p) => (p === '/kols/mai' ? kol : undefined));
  await expect(page.getByText('Mục 4').first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Chưa có nội dung')).toHaveCount(3);
  await expect(page.getByRole('link', { name: /Xem video/ })).toHaveCount(1);
  assert.deepEqual(errors, []);
});

const COMMISSION = '/admin/stats/commission';

test('/admin/commission shows placeholders when the summary and ledger are partial', async (t) => {
  for (const [label, summary, ledger, revenue] of [
    ['empty objects', {}, {}, []],
    ['nulls', null, null, null],
    ['rows with null fields', { defaultFeePercent: null, totalCommission: null }, {
      content: [{ id: 1, amount: null, recordedAt: null, bookingId: null, campaignTitle: null, bookingBudget: null,
        feePercent: null, brandCompanyName: null, kolDisplayName: null, bookingStatus: null, note: null }],
    }, [{ period: null, fee: null }]],
  ]) {
    const { page, errors } = await open(t, '/admin/commission', (p) => (
      p === `${COMMISSION}/transactions` ? ledger : p === COMMISSION ? summary : p === '/admin/stats/revenue' ? revenue : undefined
    ), { admin: true });
    await expect(page.getByRole('heading', { name: 'Hoa hồng nền tảng' }), label).toBeVisible({ timeout: 15000 });
    if (label === 'rows with null fields') {
      const row = page.getByRole('row').filter({ hasText: 'Không gắn booking' });
      await expect(row).toBeVisible();
      // A missing amount or date is unknown, never "0 ₫" or 1970.
      await expect(row).not.toContainText('₫');
      await expect(row).not.toContainText('1970');
    } else {
      await expect(page.getByText('Chưa có giao dịch phí'), label).toBeVisible();
    }
    await expect(page.getByText(/NaN|undefined/), label).toHaveCount(0);
    assert.deepEqual(errors, [], label);
    await page.context().close();
  }
});

test('/admin overview survives partial stats', async (t) => {
  const { page, errors } = await open(t, '/admin', (p) => (
    p === '/admin/stats/overview' || p === '/admin/stats/escrow-metrics' ? {}
      : p === '/admin/stats/top-kols' ? [{}]
        : p === '/admin/stats/revenue' || p === '/admin/stats/bookings' ? [{}] : undefined
  ), { admin: true });
  await expect(page.getByText('Tổng booking').first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Chưa có tên')).toBeVisible();
  assert.deepEqual(errors, []);
});

test('locked admin tables keep their column headers while the rows scroll', async (t) => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, userId: i + 1, email: `u${i}@example.test`, role: 'BRAND',
    status: 'ACTIVE', createdAt: '2026-01-01T00:00:00Z', companyName: `C${i}`, displayName: `K${i}`, categories: [], channels: [],
    pricingPackages: [], portfolio: [] }));
  for (const path of ['/admin/users', '/admin/brands/review', '/admin/kols/review']) {
    const { page } = await open(t, path, (p) => (p === '/categories' ? [] : { ...empty, content: rows, totalElements: 20, totalPages: 1 }), { admin: true });
    await page.setViewportSize({ width: 1280, height: 720 });
    const header = page.locator('thead th').first();
    await expect(page.locator('tbody tr').nth(19), path).toBeAttached({ timeout: 15000 });
    const before = await header.boundingBox();
    await page.locator('tbody tr').nth(19).scrollIntoViewIfNeeded();
    const after = await header.boundingBox();
    assert.ok(Math.abs(after.y - before.y) < 2, `${path}: header moved from ${before.y} to ${after.y}`);
    await page.context().close();
  }
});
