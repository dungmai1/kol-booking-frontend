// Run with the frontend up: node --test scripts/overflow.browser.test.cjs
// Proves the KOL/brand profile and wallet pages do not scroll sideways on phones, using
// real-shaped data (long Vietnamese names, 200.000.000 ₫ amounts) rather than placeholders.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, expect } = require('@playwright/test');

const origin = process.env.KOL_TEST_ORIGIN || 'http://localhost:3000';
const WIDTHS = [360, 390, 768];
const BIG = 200000000;

const brandCompany = 'Công ty Cổ phần Thương mại Dịch vụ Mỹ phẩm Thiên Nhiên Việt Nam';
const kolProfile = {
  id: 9, userId: 17, slug: 'mai-anh', displayName: 'Nguyễn Thị Mai Anh Phương Thảo',
  avatarUrl: null, coverUrl: null,
  bio: 'KOL làm đẹp, thời trang và ẩm thực. Hợp tác dài hạn với các thương hiệu trong và ngoài nước.',
  gender: 'FEMALE', dateOfBirth: '1995-04-12', city: 'Thành phố Hồ Chí Minh', country: 'Việt Nam',
  status: 'APPROVED', avgRating: 4.8, reviewCount: 128, rejectReason: null, categoryIds: [1],
  channels: [
    { id: 1, platform: 'TIKTOK', username: 'maianhphuongthao_official', url: 'https://tiktok.com/@maianhphuongthao_official', followerCount: 2450000, engagementRate: 8.5 },
    { id: 2, platform: 'INSTAGRAM', username: 'maianh.official.beauty', url: 'https://instagram.com/maianh.official.beauty', followerCount: 890000, engagementRate: 6.2 },
  ],
  pricingPackages: [
    { id: 1, type: 'VIDEO', platform: 'TIKTOK', price: BIG, description: 'Video review 60 giây kèm link sản phẩm' },
    { id: 2, type: 'COMBO', platform: 'INSTAGRAM', price: 150000000, description: 'Combo 3 bài đăng' },
  ],
  portfolio: [
    { id: 1, title: 'Chiến dịch ra mắt sản phẩm chăm sóc da mùa hè 2026', mediaUrl: 'https://images.example.test/portfolio.jpg', mediaType: 'IMAGE' },
  ],
  createdAt: '2025-01-01T00:00:00', updatedAt: '2025-01-01T00:00:00',
};

const reviews = [
  {
    id: 1, bookingId: 1, authorId: 21, targetId: 17, direction: 'BRAND_TO_KOL', rating: 5,
    comment: 'KOL làm việc chuyên nghiệp, nội dung đúng brief và đăng tải đúng hạn.',
    createdAt: '2026-01-05T00:00:00', updatedAt: '2026-01-05T00:00:00',
    authorDisplayName: brandCompany, authorAvatarUrl: null, authorBrandProfileId: 3,
  },
  {
    id: 2, bookingId: 2, authorId: 22, targetId: 17, direction: 'BRAND_TO_KOL', rating: 4,
    comment: 'Tốt.', createdAt: '2026-01-06T00:00:00', updatedAt: '2026-01-06T00:00:00',
    authorDisplayName: 'Vinamilk', authorAvatarUrl: null, authorBrandProfileId: 1,
  },
];

const brand = {
  id: 3, userId: 21, companyName: brandCompany, industry: 'Mỹ phẩm và chăm sóc sắc đẹp',
  logoUrl: null, website: 'https://myphamthiennhienvietnam.com.vn',
  address: 'Tầng 12, Tòa nhà Bitexco, 2 Hải Triều, Bến Nghé, Quận 1, TP HCM',
  bio: 'Thương hiệu mỹ phẩm thuần chay.', country: 'Việt Nam',
  status: 'APPROVED', avgRating: 4.6, reviewCount: 42, createdAt: '2025-01-01T00:00:00',
};

