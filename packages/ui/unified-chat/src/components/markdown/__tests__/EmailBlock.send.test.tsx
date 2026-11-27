import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmailBlock } from '../EmailBlock';
import { EmailSendContext, type EmailSendCapability } from '../EmailSendContext';
import { parseEmailBlock, type ParsedEmailBlock } from '../richBlocks';

const SOURCE = ['To: jane@example.com', 'Subject: Thursday review', '', 'Hi Jane,'].join('\n');
const NO_RECIPIENT = ['Subject: Thursday review', '', 'Hi Jane,'].join('\n');

function parsed(source: string): ParsedEmailBlock {
  const result = parseEmailBlock(source);
  if (!result) throw new Error('fixture did not parse');
  return result;
}

function renderCard(capability: EmailSendCapability | null, source = SOURCE) {
  render(
    <EmailSendContext.Provider value={capability}>
      <EmailBlock parsed={parsed(source)} streaming={false} />
    </EmailSendContext.Provider>,
  );
  return screen.getByRole('region', { name: 'Thursday review' });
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
    fireEvent.click(within(card).getByRole('button', { name: 'Connect Gmail' }));
    expect(connect).toHaveBeenCalledTimes(1);
    const link = within(card).getByRole('link', { name: 'Open in mail app' });
    expect(link.textContent).toBe('');
    expect(within(card).queryByRole('button', { name: /^Send/ })).toBeNull();
  });

  it('asks before sending, naming recipients, account and that it cannot be recalled', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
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
    );
    expect(within(card).getByRole('button', { name: 'Sent' })).toHaveProperty('disabled', true);
    expect(within(card).getByRole('status').textContent).toContain('Sent to jane@example.com');
  });

  it('does not send when the confirmation is declined', () => {
    const send = vi.fn().mockResolvedValue(undefined);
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

  it('requires a recipient in To before asking', () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const card = renderCard(
      { state: 'send', connectorName: 'Gmail', accountLabel: 'sam@example.com', send },
      NO_RECIPIENT,
    );
    fireEvent.click(within(card).getByRole('button', { name: 'Send' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(within(card).getByRole('status').textContent).toContain('Add at least one recipient');
    const to = within(card).getByLabelText('To');
    expect(document.activeElement).toBe(to);

    fireEvent.change(to, { target: { value: 'jane@example.com' } });
    expect(to).toHaveProperty('readOnly', false);
    fireEvent.click(within(card).getByRole('button', { name: 'Send' }));
    expect(screen.getByRole('alertdialog').textContent).toContain('jane@example.com');
  });

  it('keeps the draft and offers Send again when sending fails', async () => {
    const send = vi.fn().mockRejectedValue(new Error('provider refused'));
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
});
