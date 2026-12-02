// Run against a local build: AI_TEST_ORIGIN=http://localhost:3100 node --test scripts/ai-assistant.browser.test.cjs
const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, expect } = require('@playwright/test');

const origin = process.env.AI_TEST_ORIGIN || 'http://localhost:3100';
const cacheKey = (id) => `kol_ai_assistant:v2:${id}`;
const response = (id, recommendations = []) => ({ conversationId: id, reply: 'fixture reply', criteria: {}, recommendations, needClarification: false, clarificationQuestions: [] });
const kolFixture = (kolId, slug) => ({
  kolId, displayName: `KOL ${kolId}`, avatarUrl: `https://blocked.example.test/avatar-${kolId}.jpg`, slug,
  categories: ['Thời trang'], platforms: [{ platform: 'TIKTOK', followers: 120000, engagementRate: 4.2, averageViews: 90000 }],
  priceFrom: 5000000, rating: 4.5, completedBookingCount: 12, matchScore: 87, reason: 'fixture reason',
  reasonCodes: ['PLATFORM_MATCH'],
});
const searchFixture = (matches, hasMore = false) => ({
  criteria: {}, matches, hasMore, rankingScope: 'SCORE_V1',
});
/** Echoes the applied filter/preferred fields back like the real backend does. */
const searchEcho = (body, matches, hasMore = false) => {
  const applied = body.preferred ?? body;
  const decimal = (value) => (value == null ? null : String(value));
  return {
    criteria: {
      categorySlug: applied.categorySlug ?? null,
      platforms: applied.platforms ?? null,
      minFollowers: decimal(applied.minFollowers),
      maxFollowers: decimal(applied.maxFollowers),
      minBudgetVnd: decimal(applied.minBudgetVnd),
      maxBudgetVnd: decimal(applied.maxBudgetVnd),
      city: applied.city ?? null,
      country: applied.country ?? null,
      gender: applied.gender ?? null,
      serviceType: applied.serviceType ?? null,
      goal: body.goal ?? null,
    },
    matches, hasMore, rankingScope: 'SCORE_V1',
  };
};
const matchFixture = (kolId, { score = 80, codes = ['PLATFORM_MATCH'], reason = 'fixture match reason', slug = null } = {}) => ({
  kolId, slug, displayName: `Match ${kolId}`, avatarUrl: null, categories: ['Beauty'],
  platforms: [{ platform: 'INSTAGRAM', followers: 80000, engagementRate: 3.1, averageViews: 40000 }],
  priceFrom: 3000000, rating: 4.2, completedBookingCount: 5, matchScore: score, reason,
  matchedChannel: null, matchedPackage: null, coverage: 0.5,
  explanation: { scoreVersion: 'score-v1', score, coverage: 0.5, tied: codes.includes('SAME_FIT'), reasonCodes: codes, missingSignals: [], reason },
});
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function fixture(t, { account = 'a', status = 'APPROVED', chat, search, seed = {} } = {}) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [{ origin, localStorage: [
    ...(account ? [{ name: 'kol_access_token', value: account }, { name: 'kol_refresh_token', value: `refresh-${account}` }] : []),
    ...Object.entries(seed).map(([name, value]) => ({ name, value: JSON.stringify(value) })),
  ] }] } });
  t.after(() => context.close());
  const requests = [];
  const searches = [];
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
    if (path === '/ai-assistant/search') {
      searches.push({ token, ...route.request().postDataJSON() });
      return search ? search(route, ok, searches.length) : ok(searchFixture([matchFixture(91)]));
    }
    if (path === '/categories') return ok([
      { id: 1, name: 'Beauty', slug: 'beauty', parentId: null, children: [] },
      { id: 2, name: 'Fashion', slug: 'fashion', parentId: null, children: [] },
    ]);
    // Hold the SSE stream open like the real backend does — completing it makes
    // use-sse reconnect every second and churn route interception.
    if (path.endsWith('/stream')) return new Promise(() => {});
    return ok(path.includes('unread') ? 0 : []);
  });
  const page = await context.newPage();
  await page.goto(`${origin}/ai-assistant`);
  return { page, requests, searches, context };
}