const products = [{
  id: 1, brandProfileId: 3, brandCompanyName: brandCompany,
  title: 'Tìm KOL review bộ sản phẩm dưỡng da cao cấp mùa hè 2026', description: 'Cần KOL nữ',
  imageUrl: null, attachmentUrl: null, budget: BIG, categoryId: 1, categoryName: 'Làm đẹp',
  requiredPlatform: 'TIKTOK', minFollowers: 100000, slots: 3, status: 'OPEN',
  deadline: '2026-03-01T00:00:00', applicationCount: 12, hasApplied: false,
  createdAt: '2025-01-01T00:00:00', updatedAt: '2025-01-01T00:00:00',
}];

const wallet = { id: 1, userId: 17, balanceAvailable: BIG, balanceHeld: 50000000, currency: 'VND' };
const transactions = [1, 2].map(id => ({
  id, walletId: 1, type: 'BOOKING_PAYMENT', amount: BIG, balanceAfter: BIG, bookingId: id,
  externalRef: `PAYOS-2026-000${id}`, status: 'COMPLETED',
  note: 'Thanh toán cho booking chiến dịch ra mắt sản phẩm mùa hè 2026', createdAt: '2026-01-05T10:00:00',
}));
const withdrawals = [{
  id: 1, userId: 17, requesterEmail: 'kol@example.com', requesterRole: 'KOL', amount: BIG,
  bankName: 'Ngân hàng TMCP Ngoại thương Việt Nam (Vietcombank)',
  bankAccount: '0071001234567890', accountName: 'NGUYEN THI MAI ANH PHUONG THAO',
  status: 'PENDING', rejectReason: null, createdAt: '2026-01-06T09:00:00',
}];
const me = { id: 17, email: 'kol@example.com', role: 'KOL', status: 'ACTIVE', emailVerified: true };

const paged = content => ({ content, totalPages: 1, totalElements: content.length });

async function mockApi(page) {
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, '');
    const ok = data => route.fulfill({ json: { success: true, data } });
    if (path === '/users/me') return ok({ ...me, profiles: [] });
    if (path === '/kols/me') return ok(kolProfile);
    if (path.startsWith('/kols/')) return ok(kolProfile);
    if (/^\/users\/\d+\/reviews$/.test(path)) return ok(paged(reviews));
    if (path === '/brands/3') return ok(brand);
    if (path === '/brands/3/products') return ok(paged(products));
    if (path === '/wallet/me') return ok(wallet);
    if (path === '/wallet/me/transactions') return ok(paged(transactions));
    if (path === '/withdraws/me') return ok(paged(withdrawals));
    if (path === '/categories') return ok([{ id: 1, name: 'Làm đẹp', slug: 'lam-dep' }]);
    return ok([]);
  });
}

function start(t, { auth = false } = {}) {
  const browser = chromium.launch();
  t.after(async () => (await browser).close());
  return async (path, width) => {
    const context = await (await browser).newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    if (auth) {
      await page.addInitScript(() => {
        localStorage.setItem('kol_access_token', 'test-token');
        localStorage.setItem('kol_refresh_token', 'test-refresh');
        localStorage.setItem('kol_auth_user', JSON.stringify({ userId: 17, email: 'kol@example.com', role: 'KOL', status: 'ACTIVE', emailVerified: true }));
      });
    }
    await mockApi(page);
    await page.goto(`${origin}${path}`);
    return page;
  };
}

