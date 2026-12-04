// Run with the frontend up: node --test scripts/image-resizer.test.cjs
//
// /api/img fetches a URL that came from a page, so two things are invariants rather than features:
// the allowlist is the security boundary, and this origin only ever serves bytes it encoded itself
// (no pass-through of upstream content, so an SVG on an upload host cannot run here).
const { test } = require('node:test');
const assert = require('node:assert/strict');

const origin = process.env.KOL_TEST_ORIGIN || 'http://localhost:3000';
const R2 = 'https://pub-71a54dbab9234d7fa45e2a9358569bfc.r2.dev/2026/07/08abfc9b6ec94e7b934c620aceb07b68.png'; // 892x840 png
const HEIF_AS_PNG = 'https://api.7oclock.me/uploads/leech/leech_20883693_Thiet-ke-chua-co-ten-47.png';

const resizeUrl = (src, width) => `${origin}/api/img?src=${encodeURIComponent(src)}&w=${width}`;

/** Skip when the upload host is unreachable from here, instead of failing on the network. */
async function upstreamReachable() {
  try {
    await fetch('https://api.7oclock.me/', { method: 'HEAD', signal: AbortSignal.timeout(5000) });
    return true;
  } catch {
    return false;
  }
}

test('/api/img rejects every source outside the https host allowlist', async (t) => {
  const rejected = [
    'http://pub-71a54dbab9234d7fa45e2a9358569bfc.r2.dev/2026/07/x.png', // plain http
    'https://evil.example.com/a.png', // host not on the list
    'https://pub-71a54dbab9234d7fa45e2a9358569bfc.r2.dev.evil.com/a.png', // suffix trick
    'http://localhost:8091/uploads/a.png', // local network
    'https://user:pass@api.7oclock.me/uploads/leech/x.png', // credentials
    '/uploads/relative.png', // not absolute
    '',
  ];
  for (const src of rejected) {
    const res = await fetch(resizeUrl(src, 256), { redirect: 'manual' });
    assert.equal(res.status, 400, `expected 400 for ${src || '(empty)'}, got ${res.status}`);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  }
  t.diagnostic(`rejected ${rejected.length} sources`);
});

test('/api/img only accepts the fixed width set', async (t) => {
  for (const width of ['0', '999', '256.5', 'abc', '']) {
    const res = await fetch(`${origin}/api/img?src=${encodeURIComponent(R2)}&w=${width}`, { redirect: 'manual' });
    assert.equal(res.status, 400, `expected 400 for w=${width}, got ${res.status}`);
  }
  t.diagnostic('rejected 5 widths');
});

test('/api/img never hands SVG or markup to the image pipeline', async () => {
  // Same function the route uses, so this covers the vulnerable case without a network round trip.
  const { looksLikeRaster } = await import('../lib/media/image-src.ts');
  const svgWithScript = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><script>alert(document.cookie)</script></svg>',
  );
  const svgWithProlog = Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n<!-- c -->\n<svg xmlns="http://www.w3.org/2000/svg"/>');
  const svgWithBom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), svgWithScript]);
  const html = Buffer.from('<!doctype html><html><body>nope</body></html>');

  for (const [name, bytes] of Object.entries({ svgWithScript, svgWithProlog, svgWithBom, html })) {
    assert.equal(looksLikeRaster(bytes), false, `${name} must not be treated as a raster image`);
  }

  const rasters = {
    png: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
    jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]),
    gif: Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0, 0, 0]),
    webp: Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'),
    avif: Buffer.from('\0\0\0\x18ftypavif', 'latin1'),
  };
  for (const [name, bytes] of Object.entries(rasters)) {
    assert.equal(looksLikeRaster(bytes), true, `${name} should be accepted`);
  }
});

test('/api/img serves only bytes it encoded itself, as webp with nosniff', async (t) => {
  if (!(await upstreamReachable())) {
    t.skip('upload host unreachable from here');
    return;
  }
  // w=1080 is wider than the 892px source: the answer must still be our own webp, not the original.
  const res = await fetch(resizeUrl(R2, 1080), { redirect: 'manual' });
  assert.equal(res.status, 200, 'a resizable image must not fall back');
  assert.equal(res.headers.get('content-type'), 'image/webp');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('cache-control') ?? '', /immutable/);

  const body = Buffer.from(await res.arrayBuffer());
  assert.equal(body.subarray(0, 4).toString('latin1'), 'RIFF');
  assert.equal(body.subarray(8, 12).toString('latin1'), 'WEBP');
  assert.ok(body.length < 200_000, `expected a re-encoded webp, got ${body.length} bytes`);
});

test('/api/img falls back to the original image when the source cannot be fetched', async (t) => {
  if (!(await upstreamReachable())) {
    t.skip('upload host unreachable from here');
    return;
  }
  const missing = 'https://api.7oclock.me/uploads/leech/__kol_hub_missing_image.png';
  const res = await fetch(resizeUrl(missing, 256), { redirect: 'manual' });
  assert.equal(res.status, 307);
  assert.equal(res.headers.get('location'), missing, 'the redirect must stay on the allowlisted URL');
  assert.equal(res.headers.get('cache-control'), 'no-store', 'a transient failure must not be cached');
});

test('/api/img caches a deterministic "cannot resize" answer briefly', async (t) => {
  if (!(await upstreamReachable())) {
    t.skip('upload host unreachable from here');
    return;
  }
  const res = await fetch(resizeUrl(HEIF_AS_PNG, 256), { redirect: 'manual' });
  if (res.status === 200) {
    t.skip('that object decodes now; the deterministic-cache path is not exercised');
    return;
  }
  assert.equal(res.status, 307);
  assert.equal(res.headers.get('location'), HEIF_AS_PNG);
  assert.match(res.headers.get('cache-control') ?? '', /max-age=3600/);
});
