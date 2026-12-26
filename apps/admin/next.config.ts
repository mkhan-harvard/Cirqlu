import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // A static site. Every page reads and writes through Supabase with the staff member's own
  // token, so the database's checks (and the admin function's) decide what they can do.
  // There's no server to deploy or secure, and no secret in the build.
  output: 'export',
  // Each page is written as reports/index.html, which any static host serves at /reports/
  // without rewrite rules.
  trailingSlash: true,
  typedRoutes: true,
  transpilePackages: ['@cirqlu/shared'],
  // In development, keep Next's badge off the sidebar's sign-out button.
  devIndicators: { position: 'bottom-right' },
};

export default nextConfig;
