import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { STREAM_INTERRUPTED_MESSAGE } from '@/app/api/llm/v1/chat/completions/lib/upstream-error-copy';

const LOCALES_DIR = join(__dirname, '../../../../packages/ui/i18n/locales');
const ONE_LINE_MAX_CHARS = 80;
const SENTENCE_BREAK = /[.!?。！？](?=\s*\S)/u;

function interruptedCopy(locale: string): string {
  const errors = JSON.parse(readFileSync(join(LOCALES_DIR, locale, 'errors.json'), 'utf8')) as {
    turn: { cause: { interrupted: string } };
  };
  return errors.turn.cause.interrupted;
}

describe('the interrupted-answer notice', () => {
  it('is one short line where the server writes it', () => {
    expect(STREAM_INTERRUPTED_MESSAGE.length).toBeLessThanOrEqual(ONE_LINE_MAX_CHARS);
    expect(SENTENCE_BREAK.test(STREAM_INTERRUPTED_MESSAGE)).toBe(false);
  });

  it('is one short line in every language the app ships', () => {
    const locales = readdirSync(LOCALES_DIR);
    expect(locales).toContain('en');
    for (const locale of locales) {
      const copy = interruptedCopy(locale);
      expect(copy.length, locale).toBeLessThanOrEqual(ONE_LINE_MAX_CHARS);
      expect(SENTENCE_BREAK.test(copy), `${locale}: ${copy}`).toBe(false);
    }
  });

  it('matches what the server sends in English', () => {
    expect(interruptedCopy('en')).toBe(STREAM_INTERRUPTED_MESSAGE);
  });
});
