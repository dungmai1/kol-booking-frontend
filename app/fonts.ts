import localFont from 'next/font/local'
import type { CSSProperties } from 'react'

/**
 * App fonts: one mechanism (next/font, self-hosted, preloaded, `display: swap`), two subsets only.
 *
 * Why local files rather than `next/font/google`: the Google loader always declares every subset,
 * and its latin-ext face (declared after vietnamese, overlapping on đ ă ơ ư …) wins those glyphs, so
 * any Vietnamese page still downloaded the ~85 KB Inter latin-ext file. Here only `latin` and
 * `vietnamese` exist; the files come from @fontsource-variable (no CSS from that package is used).
 *
 * Each subset is its own family and the stack lists latin, then vietnamese, then the metric-adjusted
 * Arial fallback, so a glyph missing from the latin file is taken from the vietnamese one.
 * next/font needs literal options, hence the repeated unicode ranges.
 */
const interLatin = localFont({
  src: '../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' }],
})

const interVietnamese = localFont({
  src: '../node_modules/@fontsource-variable/inter/files/inter-vietnamese-wght-normal.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB' }],
})

// Manrope sets the hero <h1> (the home page LCP element); both of its files are preloaded.
const manropeLatin = localFont({
  src: '../node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',
  weight: '200 800',
  style: 'normal',
  display: 'swap',
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' }],
})

const manropeVietnamese = localFont({
  src: '../node_modules/@fontsource-variable/manrope/files/manrope-vietnamese-wght-normal.woff2',
  weight: '200 800',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB' }],
})

type Font = { style: { fontFamily: string } }

/** `'latin', 'vietnamese', 'latin Fallback'`: the Arial fallback must come after both real faces. */
function stack(latin: Font, vietnamese: Font): string {
  const [primary, ...fallback] = latin.style.fontFamily.split(',').map((part) => part.trim())
  return [primary, vietnamese.style.fontFamily, ...fallback].join(', ')
}

/** Sets `--font-inter` / `--font-manrope` (read by globals.css) on <html>. */
export const fontVariables = {
  '--font-inter': stack(interLatin, interVietnamese),
  '--font-manrope': stack(manropeLatin, manropeVietnamese),
} as CSSProperties
