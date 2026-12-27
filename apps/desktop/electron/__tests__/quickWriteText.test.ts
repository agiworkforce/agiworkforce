import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_QUICK_WRITE_PREFERENCES,
  MAX_QUICK_WRITE_TEXT_LENGTH,
} from '@agiworkforce/local-runtime-contract';
import { MAX_QUICK_WRITE_RECORDS, createQuickWriteHistory } from '../quickWrite/history';
import { fitAtCursor, insertableText } from '../quickWrite/insertableText';

describe('text that may be put into another app', () => {
  it('keeps line breaks and drops what a person could not see', () => {
    const hidden = String.fromCodePoint(0x202e, 0x200b, 0x07);
    const breaks = String.fromCodePoint(0x2028);
    expect(insertableText(`one\r\ntwo${breaks}three${hidden}`)).toBe('one\ntwo\nthree');
  });

  it('refuses nothing, non-text and text past the limit', () => {
    expect(insertableText('  \n ')).toBeNull();
    expect(insertableText(42)).toBeNull();
    expect(insertableText('a'.repeat(MAX_QUICK_WRITE_TEXT_LENGTH + 1))).toBeNull();
  });
});

describe('characters a person cannot see', () => {
  const ZWNJ = '\u{200c}';
  const ZWJ = '\u{200d}';

  it.each([
    ['Persian', ['\u{645}\u{6cc}', '\u{62e}\u{648}\u{627}\u{647}\u{645}'].join(ZWNJ)],
    ['Hindi', ['\u{915}\u{94d}', '\u{937}'].join(ZWJ)],
    ['a family emoji', ['\u{1f468}', '\u{1f469}', '\u{1f467}'].join(ZWJ)],
    ['an emoji with a presentation mark', ['\u{2764}\u{fe0f}', '\u{1f525}'].join(ZWJ)],
  ])('keeps the joiners in %s', (_name, text) => {
    expect(insertableText(text)).toBe(text);
  });

  it.each([
    ['a non-joiner', ZWNJ],
    ['a joiner', ZWJ],
  ])('drops %s that joins nothing', (_name, joiner) => {
    expect(insertableText(['pay', 'pal'].join(joiner))).toBe('paypal');
    expect(insertableText(['\u{e9}', '\u{e9}'].join(joiner))).toBe('\u{e9}\u{e9}');
    expect(insertableText(['\u{645}', ' ok', ''].join(joiner))).toBe('\u{645} ok');
    expect(insertableText(['\u{645}', 'a'].join(joiner))).toBe('\u{645}a');
  });

  it.each([
    ['tag letters', '\u{e0061}\u{e0062}\u{e007f}'],
    ['a soft hyphen', '\u{ad}'],
    ['direction marks', '\u{200e}\u{200f}\u{61c}'],
    ['direction overrides', '\u{202a}\u{202b}\u{202c}\u{202d}\u{202e}'],
    ['direction isolates', '\u{2066}\u{2067}\u{2068}\u{2069}'],
    ['fillers and a byte order mark', '\u{3164}\u{ffa0}\u{115f}\u{feff}\u{2060}'],
    ['control characters', '\u{0}\u{8}\u{1b}\u{7f}\u{9b}'],
  ])('drops %s', (_name, hidden) => {
    expect(insertableText(['pay', 'ment'].join(hidden))).toBe('payment');
  });

  it('keeps one mark that chooses how an emoji or a Chinese character is drawn', () => {
    for (const text of [
      '\u{2764}\u{fe0f}',
      '1\u{fe0f}\u{20e3}',
      '\u{845b}\u{e0100}',
      '\u{845b}\u{fe00}',
    ]) {
      expect(insertableText(text)).toBe(text);
    }
  });

  it('drops such marks where they only hide something', () => {
    expect(insertableText('\u{2764}\u{fe0f}\u{fe01}\u{e0101}')).toBe('\u{2764}\u{fe0f}');
    expect(insertableText('\u{845b}\u{e0100}\u{e0101}')).toBe('\u{845b}\u{e0100}');
    expect(insertableText('\u{1f600}\u{e0100}')).toBe('\u{1f600}');
    expect(insertableText('pay\u{fe0f}\u{e0100}pal')).toBe('paypal');
  });

  it('keeps tabs, and the edges only of text that takes the place of a selection', () => {
    expect(insertableText(' \ta\tb\n')).toBe('a\tb');
    expect(insertableText(' \ta\tb\r\n', true)).toBe(' \ta\tb\n');
    expect(insertableText(' \n', true)).toBeNull();
  });
});

