import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Logo } from '@/components/logo';
import { siteConfig } from '@/lib/config';
import { POLICIES, policyRoute } from '@/lib/policies';

import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.siteUrl),
  title: {
    default: 'Cirqlu: the marketplace for your campus',
    template: '%s | Cirqlu',
  },
  description:
    'Buy, sell and book services with verified students from your school. Pay in the app, meet up on campus, and the seller is paid once you have it.',
  applicationName: 'Cirqlu',
  openGraph: { siteName: 'Cirqlu', type: 'website' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <header className="site-header">
          <div className="container header-row">
            <Link href="/" aria-label="Cirqlu home">
              <Logo />
            </Link>
            <nav aria-label="Main" className="header-nav">
              <Link href="/buyer-protection">Buyer Protection</Link>
              <Link href="/support">Support</Link>
            </nav>
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="site-footer">
          <div className="container footer-grid">
            <nav aria-label="Policies">
              <ul className="footer-links">
                {POLICIES.map((policy) => (
                  <li key={policy.slug}>
                    <Link href={policyRoute(policy.slug)}>{policy.label}</Link>
                  </li>
                ))}
                <li>
                  <Link href="/support">Support</Link>
                </li>
              </ul>
            </nav>
            <div className="footer-fine">
              <p>
                Questions? Email{' '}
                <a href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a>.
              </p>
              <p>
                Cirqlu is not affiliated with, endorsed by or sponsored by any college or
                university.
              </p>
              <p>
                © {new Date().getFullYear()} {siteConfig.company}
              </p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