const composer = (page) => page.getByRole('textbox', { name: 'Tin nhắn cho AI' });
const submit = (page) => page.getByRole('button', { name: 'Gửi', exact: true });
async function send(page, prompt) { await composer(page).fill(prompt); await submit(page).click(); }

async function openEditor(page) {
  await page.getByRole('button', { name: 'Chỉnh sửa tiêu chí' }).click();
  // The category dropdown re-renders when the catalog request resolves, which
  // shifts the submit button — wait for the form to settle before clicking it.
  await expect(page.getByText('Đang tải danh mục…')).toHaveCount(0);
}

async function resultsFixture(t) {
  const context = await fixture(t, { chat: (route, ok) => route.fulfill({ json: { success: true, data: response('layout', [kolFixture(21, 'kol-a'), kolFixture(22, 'kol-b'), kolFixture(23, 'kol-c')]) } }) });
  await send(context.page, 'layout fixture');
  await expect(context.page.getByText('KOL 21').first()).toBeVisible();
  return context;
}

test('AI page layout holds at 390/640/768/1024/1280: no overflow, results above detail, panes on desktop', async (t) => {
  for (const width of [390, 640, 768, 1024, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 850 } });
    t.after(() => context.close());
    await context.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
      const ok = (data) => route.fulfill({ json: { success: true, data } });
      if (path === '/users/me') return ok({ id: 1, email: 'a@example.test', role: 'BRAND', status: 'ACTIVE', emailVerified: true });
      if (path === '/brands/me') return ok({ userId: 1, status: 'APPROVED' });
      if (path === '/ai-assistant/health') return ok({ status: 'fixture-ok', service: 'fixture' });
      if (path === '/ai-assistant/chat') return ok(response('layout', [kolFixture(21, 'kol-a'), kolFixture(22, 'kol-b')]));
      if (path === '/ai-assistant/search') return ok(searchFixture([matchFixture(91)]));
      if (path === '/categories') return ok([{ id: 1, name: 'Beauty', slug: 'beauty', parentId: null, children: [] }]);
      // Hold the SSE stream open like the real backend does — completing it makes
    // use-sse reconnect every second and churn route interception.
    if (path.endsWith('/stream')) return new Promise(() => {});
      return ok(path.includes('unread') ? 0 : []);
    });
    await context.addInitScript(() => { localStorage.setItem('kol_access_token', 'a'); localStorage.setItem('kol_refresh_token', 'refresh-a'); });
    const page = await context.newPage();
    await page.goto(`${origin}/ai-assistant`);
    await send(page, 'layout fixture');
    await expect(page.getByText('KOL 21').first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 0, `horizontal overflow at ${width}px: ${overflow}px`);
    const listY = await page.getByRole('heading', { name: 'KOL đề xuất' }).boundingBox();
    const detail = await page.getByText('Đang chọn').boundingBox();
    assert.ok(listY && detail, `results list and detail rail must render at ${width}px`);
    if (width < 1280) {
      assert.ok(listY.y < detail.y, `at ${width}px the results list must precede the detail rail`);
    } else {
      assert.ok(detail.x > listY.x, `at ${width}px the detail rail must sit beside the list`);
    }
    if (width >= 1024) {
      assert.ok(await composer(page).isVisible(), `chat pane must stay visible at ${width}px`);
    }
    const profileLinks = page.locator('a[href^="/kol/"]');
    assert.ok((await profileLinks.count()) >= 2, `profile links missing at ${width}px`);
    await page.screenshot({ path: `/tmp/e2e-fix-${width}.png`, fullPage: true });
    await context.close();
  }
});

function hold() {
  let release;
  const promise = new Promise((resolve) => { release = resolve; });
  return { promise, release };
}