describe('words put next to other words', () => {
  const HELLO_IN_ARABIC = '\u{645}\u{631}\u{62d}\u{628}\u{627}';

  it.each([
    ['after a Latin word', 'next', 'd', null, ' next'],
    ['after the end of a sentence', 'Next', '.', null, ' Next'],
    ['after a closing quote', 'next', '\u{201d}', null, ' next'],
    ['after a space', 'next', ' ', null, 'next'],
    ['at the start of a line', 'next', '\n', null, 'next'],
    ['in an empty field', 'next', '', '', 'next'],
    ['where nothing is known', 'next', null, null, 'next'],
    ['after an opening bracket', 'next', '(', ')', 'next'],
    ['after an opening quote', 'next', '\u{201c}', null, 'next'],
    ['before a word', 'next', ' ', 'w', 'next '],
    ['between two words', 'next', 'd', 'w', ' next '],
    ['before punctuation', 'next', ' ', ',', 'next'],
    ['before a space', 'next', ' ', ' ', 'next'],
    ['punctuation after a word', ', and', 'd', null, ', and'],
    ['a number after a word', '42', 'd', null, ' 42'],
    ['Chinese after Chinese', '\u{4f60}\u{597d}', '\u{6211}', '\u{4eec}', '\u{4f60}\u{597d}'],
    ['Latin after Chinese', 'ok', '\u{6211}', '\u{4eec}', 'ok'],
    ['Thai after Thai', '\u{e44}\u{e17}\u{e22}', '\u{e01}', '\u{e02}', '\u{e44}\u{e17}\u{e22}'],
    [
      'Arabic between Arabic',
      HELLO_IN_ARABIC,
      '\u{645}',
      '\u{648}',
      [' ', ' '].join(HELLO_IN_ARABIC),
    ],
    ['Hindi after a vowel sign', '\u{905}\u{917}', '\u{940}', null, ' \u{905}\u{917}'],
    ['Hindi after a full stop', '\u{905}\u{917}', '\u{964}', null, ' \u{905}\u{917}'],
    ['Arabic after a question mark', '\u{645}\u{631}', '\u{61f}', null, ' \u{645}\u{631}'],
    ['Arabic after a comma', '\u{645}\u{631}', '\u{60c}', null, ' \u{645}\u{631}'],
    ['Urdu after a full stop', '\u{645}\u{631}', '\u{6d4}', null, ' \u{645}\u{631}'],
    ['Korean after Korean', '\u{c548}\u{b155}', '\u{c694}', null, ' \u{c548}\u{b155}'],
  ])('%s', (_name, text, before, after, expected) => {
    expect(fitAtCursor(text, before, after)).toBe(expected);
  });
});

describe('a mark that chooses how the character before it is drawn', () => {
  const mark = String.fromCodePoint(0xfe0f);

  it('stays on a heart and in a digit key, and carries nothing on a plain digit', () => {
    const heart = `${String.fromCodePoint(0x2764)}${mark}`;
    const key = `1${mark}${String.fromCodePoint(0x20e3)}`;
    expect(insertableText(`${heart} ${key}`)).toBe(`${heart} ${key}`);
    expect(insertableText(`1${mark}2${mark}3${mark}`)).toBe('123');
  });
});

