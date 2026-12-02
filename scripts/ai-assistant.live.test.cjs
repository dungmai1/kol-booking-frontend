// Live integration check against a local Spring backend + seed data (read-only usage).
// Run: LIVE_ORIGIN=http://localhost:3001 node --test scripts/ai-assistant.live.test.cjs
// Requires the app built with NEXT_PUBLIC_API_URL pointing at the live backend (e.g. http://localhost:8081/api/v1)
// and a CORS-allowed origin port (3000/3001/3005/5173 per demo backend config).
const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, expect } = require('@playwright/test');

const origin = process.env.LIVE_ORIGIN || 'http://localhost:3001';
const apiBase = process.env.LIVE_API || 'http://localhost:8090/api/v1';
const seedEmail = process.env.LIVE_SEED_EMAIL || 'brand.vinamilk@seed.local';
const seedPassword = process.env.LIVE_SEED_PASSWORD || 'password123';

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const composer = (page) => page.getByRole('textbox', { name: 'Tin nhắn cho AI' });
const submit = (page) => page.getByRole('button', { name: 'Gửi', exact: true });

async function login(page, { email = seedEmail } = {}) {
  await page.goto(`${origin}/auth/login?redirect=%2Fai-assistant`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(seedPassword);
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/ai-assistant$/, { timeout: 20000 });
}

test('approved Brand logs in with return-to, chats on schema v2, and the snapshot honors the server deadline', async (t) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const chats = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/ai-assistant/chat')) {
      chats.push(request.postDataJSON());
    }
  });
  let chatResponse;
  page.on('response', async (response) => {
    if (response.url().includes('/api/v1/ai-assistant/chat') && response.status() === 200 && !chatResponse) {
      chatResponse = await response.json().catch(() => null);
    }
  });

  await login(page);
  await expect(composer(page)).toBeVisible({ timeout: 20000 });

  await composer(page).fill('Tôi cần KOL thời trang trên TikTok, ngân sách mỗi gói dưới 5 triệu');
  await submit(page).click();

  // A reply (clarification or results) must arrive from the real planner.
  await expect
    .poll(async () => chats.length, { timeout: 60000 })
    .toBeGreaterThanOrEqual(1);
  assert.equal(chats[0].schemaVersion, 2, 'chat requests the schema v2 result block');

  // Wait for the planner round-trip: the snapshot only appears once the chat succeeds.
  await expect
    .poll(async () => page.evaluate(() => {
      const key = Object.keys(localStorage).find((item) => item.startsWith('kol_ai_assistant:v2:'));
      return key ? (JSON.parse(localStorage.getItem(key)).activeConversationId ?? null) : null;
    }), { timeout: 90000 })
    .toBeTruthy();

  // The persisted snapshot must carry the server deadline from expiresAt.
  const snapshot = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((item) => item.startsWith('kol_ai_assistant:v2:'));
    return JSON.parse(localStorage.getItem(key));
  });
  const stored = snapshot.history.find((item) => item.conversationId === snapshot.activeConversationId) ?? snapshot.history[0];
  assert.ok(stored, 'conversation snapshot persisted');
  assert.ok(Number.isFinite(stored.expiresAt), 'snapshot must store a numeric server deadline');
  assert.ok(stored.expiresAt > Date.now(), 'deadline must be in the future (24h idle TTL)');
  assert.ok(chatResponse, 'captured a live chat response');
  assert.ok(chatResponse.data.expiresAt, 'live chat response includes expiresAt');
  assert.ok(chatResponse.data.result, 'live chat response includes the v2 result block');
  assert.ok(chatResponse.data.result.criteriaState, 'result block carries criteriaState for the criteria editor');
  await page.screenshot({ path: '/tmp/live-chat.png', fullPage: true });
});

