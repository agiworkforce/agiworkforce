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
  it('come from the document tool on every plan', () => {
    expect(offeredFileFormats()).toBe('.docx, .pptx, .xlsx, .pdf, .csv, .txt and .md');
  });

  it('match what the eval corpus renders for Free and Premium, which are the same', () => {
    expect(fixture['free']).toBe(offeredFileFormats());
    expect(fixture['premium']).toBe(offeredFileFormats());
  });
});
