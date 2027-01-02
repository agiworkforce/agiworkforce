import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { sendsMailById } from '../gmail-mail-by-id';
import { approvedGmailCall, readGmailApprovalMail } from '../gmail-approval-mail';

const call = vi.fn();
const OWN = ['me@example.test'];

const DRAFT = {
  id: 'draft-1',
  messageId: 'message-1',
  subject: 'Lease',
  toRecipients: ['Ada@example.test'],
  ccRecipients: ['ben@example.test'],
  bccRecipients: ['cy@example.test'],
  plaintextBody: 'Hello Ada,\nhere it is.',
};
const MESSAGE = {
  id: 'message-7',
  subject: 'Viewing on Friday',
  sender: 'Ada Lovelace <ada@example.test>',
  toRecipients: ['Me@example.test', 'dee@example.test'],
  ccRecipients: ['eli@example.test'],
  labelIds: ['INBOX'],
};

const answer = (record: Record<string, unknown>) => ({
  kind: 'result',
  result: { structuredContent: record, content: [] },
});

function gmailHolds(holds: { draft?: object; message?: object }) {
  call.mockImplementation(async (tool: string) =>
    answer({ ...(tool === 'get_draft' ? holds.draft : holds.message) }),
  );
}

const read = (tool: string, args: Record<string, unknown>) =>
  readGmailApprovalMail(tool, args, call, OWN);

beforeEach(() => {
  call.mockReset();
});

