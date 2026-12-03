import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { canonicalToolSummary, fileCreationPhrase } from './tool-loop';

// Design revision 3, R3-5: name the file being made, not the tool.
describe('fileCreationPhrase', () => {
  it('names the file for the Office and file-writing tools', () => {
    expect(fileCreationPhrase('create_office_file', { filename: 'fruit-prices.csv' })).toBe(
      'Creating fruit-prices.csv',
    );
    expect(fileCreationPhrase('write_file', { path: '/work/out/report.md' })).toBe(
      'Creating report.md',
    );
  });

  it('adds the format when the name has none', () => {
    expect(
      fileCreationPhrase('create_office_file', { filename: 'fruit-prices', format: 'csv' }),
    ).toBe('Creating fruit-prices.csv');
  });

  it('says nothing for other tools or a missing name, so the generic phrase applies', () => {
    expect(fileCreationPhrase('web_search', { filename: 'x.csv' })).toBeUndefined();
    expect(fileCreationPhrase('create_office_file', {})).toBeUndefined();
    expect(fileCreationPhrase('create_office_file', { filename: '   ' })).toBeUndefined();
  });

  it('shortens a very long name', () => {
    const phrase = fileCreationPhrase('create_office_file', { filename: `${'a'.repeat(90)}.csv` });
    expect(phrase?.length).toBeLessThanOrEqual('Creating '.length + 60);
    expect(phrase?.endsWith('…')).toBe(true);
  });

  it('is what the activity journal shows for a running file step', () => {
    expect(
      canonicalToolSummary('create_office_file', 'file' as never, {
        filename: 'fruit-prices.csv',
        format: 'csv',
      }),
    ).toBe('Creating fruit-prices.csv');
  });
});
