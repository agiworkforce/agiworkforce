import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIRECTORY = resolve(import.meta.dirname, '../components');
const COMMENT = /^\s*(?:\/\/|\/?\*|\{\/\*)/;

const LINES = readdirSync(DIRECTORY)
  .filter((name) => name.endsWith('.tsx'))
  .flatMap((name) =>
    readFileSync(join(DIRECTORY, name), 'utf8')
      .split('\n')
      .map((text, index) => ({ place: `${name}:${index + 1}`, text })),
  );

const findings = (pattern: RegExp) =>
  LINES.filter(({ text }) => !COMMENT.test(text) && pattern.test(text)).map(
    ({ place, text }) => `${place} ${text.trim().slice(0, 120)}`,
  );

describe('the look of the windows of the desktop app', () => {
  it('reads the component sources', () => {
    expect(LINES.length).toBeGreaterThan(2000);
  });

  it('draws one solid hairline and no faded surface', () => {
    expect(findings(/(?<![\w-])(?:border|divide|ring)(?:-[tblrsexy])?-border\/\d/)).toEqual([]);
    expect(findings(/(?<![\w-])bg-(?:popover|card|background|muted|accent)\/\d/)).toEqual([]);
  });

  it('gives a field with the caret no coloured outline', () => {
    expect(findings(/focus(?:-visible)?:border-(?:ring|\[var\(--chat-(?:accent|focus))/)).toEqual(
      [],
    );
  });

  it('puts no dot between words', () => {
    expect(findings(/ · |&middot;/)).toEqual([]);
  });
});
