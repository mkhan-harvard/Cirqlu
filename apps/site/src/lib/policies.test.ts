import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { PolicyValues } from './config';
import {
  POLICIES,
  fillPlaceholders,
  loadPolicy,
  renderPolicy,
  rewriteHref,
  slugify,
} from './policies';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../docs/policies');

const values: PolicyValues = {
  company: 'Cirqlu, Inc.',
  address: '1 Main St, Cambridge, MA',
  governing_state: 'Massachusetts',
  support_email: 'help@example.com',
  effective_date: 'September 1, 2027',
};

describe('fillPlaceholders', () => {
  it('fills every placeholder, with or without spaces inside the braces', () => {
    expect(fillPlaceholders('Run by {{company}} ({{ support_email }}).', values)).toBe(
      'Run by Cirqlu, Inc. (help@example.com).',
    );
  });

  it('refuses a placeholder nobody defined', () => {
    expect(() => fillPlaceholders('Hi {{compnay}}', values)).toThrow('{{compnay}}');
  });

  it('escapes HTML in the values', () => {
    expect(fillPlaceholders('{{company}}', { ...values, company: 'A & B <x>' })).toBe(
      'A &amp; B &lt;x&gt;',
    );
  });
});

describe('rewriteHref', () => {
  it('points links between policies at their pages', () => {
    expect(rewriteHref('terms.md')).toBe('/terms/');
    expect(rewriteHref('./community-guidelines.md')).toBe('/guidelines/');
    expect(rewriteHref('account-deletion.md#whats-kept')).toBe('/delete-account/#whats-kept');
  });

  it('leaves other links alone', () => {
    expect(rewriteHref('https://stripe.com/legal')).toBe('https://stripe.com/legal');
    expect(rewriteHref('mailto:help@example.com')).toBe('mailto:help@example.com');
  });

  it('refuses a link to a Markdown file that is not a policy', () => {
    expect(() => rewriteHref('plan.md')).toThrow('plan.md');
  });
});

describe('renderPolicy', () => {
  const markdown = [
    '# Sample policy',
    '',
    '_Last updated: {{effective_date}}_',
    '',
    'This is [the summary](terms.md), by **{{company}}**.',
    '',
    '## 1. First part',
    '',
    '| A | B |',
    '| --- | --- |',
    '| 1 | 2 |',
  ].join('\n');

  it('takes the title and date from the top and leaves them out of the body', () => {
    const policy = renderPolicy(markdown, values);
    expect(policy.title).toBe('Sample policy');
    expect(policy.updated).toBe('September 1, 2027');
    expect(policy.html).not.toContain('<h1');
    expect(policy.html).not.toContain('Last updated');
  });

  it('describes the policy with its first paragraph, as plain text', () => {
    expect(renderPolicy(markdown, values).description).toBe(
      'This is the summary, by Cirqlu, Inc..',
    );
  });

  it('gives headings anchors, renders tables and rewrites links', () => {
    const { html } = renderPolicy(markdown, values);
    expect(html).toContain('<h2 id="1-first-part">1. First part</h2>');
    expect(html).toContain('<table>');
    expect(html).toContain('href="/terms/"');
    expect(html).toContain('Cirqlu, Inc.');
  });

  it('needs a title', () => {
    expect(() => renderPolicy('No title here', values)).toThrow('# Title');
  });
});

describe('slugify', () => {
  it('makes readable anchors', () => {
    expect(slugify("What's kept, and why")).toBe('whats-kept-and-why');
    expect(slugify('What&#39;s kept')).toBe('whats-kept');
    expect(slugify('6. Selling')).toBe('6-selling');
  });
});

describe('the policies in docs/policies', () => {
  it('are all published, and only they are', () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith('.md') && f !== 'README.md');
    expect(files.sort()).toEqual(POLICIES.map((p) => p.file).sort());
  });

  it.each(POLICIES.map((p) => [p.slug] as const))(
    '%s renders with every placeholder filled',
    (slug) => {
      const policy = loadPolicy(slug, values, DIR);
      expect(policy.title.length).toBeGreaterThan(5);
      expect(policy.updated).toBe('September 1, 2027');
      expect(policy.description.length).toBeGreaterThan(40);
      expect(policy.html).not.toMatch(/\{\{|\}\}/);
      // Links between policies resolve to pages, not .md files.
      expect(policy.html).not.toMatch(/href="[^"]*\.md/);
    },
  );
});