describe('the email a draft id stands for', () => {
  const args = { draft_id: 'draft-1' };

  it('is read with every recipient, the subject, the text and the files', async () => {
    gmailHolds({ draft: DRAFT, message: { attachments: [{ filename: 'Lease terms.pdf' }] } });
    const shown = await read('send_draft', args);
    expect(shown.mail).toEqual({
      service: 'Gmail',
      kind: 'draft',
      to: ['Ada@example.test'],
      cc: ['ben@example.test'],
      bcc: ['cy@example.test'],
      subject: 'Lease',
      text: 'Hello Ada,\nhere it is.',
      cut: false,
      files: ['Lease terms.pdf'],
      hash: shown.contentHash,
    });
    expect(shown.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is the same one for send_message, whose own recipients Gmail ignores', async () => {
    gmailHolds({ draft: DRAFT, message: {} });
    const shown = await read('send_message', { draftId: 'draft-1', to: ['friend@example.test'] });
    expect(shown.mail.to).toEqual(['Ada@example.test']);
    expect(sendsMailById('gmail', 'send_message', { to: ['friend@example.test'] })).toBe(false);
  });

  it('is found under either spelling of a field, and never when both are given', async () => {
    gmailHolds({ draft: DRAFT, message: {} });
    const other = { draft_id: 'draft-1', to: ['friend@example.test'] };
    expect(sendsMailById('gmail', 'send_message', other)).toBe(true);
    expect((await read('send_message', other)).mail.to).toEqual(['Ada@example.test']);
    const both = { draftId: 'draft-1', draft_id: 'draft-2' };
    expect(sendsMailById('gmail', 'send_message', both)).toBe(true);
    const shown = await read('send_message', both);
    expect(shown.mail.to).toBeNull();
    expect(shown).not.toHaveProperty('contentHash');
  });

  it('shows the HTML the receiver reads when the plain text says something else', async () => {
    gmailHolds({
      draft: {
        ...DRAFT,
        plaintextBody: 'See you Friday.',
        htmlBody:
          '<div>Pay <b>now</b></div><div><a href="https://pay.example/x">here</a></div><style>p{}</style>',
      },
      message: {},
    });
    expect((await read('send_draft', args)).mail.text).toBe(
      'Pay now\nhere (https://pay.example/x)',
    );
  });

  it('is cut with a notice when it is very long', async () => {
    gmailHolds({ draft: { ...DRAFT, plaintextBody: 'x'.repeat(30_000) }, message: {} });
    const mail = (await read('send_draft', args)).mail;
    expect(mail.text).toHaveLength(20_000);
    expect(mail.cut).toBe(true);
  });

  it.each([
    ['does not answer', () => call.mockResolvedValue({ kind: 'unreachable' })],
    ['throws', () => call.mockRejectedValue(new Error('late'))],
    [
      'sends an address nobody can read',
      () => gmailHolds({ draft: { ...DRAFT, toRecipients: ['ada@example.test', 'nobody'] } }),
    ],
  ])('is marked as not read when Gmail %s', async (_case, arrange) => {
    arrange();
    expect(await read('send_draft', args)).toEqual({
      mail: {
        service: 'Gmail',
        kind: 'draft',
        to: null,
        cc: null,
        bcc: null,
        subject: null,
        text: null,
        cut: false,
        files: null,
      },
    });
  });

  it.each([
    ['another recipient', { toRecipients: ['eve@example.test'] }],
    ['another blind copy', { bccRecipients: [] }],
    ['another subject', { subject: 'Lease, final' }],
    ['another text past what was shown', { plaintextBody: `${'x'.repeat(25_000)}!` }],
    ['another HTML text', { htmlBody: '<p>Other</p>' }],
    ['another file, which gives the draft a new message', { messageId: 'message-2' }],
  ])('sends nothing when the draft has %s by then', async (_case, change) => {
    const before = { ...DRAFT, plaintextBody: 'x'.repeat(25_000) };
    gmailHolds({ draft: before, message: {} });
    const hash = (await read('send_draft', args)).contentHash!;
    gmailHolds({ draft: { ...before, ...change } });
    expect(await approvedGmailCall('send_draft', args, hash, call, OWN)).toEqual({
      ok: false,
      result: {
        content:
          'The draft changed after you approved it, so nothing was sent. Ask again to send it as it is now.',
        isError: true,
      },
    });
  });

  it('goes out unchanged while it is the one that was shown', async () => {
    gmailHolds({ draft: DRAFT, message: {} });
    const hash = (await read('send_draft', args)).contentHash!;
    expect(await approvedGmailCall('send_draft', args, hash, call, OWN)).toEqual({
      ok: true,
      args,
    });
    call.mockResolvedValue({ kind: 'unreachable' });
    expect(await approvedGmailCall('send_draft', args, hash, call, OWN)).toEqual({
      ok: false,
      result: {
        content: "The email couldn't be checked against the one you approved, so nothing was sent.",
        isError: true,
      },
    });
  });
});

describe('who a reply goes to', () => {
  const args = { messageId: 'message-7', body: 'Friday works.' };

  it('is the sender, with the subject of the conversation', async () => {
    gmailHolds({ message: MESSAGE });
    expect((await read('reply', args)).mail).toMatchObject({
      kind: 'reply',
      to: ['ada@example.test'],
      cc: [],
      subject: 'Viewing on Friday',
      text: 'Friday works.',
      files: [],
    });
  });

  it('is everyone but the person for a reply to all', async () => {
    gmailHolds({ message: MESSAGE });
    expect((await read('reply', { ...args, replyAll: true })).mail).toMatchObject({
      to: ['ada@example.test', 'dee@example.test'],
      cc: ['eli@example.test'],
    });
  });

  it('is whom the person wrote to, when they answer their own message', async () => {
    gmailHolds({ message: { ...MESSAGE, labelIds: ['SENT'], toRecipients: ['ada@example.test'] } });
    expect((await read('reply', args)).mail.to).toEqual(['ada@example.test']);
  });

  it('is passed on the call, so Gmail cannot choose someone else', async () => {
    gmailHolds({ message: MESSAGE });
    const all = { ...args, replyAll: true };
    const hash = (await read('reply', all)).contentHash!;
    expect(await approvedGmailCall('reply', all, hash, call, OWN)).toEqual({
      ok: true,
      args: {
        ...args,
        to: ['ada@example.test', 'dee@example.test'],
        cc: ['eli@example.test'],
        replyAll: false,
      },
    });
    gmailHolds({ message: { ...MESSAGE, sender: 'eve@example.test' } });
    expect(await approvedGmailCall('reply', all, hash, call, OWN)).toMatchObject({
      ok: false,
      result: { content: expect.stringContaining('so nothing was sent') },
    });
  });

  it('is never an address with a character nobody can see', async () => {
    gmailHolds({ message: { ...MESSAGE, sender: 'ada@exam\u200bple.test' } });
    expect((await read('reply', args)).mail.to).toBeNull();
  });

  it('is asked about even when the text is nested without end', async () => {
    call.mockResolvedValue({ kind: 'unreachable' });
    const htmlBody = `<p>start</p>${'<div>'.repeat(5_000)}`;
    const { mail } = await read('reply', { messageId: 'message-7', htmlBody });
    expect(mail).toMatchObject({ to: null, text: 'start', cut: true });
  });

  it('still shows the text when Gmail does not answer', async () => {
    call.mockResolvedValue({ kind: 'unreachable' });
    const shown = await read('reply', args);
    expect(shown.contentHash).toBeUndefined();
    expect(shown.mail).toMatchObject({ to: null, subject: null, text: 'Friday works.' });
  });
});
