/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.NEXT_STANDALONE === '1' ? { output: 'standalone' } : {}),
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  async redirects() {
    return [
      { source: '/login', destination: '/auth/login', permanent: true },
      // The KOL list lives on /discover (grid + table views, advanced filters); query strings are kept.
      { source: '/kols', destination: '/discover', permanent: false },
      { source: '/kol-profiles', destination: '/discover?view=table', permanent: false },
      // Email links from backend use /api/v1/auth/* — map to frontend auth pages (query string preserved).
      {
        source: '/api/v1/auth/verify-email',
        destination: '/auth/verify-email',
        permanent: false,
      },
      {
        source: '/api/v1/auth/reset-password',
        destination: '/auth/reset-password',
        permanent: false,
      },
    ];
  },
  async rewrites() {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8081/api/v1';
    let origin = 'http://localhost:8081';
    try {
      origin = new URL(apiUrl).origin;
    } catch {
      // keep default
    }
    return [{ source: '/uploads/:path*', destination: `${origin}/uploads/:path*` }];
  },
}

export default nextConfig
