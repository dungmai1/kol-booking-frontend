import path from 'node:path'

/** @type {import('postcss-load-config').Config} */
const config = {
  plugins: {
    '@tailwindcss/postcss': {},
    // Must run after Tailwind (which inlines the Aster CSS imports); see the file for why.
    // Absolute path: Turbopack evaluates this config from a bundled chunk, so a relative
    // './…' would resolve against .next/build instead of the project root.
    [path.join(process.cwd(), 'postcss/strip-inline-fonts.cjs')]: {},
  },
}

export default config
