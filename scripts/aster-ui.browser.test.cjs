// Run against the dev server: node --test scripts/aster-ui.browser.test.cjs
const { test } = require('node:test');
const { chromium, expect } = require('@playwright/test');

const origin = process.env.KOL_TEST_ORIGIN || 'http://localhost:3000';
const profile = {
  id: 1, slug: 'an-nguyen', displayName: 'An Nguyễn', avatarUrl: null,
  maxFollowerCount: 10000, avgRating: 4.5, minPrice: null,
};

test('Aster controls keep the KOL theme and preserve search, filters, and pagination', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await page.route('**/api/v1/**', (route) => {
    const { pathname } = new URL(route.request().url());
    const data = pathname.endsWith('/search') ? { content: [profile], totalPages: 2, totalElements: 2 }
      : pathname.endsWith('/categories') ? [{ id: 7, name: 'Thời trang' }] : [];
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { success: true, data } });
  });
  const waitForSearch = (key, value) => page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname.endsWith('/kols/search') && url.searchParams.get(key) === value;
  });

  await page.goto(`${origin}/discover`);
  const logo = page.getByRole('link', { name: 'KOL Hub', exact: true });
  const monogram = logo.getByText('K', { exact: true });
  await expect(monogram).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(monogram).toHaveCSS('background-color', 'rgb(215, 25, 32)');
  const register = page.getByRole('link', { name: 'Đăng ký', exact: true });
  await expect(register).toHaveClass(/af-btn/);
  await expect(register).toHaveCSS('background-color', 'rgb(215, 25, 32)');
  await expect(register).toHaveCSS('height', '44px');
  await expect(page.locator('.kol-aster')).toHaveCSS('--af-dur-fast', '1ms');
  await expect(page.getByRole('link', { name: 'An Nguyễn' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  const name = page.getByRole('textbox', { name: 'Tìm KOL' });
  await Promise.all([waitForSearch('q', 'An'), name.fill('An')]);
  await Promise.all([waitForSearch('categoryIds', '7'), page.getByRole('button', { name: 'Thể thao', exact: true }).click()]);

  const sort = page.getByRole('combobox', { name: 'Sắp xếp KOL' });
  await sort.focus();
  await sort.press('Enter');
  await expect(sort).toHaveAttribute('aria-expanded', 'true');
  await sort.press('Escape');
  await expect(sort).toHaveAttribute('aria-expanded', 'false');
  await expect(sort).toBeFocused();
  await sort.press('Enter');
  await sort.press('ArrowDown');
  await Promise.all([waitForSearch('sort', 'rating'), sort.press('Enter')]);

  const nextPagePrefetch = waitForSearch('page', '1');
  const table = page.getByRole('button', { name: 'Bảng', exact: true });
  await table.click();
  await expect(table).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  // The next page is prefetched into the client cache, so the click itself is a cache hit.
  await nextPagePrefetch;
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page).toHaveURL(/[?&]page=2/);
  await expect(page.getByRole('button', { name: 'Previous page' })).toBeEnabled();

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(origin);
  const hero = page.getByRole('link', { name: 'Bắt đầu khám phá' });
  await expect(hero).toHaveClass(/af-btn/);
  await expect(hero).toHaveAttribute('href', '/discover');
  const globalSearch = page.getByRole('textbox', { name: 'Tìm kiếm', exact: true });
  await globalSearch.fill('thời trang');
  await globalSearch.press('Enter');
  await expect(page).toHaveURL(/\/discover\?q=th/);
});
