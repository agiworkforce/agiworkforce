import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');

/** Everything a face loads before a page asks for it, a page of the site pays for without a word drawn in it. */
describe('the faces a page fetches', () => {
  it('has only the face every page draws fetched ahead', () => {
    const faces = Array.from(
      read('app/layout.tsx').matchAll(/^const \w+ = (\w+)\(\{([\s\S]*?)^\}\);/gmu),
      ([, name = '', options = '']) => ({ name, ahead: !options.includes('preload: false') }),
    );

    expect(faces.length).toBeGreaterThan(5);
    expect(faces.filter((face) => face.ahead).map((face) => face.name)).toEqual(['Mona_Sans']);
  });

  it("does not fetch the app's face for the skip link of a page of the site", () => {
    expect(read('features/site/styles/base.css')).toMatch(
      /^body:has\(\[data-site='page'\]\) \{\s*font-family: var\(--font-mona,/mu,
    );
  });
});
