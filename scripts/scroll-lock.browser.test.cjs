// Scroll lock: /auth/login and /ai-assistant fit the viewport on their own pages, and
// scroll again (instead of clipping) below the 640px viewport-height threshold.
// Run against a local build (not the shared tree):
//   AI_TEST_ORIGIN=http://localhost:3401 node --test scripts/scroll-lock.browser.test.cjs
const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, expect } = require('@playwright/test');

const origin = process.env.AI_TEST_ORIGIN || 'http://localhost:3100';

/** Above the 640px threshold both pages are locked: no document scroll at all. */
const LOCKED = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
  { width: 360, height: 640 },
];
/** Below the threshold the page falls back to document scroll rather than clipping. */
const FALLBACK = { width: 844, height: 390 };

const docSize = (page) => page.evaluate(() => {
  const d = document.documentElement;
  return {
    scrollHeight: d.scrollHeight, clientHeight: d.clientHeight,
    scrollWidth: d.scrollWidth, clientWidth: d.clientWidth,
    innerHeight: window.innerHeight, innerWidth: window.innerWidth,
  };
});
const assertNoDocumentScroll = async (page, label) => {
  const d = await docSize(page);
  assert.ok(d.scrollHeight <= d.clientHeight, `${label}: document scrolls vertically (${d.scrollHeight} > ${d.clientHeight})`);
  assert.ok(d.scrollWidth <= d.clientWidth, `${label}: document scrolls horizontally (${d.scrollWidth} > ${d.clientWidth})`);
};
/** Nearest scrolling ancestor of a node that actually overflows: proves a pane owns its overflow. */
const paneOf = (locator) => locator.evaluate((node) => {
  let nearest = null;
  for (let el = node; el && el !== document.body; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (!/(auto|scroll)/.test(style.overflowY) || el.clientHeight === 0) continue;
    const before = el.scrollTop;
    el.scrollTop = before + 40;
    const scrolled = el.scrollTop > before;
    el.scrollTop = before;
    const box = { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, scrolled };
    if (el.scrollHeight > el.clientHeight + 1) return box;
    nearest = nearest ?? box;
  }
  return nearest;
});

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const longReply = (conversationId) => ({
  conversationId,
  reply: 'Dạ, mình đã ghi nhận nhu cầu của bạn. '.repeat(10),
  criteria: {},
  recommendations: Array.from({ length: 10 }, (_, i) => ({
    kolId: 100 + i, displayName: `KOL ${100 + i}`, avatarUrl: null, slug: `kol-${100 + i}`,
    categories: ['Thời trang'], platforms: [{ platform: 'TIKTOK', followers: 120000, engagementRate: 4.2, averageViews: 90000 }],
    priceFrom: 5000000, rating: 4.5, completedBookingCount: 12, matchScore: 87, reason: 'fixture reason',
    reasonCodes: ['PLATFORM_MATCH'],
  })),
  needClarification: false,
  clarificationQuestions: [],
});

async function mockApi(context, { email = 'brand@example.test', brandError = false, chat } = {}) {
  let chatCalls = 0;
  await context.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    // Hold the SSE stream open like the real backend does.
    if (path.endsWith('/stream')) return new Promise(() => {});
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (path === '/users/me') return ok({ id: 1, email, role: 'BRAND', status: 'ACTIVE', emailVerified: true });
    if (path === '/brands/me') return brandError
      ? route.fulfill({ status: 500, json: { success: false, message: 'backend down' } })
      : ok({ userId: 1, status: 'APPROVED' });
    if (path === '/ai-assistant/health') return ok({ status: 'fixture-ok', service: 'fixture' });
    if (path === '/ai-assistant/chat') {
      chatCalls += 1;
      return chat ? chat(route, ok, chatCalls) : ok(longReply('scroll-conversation'));
    }
    if (path === '/categories') return ok([{ id: 1, name: 'Beauty', slug: 'beauty', parentId: null, children: [] }]);
    return ok([]);
  });
}

async function loginPage(t, size) {
  const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce' });
  t.after(() => context.close());
  await mockApi(context);
  const page = await context.newPage();
  await page.goto(`${origin}/auth/login`);
  await expect(page.getByRole('button', { name: 'Tiếp tục' })).toBeVisible();
  return { page, context };
}

const composer = (page) => page.getByRole('textbox', { name: 'Tin nhắn cho AI' });
async function assistantPage(t, size, seedHistory = 0) {
  const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce' });
  t.after(() => context.close());
  await mockApi(context);
  await context.addInitScript(({ count }) => {
    localStorage.setItem('kol_access_token', 'a');
    localStorage.setItem('kol_refresh_token', 'refresh-a');
    if (!count) return;
    const now = Date.now();
    localStorage.setItem('kol_ai_assistant:v2:1', JSON.stringify({
      activeConversationId: null,
      history: Array.from({ length: count }, (_, i) => ({
        conversationId: `seeded-${i}`, title: `Cuộc trò chuyện ${i}`, createdAt: now - i * 60000, lastActivityAt: now - i * 60000,
        resultState: 'empty', messages: [], criteria: {}, recommendations: [], selectedKolId: null,
      })),
    }));
  }, { count: seedHistory });
  const page = await context.newPage();
  await page.goto(`${origin}/ai-assistant`);
  await expect(composer(page)).toBeVisible();
  const chatTab = page.getByRole('button', { name: 'Chat', exact: true });
  for (let i = 0; i < 4; i += 1) {
    if (await chatTab.isVisible()) await chatTab.click();
    const before = await page.evaluate(() => (document.body.textContent || '').split('Dạ, mình đã ghi nhận').length);
    await composer(page).fill(`nhu cầu số ${i}`);
    await page.getByRole('button', { name: 'Gửi', exact: true }).click();
    await page.waitForFunction((n) => (document.body.textContent || '').split('Dạ, mình đã ghi nhận').length > n, before);
  }
  return { page, context };
}

