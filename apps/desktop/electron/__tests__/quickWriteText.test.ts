import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_QUICK_WRITE_PREFERENCES,
  MAX_QUICK_WRITE_TEXT_LENGTH,
} from '@agiworkforce/local-runtime-contract';
import {
  appKind,
  contextSubject,
  isPrivateWindow,
  standingOf,
  type FocusReading,
} from '../quickWrite/apps';
import { MAX_QUICK_WRITE_RECORDS, createQuickWriteHistory } from '../quickWrite/history';
import { insertableText } from '../quickWrite/insertableText';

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

describe('what an app is', () => {
  it('reads a site in a browser as the kind of place it is', () => {
    expect(appKind('com.google.Chrome', 'https://mail.google.com/mail/u/0')).toBe('mail');
    expect(appKind('com.google.Chrome', 'https://example.com')).toBe('browser');
    expect(appKind('com.jetbrains.intellij', null)).toBe('code');
    expect(appKind(null, null)).toBe('other');
  });

  it('matches a family of identifiers without matching a neighbour', () => {
    expect(standingOf('com.1password.1password', [])).toBe('guarded');
    expect(standingOf('com.1passwordish.app', [])).toBe('open');
    expect(standingOf('com.apple.terminal', [])).toBe('excluded');
  });

  it('saves an answer for a site under its host and never for a page with none', () => {
    const chrome = { app: 'Chrome', bundleId: 'com.google.Chrome' };
    expect(contextSubject({ ...chrome, address: 'https://a.example.com/x?y' })).toEqual({
      kind: 'site',
      subject: 'a.example.com',
      label: 'a.example.com',
    });
    expect(contextSubject({ ...chrome, address: 'chrome://settings' })).toBeNull();
  });

  it.each(['x (Incognito)', 'Bank - InPrivate', 'News, Private Browsing'])(
    'knows %s as private',
    (window) => {
      const focus: Pick<FocusReading, 'bundleId' | 'window'> = {
        bundleId: 'com.google.Chrome',
        window,
      };
      expect(isPrivateWindow(focus)).toBe(true);
      expect(isPrivateWindow({ ...focus, bundleId: 'com.apple.Notes' })).toBe(false);
    },
  );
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
