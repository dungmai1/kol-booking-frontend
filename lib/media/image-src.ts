/**
 * Resized image variants.
 *
 * A page only gets a `srcset` for hosts that /api/img can actually resize cheaply. Every other
 * URL is rendered as the original, so an unknown upload host never loses its image.
 *
 * `IMAGE_WIDTHS` is deliberately a short fixed list: it is the contract with the route (which
 * rejects anything else) and it keeps the edge cache to a few variants per photo.
 */

/** Widths /api/img will produce. Keep in sync with `app/api/img/route.ts`. */
export const IMAGE_WIDTHS = [256, 384, 640, 828, 1080] as const;

/**
 * Exact hosts /api/img may fetch, and the only hosts that get a `srcset`.
 *
 * `pub-*.r2.dev` is the R2 public bucket (backend `app.storage.r2.public-url`); `api.7oclock.me`
 * is the older upload host that still serves most seeded avatars. Both send one full-size object
 * per upload, so resizing has to happen here.
 */
export const RESIZABLE_HOSTS = ['pub-71a54dbab9234d7fa45e2a9358569bfc.r2.dev', 'api.7oclock.me'] as const;

export function isResizableImage(src: string): boolean {
  if (!src) return false;
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return false;
  }
  return url.protocol === 'https:' && (RESIZABLE_HOSTS as readonly string[]).includes(url.hostname);
}

/** `srcset` through the resizer, or `undefined` when the URL must be used as-is. */
export function resizedSrcSet(src: string): string | undefined {
  if (!isResizableImage(src)) return undefined;
  return IMAGE_WIDTHS.map((w) => `/api/img?src=${encodeURIComponent(src)}&w=${w} ${w}w`).join(', ');
}

/**
 * True only for the opaque raster containers /api/img re-encodes.
 *
 * The decision is made from the bytes, before anything is handed to libvips, so an SVG (or HTML,
 * or XML) never reaches the image pipeline, whatever content-type the host claims.
 */
export function looksLikeRaster(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const at = (i: number) => bytes[i];
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return true; // jpeg
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return true; // png
  if (at(0) === 0x47 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x38) return true; // gif
  if (at(0) === 0x52 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x46 &&
      at(8) === 0x57 && at(9) === 0x45 && at(10) === 0x42 && at(11) === 0x50) return true; // webp
  if (at(4) === 0x66 && at(5) === 0x74 && at(6) === 0x79 && at(7) === 0x70) return true; // avif/heic 'ftyp'
  return false;
}

/**
 * `srcset` for an Unsplash photo. Their CDN resizes for free (`auto=format` returns AVIF/WebP),
 * so these never go through /api/img. The small widths matter: home tiles are ~120–190 CSS px
 * wide, so without them a 1x/2x screen still downloaded the 400w file.
 */
export const UNSPLASH_WIDTHS = [200, 300, 400, 600, 800] as const;

export function unsplashSrcSet(src: string): string | undefined {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return undefined;
  }
  if (url.hostname !== 'images.unsplash.com') return undefined;
  const baseWidth = Number(url.searchParams.get('w'));
  const baseHeight = Number(url.searchParams.get('h'));
  if (!baseWidth || !baseHeight) return undefined;
  return UNSPLASH_WIDTHS
    .map((w) => {
      const variant = new URL(src);
      variant.searchParams.set('w', String(w));
      variant.searchParams.set('h', String(Math.round((baseHeight / baseWidth) * w)));
      return `${variant.toString()} ${w}w`;
    })
    .join(', ');
}