test('login: no document scroll and no clipped form while the form fits', async (t) => {
  for (const size of LOCKED) {
    const { page } = await loginPage(t, size);
    const label = `login ${size.width}x${size.height}`;
    await assertNoDocumentScroll(page, label);
    // The submit button and the register link are what a user must be able to press.
    for (const target of [page.getByRole('button', { name: 'Tiếp tục' }), page.getByRole('link', { name: 'Tạo tài khoản' })]) {
      const box = await target.boundingBox();
      assert.ok(box, `${label}: ${await target.innerText()} is not rendered`);
      assert.ok(box.y >= 0 && box.y + box.height <= size.height, `${label}: ${await target.innerText()} is clipped (${box.y}..${box.y + box.height})`);
    }
    await page.screenshot({ path: `/tmp/scroll-lock-login-${size.width}x${size.height}.png` });
    await page.context().close();
  }
});

test('login: below the threshold the page scrolls again and the whole form is reachable', async (t) => {
  const { page } = await loginPage(t, FALLBACK);
  const before = await docSize(page);
  assert.ok(before.scrollHeight > before.clientHeight, `login ${FALLBACK.width}x${FALLBACK.height}: expected document scroll, got ${before.scrollHeight}/${before.clientHeight}`);
  const register = page.getByRole('link', { name: 'Tạo tài khoản' });
  await register.scrollIntoViewIfNeeded();
  const box = await register.boundingBox();
  assert.ok(box && box.y + box.height <= FALLBACK.height, 'register link must be reachable by scrolling');
  await page.screenshot({ path: `/tmp/scroll-lock-login-${FALLBACK.width}x${FALLBACK.height}.png` });
});

test('assistant: page fits the viewport while chat, results and compare panes scroll on their own', async (t) => {
  for (const size of LOCKED) {
    const { page } = await assistantPage(t, size);
    const label = `assistant ${size.width}x${size.height}`;
    const chatTab = page.getByRole('button', { name: 'Chat', exact: true });
    const resultsTab = page.getByRole('button', { name: /^Kết quả/ });
    const mobileTabs = await chatTab.isVisible();

    // Chat: composer always in view, message history scrolls inside the pane.
    if (mobileTabs) await chatTab.click();
    await assertNoDocumentScroll(page, `${label} (chat tab)`);
    const input = await composer(page).boundingBox();
    assert.ok(input && input.y >= 0 && input.y + input.height <= size.height, `${label}: composer is not fully in view (${input?.y}..${input && input.y + input.height})`);
    const chatPane = await paneOf(page.getByText('Dạ, mình đã ghi nhận nhu cầu của bạn.').last());
    assert.ok(chatPane, `${label}: chat history has no scrolling pane`);
    assert.ok(chatPane.scrollHeight > chatPane.clientHeight, `${label}: chat history does not overflow its pane (${chatPane.scrollHeight}/${chatPane.clientHeight})`);
    assert.ok(chatPane.scrolled, `${label}: chat history pane cannot scroll`);
    assert.equal(await page.evaluate(() => window.scrollY), 0, `${label}: document scrolled while scrolling chat`);

    // Results: list and compare pane scroll inside themselves, mobile tabs still switch.
    if (mobileTabs) await resultsTab.click();
    await assertNoDocumentScroll(page, `${label} (results tab)`);
    const listPane = await paneOf(page.getByRole('heading', { name: 'KOL đề xuất' }).locator('..').locator('..'));
    assert.ok(listPane, `${label}: results list has no scrolling pane`);
    assert.ok(listPane.scrollHeight > listPane.clientHeight, `${label}: results list does not overflow its pane (${listPane.scrollHeight}/${listPane.clientHeight})`);
    const comparePane = await paneOf(page.locator('#kol-detail'));
    assert.ok(comparePane, `${label}: compare pane has no scrolling pane`);
    assert.ok(comparePane.scrolled, `${label}: compare pane cannot scroll`);
    if (size.width >= 1280) {
      assert.ok(comparePane.scrollHeight > comparePane.clientHeight, `${label}: compare pane does not overflow (${comparePane.scrollHeight}/${comparePane.clientHeight})`);
    }
    if (mobileTabs) {
      await chatTab.click();
      await expect(composer(page)).toBeVisible();
      await expect(page.getByRole('heading', { name: 'KOL đề xuất' })).toBeHidden();
    }
    await page.screenshot({ path: `/tmp/scroll-lock-assistant-${size.width}x${size.height}.png` });
    await page.context().close();
  }
});

test('assistant: below the threshold the page scrolls again and the composer stays reachable', async (t) => {
  const { page } = await assistantPage(t, FALLBACK);
  const before = await docSize(page);
  assert.ok(before.scrollHeight > before.clientHeight, `assistant ${FALLBACK.width}x${FALLBACK.height}: expected document scroll, got ${before.scrollHeight}/${before.clientHeight}`);
  // The last reply switched the mobile panel to results; the composer lives on the chat tab.
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await composer(page).scrollIntoViewIfNeeded();
  const box = await composer(page).boundingBox();
  assert.ok(box && box.y >= 0 && box.y + box.height <= FALLBACK.height, 'composer must be reachable by scrolling');
  await page.getByRole('button', { name: /^Kết quả/ }).click();
  await page.getByRole('heading', { name: 'KOL đề xuất' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `/tmp/scroll-lock-assistant-${FALLBACK.width}x${FALLBACK.height}.png` });
});

