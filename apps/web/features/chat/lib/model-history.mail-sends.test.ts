import { describe, expect, it } from 'vitest';
import { MAIL_SENDS_METADATA_KEY, type MailSendRecord } from '@agiworkforce/cloud-contracts';
import type { Message } from '@shared/stores/web-chat-store';

import { buildModelHistory } from './model-history';

const RECIPIENT = 'landlord@example.com';
const SENT_AT = '2026-12-20T09:15:00.000Z';
const CLAIMED_AT = '2026-12-20T09:14:58.000Z';

const ONE_CARD = [
  'Here is the email:',
  '',
  '```email',
  `To: ${RECIPIENT}`,
  'Subject: Rent',
  '',
  'The rent is paid.',
  '```',
].join('\n');

const TWO_CARDS_AND_A_PROMPT = [
  '```prompt',
  'A prompt block.',
  '```',
  '',
  '```email',
  `To: ${RECIPIENT}`,
  'Subject: First',
  '',
  'First body.',
  '```',
  '',
  '```email',
  'To: other@example.com',
  'Subject: Second',
  '',
  'Second body.',
  '```',
].join('\n');

function record(overrides: Partial<MailSendRecord> = {}): MailSendRecord {
  return {
    status: 'sent',
    blockIndex: 0,
    fingerprint: 'a'.repeat(64),
    connectorId: 'gmail',
    to: [RECIPIENT],
    claimedAt: CLAIMED_AT,
    sentAt: SENT_AT,
    ...overrides,
  };
}

function conversation(content: string, sends?: Record<string, unknown>): Message[] {
  return [
    { id: 'u1', role: 'user', content: 'Write my landlord an email.' } as Message,
    {
      id: 'a1',
      role: 'assistant',
      content,
      ...(sends ? { metadata: { [MAIL_SENDS_METADATA_KEY]: sends } as Message['metadata'] } : {}),
    } as Message,
    { id: 'u2', role: 'user', content: 'Did it go?' } as Message,
  ];
}

function noteAfterReply(messages: Message[]): string | undefined {
  const history = buildModelHistory(messages);
  const reply = history.findIndex((entry) => entry.role === 'assistant');
  const next = history[reply + 1];
  return next && next.content !== 'Did it go?' ? (next.content as string) : undefined;
}

describe('buildModelHistory mail sends', () => {
  it('tells the next turn the email went, with the time and no address or body', () => {
    const note = noteAfterReply(conversation(ONE_CARD, { k: record() }));
    expect(note).toBe(
      `The user sent an email from the email card in the previous assistant reply at ${SENT_AT}.`,
    );
    expect(note).not.toContain(RECIPIENT);
    expect(note).not.toContain('rent');
  });

  it('never reports a send whose outcome is unknown as sent', () => {
    const note = noteAfterReply(
      conversation(ONE_CARD, { k: record({ status: 'pending', sentAt: undefined }) }),
    );
    expect(note).toBe(
      `The user pressed Send on the email card in the previous assistant reply at ${CLAIMED_AT}; whether that email went out is not known.`,
    );
    expect(note).not.toMatch(/sent an email/);
  });

  it('names which card when the reply has more than one, counting only email cards', () => {
    const note = noteAfterReply(
      conversation(TWO_CARDS_AND_A_PROMPT, {
        later: record({ blockIndex: 2, fingerprint: 'b'.repeat(64) }),
        earlier: record({ blockIndex: 1, sentAt: '2026-12-20T09:10:00.000Z' }),
      }),
    );
    expect(note).toBe(
      [
        'The user sent an email from email card 1 of 2 in the previous assistant reply at 2026-12-20T09:10:00.000Z.',
        `The user sent an email from email card 2 of 2 in the previous assistant reply at ${SENT_AT}.`,
      ].join('\n'),
    );
  });

  it('says only that a card was used when its place is not in the reply', () => {
    const note = noteAfterReply(conversation(ONE_CARD, { k: record({ blockIndex: 7 }) }));
    expect(note).toBe(
      `The user sent an email from an email card in the previous assistant reply at ${SENT_AT}.`,
    );
  });

  it('leaves the history byte for byte as before with no valid record', () => {
    const plain = buildModelHistory(conversation(ONE_CARD));
    expect(buildModelHistory(conversation(ONE_CARD, { k: { status: 'sent' } }))).toEqual(plain);
    expect(buildModelHistory(conversation(ONE_CARD, {}))).toEqual(plain);
    expect(plain.map((entry) => entry.role)).toEqual(['user', 'assistant', 'user']);
  });

  it('keeps the reply text as stored', () => {
    const history = buildModelHistory(conversation(ONE_CARD, { k: record() }));
    expect(history.find((entry) => entry.role === 'assistant')?.content).toBe(ONE_CARD);
  });
});
