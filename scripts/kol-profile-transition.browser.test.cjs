const { test } = require('node:test');
const { chromium, expect } = require('@playwright/test');
const origin = process.env.KOL_TEST_ORIGIN || 'http://localhost:3000';

test('card identity stays visible before the profile arrives; failed reviews do not block the profile', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  let releaseProfile, releaseReviews;
  const profileGate = new Promise(resolve => { releaseProfile = resolve; });
  const reviewGate = new Promise(resolve => { releaseReviews = resolve; });
  t.after(() => { releaseProfile(); releaseReviews(); });
  const kol = { id: 9, userId: 17, slug: 'mai', displayName: 'Mai An', avatarUrl: null, maxFollowerCount: 0, status: 'APPROVED', avgRating: 0, reviewCount: 1, channels: [], pricingPackages: [], portfolio: [], bio: 'Hồ sơ chi tiết của Mai' };
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/reviews')) { await reviewGate; return route.fulfill({ status: 503, json: { success: false } }); }
    if (path.endsWith('/kols/mai')) await profileGate;
    return route.fulfill({ json: { success: true, data: path.endsWith('/search') ? { content: [kol], totalPages: 1, totalElements: 1 } : path.endsWith('/kols/mai') ? kol : [] } });
  });
  await page.goto(`${origin}/kol-profiles`);
  await page.getByRole('link', { name: 'Mai An' }).click();
  await expect(page.getByRole('heading', { name: 'Mai An' })).toBeVisible();
  await expect(page.getByText(kol.bio)).toHaveCount(0);
  releaseProfile();
  await expect(page.getByText(kol.bio)).toBeVisible();
  await expect(page.getByText('Đang tải đánh giá…')).toBeVisible();
  releaseReviews();
  await expect(page.getByText('Chưa tải được đánh giá.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mai An' })).toBeVisible();
});