test('assistant gate (guest): the closed-access screen is locked to the viewport too', async (t) => {
  for (const size of LOCKED) {
    const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce' });
    t.after(() => context.close());
    await mockApi(context);
    const page = await context.newPage();
    await page.goto(`${origin}/ai-assistant`);
    const login = page.getByRole('main').getByRole('link', { name: 'Đăng nhập' });
    await expect(login).toBeVisible();
    await assertNoDocumentScroll(page, `gate ${size.width}x${size.height}`);
    const box = await login.boundingBox();
    assert.ok(box && box.y + box.height <= size.height, `gate ${size.width}x${size.height}: sign-in link is cut off`);
    await page.context().close();
  }
});

test('assistant: history drawer and criteria editor still scroll inside the locked page', async (t) => {
  const { page } = await assistantPage(t, { width: 1280, height: 720 }, 10);
  await page.getByRole('button', { name: /Lịch sử/ }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText('Cuộc trò chuyện 8')).toBeAttached();
  const drawerPane = await paneOf(drawer.getByText('Cuộc trò chuyện 8'));
  assert.ok(drawerPane, 'history drawer has no scrolling body');
  assert.ok(drawerPane.scrollHeight > drawerPane.clientHeight, `history drawer does not scroll its list (${drawerPane.scrollHeight}/${drawerPane.clientHeight})`);
  assert.ok(drawerPane.scrolled, 'history drawer list cannot scroll');
  const drawerBox = await drawer.boundingBox();
  assert.ok(drawerBox && drawerBox.height <= 720, 'history drawer is cut off by the viewport');
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  // The criteria editor head scrolls itself instead of being clipped by the panel.
  await page.getByRole('button', { name: 'Chỉnh sửa tiêu chí' }).click();
  await expect(page.getByText('Đang tải danh mục…')).toHaveCount(0);
  const editorSubmit = page.getByRole('button', { name: 'Tìm KOL', exact: true });
  await editorSubmit.scrollIntoViewIfNeeded();
  const submitBox = await editorSubmit.boundingBox();
  assert.ok(submitBox && submitBox.y + submitBox.height <= 720, 'criteria editor submit is cut off');
  await assertNoDocumentScroll(page, 'assistant 1280x720 (criteria editor open)');
  await page.screenshot({ path: '/tmp/scroll-lock-assistant-editor-1280x720.png' });
});

/** The element must be fully inside the viewport after scrolling to it — never clipped. */
async function assertReachable(locator, label) {
  // Retried as one step: a page that re-renders (session restore) can detach the element
  // between the scroll and the measurement. A really clipped element keeps failing.
  await expect(async () => {
    await locator.scrollIntoViewIfNeeded({ timeout: 1000 });
    const box = await locator.boundingBox();
    const innerHeight = await locator.page().evaluate(() => window.innerHeight);
    assert.ok(box, `${label}: not rendered`);
    assert.ok(box.y >= -0.5 && box.y + box.height <= innerHeight + 0.5,
      `${label}: clipped/unreachable (${Math.round(box.y)}..${Math.round(box.y + box.height)} of ${innerHeight})`);
  }).toPass({ timeout: 5000 });
}

test('login: grown content (blocked notice + long error) is never clipped', async (t) => {
  for (const size of [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 1280, height: 640 }, { width: 1280, height: 720 }]) {
    const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce' });
    t.after(() => context.close());
    await mockApi(context);
    await context.route('**/api/v1/auth/login', (route) => route.fulfill({
      status: 401,
      json: {
        // Auth screens show Vietnamese text mapped from `errorCode` (lib/auth/error-messages.ts),
        // never the backend `message`.
        success: false, errorCode: 'INVALID_CREDENTIALS',
        message: 'Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại thông tin đăng nhập, hoặc dùng chức năng quên mật khẩu để đặt lại mật khẩu cho tài khoản của bạn.',
      },
    }));
    const page = await context.newPage();
    await page.goto(`${origin}/auth/login?blocked=1`);
    await page.getByLabel('Email', { exact: true }).fill('brand@example.test');
    await page.getByLabel('Mật khẩu', { exact: true }).fill('wrong-password');
    await page.getByRole('button', { name: 'Tiếp tục' }).click();
    const label = `login grown ${size.width}x${size.height}`;
    await expect(page.getByText('Tài khoản của bạn đã bị cấm hoặc vô hiệu hóa')).toBeVisible();
    await expect(page.getByText('Email hoặc mật khẩu không đúng')).toBeVisible();

    // Both ends of the card must be reachable: neither the brand mark above nor the
    // register link below may be cut off by the page.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const brand = await page.getByRole('link', { name: /KOL Hub/ }).boundingBox();
    assert.ok(brand && brand.y >= -0.5, `${label}: brand mark clipped above the page (${brand && Math.round(brand.y)})`);
    await assertReachable(page.getByRole('link', { name: 'Tạo tài khoản' }), `${label}: register link`);
    await assertReachable(page.getByRole('button', { name: 'Tiếp tục' }), `${label}: submit`);
    // If it does not fit, the page scrolls; it must never sit clipped inside a fixed box.
    const d = await docSize(page);
    assert.ok(d.scrollHeight >= d.clientHeight, `${label}: content taller than the document (${d.scrollHeight} < ${d.clientHeight})`);
    await page.screenshot({ path: `/tmp/scroll-lock-login-grown-${size.width}x${size.height}.png` });
    await page.context().close();
  }
});

