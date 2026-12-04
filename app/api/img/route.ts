import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { IMAGE_WIDTHS, RESIZABLE_HOSTS, looksLikeRaster } from '@/lib/media/image-src';

/**
 * Resize endpoint for upload-host images (`/api/img?src=<https url>&w=<width>`).
 *
 * The uploads are single full-size objects on hosts that cannot resize, and one 1 MB photo was
 * most of `/discover`'s image weight.
 *
 * Everything it returns is bytes it encoded itself, as `image/webp` with `nosniff`: the upstream
 * content-type is never trusted and nothing is passed through, so an SVG (or any markup) on an
 * upload host cannot be served from this origin.
 *
 * Nothing here may hide a photo either: anything it cannot re-encode answers 307 to the original
 * URL, which is only ever an allowlisted https URL.
 */
export const runtime = 'nodejs';

const MAX_UPSTREAM_BYTES = 8 * 1024 * 1024;
const MAX_INPUT_PIXELS = 40_000_000;
const FETCH_TIMEOUT_MS = 5_000;
const OK_CACHE = 'public, max-age=31536000, s-maxage=31536000, immutable';
/** Deterministic "do not resize this object" answers: an hour bounds repeat invocations and still recovers from a re-upload. */
const UNSUPPORTED_CACHE = 'public, max-age=3600, s-maxage=3600';
/** Transient failures: the same URL may work next view. */
const TRANSIENT_CACHE = 'no-store';
const NOSNIFF = { 'x-content-type-options': 'nosniff' } as const;
/** sharp format names this route will re-encode. Anything else is shown as the original. */
const RASTER_FORMATS = new Set(['jpeg', 'png', 'webp', 'avif', 'gif', 'heif']);

function noStore(status: number, message: string) {
  return new NextResponse(message, { status, headers: { 'cache-control': TRANSIENT_CACHE, ...NOSNIFF } });
}

/** The requested URL, or null when it is not an https URL on the allowlist. */
function allowlisted(raw: string | null): URL | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.port && url.port !== '443') return null;
  if (url.username || url.password) return null;
  if (!(RESIZABLE_HOSTS as readonly string[]).includes(url.hostname)) return null;
  return url;
}

/** Read the body while counting bytes, so an unannounced large response stops early. */
async function readCapped(res: Response): Promise<Buffer | null> {
  if (!res.body) return null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_UPSTREAM_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

export async function GET(req: NextRequest) {
  const target = allowlisted(req.nextUrl.searchParams.get('src'));
  if (!target) return noStore(400, 'unsupported image source');

  const width = Number(req.nextUrl.searchParams.get('w'));
  if (!(IMAGE_WIDTHS as readonly number[]).includes(width)) return noStore(400, 'unsupported width');

  const fallBack = (cache: string) =>
    NextResponse.redirect(target, { status: 307, headers: { 'cache-control': cache, ...NOSNIFF } });
  const transient = () => fallBack(TRANSIENT_CACHE);
  const unsupported = () => fallBack(UNSUPPORTED_CACHE);

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      // A redirect could leave the allowlist, so it is never followed.
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { accept: 'image/avif,image/webp,image/*;q=0.8' },
      cache: 'no-store',
    });
  } catch {
    return transient();
  }

  if (upstream.status !== 200) return transient();
  const declared = Number(upstream.headers.get('content-length') ?? 0);
  if (declared > MAX_UPSTREAM_BYTES) return transient();

  let bytes: Buffer | null;
  try {
    bytes = await readCapped(upstream);
  } catch {
    return transient();
  }
  if (!bytes) return transient();

  // The bytes decide the format, not the upstream header; markup never reaches libvips.
  if (!looksLikeRaster(bytes)) return unsupported();

  try {
    const meta = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    // Animated files and formats we will not re-encode keep their original: motion must not be lost.
    if (!RASTER_FORMATS.has(meta.format ?? '') || (meta.pages ?? 1) > 1) return unsupported();
    if (!meta.width || !meta.height) return unsupported();

    // Never enlarge: a source narrower than the request is re-encoded at its own size.
    const output = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 72 })
      .timeout({ seconds: 5 })
      .toBuffer();

    return new NextResponse(new Uint8Array(output), {
      headers: { 'content-type': 'image/webp', 'cache-control': OK_CACHE, ...NOSNIFF },
    });
  } catch {
    return unsupported();
  }
}
