import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // A static site: every page is built once, from docs/policies and the settings in the
  // build's environment, and served as plain files from any static host.
  output: 'export',
  // Each page is written as terms/index.html, which any static host serves at /terms/
  // without rewrite rules.
  trailingSlash: true,
  typedRoutes: true,
  transpilePackages: ['@cirqlu/shared'],
};

export default nextConfig;
