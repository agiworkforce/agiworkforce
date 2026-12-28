import { describe, expect, it } from 'vitest';
import {
  DEFAULT_QUICK_WRITE_PREFERENCES,
  MAX_QUICK_WRITE_WORDS,
  clashingQuickWriteModes,
  describeQuickWriteChord,
  isQuickWriteChord,
  normalizeQuickWritePreferences,
  normalizeQuickWriteWords,
} from '../quick-write';

describe('Quick Write preferences', () => {
  it('reads nothing as the defaults and keeps what it does not know out', () => {
    expect(normalizeQuickWritePreferences(undefined)).toEqual(DEFAULT_QUICK_WRITE_PREFERENCES);
    expect(
      normalizeQuickWritePreferences({
        chords: { dictate: 'command+c', type: '' },
        engine: 'elsewhere',
        cleanUp: 'yes',
        stray: true,
      }),
    ).toEqual({
      ...DEFAULT_QUICK_WRITE_PREFERENCES,
      chords: { ...DEFAULT_QUICK_WRITE_PREFERENCES.chords, type: '' },
    });
  });

  it('changes only what a partial write names', () => {
    const saved = normalizeQuickWritePreferences({ words: ['Saoirse'], muteOthers: true });
    expect(normalizeQuickWritePreferences({ cleanUp: false }, saved)).toEqual({
      ...saved,
      cleanUp: false,
    });
  });

  it('drops a rule that does not say yes or no', () => {
    const rule = { kind: 'site', subject: 'a.example', label: 'a.example' };
    expect(
      normalizeQuickWritePreferences({ contextRules: [rule, { ...rule, allow: true }] })
        .contextRules,
    ).toEqual([{ ...rule, allow: true }]);
  });
});

describe('what is no longer a setting', () => {
  it('stays out, and an unknown answer about reading windows keeps the saved one', () => {
    const saved = normalizeQuickWritePreferences({ windowText: 'never', handsFree: false });
    const next = normalizeQuickWritePreferences({ byModel: true, windowText: 'always' }, saved);
    expect(next).toEqual(saved);
    expect(next).not.toHaveProperty('byModel');
    expect(next).toMatchObject({ windowText: 'never', handsFree: false });
  });

  it('keeps the last answer for one site and one app of the same name', () => {
    const rule = { kind: 'site', subject: 'a.example', label: 'a.example', allow: true };
    const contextRules = [rule, { ...rule, kind: 'app' }, { ...rule, allow: false }];
    expect(normalizeQuickWritePreferences({ contextRules }).contextRules).toEqual([
      { ...rule, allow: false },
      { ...rule, kind: 'app' },
    ]);
  });

  it('takes an app once, and none without an identifier', () => {
    const notes = { bundleId: 'com.apple.Notes', name: 'Notes' };
    const excludedApps = [notes, { ...notes, name: 'Again' }, { name: 'Nameless' }, null];
    expect(normalizeQuickWritePreferences({ excludedApps }).excludedApps).toEqual([notes]);
  });

  it('listens with two taps, asks before reading and keeps the list unless told otherwise', () => {
    expect(DEFAULT_QUICK_WRITE_PREFERENCES).toMatchObject({
      handsFree: true,
      windowText: 'ask',
      keepHistory: true,
      muteOthers: false,
    });
  });
});

describe('saved words', () => {
  it('trims, drops repeats in any case and stops at the limit', () => {
    expect(normalizeQuickWriteWords(['  AGI  Work ', 'agi work', '', 7])).toEqual(['AGI Work']);
    const many = Array.from({ length: MAX_QUICK_WRITE_WORDS + 5 }, (_, index) => `w${index}`);
    expect(normalizeQuickWriteWords(many)).toHaveLength(MAX_QUICK_WRITE_WORDS);
  });
});

describe('keys', () => {
  it('names a chord the way a person says it', () => {
    expect(describeQuickWriteChord('right-command+right-option')).toBe(
      'Right Command + Right Option',
    );
  });

  it('takes only an offered chord or none', () => {
    expect(isQuickWriteChord('dictate', '')).toBe(true);
    expect(isQuickWriteChord('dictate', 'right-shift')).toBe(false);
  });

  it('finds two actions on one key and lets any number be off', () => {
    expect(
      clashingQuickWriteModes({ dictate: 'right-option', speak: '', type: 'right-option' }),
    ).toEqual(['type']);
    expect(clashingQuickWriteModes({ dictate: '', speak: '', type: '' })).toEqual([]);
  });
});
