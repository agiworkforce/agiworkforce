import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  DICTATION_LANGUAGE_KEY,
  activeDictationLanguage,
  browserLanguages,
  dictationLanguageChoices,
  readDictationLanguage,
  resolveDictationLanguage,
  writeDictationLanguage,
} from '../src/features/side-panel/dictation-language';
import { micTooltip } from '../src/features/side-panel/voice';
import {
  createDictationLanguageRow,
  type PreferenceRow,
} from '../src/features/options/preference-rows';

const catalog = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '_locales', 'en', 'messages.json'),
    'utf8',
  ),
) as Record<string, { message: string; placeholders?: Record<string, { content: string }> }>;

function getMessage(key: string, substitutions: string[] = []): string {
  const entry = catalog[key];
  if (!entry) return '';
  return entry.message.replace(/\$([A-Za-z0-9_]+)\$/g, (_match, name: string) =>
    (entry.placeholders?.[name.toLowerCase()]?.content ?? '').replace(
      /\$(\d)/g,
      (_digit, index: string) => substitutions[Number(index) - 1] ?? '',
    ),
  );
}

const i18n = { getMessage, getUILanguage: () => 'en' };

function stubSyncStorage(initial: Record<string, unknown> = {}): Record<string, unknown> {
  const values = { ...initial };
  (globalThis as unknown as { chrome: unknown }).chrome = {
    i18n,
    storage: {
      sync: {
        get: async (key: string) =>
          Object.prototype.hasOwnProperty.call(values, key) ? { [key]: values[key] } : {},
        set: async (items: Record<string, unknown>) => {
          Object.assign(values, items);
        },
      },
    },
  };
  return values;
}

describe('dictation language preference', () => {
  afterEach(() => {
    delete (globalThis as unknown as { chrome?: unknown }).chrome;
    vi.restoreAllMocks();
  });

  it('offers the languages this browser is configured for, newest first', () => {
    expect(browserLanguages({ languages: ['en-GB', 'fr-FR'], language: 'en-GB' })).toEqual([
      'en-GB',
      'fr-FR',
    ]);
  });

  it('drops duplicates and anything that is not a language tag', () => {
    expect(
      browserLanguages({
        languages: ['en-US', 'en-US', '', 'not a tag!!', 'de'],
        language: 'en-US',
      }),
    ).toEqual(['en-US', 'de']);
  });

  it('falls back to the browser language when nothing is stored', () => {
    expect(resolveDictationLanguage(undefined, { languages: ['pt-BR'], language: 'pt-BR' })).toBe(
      'pt-BR',
    );
  });

  it('falls back to the browser language when the stored value is not a tag', () => {
    expect(resolveDictationLanguage('  ', { languages: ['ja'], language: 'ja' })).toBe('ja');
    expect(resolveDictationLanguage(42, { languages: ['ja'], language: 'ja' })).toBe('ja');
  });

  it('leaves the language unset when the browser names none, rather than guessing one', () => {
    expect(resolveDictationLanguage(undefined, {})).toBeNull();
  });

  it('prefers the stored choice over the browser default', () => {
    expect(resolveDictationLanguage('es-MX', { languages: ['en-US'], language: 'en-US' })).toBe(
      'es-MX',
    );
  });

  it('offers a stored language the browser does not list', () => {
    const choices = dictationLanguageChoices('ko-KR', { languages: ['en-US'], language: 'en-US' });
    expect(choices.map((choice) => choice.tag)).toEqual(['ko-KR', 'en-US']);
    expect(choices[0]?.label).toContain('ko-KR');
  });

  it('reads and writes the same chrome.storage.sync key', async () => {
    const values = stubSyncStorage();
    await writeDictationLanguage('fr-CA');
    expect(values[DICTATION_LANGUAGE_KEY]).toBe('fr-CA');
    await expect(readDictationLanguage()).resolves.toBe('fr-CA');
  });

  it('refuses to store something that is not a language tag', async () => {
    const values = stubSyncStorage();
    await expect(writeDictationLanguage('not a tag!!')).rejects.toThrow(/language tag/i);
    expect(values[DICTATION_LANGUAGE_KEY]).toBeUndefined();
  });

  it('treats unreadable storage as no stored choice instead of failing dictation', async () => {
    (globalThis as unknown as { chrome: unknown }).chrome = {
      storage: {
        sync: {
          get: async () => {
            throw new Error('storage unavailable');
          },
        },
      },
    };
    await expect(readDictationLanguage()).resolves.toBeNull();
    await expect(activeDictationLanguage({ languages: ['it'], language: 'it' })).resolves.toBe(
      'it',
    );
  });

  it('resolves the active language from storage over the browser', async () => {
    stubSyncStorage({ [DICTATION_LANGUAGE_KEY]: 'nl-NL' });
    await expect(
      activeDictationLanguage({ languages: ['en-US'], language: 'en-US' }),
    ).resolves.toBe('nl-NL');
  });
});

describe('dictation language row', () => {
  const environment = { languages: ['fr-FR', 'de-DE'], language: 'fr-FR' };

  function stubStorage(set: (items: Record<string, unknown>) => Promise<void>): void {
    (globalThis as unknown as { chrome: unknown }).chrome = {
      i18n,
      storage: {
        sync: {
          get: async () => ({ [DICTATION_LANGUAGE_KEY]: 'fr-FR' }),
          set,
        },
      },
    };
  }

  async function choose(row: PreferenceRow, tag: string): Promise<HTMLSelectElement> {
    await row.loaded;
    const select = row.control as HTMLSelectElement;
    select.value = tag;
    select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(select.disabled).toBe(false));
    return select;
  }

  afterEach(() => {
    delete (globalThis as unknown as { chrome?: unknown }).chrome;
  });

  it('puts the previous language back when saving fails', async () => {
    stubStorage(async () => {
      throw new Error('quota exceeded');
    });
    const row = createDictationLanguageRow(environment);
    const select = await choose(row, 'de-DE');
    expect(select.value).toBe('fr-FR');
    expect(row.status.textContent).toBe(getMessage('spPreferenceSaveFailed'));
  });

  it('keeps the chosen language once it is saved, and falls back to it after a later failure', async () => {
    const saved: Record<string, unknown>[] = [];
    let fail = false;
    stubStorage(async (items) => {
      if (fail) throw new Error('quota exceeded');
      saved.push(items);
    });
    const row = createDictationLanguageRow(environment);
    const select = await choose(row, 'de-DE');
    expect(select.value).toBe('de-DE');
    expect(saved).toEqual([{ [DICTATION_LANGUAGE_KEY]: 'de-DE' }]);

    fail = true;
    select.value = 'fr-FR';
    select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(select.disabled).toBe(false));
    expect(select.value).toBe('de-DE');
  });
});

describe('microphone tooltip', () => {
  beforeEach(() => {
    stubSyncStorage();
  });

  it('names the language dictation will transcribe', () => {
    expect(micTooltip('fr-FR')).toContain('fr-FR');
    expect(micTooltip('fr-FR')).toMatch(/^Voice input in /);
  });

  it('says nothing about a language when none is resolved', () => {
    expect(micTooltip(null)).toBe('Voice input');
  });
});
