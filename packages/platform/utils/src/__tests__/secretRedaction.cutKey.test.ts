import { describe, expect, it } from 'vitest';

import { redactWithPolicy } from '../secretRedaction';

const begin = (kind: string) => `-----BEGIN ${kind}PRIVATE KEY-----`;
const body = Array.from({ length: 6 }, (_, line) => `${line}abc`.repeat(16)).join('\n');

describe('a private key whose end was cut off', () => {
  it.each(['RSA ', 'EC ', 'OPENSSH ', ''])('loses what is left of it (%skey)', (kind) => {
    const text = `$ cat key.pem\n${begin(kind)}\n${body}\nZm9v\n... [output truncated]`;
    expect(redactWithPolicy(text, 'telemetry')).toBe(
      '$ cat key.pem\n[REDACTED]\n... [output truncated]',
    );
    expect(redactWithPolicy(text, 'log')).toBe(
      '$ cat key.pem\n[REDACTED_PRIVATE_KEY]\n... [output truncated]',
    );
  });

  it('loses it on one line, as in a JSON key file, and behind its own headers', () => {
    const oneLine = `{"private_key": "${begin('')}\\n${body.replaceAll('\n', '\\n')}`;
    expect(redactWithPolicy(oneLine, 'telemetry')).not.toContain('abc');
    const withHeaders = `${begin('RSA ')}\nProc-Type: 4,ENCRYPTED\nDEK-Info: AES-128-CBC,00\n\n${body}`;
    expect(redactWithPolicy(withHeaders, 'telemetry')).toBe('[REDACTED]');
  });

  it('leaves a line that only names the marker', () => {
    const code = `if (text.includes('${begin('RSA ')}')) return true;\nreturn false;`;
    expect(redactWithPolicy(code, 'telemetry')).toBe(code);
  });
});