describe('the saved list on disk', () => {
  const cipher = {
    available: () => true,
    encrypt: (text: string) => Buffer.from(text, 'utf8').reverse(),
    decrypt: (data: Buffer) => Buffer.from(data).reverse().toString('utf8'),
  };
  const entry = {
    kind: 'request' as const,
    appKind: 'mail' as const,
    asked: 'reply',
    source: '',
    text: 'Thursday works.',
  };
  const place = () => path.join(mkdtempSync(path.join(tmpdir(), 'quick-write-')), 'history');

  it('survives a restart, newest first, and is not readable as it is', () => {
    const file = place();
    const first = createQuickWriteHistory(file, cipher);
    first.add(entry, new Date(0));
    first.add({ ...entry, text: 'Friday works.' }, new Date(1));
    expect(readFileSync(file, 'utf8')).not.toContain('Thursday');
    const again = createQuickWriteHistory(file, cipher);
    expect(again.list().map((record) => record.text)).toEqual(['Friday works.', 'Thursday works.']);
    again.remove(again.list()[0]?.id ?? '');
    expect(createQuickWriteHistory(file, cipher).list()).toHaveLength(1);
    again.clear();
    expect(createQuickWriteHistory(file, cipher).list()).toEqual([]);
  });

  it('keeps nothing where it cannot encrypt, and starts empty from a damaged file', () => {
    const file = place();
    const plain = createQuickWriteHistory(file, { ...cipher, available: () => false });
    plain.add(entry, new Date(0));
    expect(plain.list()).toEqual([]);
    writeFileSync(file, 'not a list');
    expect(createQuickWriteHistory(file, cipher).list()).toEqual([]);
  });

  it('is put aside when it cannot be read, and gone when everything is deleted', () => {
    const file = place();
    writeFileSync(file, 'locked');
    const locked = {
      ...cipher,
      decrypt: () => {
        throw new Error('the keychain is locked');
      },
    };
    const history = createQuickWriteHistory(file, locked);
    history.add(entry, new Date(0));
    expect(history.list()).toHaveLength(1);
    const [list, aside] = readdirSync(path.dirname(file)).sort();
    expect([list, aside]).toEqual(['history', expect.stringMatching(/^history\.unreadable-\d+$/u)]);
    expect(readFileSync(path.join(path.dirname(file), aside ?? ''), 'utf8')).toBe('locked');
    history.clear();
    expect(readdirSync(path.dirname(file))).toEqual([]);
  });

  it('comes back once the keychain is open again, joined with what was added meanwhile', () => {
    const file = place();
    createQuickWriteHistory(file, cipher).add({ ...entry, text: 'before' }, new Date(1));
    let open = false;
    const keychain = {
      ...cipher,
      decrypt: (data: Buffer) => {
        if (!open) throw new Error('the keychain is locked');
        return cipher.decrypt(data);
      },
    };
    createQuickWriteHistory(file, keychain).add({ ...entry, text: 'meanwhile' }, new Date(2));
    open = true;
    const later = createQuickWriteHistory(file, keychain);
    expect(later.list().map((record) => record.text)).toEqual(['meanwhile', 'before']);
    expect(readdirSync(path.dirname(file))).toEqual(['history']);
    later.clear();
    expect(createQuickWriteHistory(file, keychain).list()).toEqual([]);
  });

  it('drops the oldest past its limit', () => {
    const history = createQuickWriteHistory(place(), cipher);
    for (let index = 0; index <= MAX_QUICK_WRITE_RECORDS; index += 1) {
      history.add({ ...entry, text: String(index) }, new Date(index));
    }
    expect(history.list()).toHaveLength(MAX_QUICK_WRITE_RECORDS);
    expect(history.list().at(-1)?.text).toBe('1');
  });
});

describe('defaults', () => {
  it('uses three different keys', () => {
    expect(new Set(Object.values(DEFAULT_QUICK_WRITE_PREFERENCES.chords)).size).toBe(3);
  });
});