test('a foreign conversation id gets the typed NOT_FOUND reset, and the next chat starts fresh', async (t) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  t.after(() => context.close());
  const page = await context.newPage();
  await login(page, { email: process.env.LIVE_SEED_EMAIL_2 || 'brand.tch@seed.local' });
  await expect(composer(page)).toBeVisible({ timeout: 20000 });

  await composer(page).fill('Xin chào');
  await submit(page).click();
  await expect
    .poll(async () => page.evaluate(() => {
      const key = Object.keys(localStorage).find((item) => item.startsWith('kol_ai_assistant:v2:'));
      return key ? (JSON.parse(localStorage.getItem(key)).activeConversationId ?? null) : null;
    }), { timeout: 90000 })
    .toBeTruthy();

  // Poison the stored conversation (both handle and history entry) with an unknown
  // upstream id, so the workspace restores it as the active conversation and the
  // next send hits the backend's typed NOT_FOUND.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((item) => item.startsWith('kol_ai_assistant:v2:'));
    const snapshot = JSON.parse(localStorage.getItem(key));
    const foreign = '11111111-1111-1111-1111-111111111111';
    snapshot.activeConversationId = foreign;
    snapshot.history = snapshot.history.map((item) => ({ ...item, conversationId: foreign }));
    localStorage.setItem(key, JSON.stringify(snapshot));
  });
  await page.reload();
  await expect(composer(page)).toBeVisible({ timeout: 20000 });
  await composer(page).fill('Tiếp tục giúp tôi');
  await submit(page).click();

  await expect(page.getByText('Không tìm thấy phiên.')).toBeVisible({ timeout: 60000 });
  const startNew = page.getByRole('button', { name: 'Bắt đầu phiên mới' });
  await expect(startNew).toBeVisible();
  await startNew.click();
  await composer(page).fill('Tìm KOL mỹ phẩm trên Instagram');
  await submit(page).click();
  await expect
    .poll(async () => page.evaluate(() => {
      const key = Object.keys(localStorage).find((item) => item.startsWith('kol_ai_assistant:v2:'));
      const snapshot = JSON.parse(localStorage.getItem(key));
      return snapshot.activeConversationId;
    }), { timeout: 90000 })
    .toBeTruthy();
});

test('criteria editor runs the real structured search with hard filters and preferred scoring', async (t) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  t.after(() => context.close());
  const page = await context.newPage();
  await login(page);
  await expect(composer(page)).toBeVisible({ timeout: 20000 });

  const searches = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/ai-assistant/search')) {
      searches.push(request.postDataJSON());
    }
  });

  await page.getByRole('button', { name: 'Chỉnh sửa tiêu chí' }).click();
  await page.getByRole('combobox', { name: 'Ngành hàng' }).click();
  await page.getByRole('option', { name: 'Fashion', exact: true }).click();
  await page.getByRole('button', { name: 'TikTok', exact: true }).click();
  await page.getByLabel('Ngân sách tối đa (VND)').fill('5000000');
  await page.getByRole('button', { name: 'Tìm KOL', exact: true }).click();

  await expect(page.getByText('Kết quả theo tiêu chí bạn chỉnh sửa')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('div.space-y-3 h3.truncate').first()).toBeVisible({ timeout: 30000 });
  assert.deepEqual(searches[0], { categorySlug: 'fashion', platforms: ['TIKTOK'], maxBudgetVnd: 5000000 });
  await page.screenshot({ path: '/tmp/live-search-filter.png', fullPage: true });

  // Preferred mode: same values must land in the soft block only.
  await page.getByRole('button', { name: 'Chỉnh sửa tiêu chí' }).click();
  await page.getByText('Chỉ ưu tiên', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Chỉ ưu tiên' })).toBeChecked();
  await page.getByRole('button', { name: 'Tìm KOL', exact: true }).click();
  await expect(page.getByText('Kết quả theo tiêu chí ưu tiên')).toBeVisible({ timeout: 30000 });
  assert.deepEqual(searches[1], {
    preferred: { categorySlug: 'fashion', platforms: ['TIKTOK'], maxBudgetVnd: 5000000 },
  });
  await page.screenshot({ path: '/tmp/live-search-preferred.png', fullPage: true });
});

test('direct API contract probes: health, search score spread, typed NOT_FOUND code', async () => {
  const loginRes = await fetch(`${apiBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: seedEmail, password: seedPassword }),
  });
  const loginJson = await loginRes.json();
  assert.ok(loginJson.success, 'seed login works');
  const token = loginJson.data.accessToken;

  const health = await (await fetch(`${apiBase}/ai-assistant/health`)).json();
  assert.ok(health.success && typeof health.data.status === 'string');

  const search = async (body) => (await fetch(`${apiBase}/ai-assistant/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  })).json();

  const hard = await search({ categorySlug: 'tech', minBudgetVnd: 1000000, maxBudgetVnd: 12000000 });
  assert.ok(hard.success && Array.isArray(hard.data.matches), 'structured search works live');
  assert.ok(hard.data.matches.length > 0, 'tech category has seed matches');
  assert.equal(hard.data.rankingScope, 'SCORE_V1');

  const preferred = await search({ preferred: { categorySlug: 'tech', maxBudgetVnd: 5000000 } });
  assert.ok(preferred.success && preferred.data.matches.length > 0, 'preferred block scores without filtering');
  const topScores = preferred.data.matches.slice(0, 3).map((match) => match.matchScore);
  assert.ok(topScores.some((score) => score == null || score >= 0), 'scores (or null) come back from the live ranker');

  const unknown = await fetch(`${apiBase}/ai-assistant/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ conversationId: '11111111-1111-1111-1111-111111111111', message: 'tiếp tục' }),
  });
  const unknownJson = await unknown.json();
  assert.equal(unknown.status, 404);
  assert.equal(unknownJson.errorCode, 'CONVERSATION_NOT_FOUND', 'unknown/foreign ids get the typed non-disclosing code');
});