test('assistant: reset line + error banner + multi-line message keep the composer reachable', async (t) => {
  for (const size of [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 1280, height: 640 }]) {
    const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce' });
    t.after(() => context.close());
    await mockApi(context, {
      chat: (route, ok, n) => (n === 1
        ? ok(longReply('conv-grown'))
        : n === 2
          ? route.fulfill({ status: 404, json: { success: false, errorCode: 'CONVERSATION_EXPIRED' } })
          : route.fulfill({ status: 503, contentType: 'text/html', body: '<html/>' })),
    });
    await context.addInitScript(() => {
      localStorage.setItem('kol_access_token', 'a');
      localStorage.setItem('kol_refresh_token', 'refresh-a');
    });
    const page = await context.newPage();
    await page.goto(`${origin}/ai-assistant`);
    await expect(composer(page)).toBeVisible();
    const chatTab = page.getByRole('button', { name: 'Chat', exact: true });
    const sendButton = page.getByRole('button', { name: 'Gửi', exact: true });
    const type = async (text) => {
      if (await chatTab.isVisible()) await chatTab.click();
      await composer(page).fill(text);
    };
    // Waits on the document text: the reply pane is hidden on the mobile results tab.
    // reply → expired handle (reset line) → 503 (error banner with retry)
    const replies = await page.evaluate(() => (document.body.textContent || '').split('Dạ, mình đã ghi nhận').length);
    await type('nhu cầu đầu tiên');
    await sendButton.click();
    await page.waitForFunction((n) => (document.body.textContent || '').split('Dạ, mình đã ghi nhận').length > n, replies);
    const resets = await page.evaluate(() => (document.body.textContent || '').split('Phiên đã hết hạn.').length);
    await type('nhu cầu thứ hai');
    await sendButton.click();
    await page.waitForFunction((n) => (document.body.textContent || '').split('Phiên đã hết hạn.').length > n, resets);
    const retry = page.getByRole('button', { name: 'Thử gửi lại' });
    await expect(retry).toHaveCount(0);
    const errors = await page.evaluate(() => (document.body.textContent || '').split('Thử gửi lại').length);
    await type('nhu cầu thứ ba');
    await sendButton.click();
    await page.waitForFunction((n) => (document.body.textContent || '').split('Thử gửi lại').length > n, errors);
    await assertReachable(retry, `assistant grown ${size.width}x${size.height}: retry button`);

    // Grow the composer: 14 lines of message on top of both banners.
    await composer(page).fill(Array.from({ length: 14 }, (_, i) => `dòng ${i}: cần KOL thời trang trên TikTok`).join('\n'));
    const label = `assistant grown ${size.width}x${size.height}`;
    await assertReachable(sendButton, `${label}: send button`);
    await assertReachable(retry, `${label}: retry button`);
    await assertReachable(composer(page), `${label}: composer`);
    await assertNoDocumentScroll(page, label);
    await page.screenshot({ path: `/tmp/scroll-lock-assistant-grown-${size.width}x${size.height}.png` });
    await page.context().close();
  }
});

test('assistant: the gate with a retry button and a long email stay reachable', async (t) => {
  for (const size of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce' });
    t.after(() => context.close());
    await mockApi(context, { brandError: true, email: 'brand-with-a-very-long-address@example-brand-domain.test' });
    await context.addInitScript(() => {
      localStorage.setItem('kol_access_token', 'a');
      localStorage.setItem('kol_refresh_token', 'refresh-a');
    });
    const page = await context.newPage();
    await page.goto(`${origin}/ai-assistant`);
    const retry = page.getByRole('button', { name: 'Kiểm tra lại hồ sơ' });
    await expect(retry).toBeVisible();
    await assertReachable(retry, `gate ${size.width}x${size.height}: retry`);
    await assertNoDocumentScroll(page, `gate ${size.width}x${size.height} (error)`);
    await page.screenshot({ path: `/tmp/scroll-lock-gate-error-${size.width}x${size.height}.png` });
    await page.context().close();
  }

  // Long brand email + long conversation id must not grow or overflow the panel header.
  const size = { width: 360, height: 640 };
  const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce' });
  t.after(() => context.close());
  await mockApi(context, {
    email: 'brand-with-a-very-long-address@example-brand-domain.test',
    chat: (route, ok) => ok(longReply('conversation-identifier-0123456789-abcdefghij')),
  });
  await context.addInitScript(() => {
    localStorage.setItem('kol_access_token', 'a');
    localStorage.setItem('kol_refresh_token', 'refresh-a');
  });
  const page = await context.newPage();
  await page.goto(`${origin}/ai-assistant`);
  const replies = await page.evaluate(() => (document.body.textContent || '').split('Dạ, mình đã ghi nhận').length);
  await composer(page).fill('nhu cầu với email dài');
  await page.getByRole('button', { name: 'Gửi', exact: true }).click();
  await page.waitForFunction((n) => (document.body.textContent || '').split('Dạ, mình đã ghi nhận').length > n, replies);
  await assertNoDocumentScroll(page, 'assistant 360x640 (long header)');
  // The reply switched the mobile panel to results; the composer lives on the chat tab.
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await assertReachable(composer(page), 'assistant 360x640 (long header): composer');
});

// ─── Chat, auth, account/payment, notifications and admin tables ──────────────
// Same proof shape as above: the document must not scroll where a screen is locked, the
// pane that owns the overflow must actually scroll, and every control a user needs must be
// fully inside the viewport. Where a screen falls back, the page must scroll and nothing may
// be clipped. Everything here runs on anonymously mocked API responses.

const LONG_ERROR =
  'Email hoặc mật khẩu không đúng, hoặc tài khoản đã bị tạm khoá sau nhiều lần đăng nhập thất bại. '
  + 'Vui lòng thử lại sau ít phút, kiểm tra lại địa chỉ email, hoặc dùng chức năng quên mật khẩu để đặt lại.';

