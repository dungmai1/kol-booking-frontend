// Run with the frontend up: node --test scripts/kol-profile-images.browser.test.cjs
const { test } = require('node:test');
const { chromium, expect } = require('@playwright/test');

const origin = process.env.KOL_TEST_ORIGIN || 'http://localhost:3000';
const assets = 'https://images.example.test';
const profiles = [
  { id: 1, slug: 'an-nguyen', displayName: 'An Nguyễn', avatarUrl: `${assets}/gone.png` },
  { id: 2, slug: 'binh-tran', displayName: 'Bình Trần', avatarUrl: `${assets}/ok.svg` },
  { id: 3, slug: 'chi-le', displayName: 'Chi Lê', avatarUrl: null },
].map(profile => ({
  ...profile, userId: profile.id, status: 'APPROVED', maxFollowerCount: 10000,
  avgRating: 0, reviewCount: 0, minPrice: null, channels: [], pricingPackages: [], portfolio: [],
  coverUrl: `${assets}/gone-cover.png`,
}));

test('KOL profiles keep valid avatars and replace unavailable images in grid, table, and detail views', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith('/search')
      ? { content: profiles, totalPages: 1, totalElements: profiles.length }
      : profiles.find(profile => path.endsWith(`/kols/${profile.slug}`))
        ?? (path.endsWith('/reviews') ? { content: [] } : []);
    return route.fulfill({ headers: cors, json: { success: true, data } });
  });
  await page.route(`${assets}/**`, (route) => route.request().url().endsWith('/ok.svg')
    ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="blue"/></svg>' })
    : route.fulfill({ status: 404, body: 'Not found' }));

  await page.goto(`${origin}/kol-profiles`);
  const brokenCard = page.getByRole('link', { name: 'An Nguyễn' });
  await expect(brokenCard.getByText('A', { exact: true })).toBeVisible();
  await expect(brokenCard.getByRole('img')).toHaveCount(0);
  const goodImage = page.getByRole('link', { name: 'Bình Trần' }).getByRole('img');
  await expect.poll(() => goodImage.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole('link', { name: 'Chi Lê' }).getByText('C', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Bảng', exact: true }).click();
  const brokenRow = page.getByRole('row', { name: /An Nguyễn/ });
  await expect(brokenRow.getByText('A', { exact: true })).toBeVisible();
  await brokenRow.getByRole('button', { name: 'Xem hồ sơ' }).click();
  const modal = page.getByRole('dialog');
  await expect(modal.getByText('A', { exact: true })).toBeVisible();
  await modal.getByRole('link', { name: /hồ sơ/i }).click();
  await expect(page).toHaveURL(`${origin}/kol/an-nguyen`);
  await expect(page.getByText('A', { exact: true })).toBeVisible();
  await expect(page.locator('img[src*="gone-cover.png"]')).toHaveCount(0);

  await page.goto(`${origin}/kol-profiles/an-nguyen`);
  await expect(page.getByText('A', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'An Nguyễn' })).toHaveCount(0);
});