// Every element that reaches past the viewport, ignoring what sits inside a horizontal scroller
// (a tab strip scrolls itself; it must not widen the page).
async function measure(page) {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => {
    const doc = document.documentElement;
    const vw = doc.clientWidth;
    const offenders = [];
    for (const el of document.querySelectorAll('body *')) {
      const box = el.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) continue;
      if (box.right <= vw + 0.5) continue;
      let scroller = el.parentElement;
      let clipped = false;
      while (scroller && scroller !== document.body) {
        const overflowX = getComputedStyle(scroller).overflowX;
        if (overflowX === 'auto' || overflowX === 'scroll' || overflowX === 'hidden') { clipped = true; break; }
        scroller = scroller.parentElement;
      }
      if (!clipped) {
        offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} right=${Math.round(box.right)}`);
      }
    }
    return { scrollWidth: doc.scrollWidth, clientWidth: vw, offenders: offenders.slice(0, 5) };
  });
}

async function assertPageFits(page, path, width) {
  const { scrollWidth, clientWidth, offenders } = await measure(page);
  assert.ok(
    scrollWidth <= clientWidth,
    `${path} at ${width}px: scrollWidth ${scrollWidth} > clientWidth ${clientWidth} (${offenders.join(' | ')})`,
  );
}

async function assertNoSideScroll(visit, path, widths, ready) {
  const results = [];
  for (const width of widths) {
    const page = await visit(path, width);
    await ready(page);
    const { scrollWidth, clientWidth, offenders } = await measure(page);
    results.push({ width, scrollWidth, clientWidth, offenders });
    await page.context().close();
  }
  const scrolling = results.filter(r => r.scrollWidth > r.clientWidth);
  assert.deepEqual(
    scrolling.map(r => `${path} at ${r.width}px: scrollWidth ${r.scrollWidth} > clientWidth ${r.clientWidth} (${r.offenders.join(' | ')})`),
    [],
    `${path} scrolls sideways instead of fitting`,
  );
}

test('/kol/[id]: long names and 200.000.000 ₫ prices do not scroll sideways', async t => {
  const visit = start(t);
  await assertNoSideScroll(visit, '/kol/mai-anh', WIDTHS, async page => {
    await expect(page.getByRole('heading', { name: kolProfile.displayName })).toBeVisible();
    await expect(page.getByText(brandCompany)).toBeVisible();
    await expect(page.getByText(/150\.000\.000/).first()).toBeVisible(); // cheapest package price
  });
});

test('/brand/[id]: long company name and open campaigns do not scroll sideways', async t => {
  const visit = start(t);
  await assertNoSideScroll(visit, '/brand/3', WIDTHS, async page => {
    await expect(page.getByRole('heading', { name: brandCompany, level: 2 })).toBeVisible();
    await expect(page.getByText('Vinamilk').first()).toBeVisible();
    await expect(page.getByText(products[0].title)).toBeVisible();
  });
});

test('/wallet and /kol-dashboard/wallet: big balances, transactions and withdrawals fit', async t => {
  const visit = start(t, { auth: true });
  for (const path of ['/wallet', '/kol-dashboard/wallet']) {
    await assertNoSideScroll(visit, path, WIDTHS, async page => {
      await expect(page.getByRole('heading', { name: 'Ví KOL' })).toBeVisible();
      await expect(page.getByText(/200\.000\.000/).first()).toBeVisible();
      await expect(page.getByText(withdrawals[0].bankName)).toBeVisible();
    });
  }
});

test('/kol-dashboard/profile: the tab strip scrolls inside itself instead of widening the page', async t => {
  const visit = start(t, { auth: true });
  for (const width of WIDTHS) {
    const page = await visit('/kol-dashboard/profile', width);
    await expect(page.getByRole('heading', { name: 'Hồ sơ KOL của tôi' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Portfolio (1)' })).toBeVisible();
    await assertPageFits(page, '/kol-dashboard/profile', width);

    const strip = await page.evaluate(() => {
      const bar = document.querySelector('.af-tabs__bar');
      const box = bar.getBoundingClientRect();
      bar.scrollLeft = bar.scrollWidth;
      const last = bar.lastElementChild.getBoundingClientRect();
      return {
        left: Math.round(box.left), right: Math.round(box.right),
        lastLeft: Math.round(last.left), lastRight: Math.round(last.right),
        scrollWidth: bar.scrollWidth, clientWidth: bar.clientWidth,
      };
    });
    if (strip.scrollWidth > strip.clientWidth) {
      assert.ok(
        strip.lastRight <= strip.right + 1 && strip.lastLeft >= strip.left - 1,
        `at ${width}px the last tab cannot be scrolled into view: ${JSON.stringify(strip)}`,
      );
    }
    await page.context().close();
  }
});
