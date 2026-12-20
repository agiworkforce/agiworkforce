import { describe, expect, it } from 'vitest';
import {
  MAIL_SENDS_METADATA_KEY,
  MailCapabilityResponseSchema,
  MailDraftSchema,
  MailSendRequestSchema,
  mailDraftFingerprintSource,
  mailSendRecordKey,
  findMailPlaceholder,
  readMailSendRecords,
} from '../connector-mail';

const FINGERPRINT = 'a'.repeat(64);
const RECORD = {
  status: 'sent',
  blockIndex: 1,
  fingerprint: FINGERPRINT,
  connectorId: 'gmail',
  to: ['friend@example.test'],
  claimedAt: '2026-11-28T15:04:00.000Z',
  sentAt: '2026-11-28T15:04:02.000Z',
};
const DRAFT = { to: ['friend@example.test'], cc: [], bcc: [], subject: 'Lunch', body: 'Noon?' };

describe('mail send contract', () => {
  it('requires the card a send comes from', () => {
    const base = { connectorId: 'gmail', confirmed: true, draft: DRAFT };
    expect(MailSendRequestSchema.safeParse(base).success).toBe(false);
    expect(
      MailSendRequestSchema.safeParse({
        ...base,
        card: { messageId: '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', blockIndex: 0 },
      }).success,
    ).toBe(true);
    expect(
      MailSendRequestSchema.safeParse({ ...base, card: { messageId: 'm-1', blockIndex: 0 } })
        .success,
    ).toBe(false);
  });

  it('reads valid send records and ignores malformed ones', () => {
    expect(
      readMailSendRecords({
        [MAIL_SENDS_METADATA_KEY]: {
          [mailSendRecordKey(1, FINGERPRINT)]: RECORD,
          broken: { status: 'sent' },
        },
      }),
    ).toEqual([RECORD]);
    expect(readMailSendRecords(null)).toEqual([]);
    expect(readMailSendRecords({ [MAIL_SENDS_METADATA_KEY]: [] })).toEqual([]);
  });

  it('fingerprints the draft as the schema normalizes it', () => {
    const spaced = MailDraftSchema.parse({ ...DRAFT, subject: '  Lunch\n' });
    expect(mailDraftFingerprintSource(spaced)).toBe(
      mailDraftFingerprintSource(MailDraftSchema.parse(DRAFT)),
    );
    expect(
      mailDraftFingerprintSource(MailDraftSchema.parse({ ...DRAFT, body: 'Later?' })),
    ).not.toBe(mailDraftFingerprintSource(MailDraftSchema.parse(DRAFT)));
  });
});

describe('findMailPlaceholder', () => {
  const blank = { to: '', cc: '', bcc: '', subject: '', body: '' };

  it('finds a fill-in label in To, Subject or body, first field first', () => {
    expect(findMailPlaceholder({ ...blank, body: 'Thanks,\n[Your name]' })).toEqual({
      field: 'body',
      text: '[Your name]',
      index: 8,
    });
    expect(
      findMailPlaceholder({ ...blank, subject: "Note for [Landlord's name]", body: '[address]' }),
    ).toMatchObject({ field: 'subject', text: "[Landlord's name]" });
    expect(findMailPlaceholder({ ...blank, to: ['[Recipient email]'] })).toMatchObject({
      field: 'to',
    });
  });

  it('leaves ordinary bracketed prose alone', () => {
    expect(
      findMailPlaceholder({
        ...blank,
        body: 'As noted [1], the lease said "teh" [sic]. See [the docs](https://example.test) and [address].',
      }),
    ).toBeNull();
  });
});

describe('mail capability', () => {
  it('reads the coming soon state with the connector name only', () => {
    expect(
      MailCapabilityResponseSchema.safeParse({
        capability: { state: 'coming_soon', connectorName: 'Gmail' },
      }).success,
    ).toBe(true);
    expect(
      MailCapabilityResponseSchema.safeParse({
        capability: { state: 'coming_soon', connectorName: '' },
      }).success,
    ).toBe(false);
    expect(
      MailCapabilityResponseSchema.safeParse({
        capability: { state: 'coming_soon', connectorName: 'Gmail', connectUrl: '/x' },
      }).success,
    ).toBe(false);
  });
});

describe('mail connect capability', () => {
  const connect = (connectUrl: string) =>
    MailCapabilityResponseSchema.safeParse({
      capability: { state: 'connect', connectorId: 'gmail', connectorName: 'Gmail', connectUrl },
    }).success;

  it('accepts the in-app path the server builds', () => {
    expect(connect('/api/connectors/oauth/start?connectorId=gmail')).toBe(true);
  });

  it.each([
    ['protocol-relative', '//attacker.example/api/connectors/oauth/start'],
    ['backslash', '/\\attacker.example/api/connectors/oauth/start'],
    ['tab after the slash', '/\t/attacker.example/api/connectors/oauth/start'],
    ['newline after the slash', '/\n/attacker.example/api/connectors/oauth/start'],
    ['absolute https', 'https://attacker.example/api/connectors/oauth/start'],
    ['javascript:', 'javascript:alert(document.cookie)'],
    [
      'sentinel host, protocol-relative',
      '//in-app.invalid/api/connectors/oauth/start?connectorId=gmail',
    ],
    ['sentinel host, backslash', '/\\in-app.invalid/api/connectors/oauth/start?connectorId=gmail'],
    [
      'sentinel host with credentials',
      '//u:p@in-app.invalid/api/connectors/oauth/start?connectorId=gmail',
    ],
    ['other in-app page', '/settings/account'],
    ['other connector', '/api/connectors/oauth/start?connectorId=outlook'],
    ['missing connector', '/api/connectors/oauth/start'],
  ])('refuses a %s connect address', (_, connectUrl) => {
    expect(connect(connectUrl)).toBe(false);
  });
});
