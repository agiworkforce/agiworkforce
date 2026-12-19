import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { offeredFileFormats } from './request-processor';

const FIXTURE = path.resolve(
  import.meta.dirname,
  '../../../../../../../../../tools/evals/datasets/fixtures/file-formats.json',
);

const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Record<string, string>;

describe('the file formats a turn is told it can make', () => {
  it('come from the text file tool on a plan that makes text files only', () => {
    expect(offeredFileFormats(true)).toBe('.txt, .md and .csv');
  });

  it('come from the document tool otherwise', () => {
    expect(offeredFileFormats(false)).toContain('.docx');
  });

  it('match what the eval corpus renders for Free and Premium', () => {
    expect(fixture['free']).toBe(offeredFileFormats(true));
    expect(fixture['premium']).toBe(offeredFileFormats(false));
  });
});
