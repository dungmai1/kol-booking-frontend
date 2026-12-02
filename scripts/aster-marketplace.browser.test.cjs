// Run against the frontend: node --test scripts/aster-marketplace.browser.test.cjs
const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, expect } = require('@playwright/test');

const origin = process.env.KOL_TEST_ORIGIN || 'http://localhost:3000';
const cors = { 'access-control-allow-origin': '*' };
const ok = (route, data) => route.fulfill({ headers: cors, json: { success: true, data } });
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function newPage(t, role) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  t.after(() => context.close());
  if (role) await context.addInitScript(() => localStorage.setItem('kol_access_token', 'mock-marketplace'));
  const page = await context.newPage();
  return page;
}

test('auth fields submit by keyboard and registration terms opens in an Aster dialog', async (t) => {
  const page = await newPage(t);
  const attempts = [];
  await page.route('**/api/v1/auth/login', (route) => {
    attempts.push(route.request().postDataJSON());
    return route.fulfill({ headers: cors, status: 400, json: { success: false, message: 'Đăng nhập thử nghiệm' } });
  });
  await page.goto(`${origin}/auth/login`);
  const email = page.getByRole('textbox', { name: 'Email', exact: true });
  const password = page.getByLabel('Mật khẩu', { exact: true });
  await expect(email).toHaveClass(/af-field__input/);
  await email.fill('brand@example.test');
  await password.fill('Example123!');
  await page.getByRole('button', { name: 'Hiện mật khẩu' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await password.press('Enter');
  await expect.poll(() => attempts.length).toBe(1);
  assert.equal(attempts[0].email, 'brand@example.test');

  await page.goto(`${origin}/auth/register`);
  const terms = page.getByRole('button', { name: 'điều kiện của nền tảng' });
  await terms.click();
  const dialog = page.getByRole('dialog', { name: /Điều khoản sử dụng/i });
  await expect(dialog).toHaveClass(/af-modal__panel/);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(terms).toBeFocused();
});

test('booking date pickers, file chooser, and submit preserve the booking payload', async (t) => {
  const page = await newPage(t, 'BRAND');
  const fixture = { id: 12, userId: 3, slug: 'an-nguyen', displayName: 'An Nguyễn', status: 'APPROVED',
    avatarUrl: null, avgRating: 0, reviewCount: 0, pricingPackages: [], channels: [], portfolio: [] };
  const submitted = [];
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/users/me')) return ok(route, { id: 5, role: 'BRAND', status: 'ACTIVE', emailVerified: true, email: 'brand@example.test' });
    if (path.endsWith('/brands/me')) return ok(route, { id: 5, status: 'APPROVED' });
    if (path.endsWith('/kols/an-nguyen')) return ok(route, fixture);
    if (path.endsWith('/reviews')) return ok(route, { content: [] });
    if (path.endsWith('/bookings') && route.request().method() === 'POST') {
      submitted.push(route.request().postDataJSON());
      return route.fulfill({ headers: cors, status: 400, json: { success: false, message: 'Booking thử nghiệm' } });
    }
    return ok(route, path.includes('unread') ? 0 : []);
  });
  await page.goto(`${origin}/kol/an-nguyen`);
  await page.getByRole('button', { name: 'Đặt ngay', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Đặt lịch với An Nguyễn' });
  await expect(dialog).toHaveClass(/af-modal__panel/);
  const send = dialog.getByRole('button', { name: 'Gửi yêu cầu' });
  await expect(send).toBeDisabled();
  await dialog.getByLabel(/Tên chiến dịch/).fill('Chiến dịch thử nghiệm');
  await dialog.getByLabel(/Mô tả chiến dịch/).fill('Mô tả chiến dịch thử nghiệm để xác nhận biểu mẫu hoạt động trên trình duyệt.');
  await dialog.getByLabel(/Yêu cầu sản phẩm/).fill('Một video ngắn thuộc chiến dịch.');
  await dialog.getByLabel(/Ngân sách/).fill('1500000');

  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: /Tải brief/ }).click();
  await (await chooser).setFiles([]);
  for (const [name, index] of [['Ngày bắt đầu', 0], ['Ngày kết thúc', 1]]) {
    await dialog.getByRole('button', { name, exact: true }).click();
    const calendar = page.getByRole('dialog', { name: `${name} calendar`, exact: true });
    await calendar.getByRole('grid').locator('button:not(:disabled)').nth(index).click();
    await expect(calendar).toBeHidden();
  }
  await expect(send).toBeEnabled();
  await send.click();
  await expect.poll(() => submitted.length).toBe(1);
  assert.equal(submitted[0].kolProfileId, 12);
  assert.equal(submitted[0].budget, 1500000);
  assert.match(submitted[0].startDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(submitted[0].startDate < submitted[0].endDate);
  await expect(dialog.getByRole('alert')).toBeVisible();
});

test('a booking cancellation sends nothing until the confirmation and reason are accepted', async (t) => {
  const page = await newPage(t, 'BRAND');
  const requests = [];
  const booking = { id: 44, campaignTitle: 'Booking thử nghiệm', status: 'PENDING', budget: 1000000,
    startDate: '2026-06-10', endDate: '2026-06-11', createdAt: '2026-06-01T00:00:00Z' };
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/users/me')) return ok(route, { id: 5, role: 'BRAND', status: 'ACTIVE', emailVerified: true, email: 'brand@example.test' });
    if (path.endsWith('/bookings/me')) return ok(route, { content: [booking], totalPages: 1 });
    if (path.endsWith('/bookings/44/cancel')) {
      requests.push(route.request().postDataJSON());
      return ok(route, null);
    }
    return ok(route, path.includes('unread') ? 0 : []);
  });
  await page.goto(`${origin}/bookings`);
  const cancel = page.getByRole('button', { name: 'Hủy đơn', exact: true });
  const confirmation = page.getByRole('dialog', { name: 'Bạn có chắc muốn hủy đơn này?' });
  await cancel.click();
  await expect(confirmation).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(confirmation).toBeHidden();
  assert.equal(requests.length, 0);

  await cancel.click();
  await confirmation.getByRole('button', { name: 'Xác nhận' }).click();
  const reasonDialog = page.getByRole('dialog', { name: 'Lý do hủy (không bắt buộc):' });
  await reasonDialog.getByRole('textbox').fill('Lý do thử nghiệm');
  assert.equal(requests.length, 0);
  await reasonDialog.getByRole('button', { name: 'Tiếp tục' }).click();
  await expect.poll(() => requests.length).toBe(1);
  assert.deepEqual(requests[0], { reason: 'Lý do thử nghiệm' });
});

test('brand analytics renders Aster charts using backend values', async (t) => {
  const page = await newPage(t);
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/overview')) return ok(route, {
      totalSpend: 3500000, pendingEscrow: 0, totalCampaigns: 3, activeCampaigns: 1, completedCampaigns: 2,
      avgBudget: 1166667, campaignsByStatus: { COMPLETED: 2, IN_PROGRESS: 1 },
    });
    if (path.endsWith('/spending')) return ok(route, [
      { month: '2026-05', spend: 1000000, campaigns: 1 }, { month: '2026-06', spend: 2500000, campaigns: 2 },
    ]);
    return ok(route, []);
  });
  await page.goto(`${origin}/brand-analytics`);
  await expect(page.getByRole('img', { name: 'Chi tiêu' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Trạng thái chiến dịch' })).toContainText('Hoàn thành');
  await expect(page.getByRole('list', { name: 'Số chiến dịch theo tháng' })).toContainText('2026-06');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
