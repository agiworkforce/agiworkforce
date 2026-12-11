import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const LOCALES_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../i18n/locales',
);

// The reason line shares a 320 px row with Upgrade, and the founder's rule is
// one-line notices on every surface. Measured in Chromium at 14 px, the longest
// locale string at this bound is 233 px against the 264 px of a 320 px card.
const MAX_REASON_CHARACTERS = 36;

function read(locale: string): { contextWindowFull: Record<string, string> } {
  return JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, locale, 'chat.json'), 'utf8'));
}

describe('the full-chat reason line, every locale', () => {
  const locales = fs.readdirSync(LOCALES_DIR);

  it('covers every shipped locale', () => {
    expect(locales.length).toBe(12);
  });

  it.each(locales)('%s stays short enough for one line at 320 px', (locale) => {
    const reason = read(locale).contextWindowFull['localOrOwnKey'];
    expect(reason).toBeTruthy();
    expect([...(reason ?? '')].length).toBeLessThanOrEqual(MAX_REASON_CHARACTERS);
  });

  it.each(locales)('%s keeps the almost-full line within the same bound', (locale) => {
    const line = read(locale).contextWindowFull['almostFull'];
    expect(line).toBeTruthy();
    expect([...(line ?? '')].length).toBeLessThanOrEqual(MAX_REASON_CHARACTERS);
  });

  it.each(locales)(
    '%s names the summarized new chat and the upgrade that continues here',
    (locale) => {
      expect(read(locale).contextWindowFull['newChatWithSummary']).toBeTruthy();
      expect(read(locale).contextWindowFull['upgradeToContinue']).toBeTruthy();
    },
  );
});
