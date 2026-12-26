import { readFileSync } from 'node:fs';
import path from 'node:path';

import { Marked, type Tokens } from 'marked';

import { POLICY_PAGES, type PolicySlug } from '@cirqlu/shared';

import type { PolicyValues } from './config';

export type { PolicySlug };

/** Which file in docs/policies each page is built from. */
const POLICY_FILES: Record<PolicySlug, string> = {
  terms: 'terms.md',
  privacy: 'privacy.md',
  'buyer-protection': 'buyer-protection.md',
  prohibited: 'prohibited.md',
  guidelines: 'community-guidelines.md',
  'delete-account': 'account-deletion.md',
};

/**
 * The policies live as Markdown in docs/policies, so lawyers and the team edit one copy and
 * GitHub shows it readably. The site turns each into a page at build time. The slugs and
 * labels come from @cirqlu/shared, because the app links to the same pages.
 */
export const POLICIES = POLICY_PAGES.map((page) => ({ ...page, file: POLICY_FILES[page.slug] }));

export type RenderedPolicy = {
  /** The document's first heading. */
  title: string;
  /** The date in its "_Last updated: ..._" line, if it has one. */
  updated: string | null;
  /** Its first paragraph of body text, as plain text, for search results and link previews. */
  description: string;
  /** The body as HTML, without the first heading. */
  html: string;
};

/** Where the Markdown is, from the site's folder (Next builds with apps/site as the cwd). */
export const POLICY_DIR = path.join(process.cwd(), '..', '..', 'docs', 'policies');

export function isPolicySlug(slug: string): slug is PolicySlug {
  return POLICIES.some((p) => p.slug === slug);
}

/** A policy's route, for <Link>: "/terms". Links render with the trailing slash. */
export function policyRoute(slug: PolicySlug): `/${PolicySlug}` {
  return `/${slug}`;
}

/** A policy's address as the static host serves it: "/terms/". For plain links and the sitemap. */
export function policyPath(slug: PolicySlug): `/${PolicySlug}/` {
  return `/${slug}/`;
}

const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/g;

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Fills in {{placeholders}}. An unknown name throws, so a typo in a policy fails the build
 * instead of reaching students.
 */
export function fillPlaceholders(markdown: string, values: PolicyValues): string {
  return markdown.replace(PLACEHOLDER, (_match, name: string) => {
    if (!(name in values)) {
      throw new Error(`Unknown placeholder {{${name}}} in a policy.`);
    }
    return escapeHtml(values[name as keyof PolicyValues]);
  });
}

/** A heading's anchor: "6. Selling" -> "6-selling". */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;|&#\d+;|['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Links between policies point at the .md files (for GitHub); on the site, at the pages. */
export function rewriteHref(href: string): string {
  const match = /^(?:\.\/)?([a-z-]+)\.md(#.*)?$/.exec(href);
  if (!match) return href;
  const policy = POLICIES.find((p) => p.file === `${match[1]}.md`);
  if (!policy) throw new Error(`A policy links to ${href}, which isn't a policy.`);
  return `${policyPath(policy.slug)}${match[2] ?? ''}`;
}

function plainText(markdown: string): string {
  return markdown
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function renderPolicy(markdown: string, values: PolicyValues): RenderedPolicy {
  const filled = fillPlaceholders(markdown, values);
  const titleMatch = /^# (.+)$/m.exec(filled);
  if (!titleMatch) throw new Error('A policy must start with a "# Title" heading.');
  const title = titleMatch[1]!.trim();
  let body = filled.slice(titleMatch.index + titleMatch[0].length);

  // The page shows the date under the title, so it comes out of the body.
  const updatedMatch = /^_Last updated: (.+)_\s*$/m.exec(body);
  const updated = updatedMatch ? updatedMatch[1]!.trim() : null;
  if (updatedMatch) body = body.replace(updatedMatch[0], '');

  const firstParagraph = body
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .find((block) => block && !block.startsWith('#'));
  const description = plainText(firstParagraph ?? '');

  const marked = new Marked({
    gfm: true,
    walkTokens(token) {
      if (token.type === 'link') {
        const link = token as Tokens.Link;
        link.href = rewriteHref(link.href);
      }
    },
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        return `<h${depth} id="${slugify(inner)}">${inner}</h${depth}>\n`;
      },
    },
  });
  const html = marked.parse(body, { async: false });
  return { title, updated, description, html };
}

export function loadPolicy(
  slug: PolicySlug,
  values: PolicyValues,
  dir: string = POLICY_DIR,
): RenderedPolicy {
  const policy = POLICIES.find((p) => p.slug === slug)!;
  const markdown = readFileSync(path.join(dir, policy.file), 'utf8');
  return renderPolicy(markdown, values);
}