const fixtureOf = (() => {
  const now = new Date('2026-01-01T10:00:00Z').toISOString();
  const repeat = (text, times) => text.repeat(times);
  const paged = (content, totalPages = 1) => ({
    content, totalElements: content.length * totalPages, totalPages, currentPage: 0,
    pageSize: content.length, hasNext: totalPages > 1, hasPrevious: false,
  });
  const withRow = (n, make) => Array.from({ length: n }, (_, i) => make(i));
  const booking = {
    id: 1, brandProfileId: 1, brandCompanyName: 'Thương hiệu thử nghiệm', kolProfileId: 2,
    kolDisplayName: 'KOL thử nghiệm', campaignTitle: repeat('Chiến dịch mùa hè với tên rất dài ', 3),
    campaignBrief: repeat('Mô tả chiến dịch. ', 8), deliverables: 'Video 30s', budget: 5000000,
    platformFeePercent: 10, platformFeeAmount: 500000, kolNetAmount: 4500000,
    startDate: now, endDate: now, status: 'IN_PROGRESS', rejectReason: null, cancelReason: null,
    revisionFeedback: null, revisionRequestedAt: null, invoiceUrl: null, attachmentUrl: null,
    createdAt: now, updatedAt: now, submittedDeliverables: [], kolApplicationDocumentUrl: null,
  };
  const messages = (n, prefix) => withRow(n, (i) => ({
    id: i + 1, senderUserId: i % 2 ? 1 : 2, senderRole: i % 2 ? 'BRAND' : 'KOL',
    content: `${prefix} ${i}: ${repeat('Nội dung tin nhắn dài để thử cuộn khung tin nhắn. ', 3)}`,
    attachmentUrl: null, createdAt: now,
  }));
  return {
    user: (role) => ({ id: 1, email: 'brand@example.test', role, status: 'ACTIVE', emailVerified: true }),
    booking,
    bookingMessages: paged(messages(24, 'Tin nhắn')),
    application: {
      id: 1, productId: 1, kolProfileId: 2, kolDisplayName: 'KOL thử nghiệm', kolSlug: 'kol-thu',
      kolAvatarUrl: null, kolAvgRating: 4.5, kolReviewCount: 12, kolMaxFollowerCount: 120000,
      kolMinPrice: 3000000, message: repeat('Lời nhắn ứng tuyển dài. ', 4), proposedPrice: 4000000,
      brandCounterPrice: null, brandNegotiationNote: null, kolNegotiationReply: null, status: 'PENDING',
      bookingId: null, rejectReason: null, createdAt: now,
    },
    applicationMessages: paged(messages(24, 'Thương lượng')),
    product: {
      id: 1, brandProfileId: 1, brandCompanyName: 'Thương hiệu thử nghiệm',
      title: repeat('Sản phẩm với tiêu đề khá dài ', 2), description: repeat('Mô tả. ', 8),
      imageUrl: null, attachmentUrl: null, budget: 5000000, categoryId: 1, categoryName: 'Beauty',
      requiredPlatform: 'TIKTOK', minFollowers: 1000, slots: 3, status: 'OPEN', deadline: now,
      applicationCount: 2, hasApplied: false, createdAt: now, updatedAt: now,
    },
    notifications: paged(withRow(20, (i) => ({
      id: i + 1, userId: 1, type: 'BOOKING_CREATED', title: `Thông báo ${i} với tiêu đề dài để thử`,
      message: repeat('Nội dung thông báo dài để thử cuộn danh sách. ', 3), link: null,
      readAt: i % 3 ? now : null, createdAt: now,
    })), 2),
    unread: { count: 7 },
    adminUsers: paged(withRow(20, (i) => ({
      id: i + 1, email: `user${i}@example.test`, role: ['BRAND', 'KOL', 'ADMIN'][i % 3],
      status: 'ACTIVE', emailVerified: true, createdAt: now, profileDisplayName: `Người dùng ${i}`,
      kolSlug: null, kolProfileStatus: null, brandProfileId: null,
    })), 2),
    adminBookings: paged(withRow(20, (i) => ({ ...booking, id: i + 1, campaignTitle: `Chiến dịch ${i} với tên dài để thử` })), 2),
    adminBrands: paged(withRow(20, (i) => ({
      id: i + 1, userId: i + 10, companyName: `Công ty ${i} với tên doanh nghiệp dài`, industry: 'Beauty',
      taxCode: `01010${i}`, contactName: `Liên hệ ${i}`, contactPhone: '0900000000',
      website: 'https://example.test', description: repeat('Mô tả brand. ', 3),
      status: 'PENDING_REVIEW', rejectReason: null, createdAt: now, address: 'Hà Nội', logoUrl: null,
    })), 2),
    adminKols: paged(withRow(20, (i) => ({
      id: i + 1, userId: i + 20, displayName: `KOL ${i} với tên hiển thị dài`, slug: `kol-${i}`,
      bio: repeat('Giới thiệu. ', 3), status: 'PENDING_REVIEW', avgRating: 4.5, reviewCount: 3,
      maxFollowerCount: 120000, createdAt: now, avatarUrl: null, categories: ['Beauty'],
      platforms: [], rejectReason: null, city: 'Hà Nội', gender: 'FEMALE', dateOfBirth: now,
      minPrice: 3000000,
    })), 2),
    withdrawals: paged(withRow(20, (i) => ({
      id: i + 1, userId: 1, requesterEmail: `user${i}@example.test`, requesterRole: 'KOL',
      amount: 1000000, bankName: 'VCB', bankAccount: '0123456789', accountName: 'NGUYEN VAN A',
      status: 'PENDING', rejectReason: null, createdAt: now, processedAt: null,
    })), 2),
    // 20 root categories with children: the tree has to scroll on its own.
    categories: withRow(20, (i) => ({
      id: i + 1, name: `Danh mục ${i}`, slug: `danh-muc-${i}`, parentId: null,
      children: withRow(3, (c) => ({ id: 100 + i * 10 + c, name: `Danh mục con ${i}.${c}`, slug: `con-${i}-${c}`, parentId: i + 1, children: [] })),
    })),
  };
})();

