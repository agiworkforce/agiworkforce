import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmailBlock } from '../EmailBlock';
import { MarkdownContent } from '../MarkdownContent';
import {
  EmailSendContext,
  type EmailMessageScope,
  type EmailSendCapability,
} from '../EmailSendContext';
import { parseEmailBlock, type ParsedEmailBlock } from '../richBlocks';

const SOURCE = ['To: jane@example.com', 'Subject: Thursday review', '', 'Hi Jane,'].join('\n');
const NO_RECIPIENT = ['Subject: Thursday review', '', 'Hi Jane,'].join('\n');

function parsed(source: string): ParsedEmailBlock {
  const result = parseEmailBlock(source);
  if (!result) throw new Error('fixture did not parse');
  return result;
}

const MESSAGE_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const SENT_AT = '2026-11-28T15:04:00.000Z';
const noPriorSend: EmailMessageScope = { messageId: MESSAGE_ID, findSend: async () => null };

function renderCard(
  capability: EmailSendCapability | null,
  source = SOURCE,
  message: EmailMessageScope = noPriorSend,
) {
  render(
    <EmailSendContext.Provider value={capability ? { ...capability, message } : null}>
      <EmailBlock parsed={parsed(source)} streaming={false} fenceIndex={0} />
    </EmailSendContext.Provider>,
  );
  return screen.getByRole('region', { name: 'Thursday review' });
}

function sendCapability(send: ReturnType<typeof vi.fn>): EmailSendCapability {
  return {
    state: 'send',
    connectorName: 'Gmail',
    accountLabel: 'sam@example.com',
    send: send as unknown as Extract<EmailSendCapability, { state: 'send' }>['send'],
  };
}

async function confirmSend(card: HTMLElement) {
  fireEvent.click(within(card).getByRole('button', { name: 'Send' }));
  await act(async () => {
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Send' }));
  });
}

afterEach(() => cleanup());

