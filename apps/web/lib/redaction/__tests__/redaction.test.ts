import { threadCpuUsage } from 'node:process';
import { describe, expect, it } from 'vitest';

import {
  FALLBACK_FILENAME,
  MAX_FILENAME_CHARS,
  REDACTED,
  filenameIsUnsafe,
  redactLogRecord,
  redactSecrets,
  redactSecretsDeep,
  sanitizeFilename,
} from '..';
import { FIELDS_NEVER_LOGGED } from '@/lib/identity/log-hygiene';

describe('redactSecrets', () => {
  it('masks bearer tokens, provider keys and addresses in free text', () => {
    expect(redactSecrets('call failed for person@example.com')).toBe(`call failed for ${REDACTED}`);
    expect(redactSecrets('Authorization: Bearer abcdef0123456789')).toContain(REDACTED);
    expect(redactSecrets('key sk_live_FAKEFAKEFAKE0001 rotated')).toBe(`key ${REDACTED} rotated`);
    expect(redactSecrets('token ghp_FAKEFAKEFAKEFAKE0001')).toBe(`token ${REDACTED}`);
  });

  it('leaves text carrying no secret untouched', () => {
    expect(redactSecrets('upload accepted in 12ms')).toBe('upload accepted in 12ms');
  });
});

describe('the address and token rules on long runs', () => {
  const LENGTH = 100_000;
  const repeated = (unit: string) => unit.repeat(Math.ceil(LENGTH / unit.length)).slice(0, LENGTH);

  // Read again from every character, each of these took seconds; read once, a few milliseconds.
  it.each([
    ['a run without an address', repeated('a')],
    ['a run behind an address', `a@b.example ${repeated('a.')}`],
    ['a run before an @ without a domain', `${repeated('a')}@`],
    ['token heads without a dot', repeated('eyJ-')],
    ['half token heads in a text of wide letters', `日 ${repeated('ey')}`],
  ])('passes over %s once', (_name, text) => {
    const started = threadCpuUsage();
    redactSecrets(text);
    const { user, system } = threadCpuUsage(started);
    expect((user + system) / 1_000).toBeLessThan(1_000);
  });

  it.each([
    ['a@b.com1c@d.org', `${REDACTED}${REDACTED}`],
    ['a@b, c@d.example', `a@b, ${REDACTED}`],
    ['a@b@c.example', `a@${REDACTED}`],
    ['one two@ three.example', 'one two@ three.example'],
    ['x-eyJaaa.eyJaaaaaaaa.eyJbbbbbbbb.cccc', `x-eyJaaa.${REDACTED}`],
  ])('masks %s as before', (text, expected) => {
    expect(redactSecrets(text)).toBe(expected);
  });
});

describe('redactSecretsDeep and redactLogRecord', () => {
  it('replaces denied keys and masks nested strings', () => {
    const record = redactLogRecord({
      apiKey: 'plain-looking-value',
      nested: { password: 'hunter2', note: 'mail bob@example.com' },
      count: 3,
    });
    expect(record['apiKey']).toBe(REDACTED);
    expect((record['nested'] as Record<string, unknown>)['password']).toBe(REDACTED);
    expect((record['nested'] as Record<string, unknown>)['note']).toBe(`mail ${REDACTED}`);
    expect(record['count']).toBe(3);
  });

  it('masks an error message and its stack', () => {
    const redacted = redactSecretsDeep(new Error('denied for person@example.com')) as {
      message: string;
    };
    expect(redacted.message).toBe(`denied for ${REDACTED}`);
  });

  it('gives an error that only bundles others their words, masked', () => {
    const refused = new AggregateError([
      new Error('connect ECONNREFUSED 127.0.0.1:9443'),
      new Error('denied for person@example.com'),
    ]);
    expect(redactLogRecord({ err: refused })['err']).toMatchObject({
      type: 'AggregateError',
      message: `connect ECONNREFUSED 127.0.0.1:9443; denied for ${REDACTED}`,
    });
  });
});

describe('sanitizeFilename', () => {
  it('reduces a path to its final segment', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('..\\..\\windows\\system32\\config')).toBe('config');
    expect(sanitizeFilename('C:\\Users\\bob\\notes.txt')).toBe('notes.txt');
  });

  it('falls back when nothing usable is left', () => {
    expect(sanitizeFilename('..')).toBe(FALLBACK_FILENAME);
    expect(sanitizeFilename('/')).toBe(FALLBACK_FILENAME);
    expect(sanitizeFilename('   ')).toBe(FALLBACK_FILENAME);
  });

  it('strips control characters and reserved characters', () => {
    expect(sanitizeFilename('rep\u0000ort.pdf')).toBe('report.pdf');
    expect(sanitizeFilename('q1:2026?.csv')).toBe('q1_2026_.csv');
  });

  it('bounds the length and keeps the extension', () => {
    const long = `${'a'.repeat(400)}.pdf`;
    const result = sanitizeFilename(long);
    expect(result.length).toBe(MAX_FILENAME_CHARS);
    expect(result.endsWith('.pdf')).toBe(true);
  });
});

describe('filenameIsUnsafe', () => {
  it('refuses a name that carries a path', () => {
    expect(filenameIsUnsafe('../../etc/passwd')).toBe(true);
    expect(filenameIsUnsafe('dir\\file.txt')).toBe(true);
    expect(filenameIsUnsafe('C:notes.txt')).toBe(true);
    expect(filenameIsUnsafe('report\u0000.pdf')).toBe(true);
    expect(filenameIsUnsafe('..')).toBe(true);
    expect(filenameIsUnsafe('')).toBe(true);
    expect(filenameIsUnsafe(`${'a'.repeat(400)}.pdf`)).toBe(true);
  });

  it('accepts an ordinary file name', () => {
    expect(filenameIsUnsafe('quarterly report.pdf')).toBe(false);
    expect(filenameIsUnsafe('.env.example')).toBe(false);
  });
});

describe('the fields a log line may never name', () => {
  it('redacts every name the build-time scanner refuses, camel case included', () => {
    const record = redactLogRecord(
      Object.fromEntries(FIELDS_NEVER_LOGGED.map((field) => [field, 'raw value'])),
    );

    for (const field of FIELDS_NEVER_LOGGED) {
      expect(record[field], field).toBe(REDACTED);
    }
  });

  it('leaves the derived fields a log line exists to carry', () => {
    const record = redactLogRecord({
      requestId: 'req_1',
      promptTokens: 12,
      messageCount: 3,
      contentLength: 900,
    });

    expect(record).toEqual({
      requestId: 'req_1',
      promptTokens: 12,
      messageCount: 3,
      contentLength: 900,
    });
  });
});