/** Serve the screens' fixtures. `sendFails` makes the chat send endpoint return an error. */
async function mockScreens(context, { role = 'BRAND', sendFails = false, forgotFails = false, resetFails = false } = {}) {
  const f = fixtureOf;
  await context.route('**/api/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    // Keep the SSE stream pending, like the real backend does.
    if (path.endsWith('/stream')) return new Promise(() => {});
    if (request.method() === 'POST' && sendFails && /^\/(bookings|applications)\/\d+\/messages$/.test(path)) {
      return route.fulfill({ status: 500, json: { success: false, message: LONG_ERROR } });
    }
    if (path === '/auth/forgot-password' && forgotFails) {
      return route.fulfill({ status: 429, json: { success: false, message: LONG_ERROR } });
    }
    if (path === '/auth/reset-password' && resetFails) {
      return route.fulfill({ status: 400, json: { success: false, message: LONG_ERROR } });
    }
    switch (path) {
      case '/users/me': return ok(f.user(role));
      case '/brands/me': return ok({ userId: 1, status: 'APPROVED' });
      case '/bookings/1': return ok(f.booking);
      case '/bookings/1/messages': return ok(f.bookingMessages);
      case '/applications/1': return ok(f.application);
      case '/applications/1/messages': return ok(f.applicationMessages);
      case '/products/1': return ok(f.product);
      case '/notifications/me': return ok(f.notifications);
      case '/notifications/me/unread-count': return ok(f.unread);
      case '/admin/users': return ok(f.adminUsers);
      case '/admin/bookings': return ok(f.adminBookings);
      case '/admin/brands': return ok(f.adminBrands);
      case '/admin/kols': return ok(f.adminKols);
      case '/withdraws/admin': return ok(f.withdrawals);
      case '/categories': return ok(f.categories);
      default: return ok([]);
    }
  });
  await context.addInitScript(({ role }) => {
    localStorage.setItem('kol_access_token', 'a');
    localStorage.setItem('kol_refresh_token', 'refresh-a');
    if (role === 'ADMIN') localStorage.setItem('kol_user_role', 'ADMIN');
  }, { role });
}

/** Open a route on a signed-in mocked session. */
async function screen(t, path, size, opts = {}) {
  const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce' });
  t.after(() => context.close());
  await mockScreens(context, opts);
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 120)));
  await page.goto(`${origin}${path}`);
  return { page, context, pageErrors };
}

/** The pane that owns a node's overflow must really scroll, without moving the document. */
async function assertInnerScroll(locator, label) {
  const pane = await paneOf(locator);
  assert.ok(pane, `${label}: no scrolling pane around ${await locator.first().innerText().catch(() => 'node')}`);
  assert.ok(pane.scrollHeight > pane.clientHeight + 1, `${label}: pane does not overflow (${pane.scrollHeight}/${pane.clientHeight})`);
  assert.ok(pane.scrolled, `${label}: pane cannot scroll`);
  assert.equal(await locator.page().evaluate(() => window.scrollY), 0, `${label}: the document scrolled while scrolling the pane`);
}

const chatComposer = (page) => page.getByPlaceholder('Nhập tin nhắn...');
const negotiationComposer = (page) => page.getByPlaceholder(/Nhắn tin với (KOL|Brand)/);

for (const [name, path, composerOf, sentText] of [
  ['bookings messages', '/bookings/1/messages', chatComposer, 'Tin nhắn 20'],
  ['application chat', '/applications/1/chat', negotiationComposer, 'Thương lượng 20'],
]) {
  test(`${name}: the page is one viewport and the message list scrolls inside it`, async (t) => {
    for (const size of LOCKED) {
      const { page } = await screen(t, path, size);
      const label = `${name} ${size.width}x${size.height}`;
      await expect(composerOf(page)).toBeVisible();
      // Wait for the history: an empty list is short and would pass the checks vacuously.
      await expect(page.getByText(sentText, { exact: false }).first()).toBeVisible({ timeout: 15000 });
      await assertNoDocumentScroll(page, label);
      await assertReachable(composerOf(page), `${label}: composer`);
      await assertReachable(page.getByRole('button', { name: 'Gửi', exact: true }), `${label}: send`);
      await assertInnerScroll(page.getByText(sentText, { exact: false }).first(), `${label}: message list`);
    }
  });

  test(`${name}: a long title, a send error and a multi-line message keep the composer reachable`, async (t) => {
    for (const size of [{ width: 360, height: 640 }, { width: 1280, height: 720 }]) {
      const { page } = await screen(t, path, size, { sendFails: true });
      const label = `${name} grown ${size.width}x${size.height}`;
      await expect(composerOf(page)).toBeVisible();
      await expect(page.getByText(sentText, { exact: false }).first()).toBeVisible({ timeout: 15000 });
      await composerOf(page).fill(Array.from({ length: 12 }, (_, i) => `dòng ${i}: cần KOL thời trang trên TikTok`).join('\n'));
      await page.getByRole('button', { name: 'Gửi', exact: true }).click();
      await expect(page.getByText(LONG_ERROR.slice(0, 40), { exact: false })).toBeVisible();
      await assertReachable(composerOf(page), `${label}: composer`);
      await assertReachable(page.getByRole('button', { name: 'Gửi', exact: true }), `${label}: send`);
      await assertNoDocumentScroll(page, label);
    }
  });

  test(`${name}: on a short landscape viewport the page scrolls again and the composer stays reachable`, async (t) => {
    const { page } = await screen(t, path, FALLBACK);
    const label = `${name} ${FALLBACK.width}x${FALLBACK.height}`;
    await expect(page.getByText(sentText, { exact: false }).first()).toBeVisible({ timeout: 15000 });
    const before = await docSize(page);
    assert.ok(before.scrollHeight > before.clientHeight, `${label}: expected the page to scroll, got ${before.scrollHeight}/${before.clientHeight}`);
    await assertReachable(composerOf(page), `${label}: composer`);
  });
}

