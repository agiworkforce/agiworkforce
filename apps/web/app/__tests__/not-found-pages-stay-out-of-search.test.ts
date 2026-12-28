import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Metadata } from 'next';
import { describe, expect, it } from 'vitest';

const APP = resolve(__dirname, '..');
const pages = globSync('**/not-found.tsx', { cwd: APP }).filter((file) =>
  /export (const metadata|\{[^}]*\bmetadata\b)/.test(readFileSync(resolve(APP, file), 'utf8')),
);

/** The first of them loads the whole frame of the site, which a busy machine does not do in five seconds. */
const LOADS_A_PAGE_MS = 60_000;

/**
 * A page that ends in `notFound()` while its title is made shows the metadata of the not-found page
 * alone. What that leaves out comes from the root layout, which invites search engines in.
 */
describe('not-found pages with a title of their own', () => {
  it('finds them', () => {
    expect(pages.length).toBeGreaterThanOrEqual(4);
  });

  it.each(pages)(
    '%s asks search engines to leave it out',
    async (file) => {
      const { metadata } = (await import(resolve(APP, file))) as { metadata: Metadata };
      expect(metadata.robots).toEqual({ index: false, follow: false });
    },
    LOADS_A_PAGE_MS,
  );
});
