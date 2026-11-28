// Run against a local build: AI_TEST_ORIGIN=http://localhost:3100 node --test scripts/ai-assistant.browser.test.cjs
const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, expect } = require('@playwright/test');

const origin = process.env.AI_TEST_ORIGIN || 'http://localhost:3100';
const cacheKey = (id) => `kol_ai_assistant:v2:${id}`;
const response = (id) => ({ conversationId: id, reply: 'fixture reply', criteria: {}, recommendations: [], needClarification: false, clarificationQuestions: [] });
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function fixture(t, { account = 'a', status = 'APPROVED', chat, seed = {} } = {}) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [{ origin, localStorage: [
    ...(account ? [{ name: 'kol_access_token', value: account }, { name: 'kol_refresh_token', value: `refresh-${account}` }] : []),
    ...Object.entries(seed).map(([name, value]) => ({ name, value: JSON.stringify(value) })),
  ] }] } });
  t.after(() => context.close());
  const requests = [];
  await context.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const token = route.request().headers().authorization?.split(' ')[1];
    const id = token === 'b' ? 2 : 1;
    const me = { id, email: `${token}@example.test`, role: 'BRAND', status: 'ACTIVE', emailVerified: true };
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (path === '/users/me') return ok(me);
    if (path === '/brands/me') return ok({ userId: id, status });
    if (path === '/auth/login') return ok({ userId: 2, email: 'b@example.test', role: 'BRAND', accessToken: 'b', refreshToken: 'refresh-b' });
    if (path === '/ai-assistant/health') return ok({ status: 'fixture-degraded', service: 'fixture' });
    if (path === '/ai-assistant/chat') {
      requests.push({ token, ...route.request().postDataJSON() });
      return chat ? chat(route, ok, requests.length) : ok(response(`c${id}`));
    }
    if (path.endsWith('/stream')) return route.fulfill({ contentType: 'text/event-stream', body: ': fixture\n\n' });
    return ok(path.includes('unread') ? 0 : []);
  });
  const page = await context.newPage();
  await page.goto(`${origin}/ai-assistant`);
  return { page, requests, context };
}

const composer = (page) => page.getByRole('textbox', { name: 'Tin nhắn cho AI' });
const submit = (page) => page.getByRole('button', { name: 'Gửi', exact: true });
async function send(page, prompt) { await composer(page).fill(prompt); await submit(page).click(); }

function hold() {
  let release;
  const promise = new Promise((resolve) => { release = resolve; });
  return { promise, release };
}

test('Brand with unapproved profile cannot see or use the composer', async (t) => {
  const { page, requests } = await fixture(t, { status: 'DRAFT' });
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(composer(page)).toHaveCount(0);
  assert.deepEqual(requests, []);
});

test('expired local conversation is not restored or sent back to Spring', async (t) => {
  const past = Date.now() - 25 * 60 * 60 * 1000;
  const { page, requests } = await fixture(t, { seed: { [cacheKey(1)]: { activeConversationId: 'expired-id', history: [
    { conversationId: 'expired-id', createdAt: past, lastActivityAt: past, messages: [{ id: 'old', role: 'user', content: 'stale private transcript' }] },
  ] } } });
  await expect(composer(page)).toBeVisible();
  await expect(page.getByText('stale private transcript')).toHaveCount(0);
  await send(page, 'fresh prompt');
  await expect.poll(() => requests[0]?.conversationId).toBe(null);
});

test('reset discards a late response rather than recording it in the new conversation or history', async (t) => {
  const late = hold();
  const { page, requests } = await fixture(t, { chat: async (_route, ok, n) => {
    if (n === 1) { await late.promise; await ok(response('old-id')).catch(() => {}); }
    else await ok(response('new-id'));
  } });
  await send(page, 'old prompt');
  await expect.poll(() => requests.length).toBe(1);
  await page.getByRole('button', { name: 'Cuộc trò chuyện mới' }).click();
  await send(page, 'new prompt');
  await expect(page.getByText('fixture reply')).toBeVisible();
  late.release();
  assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).history.map((row) => row.conversationId), cacheKey(1)), ['new-id']);
  assert.equal(requests[1].conversationId, null);
});

test('allowlisted login return-to switches accounts across tabs without retaining or reusing A history', async (t) => {
  const late = hold();
  const { page, context, requests } = await fixture(t, { chat: async (_route, ok, n) => {
    if (n === 2) await late.promise;
    await ok(response(n === 3 ? 'brand-b-id' : 'brand-a-id')).catch(() => {});
  } });
  await send(page, 'private prompt A');
  await expect(page.getByText('fixture reply')).toBeVisible();
  await send(page, 'in-flight prompt A');
  await expect.poll(() => requests.length).toBe(2);
  const second = await context.newPage();
  await second.goto(`${origin}/auth/login?redirect=%2Fai-assistant`);
  await second.locator('input[type=email]').fill('b@example.test');
  await second.locator('input[type=password]').fill('irrelevant-password');
  await second.locator('button[type=submit]').click();
  await expect(second).toHaveURL(`${origin}/ai-assistant`);
  await expect(page.getByText('b@example.test', { exact: true }).last()).toBeVisible();
  late.release();
  await send(page, 'prompt B');
  await expect(page.getByText('fixture reply')).toBeVisible();
  assert.deepEqual(requests[2], { token: 'b', conversationId: null, message: 'prompt B' });
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), cacheKey(1)), null);
  await expect(page.getByText('private prompt A')).toHaveCount(0);
});

test('a typed conversation 404 drops the old handle and never automatically resends the prompt', async (t) => {
  const { page, requests } = await fixture(t, { chat: (route, ok, n) => n === 2
    ? route.fulfill({ status: 404, json: { success: false, errorCode: 'CONVERSATION_EXPIRED' } }) : ok(response(n === 1 ? 'old-id' : 'new-id')) });
  await send(page, 'initial search');
  await expect(page.getByText('fixture reply')).toBeVisible();
  await send(page, 'follow-up');
  const reset = page.getByRole('button', { name: 'Bắt đầu phiên mới', exact: true });
  await expect(reset).toBeVisible();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].conversationId, 'old-id');
  await reset.click();
  await send(page, 'fresh search');
  await expect.poll(() => requests[2]?.conversationId).toBe(null);
});

test('server approval rejection removes an already-open composer', async (t) => {
  const { page, requests } = await fixture(t, { chat: (route) => route.fulfill({
    status: 403, json: { success: false, errorCode: 'BRAND_PROFILE_NOT_APPROVED' },
  }) });
  await send(page, 'test approval');
  await expect(composer(page)).toHaveCount(0);
  assert.equal(requests.length, 1);
});

test('503 leaves retry to the user; manual retry sends exactly the original payload once', async (t) => {
  const { page, requests } = await fixture(t, { chat: (route, ok, n) => n === 1
    ? route.fulfill({ status: 503, contentType: 'text/html', body: '<html/>' }) : ok(response('retry-id')) });
  await send(page, 'retry me');
  const retry = page.getByRole('button', { name: 'Thử gửi lại' });
  await expect(retry).toBeVisible();
  assert.equal(requests.length, 1);
  await expect(submit(page)).toBeDisabled();
  await retry.click();
  await expect(page.getByText('fixture reply')).toBeVisible();
  assert.deepEqual(requests, [requests[0], requests[0]]);
  await expect(page.getByText('retry me', { exact: true })).toHaveCount(1);
});