test('auth screens: one viewport, and a long error never clips the card', async (t) => {
  const routes = [
    { path: '/auth/forgot-password', action: () => 'button', name: 'Gửi liên kết đặt lại', fits: ['desktop', 'mobile'] },
    { path: '/auth/reset-password?token=test-token', action: () => 'button', name: 'Lưu mật khẩu mới', fits: ['desktop'] },
    { path: '/auth/check-email', action: () => 'button', name: /Gửi lại email xác nhận|Gửi lại sau/, fits: ['desktop'] },
    { path: '/auth/verify-email?token=test-token', action: () => 'heading', name: /Xác nhận|Đang xác nhận/, fits: ['desktop', 'mobile'] },
    { path: '/auth/email-verified?token=test-token', action: () => 'heading', name: /xác minh|xác nhận/i, fits: ['desktop', 'mobile'] },
  ];
  for (const route of routes) {
    for (const size of LOCKED) {
      const { page } = await screen(t, route.path, size);
      const label = `auth ${route.path} ${size.width}x${size.height}`;
      const control = route.action() === 'button'
        ? page.getByRole('button', { name: route.name })
        : page.getByRole('heading', { name: route.name }).first();
      await expect(control).toBeVisible({ timeout: 15000 });
      await assertReachable(control, `${label}: main action`);
      const kind = size.width > 400 ? 'desktop' : 'mobile';
      if (route.fits.includes(kind)) await assertNoDocumentScroll(page, label);
    }
  }

  // The legacy path redirects to the same page.
  const { page } = await screen(t, '/reset-password?token=test-token', LOCKED[0]);
  await expect(page).toHaveURL(/\/auth\/reset-password\?token=test-token$/);
  await assertNoDocumentScroll(page, 'reset-password redirect 1440x900');
});

test('forgot password: the card grows with a long error and the page scrolls instead of clipping', async (t) => {
  for (const size of [{ width: 360, height: 640 }, { width: 1280, height: 720 }]) {
    const { page } = await screen(t, '/auth/forgot-password', size, { forgotFails: true });
    const label = `forgot password grown ${size.width}x${size.height}`;
    await page.getByLabel('Email', { exact: true }).fill('brand@example.test');
    await page.getByRole('button', { name: 'Gửi liên kết đặt lại' }).click();
    // 429: the mapped rate-limit text replaces the server message (lib/auth/error-messages.ts).
    await expect(page.getByText('Bạn thao tác quá nhanh', { exact: false })).toBeVisible();
    await assertReachable(page.getByRole('button', { name: 'Gửi liên kết đặt lại' }), `${label}: submit`);
    await assertReachable(page.getByRole('link', { name: 'Quay lại đăng nhập' }), `${label}: back link`);
    await assertReachable(page.getByRole('link', { name: /KOL Hub/ }), `${label}: brand mark`);
  }
});

test('reset password: a rejected long error keeps the form and the back link reachable', async (t) => {
  for (const size of [{ width: 360, height: 640 }, { width: 1280, height: 720 }]) {
    const { page } = await screen(t, '/auth/reset-password?token=test-token', size, { resetFails: true });
    const label = `reset password grown ${size.width}x${size.height}`;
    await page.getByLabel('Mật khẩu mới', { exact: true }).fill('mat-khau-moi-123');
    await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('mat-khau-moi-123');
    await page.getByRole('button', { name: 'Lưu mật khẩu mới' }).click();
    // No errorCode: the page's own fallback replaces the server message (lib/auth/error-messages.ts).
    await expect(page.getByText('Không thể đặt lại mật khẩu', { exact: false })).toBeVisible();
    await assertReachable(page.getByRole('button', { name: 'Lưu mật khẩu mới' }), `${label}: submit`);
    await assertReachable(page.getByRole('link', { name: 'Quay lại đăng nhập' }), `${label}: back link`);
    await assertReachable(page.getByRole('link', { name: /KOL Hub/ }), `${label}: brand mark`);
  }
});

test('account and payment result: no document scroll while the card fits, and the delete-account panel stays reachable', async (t) => {
  for (const size of LOCKED) {
    const { page } = await screen(t, '/account', size);
    const label = `account ${size.width}x${size.height}`;
    await expect(page.getByRole('heading', { name: 'Tài khoản' })).toBeVisible();
    await assertReachable(page.getByRole('button', { name: /Xoá tài khoản/ }), `${label}: delete account button`);
    if (size.height >= 700) await assertNoDocumentScroll(page, label);
  }

  // The confirm dialog is a modal: it must fit and stay inside the viewport on a phone.
  const { page } = await screen(t, '/account', { width: 360, height: 640 });
  await page.getByRole('button', { name: /Xoá tài khoản/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await assertReachable(page.getByRole('dialog').getByRole('button', { name: /Xoá|Huỷ/ }).last(), 'account 360x640: dialog actions');

  for (const size of LOCKED) {
    const { page: result } = await screen(t, '/payment/result?success=true&bookingId=1', size);
    const label = `payment result ${size.width}x${size.height}`;
    await expect(result.getByRole('heading', { name: 'Thanh toán thành công!' })).toBeVisible();
    await assertReachable(result.getByRole('link', { name: /Xem chi tiết đơn/ }), `${label}: booking link`);
    if (size.height >= 700) await assertNoDocumentScroll(result, label);
  }
});

test('notifications: desktop locks the page and scrolls the list inside it; phones keep the page scroll', async (t) => {
  for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
    const { page } = await screen(t, '/notifications', size);
    const label = `notifications ${size.width}x${size.height}`;
    await expect(page.getByRole('heading', { name: 'Thông báo' })).toBeVisible();
    await assertNoDocumentScroll(page, label);
    await assertInnerScroll(page.getByText('Thông báo 3 với tiêu đề dài', { exact: false }).first(), `${label}: list`);
    // The toolbar and the pager stay on screen while the list moves.
    await assertReachable(page.getByRole('button', { name: 'Tất cả', exact: true }), `${label}: filter tabs`);
    await assertReachable(page.getByRole('navigation').last(), `${label}: pager`);
  }

  for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }, FALLBACK]) {
    const { page } = await screen(t, '/notifications', size);
    const label = `notifications ${size.width}x${size.height}`;
    await expect(page.getByRole('heading', { name: 'Thông báo' })).toBeVisible();
    // The heading renders before the list arrives; measure only once the rows are in.
    await expect(page.getByText('Thông báo 9 với tiêu đề dài', { exact: false }).first()).toBeAttached();
    const d = await docSize(page);
    assert.ok(d.scrollHeight > d.clientHeight, `${label}: expected the page to scroll, got ${d.scrollHeight}/${d.clientHeight}`);
    await assertReachable(page.getByText('Thông báo 9 với tiêu đề dài', { exact: false }).first(), `${label}: last items`);
  }
});

