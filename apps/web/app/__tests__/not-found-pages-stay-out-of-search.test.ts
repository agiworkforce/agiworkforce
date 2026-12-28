import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Metadata } from 'next';
import { beforeAll, describe, expect, it } from 'vitest';

const APP = resolve(__dirname, '..');
const pages = globSync('**/not-found.tsx', { cwd: APP }).filter((file) =>
  /export (const metadata|\{[^}]*\bmetadata\b)/.test(readFileSync(resolve(APP, file), 'utf8')),
);

/** Loading a page loads much of the app with it, which can outlast one test on a busy machine. */
const PAGES_LOAD_MS = 60_000;

/**
 * A page that ends in `notFound()` while its title is made shows the metadata of the not-found page
 * alone. What that leaves out comes from the root layout, which invites search engines in.
 */
describe('not-found pages with a title of their own', () => {
  const robotsOf = new Map<string, Metadata['robots']>();

  beforeAll(async () => {
    for (const file of pages) {
      const { metadata } = (await import(resolve(APP, file))) as { metadata: Metadata };
      robotsOf.set(file, metadata.robots);
    }
  }, PAGES_LOAD_MS);

  it('finds them', () => {
    expect(pages.length).toBeGreaterThanOrEqual(4);
  });

  it.each(pages)('%s asks search engines to leave it out', (file) => {
    expect(robotsOf.get(file)).toEqual({ index: false, follow: false });
  });
});
