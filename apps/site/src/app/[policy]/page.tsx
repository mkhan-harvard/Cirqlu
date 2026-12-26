import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { DraftNotice } from '@/components/draft-notice';
import { policyValues, siteConfig } from '@/lib/config';
import { POLICIES, isPolicySlug, loadPolicy, policyPath } from '@/lib/policies';

// Only the policies exist; any other path is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return POLICIES.map((policy) => ({ policy: policy.slug }));
}

function load(slug: string) {
  if (!isPolicySlug(slug)) notFound();
  return { slug, ...loadPolicy(slug, policyValues(siteConfig)) };
}

export async function generateMetadata(props: PageProps<'/[policy]'>): Promise<Metadata> {
  const { policy } = await props.params;
  const { slug, title, description } = load(policy);
  return { title, description, alternates: { canonical: policyPath(slug) } };
}

/** The h2 headings of a long policy, for an "On this page" list. */
function sections(html: string): { id: string; text: string }[] {
  return [...html.matchAll(/<h2 id="([^"]+)">(.*?)<\/h2>/g)].map((m) => ({
    id: m[1]!,
    text: m[2]!
      .replace(/<[^>]+>/g, '')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&'),
  }));
}

export default async function PolicyPage(props: PageProps<'/[policy]'>) {
  const { policy } = await props.params;
  const { title, updated, html } = load(policy);
  const toc = sections(html);
  return (
    <article className="container prose">
      <DraftNotice />
      <h1>{title}</h1>
      {updated ? <p className="updated">Last updated: {updated}</p> : null}
      {toc.length >= 5 ? (
        <nav aria-label="On this page" className="toc">
          <p className="toc-title">On this page</p>
          <ul>
            {toc.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>{section.text}</a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {/* Rendered at build time from docs/policies, which only the team edits. */}
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  );
}