for (const [name, path, rowText] of [
  ['users', '/admin/users', 'user3@example.test'],
  ['bookings', '/admin/bookings', 'Chiến dịch 3 với tên dài'],
  ['withdrawals', '/admin/withdrawals', 'user3@example.test'],
  ['categories', '/admin/categories', 'Danh mục 4'],
  ['brand review', '/admin/brands/review', 'Công ty 3 với tên doanh nghiệp dài'],
  ['kol review', '/admin/kols/review', 'KOL 3 với tên hiển thị dài'],
]) {
  test(`admin ${name}: one viewport at desktop sizes, the list scrolls inside it`, async (t) => {
    for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
      const { page, pageErrors } = await screen(t, path, size, { role: 'ADMIN' });
      const label = `admin ${name} ${size.width}x${size.height}`;
      await expect(page.getByText(rowText, { exact: false }).first()).toBeVisible({ timeout: 15000 });
      assert.deepEqual(pageErrors, [], `${label}: page errors`);
      await assertNoDocumentScroll(page, label);
      await assertInnerScroll(page.getByText(rowText, { exact: false }).first(), `${label}: list`);
    }

    if (name === 'users') {
      // Confirm dialogs are portalled, but they must still fit the locked viewport.
      const { page } = await screen(t, path, { width: 1280, height: 720 }, { role: 'ADMIN' });
      await expect(page.getByText(rowText, { exact: false }).first()).toBeVisible({ timeout: 15000 });
      await page.getByRole('button', { name: 'Xoá', exact: true }).first().click();
      const confirm = page.getByRole('button', { name: 'Xác nhận xoá' });
      await expect(confirm).toBeVisible();
      await assertReachable(confirm, 'admin users 1280x720: delete confirm dialog');
      await page.keyboard.press('Escape');
    }

    // Narrow (not desktop) keeps the normal page scroll, so a phone can still reach every row.
    const { page } = await screen(t, path, { width: 390, height: 844 }, { role: 'ADMIN' });
    const label = `admin ${name} 390x844`;
    await expect(page.getByText(rowText, { exact: false }).first()).toBeVisible({ timeout: 15000 });
    const d = await docSize(page);
    assert.ok(d.scrollHeight > d.clientHeight, `${label}: expected the page to scroll, got ${d.scrollHeight}/${d.clientHeight}`);
    await assertReachable(page.getByText(rowText, { exact: false }).first(), `${label}: row`);
  });
}

test('admin overview: a page outside the lock list keeps its document scroll', async (t) => {
  const { page } = await screen(t, '/admin', { width: 1440, height: 900 }, { role: 'ADMIN' });
  await expect(page.getByRole('heading', { name: /Quản trị|Tổng quan/i }).first()).toBeVisible({ timeout: 15000 });
  const d = await docSize(page);
  assert.ok(d.scrollHeight > d.clientHeight, `admin overview 1440x900: expected the document to scroll, got ${d.scrollHeight}/${d.clientHeight}`);
});

test('booking detail: the shared chat component keeps its fixed pane and the page scroll there', async (t) => {
  // /bookings/[id] is the other user of BookingChatTab and must stay exactly as it was:
  // page scroll, chat pane capped at min(70vh, 640px) with the message list scrolling inside.
  const size = { width: 1440, height: 900 };
  const { page } = await screen(t, '/bookings/1', size);
  await page.getByRole('button', { name: 'Tin nhắn', exact: true }).click();
  await expect(page.getByPlaceholder('Nhập tin nhắn...')).toBeVisible();
  await expect(page.getByText('Tin nhắn 20', { exact: false }).first()).toBeVisible({ timeout: 15000 });
  const d = await docSize(page);
  assert.ok(d.scrollHeight > d.clientHeight, `booking detail: expected the page to scroll, got ${d.scrollHeight}/${d.clientHeight}`);
  const pane = await paneOf(page.getByText('Tin nhắn 20', { exact: false }).first());
  assert.ok(pane, 'booking detail: message list has no scrolling pane');
  assert.ok(pane.scrollHeight > pane.clientHeight + 1, `booking detail: message list does not overflow (${pane.scrollHeight}/${pane.clientHeight})`);
  assert.ok(pane.clientHeight <= 0.7 * size.height + 1, `booking detail: chat pane left its fixed height (${pane.clientHeight})`);
});