describe('email card send and connect', () => {
  it('keeps the Open in mail app pill when the host grants nothing, as in a Local or BYOK chat', () => {
    const card = renderCard(null);
    const link = within(card).getByRole('link', { name: 'Open in mail app' });
    expect(link.textContent).toContain('Open in mail app');
    expect(within(card).queryByRole('button', { name: /^Send/ })).toBeNull();
    expect(within(card).queryByRole('button', { name: /^Connect/ })).toBeNull();
  });

  it('shows Connect when a mail connector can be connected and runs the host flow', () => {
    const connect = vi.fn();
    const card = renderCard({ state: 'connect', connectorName: 'Gmail', connect });
    const pill = within(card).getByRole('button', { name: 'Connect Gmail' });
    expect(pill.textContent).toBe('Connect');
    expect(pill.getAttribute('title')).toBe('Connect Gmail');
    fireEvent.click(pill);
    expect(connect).toHaveBeenCalledTimes(1);
    const link = within(card).getByRole('link', { name: 'Open in mail app' });
    expect(link.textContent).toBe('');
    expect(within(card).queryByRole('button', { name: /^Send/ })).toBeNull();
  });

  it('puts the icon-only Open in mail app link before the Connect pill, as Send does', () => {
    const card = renderCard({ state: 'connect', connectorName: 'Gmail', connect: vi.fn() });
    const link = within(card).getByRole('link', { name: 'Open in mail app' });
    const pill = within(card).getByRole('button', { name: 'Connect Gmail' });
    expect(link.compareDocumentPosition(pill) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says connecting is coming soon, and does nothing else, when the host has no connect flow', () => {
    const card = renderCard({ state: 'connect', connectorName: 'Gmail' });
    expect(within(card).queryByRole('status')).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Connect Gmail' }));
    expect(within(card).getByRole('status').textContent).toBe('Connecting Gmail is coming soon.');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(within(card).getByRole('link', { name: 'Open in mail app' })).toBeTruthy();
  });

  it('asks before sending, naming recipients, account and that it cannot be recalled', async () => {
    const send = vi.fn().mockResolvedValue({ outcome: 'sent', sentAt: SENT_AT });
    const card = renderCard({
      state: 'send',
      connectorName: 'Gmail',
      accountLabel: 'sam@example.com',
      send,
    });
    expect(within(card).getByRole('link', { name: 'Open in mail app' }).textContent).toBe('');

    fireEvent.click(within(card).getByRole('button', { name: 'Send' }));
    expect(send).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain('jane@example.com');
    expect(dialog.textContent).toContain('sam@example.com');
    expect(dialog.textContent).toContain('cannot be recalled');

    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
    });

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'jane@example.com', subject: 'Thursday review' }),
      { messageId: MESSAGE_ID, blockIndex: 0 },
    );
    expect(within(card).getByRole('button', { name: 'Sent' })).toHaveProperty('disabled', true);
    expect(within(card).getByRole('status').textContent).toContain('Sent to jane@example.com on');
  });

  it('names Cc and Bcc recipients in the question and in the sent notice', async () => {
    const send = vi.fn().mockResolvedValue({ outcome: 'sent', sentAt: SENT_AT });
    const card = renderCard(
      { state: 'send', connectorName: 'Gmail', accountLabel: 'sam@example.com', send },
      [
        'To: jane@example.com',
        'Cc: lee@example.com',
        'Bcc: kim@example.com',
        'Subject: Thursday review',
        '',
        'Hi Jane,',
      ].join('\n'),
    );

    fireEvent.click(within(card).getByRole('button', { name: 'Send' }));

    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain(
      'It goes to jane@example.com, lee@example.com, kim@example.com from sam@example.com',
    );
    expect(send).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
    });

    expect(within(card).getByRole('status').textContent).toContain(
      'Sent to jane@example.com, lee@example.com, kim@example.com on',
    );
  });

  it('does not send when the confirmation is declined', () => {
    const send = vi.fn().mockResolvedValue({ outcome: 'sent', sentAt: SENT_AT });
    const card = renderCard({
      state: 'send',
      connectorName: 'Gmail',
      accountLabel: 'sam@example.com',
      send,
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Keep editing' }),
    );
    expect(send).not.toHaveBeenCalled();
    expect(within(card).getByRole('button', { name: 'Send' })).toHaveProperty('disabled', false);
  });

  it('leaves the account out of the question when the server cannot name it', () => {
    const send = vi.fn().mockResolvedValue({ outcome: 'sent', sentAt: SENT_AT });
    const card = renderCard({ state: 'send', connectorName: 'Gmail', accountLabel: null, send });
    fireEvent.click(within(card).getByRole('button', { name: 'Send' }));
    const question = screen.getByRole('alertdialog').textContent ?? '';
    expect(question).toContain('through Gmail');
    expect(question).not.toContain('from ');
  });

  it('keeps Send disabled until To has a recipient', () => {
    const send = vi.fn().mockResolvedValue({ outcome: 'sent', sentAt: SENT_AT });
    const card = renderCard(
      { state: 'send', connectorName: 'Gmail', accountLabel: 'sam@example.com', send },
      NO_RECIPIENT,
    );
    const blocked = within(card).getByRole('button', { name: 'Send' });
    expect(blocked).toHaveProperty('disabled', true);
    expect(blocked.getAttribute('title')).toContain('Add at least one recipient');
    fireEvent.click(blocked);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    const to = within(card).getByLabelText('To');
    expect(to.getAttribute('placeholder')).toBe('Add a recipient');
    expect(to).toHaveProperty('readOnly', false);

    fireEvent.change(to, { target: { value: 'jane@example.com' } });
    const ready = within(card).getByRole('button', { name: 'Send' });
    expect(ready).toHaveProperty('disabled', false);
    expect(ready.getAttribute('title')).toBe('Send');
    fireEvent.click(ready);
    expect(screen.getByRole('alertdialog').textContent).toContain('jane@example.com');

    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Keep editing' }),
    );
    fireEvent.change(to, { target: { value: '   ' } });
    expect(within(card).getByRole('button', { name: 'Send' })).toHaveProperty('disabled', true);
    expect(send).not.toHaveBeenCalled();
  });

  it('keeps the draft and offers Send again when sending certainly failed', async () => {
    const send = vi.fn().mockResolvedValue({ outcome: 'not-sent' });
    const card = renderCard({
      state: 'send',
      connectorName: 'Gmail',
      accountLabel: 'sam@example.com',
      send,
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Send' }));
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Send' }),
      );
    });

    expect(within(card).getByRole('status').textContent).toContain('was not sent');
    expect(within(card).getByLabelText('To')).toHaveProperty('value', 'jane@example.com');
    expect(within(card).getByRole('button', { name: 'Send' })).toHaveProperty('disabled', false);
  });

  it('shows Sent with the time on a reloaded page or another device, and offers no Send', async () => {
    const send = vi.fn();
    const findSend = vi.fn().mockResolvedValue({ status: 'sent', sentAt: SENT_AT });
    const card = renderCard(sendCapability(send), SOURCE, { messageId: MESSAGE_ID, findSend });

    await waitFor(() =>
      expect(within(card).getByRole('button', { name: 'Sent' })).toHaveProperty('disabled', true),
    );
    expect(findSend).toHaveBeenCalledWith(0, expect.objectContaining({ to: 'jane@example.com' }));
    const time = new Date(SENT_AT).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    expect(within(card).getByRole('status').textContent).toBe(
      `Sent to jane@example.com on ${time}.`,
    );
    expect(within(card).queryByRole('button', { name: 'Send' })).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it('shows Sent with the first send time when the server says the draft already went', async () => {
    const send = vi.fn().mockResolvedValue({ outcome: 'already-sent', sentAt: SENT_AT });
    const card = renderCard(sendCapability(send));
    await confirmSend(card);

    expect(within(card).getByRole('button', { name: 'Sent' })).toHaveProperty('disabled', true);
    expect(within(card).getByRole('status').textContent).toContain('Sent to jane@example.com on');
  });

  it('says the email may have gone, never that it was not sent, when the outcome is unknown', async () => {
    const send = vi.fn().mockResolvedValue({ outcome: 'maybe-sent' });
    const card = renderCard(sendCapability(send));
    await confirmSend(card);

    const status = within(card).getByRole('status').textContent ?? '';
    expect(status).toContain('This email may already be sent. Check your Sent folder first.');
    expect(status).toContain('Check your Sent folder');
    expect(status).not.toContain('was not sent');
    fireEvent.click(within(card).getByRole('button', { name: 'Send' }));
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('treats a send that threw as possibly sent', async () => {
    const send = vi.fn().mockRejectedValue(new Error('offline'));
    const card = renderCard(sendCapability(send));
    await confirmSend(card);

    expect(within(card).getByRole('status').textContent).toContain(
      'This email may already be sent. Check your Sent folder first.',
    );
  });

  it('shows a stored send whose outcome was never learned as possibly sent after reload', async () => {
    const findSend = vi.fn().mockResolvedValue({ status: 'pending', sentAt: null });
    const card = renderCard(sendCapability(vi.fn()), SOURCE, { messageId: MESSAGE_ID, findSend });

    await waitFor(() =>
      expect(within(card).getByRole('status').textContent).toContain(
        'This email may already be sent. Check your Sent folder first.',
      ),
    );
  });

  it('makes a changed draft a new send behind the confirmation', async () => {
    const send = vi.fn().mockResolvedValue({ outcome: 'sent', sentAt: SENT_AT });
    const findSend = vi.fn(async (_index: number, draft: { body: string }) =>
      draft.body === 'Hi Jane,' ? { status: 'sent' as const, sentAt: SENT_AT } : null,
    );
    const card = renderCard(sendCapability(send), SOURCE, { messageId: MESSAGE_ID, findSend });
    await waitFor(() => expect(within(card).getByRole('button', { name: 'Sent' })).toBeTruthy());

    fireEvent.click(within(card).getByRole('button', { name: 'Edit email' }));
    fireEvent.change(within(card).getByLabelText('Message'), {
      target: { value: 'Hi Jane, see you at 3.' },
    });
    await waitFor(() =>
      expect(within(card).getByRole('button', { name: 'Send' })).toHaveProperty('disabled', false),
    );
    fireEvent.click(within(card).getByRole('button', { name: 'Send' }));
    expect(send).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Send' }),
      );
    });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ body: 'Hi Jane, see you at 3.' }), {
      messageId: MESSAGE_ID,
      blockIndex: 0,
    });
  });

  it('offers no Send outside a saved answer, where the card has no place to record it', () => {
    render(
      <EmailSendContext.Provider value={sendCapability(vi.fn())}>
        <EmailBlock parsed={parsed(SOURCE)} streaming={false} fenceIndex={0} />
      </EmailSendContext.Provider>,
    );
    const card = screen.getByRole('region', { name: 'Thursday review' });
    expect(within(card).queryByRole('button', { name: 'Send' })).toBeNull();
    expect(within(card).getByRole('link', { name: 'Open in mail app' })).toBeTruthy();
  });

  it('names the card by its place in the whole answer when the answer renders in parts', async () => {
    const send = vi.fn().mockResolvedValue({ outcome: 'sent', sentAt: SENT_AT });
    render(
      <EmailSendContext.Provider value={{ ...sendCapability(send), message: noPriorSend }}>
        <MarkdownContent
          content={['Here is the draft.', '', '```email', SOURCE, '```'].join('\n')}
          fenceIndexOffset={2}
        />
      </EmailSendContext.Provider>,
    );
    const card = screen.getByRole('region', { name: 'Thursday review' });
    await confirmSend(card);

    expect(send).toHaveBeenCalledWith(expect.anything(), { messageId: MESSAGE_ID, blockIndex: 2 });
  });

  it('asks for a fill-in label before sending, focuses it and keeps Copy and Open in mail', async () => {
    const send = vi.fn();
    const findPlaceholder = vi.fn((draft: { body: string }) => {
      const index = draft.body.indexOf('[Your name]');
      return index < 0 ? null : { field: 'body' as const, text: '[Your name]', index };
    });
    const source = [
      'To: jane@example.com',
      'Subject: Thursday review',
      '',
      'Hi Jane,',
      '',
      '[Your name]',
    ].join('\n');
    const card = renderCard(
      { ...sendCapability(send), findPlaceholder } as EmailSendCapability,
      source,
    );

    fireEvent.click(within(card).getByRole('button', { name: 'Send' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(within(card).getByRole('status').textContent).toBe(
      'Fill in [Your name] before sending.',
    );
    const body = within(card).getByLabelText('Message') as HTMLTextAreaElement;
    await waitFor(() => expect(document.activeElement).toBe(body));
    expect(body.value.slice(body.selectionStart, body.selectionEnd)).toBe('[Your name]');
    expect(within(card).getByRole('button', { name: 'Copy email' })).toHaveProperty(
      'disabled',
      false,
    );
    expect(within(card).getByRole('link', { name: 'Open in mail app' })).toBeTruthy();

    fireEvent.change(body, { target: { value: 'Hi Jane,\n\nSam' } });
    expect(within(card).queryByRole('status')).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Send' }));
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });
});

describe('a send refused until the mail account is connected again', () => {
  it('says the account needs reconnecting, keeps the draft and offers the host reconnect', async () => {
    const reconnect = vi.fn();
    const send = vi.fn().mockResolvedValue({ outcome: 'reconnect-required', reconnect });
    const card = renderCard(sendCapability(send));

    await confirmSend(card);

    const status = await within(card).findByRole('status');
    expect(status.textContent).toContain('Reconnect Gmail and try again');
    expect(status.textContent).toContain('and try again. Your draft is saved here.');
    expect(within(card).getByText('Hi Jane,')).toBeTruthy();
    fireEvent.click(within(status).getByRole('button', { name: 'Reconnect Gmail' }));
    expect(reconnect).toHaveBeenCalledTimes(1);
  });

  it('says so without an action on a surface that cannot start the sign-in', async () => {
    const send = vi.fn().mockResolvedValue({ outcome: 'reconnect-required' });
    const card = renderCard(sendCapability(send));

    await confirmSend(card);

    const status = await within(card).findByRole('status');
    expect(status.textContent).toContain('Reconnect Gmail and try again');
    expect(within(status).queryByRole('button')).toBeNull();
  });
});
