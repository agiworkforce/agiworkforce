import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { scanForSecrets } from '@/lib/security/secrets-audit';
import { redactSummaryText } from './summary-redaction';

// Built at run time so no credential-shaped literal sits in the source.
const mixed = (length: number) => 'aB3dE5fG7h'.repeat(Math.ceil(length / 10)).slice(0, length);
const upper = (length: number) => 'QX7ZK2MW9R'.repeat(Math.ceil(length / 10)).slice(0, length);
const pemBody = Array.from({ length: 6 }, () => mixed(64)).join('\n');
const pem = (kind: string) =>
  `-----BEGIN ${kind}PRIVATE KEY-----\n${pemBody}\n-----END ${kind}PRIVATE KEY-----`;

/** The formats the wave 12 security re-review's probe saw pass the detection set alone. */
const LEAKED_BEFORE: ReadonlyArray<readonly [string, string, string]> = [
  ['a Groq key', `gsk_${mixed(52)}`, `gsk_${mixed(52)}`],
  ['an xAI key', `xai-${mixed(40)}`, `xai-${mixed(40)}`],
  ['a Slack token', `xoxb-${'1234567890'}-${mixed(24)}`, mixed(24)],
  ['a fine-grained GitHub token', `github_pat_${mixed(60)}`, mixed(60)],
  ['a GitHub app token', `ghs_${mixed(36)}`, mixed(36)],
  ['a restricted Stripe key', `rk_live_${mixed(30)}`, mixed(30)],
  ['a webhook signing secret', `whsec_${mixed(32)}`, mixed(32)],
  ['a temporary AWS key id', `ASIA${upper(16)}`, `ASIA${upper(16)}`],
  ['a spaced AWS secret assignment', `aws_secret_access_key = ${mixed(40)}`, mixed(40)],
  ['an encrypted private key', pem('ENCRYPTED '), pemBody.split('\n')[2] as string],
  ['an RSA private key body', pem('RSA '), pemBody.split('\n')[3] as string],
  ['MySQL URL credentials', 'mysql://app:changeme@db.example.com:3306/app', 'changeme'],
  ['Redis URL credentials', 'redis://default:changeme@cache.example.com:6379', 'changeme'],
  ['a token field', `token: ${mixed(24)}`, mixed(24)],
  ['a password assignment', `password=Pw${mixed(10)}`, `Pw${mixed(10)}`],
];

describe('redactSummaryText', () => {
  it.each(LEAKED_BEFORE)('removes %s', (_name, text, secretPart) => {
    const out = redactSummaryText(`The user pasted ${text} into the chat.`);
    expect(out).not.toContain(secretPart);
    expect(out).toContain('REDACTED');
  });

  it('leaves the codes, figures and names a summary must copy exactly', () => {
    const text =
      'The archive room key tag is MARLIN-3306 and the Cedar Bay locker code is KESTREL-4817. ' +
      'Top-ups are 50 units per $1 with a $20 minimum, decided on 2026-12-05 by Ines. ' +
      'The task-scheduler-service-worker and disk_usage_threshold_percent_limit settings stay; ' +
      'a basic understanding of the digest summarization step is enough. The commit is ' +
      '963dc8cfdd and the request id 0d6f3a1e-5b2c-4c1d-9e8f-7a6b5c4d3e2f. The handler is ' +
      'apps/web/app/api/llm/v1/chat/completions/lib/requestProcessor.ts and the card is ' +
      'packages/ui/unified-chat/src/components/ContextWindowFullCard.tsx.';
    expect(redactSummaryText(text)).toBe(text);
  });

  it('keeps the rest of a one-paragraph summary after a redacted header credential', () => {
    const out = redactSummaryText(
      `They sent Authorization: Bearer ${mixed(32)}. The archive key tag is MARLIN-3306.`,
    );
    expect(out).not.toContain(mixed(32));
    expect(out).toContain('The archive key tag is MARLIN-3306.');
  });

  it('is unchanged when applied again, so a stored summary fed back in stays the same', () => {
    const once = redactSummaryText(LEAKED_BEFORE.map(([, text]) => text).join('\n'));
    expect(redactSummaryText(once)).toBe(once);
  });

  it('leaves nothing the audited detection set still reports', () => {
    const out = redactSummaryText(LEAKED_BEFORE.map(([, text]) => text).join('\n'));
    expect(scanForSecrets(out)).toEqual([]);
  });
});