test('Brand with unapproved profile cannot see or use the composer', async (t) => {
  const { page, requests } = await fixture(t, { status: 'DRAFT' });
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(composer(page)).toHaveCount(0);
  await expect(page.getByText('Hồ sơ brand chưa được duyệt', { exact: false })).toBeVisible();
  await expect(page.getByText('Đăng nhập với tài khoản Brand', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Đăng nhập' })).toHaveCount(0);
  assert.deepEqual(requests, []);
});

test('guests are asked to sign in, not told their profile is unapproved', async (t) => {
  const { page } = await fixture(t, { account: null });
  await expect(page.getByText('Đăng nhập với tài khoản Brand đã duyệt để dùng trợ lý.')).toBeVisible();
  await expect(page.getByText('Hồ sơ brand chưa được duyệt', { exact: false })).toHaveCount(0);
  const login = page.getByRole('main').getByRole('link', { name: 'Đăng nhập' });
  await expect(login).toBeVisible();
  assert.match(await login.getAttribute('href'), /redirect=%2Fai-assistant$/);
  await expect(composer(page)).toHaveCount(0);
});

test('a failed avatar falls back to initials and each card links to the KOL profile', async (t) => {
  const { page, requests } = await fixture(t, { chat: (route, ok) => route.fulfill({ json: { success: true, data: response('avatars', [kolFixture(11, 'kol-meo'), kolFixture(12, null)]) } }) });
  await send(page, 'show kol fixtures');
  await expect(page.getByText('KOL 11').first()).toBeVisible();
  await expect(page.locator('img[src*="blocked.example.test"]')).toHaveCount(0); // onError swapped for the initials fallback
  await expect(page.getByText('K', { exact: true }).first()).toBeVisible();
  const links = page.locator('a[href^="/kol/"]');
  assert.equal(await links.count(), 3); // two cards + detail panel 'Xem chi tiết'
  assert.equal(await links.nth(0).getAttribute('href'), '/kol/kol-meo');
  assert.equal(await links.nth(1).getAttribute('href'), '/kol/12'); // numeric fallback when slug missing
  assert.equal(requests.length, 1);
});

test('editing criteria runs a structured search that replaces the list and can be exited', async (t) => {
  const { page, searches } = await fixture(t, {
    chat: (route, ok) => ok(response('chat-id', [kolFixture(31, 'kol-chat')])),
    search: (route, ok, n) => ok(searchEcho(route.request().postDataJSON(),
      [matchFixture(91, { slug: 'kol-s1' }), matchFixture(92, { slug: 'kol-s2' })], n === 2)),
  });
  await send(page, 'chat first');
  await expect(page.getByText('KOL 31').first()).toBeVisible();

  await openEditor(page);
  await page.getByLabel('Follower tối thiểu').fill('100000');
  await page.getByRole('button', { name: 'TikTok', exact: true }).click();
  await page.getByRole('button', { name: 'Tìm KOL', exact: true }).click();

  await expect(page.getByText('Kết quả theo tiêu chí bạn chỉnh sửa')).toBeVisible();
  await expect(page.getByText('Match 91').first()).toBeVisible();
  await expect(page.getByText('KOL 31')).toHaveCount(0);
  assert.deepEqual(searches[0], { token: 'a', minFollowers: 100000, platforms: ['TIKTOK'] });

  // Preferred mode sends the same fields soft, with no top-level hard filter.
  await page.getByRole('button', { name: 'Chỉnh sửa tiêu chí' }).click();
  await page.getByText('Chỉ ưu tiên', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Chỉ ưu tiên' })).toBeChecked();
  await page.getByRole('button', { name: 'Tìm KOL', exact: true }).click();
  await expect(page.getByText('Kết quả theo tiêu chí ưu tiên')).toBeVisible();
  assert.deepEqual(searches[1], { token: 'a', preferred: { minFollowers: 100000, platforms: ['TIKTOK'] } });
  await expect(page.getByText('Còn nhiều kết quả khớp hơn (đang hiển thị 2 hồ sơ đầu).')).toBeVisible();

  await page.getByRole('button', { name: 'Quay lại kết quả trò chuyện' }).click();
  await expect(page.getByText('KOL 31').first()).toBeVisible();
  await expect(page.getByText('Match 91')).toHaveCount(0);
});

test('a search with no match says so and offers to edit the criteria again', async (t) => {
  const { page } = await fixture(t, { search: (route, ok) => ok(searchFixture([])) });
  await send(page, 'chat first');
  await openEditor(page);
  await page.getByRole('button', { name: 'Tìm KOL', exact: true }).click();
  await expect(page.getByText('Không có hồ sơ khớp')).toBeVisible();
  await page.getByRole('button', { name: 'Sửa tiêu chí', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Tìm KOL', exact: true })).toBeVisible();
});

test('a rejected search keeps the editor open with the server message and the old results', async (t) => {
  const { page } = await fixture(t, {
    chat: (route, ok) => ok(response('chat-id', [kolFixture(31, 'kol-chat')])),
    search: (route) => route.fulfill({ status: 400, json: { success: false, errorCode: 'VALIDATION_FAILED', message: 'minFollowers lớn hơn maxFollowers' } }),
  });
  await send(page, 'chat first');
  await openEditor(page);
  await page.getByLabel('Follower tối thiểu').fill('9000');
  await page.getByLabel('Follower tối đa').fill('100');
  await page.getByRole('button', { name: 'Tìm KOL', exact: true }).click();
  await expect(page.getByText('Số người theo dõi tối thiểu không được lớn hơn tối đa.')).toBeVisible(); // client-side guard, no request
  await page.getByLabel('Follower tối đa').fill('');
  await page.getByRole('button', { name: 'Tìm KOL', exact: true }).click();
  await expect(page.getByText('minFollowers lớn hơn maxFollowers')).toBeVisible(); // server message from BE mock
  await expect(page.getByText('KOL 31').first()).toBeVisible(); // conversation results untouched
});

test('scores follow the contract: — when unavailable, same-fit count, backend order by default', async (t) => {
  const { page } = await fixture(t, {
    search: (route, ok) => ok(searchFixture([
      matchFixture(41, { score: 22 }),
      matchFixture(42, { score: 88, codes: ['SAME_FIT'] }),
      matchFixture(43, { score: 88, codes: ['SAME_FIT'] }),
      matchFixture(44, { score: null, codes: ['SCORE_UNAVAILABLE'], reason: 'thiếu tín hiệu' }),
    ])),
  });
  await openEditor(page);
  await page.getByRole('button', { name: 'Tìm KOL', exact: true }).click();

  const names = page.locator('div.space-y-3 h3.truncate'); // cards only — the detail rail uses space-y-5
  await expect(names.first()).toBeVisible({ timeout: 15000 });

  // Backend order preserved (22, 88, 88, null) — not re-sorted by the client.
  assert.deepEqual(await names.allTextContents(), ['Match 41', 'Match 42', 'Match 43', 'Match 44']);

  await expect(page.getByText('Điểm phù hợp: 22/100').first()).toBeVisible();
  await expect(page.getByText('Điểm phù hợp: —').first()).toBeVisible();
  await expect(page.getByText('Cùng mức phù hợp với 1 hồ sơ khác').first()).toBeVisible();

  // User sort re-orders by score; unavailable scores go last.
  await page.getByRole('combobox', { name: 'Sắp xếp KOL' }).click();
  await page.getByRole('option', { name: 'Điểm phù hợp' }).click();
  await expect(names.first()).toHaveText('Match 42');
  assert.deepEqual(await names.allTextContents(), ['Match 42', 'Match 43', 'Match 41', 'Match 44']);
});

test('the detail preview button keeps the selection and scrolls the rail into view', async (t) => {
  const { page } = await fixture(t, {
    chat: (route, ok) => ok(response('chat-id', [kolFixture(51, 'kol-a'), kolFixture(52, 'kol-b')])),
  });
  await send(page, 'chat first');
  await page.locator('h3.truncate', { hasText: 'KOL 52' }).click();
  await expect(page.getByText('Đang chọn').locator('..').getByText('KOL 52')).toBeVisible();
  await page.getByRole('button', { name: 'Xem trước', exact: true }).click();
  await expect(page.getByRole('complementary').getByText('KOL 52')).toBeVisible();
  await expect(page.getByRole('complementary').getByText('KOL 51')).toHaveCount(0);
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
  assert.deepEqual(requests[2], { token: 'b', conversationId: null, message: 'prompt B', schemaVersion: 2 });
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
