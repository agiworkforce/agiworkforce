import { Writable } from 'node:stream';

import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { SECRET_PATTERN_RULES } from '@agiworkforce/utils/secret-redaction';

import { loggerOptions } from '../logger';
import {
  REDACTED,
  maskSecretText,
  redactAttributes,
  redactLogRecord,
} from '../observability/redact';

// Fixtures are assembled at runtime so no secret-shaped literal sits in the source.
const GROQ_KEY = `gsk_${'a1B2'.repeat(12)}`;
const XAI_KEY = `xai-${'Zy9x'.repeat(6)}`;
const AWS_ACCESS_KEY = `AKIA${'ABCD1234'.repeat(2)}`;
const PEM = [
  `-----BEGIN ${'RSA '}PRIVATE KEY-----`,
  'MIIEowIBAAKCAQEAfakefakefakefake',
  `-----END ${'RSA '}PRIVATE KEY-----`,
].join('\n');
const DATABASE_URL = ['postgres', '://app_user:', 'p4ss'.repeat(3), '@db:5432/app'].join('');

const SHAPES: ReadonlyArray<readonly [string, string, string]> = [
  ['Groq key', GROQ_KEY, GROQ_KEY],
  ['xAI key', XAI_KEY, XAI_KEY],
  ['AWS access key', AWS_ACCESS_KEY, AWS_ACCESS_KEY],
  ['PEM private key', PEM, 'MIIEowIBAAKCAQEAfakefakefakefake'],
  ['database URL credentials', DATABASE_URL, 'p4ssp4ssp4ss'],
];

describe('web redaction follows the platform secret registry', () => {
  it.each(SHAPES)('masks a %s in free text', (_label, secret, leaked) => {
    const masked = maskSecretText(`request failed with ${secret} attached`);

    expect(masked).not.toContain(leaked);
    expect(masked).toContain('request failed with');
  });

  it.each(SHAPES)(
    'masks a %s in a log record, a span attribute and an error',
    (_label, secret, leaked) => {
      const record = redactLogRecord({ detail: `saw ${secret}`, nested: { note: secret } });
      const attributes = redactAttributes({ 'error.message': `saw ${secret}` });

      expect(JSON.stringify(record)).not.toContain(leaked);
      expect(JSON.stringify(attributes)).not.toContain(leaked);
    },
  );

  it('removes the whole password of a connection string whose host looks like an address', () => {
    const url = ['postgres', '://app_user:', 'pa!word', '@db.example.com:5432/app'].join('');
    const masked = maskSecretText(`connect failed for ${url}`);

    expect(masked).not.toContain('pa!word');
    expect(masked).not.toContain('app_user');
    expect(masked).toContain('connect failed for');
  });

  it('masks a pino log line written with such a value', () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(String(chunk));
        callback();
      },
    });
    const { transport: _transport, ...options } = loggerOptions;
    pino({ ...options, level: 'debug' }, stream).info(
      { upstream: GROQ_KEY },
      `retry with ${XAI_KEY}`,
    );

    expect(lines.join('')).not.toContain(GROQ_KEY);
    expect(lines.join('')).not.toContain(XAI_KEY);
  });

  it('keeps masking addresses and the vendor shapes it always did, with its own marker', () => {
    expect(maskSecretText('mail person@example.com')).toBe(`mail ${REDACTED}`);
    expect(maskSecretText('token ghp_FAKEFAKEFAKEFAKE0001')).toBe(`token ${REDACTED}`);
  });

  it('leaves a message that only mentions a password readable', () => {
    expect(maskSecretText('Password reset requested')).toBe('Password reset requested');
  });

  it('is built on rules the platform registry owns', () => {
    for (const rule of ['groq-api-key', 'xai-api-key', 'aws-access-key', 'private-key'] as const) {
      expect(SECRET_PATTERN_RULES[rule]).toBeDefined();
    }
  });
});
