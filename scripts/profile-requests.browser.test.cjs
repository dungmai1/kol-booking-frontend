const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, expect } = require('@playwright/test');
const origin = process.env.KOL_TEST_ORIGIN || 'http://localhost:3000';

for (const brand of [false, true]) {
  const routePath = brand ? '/brand/21' : '/kol/fixture';
  test(`${routePath}: public profile and first reviews page during session restore`, async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.addInitScript(() => localStorage.setItem('kol_access_token', 'fixture'));
    const calls = [];
    const profile = { id: 21, userId: 42, status: 'APPROVED', companyName: 'Fixture', displayName: 'Fixture', slug: 'fixture', avgRating: 4, reviewCount: 11, channels: [], pricingPackages: [], portfolio: [] };
    const authorPath = brand ? '/kol/author' : '/brand/82';
    const authorProfile = brand ? { authorKolSlug: 'author' } : { authorBrandProfileId: 82 };
    const reviews = ['First', 'Second'].map((name, i) => ({ ...authorProfile, id: 100-i, authorId: 72, authorDisplayName: name, authorAvatarUrl: '/avatar.svg', createdAt: '2026-01-01', comment: name, rating: 4 }));
    const apiProfile = brand ? '/brands/21' : '/kols/fixture';
    await page.route('**/api/v1/**', async route => {
      const { pathname, search } = new URL(route.request().url());
      const path = pathname.replace('/api/v1', '');
      calls.push(path + search);
      let data = {};
      if (path === '/users/me') {
        await new Promise(resolve => setTimeout(resolve, 300));
        data = { id: 9, email: 'viewer@example.test', role: 'ADMIN', status: 'ACTIVE', emailVerified: true };
      } else if (path === apiProfile) data = profile;
      else if (path.endsWith('/reviews')) data = { content: reviews, totalPages: 2, totalElements: 11 };
      else if (path.endsWith('/products')) data = { content: [] };
      else if (path.endsWith('unread-count')) data = { count: 0 };
      await route.fulfill({ json: { success: true, data } });
    });
    await page.goto(origin + routePath);
    const links = page.locator(`li a[href="${authorPath}"]`);
    try { await expect(links).toHaveText(['First', 'Second']); }
    catch (error) { t.diagnostic(JSON.stringify({ calls, body: (await page.locator('body').innerText()).slice(0, 900) })); throw error; }
    await expect(links.first().locator('img')).toHaveAttribute('src', /\/avatar.svg$/);
    await expect.poll(() => calls.some(p => p.endsWith('/unread-count'))).toBe(true);
    assert.equal(calls.filter(p => p === apiProfile).length, 1);
    assert.deepEqual(calls.filter(p => p.includes('/reviews')), ['/users/42/reviews?page=0&size=10']);
  });
}
