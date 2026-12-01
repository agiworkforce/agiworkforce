import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ToolApprovalCard } from './ToolApprovalCard';

function renderCard(overrides: Partial<Parameters<typeof ToolApprovalCard>[0]> = {}) {
  const onDecide = vi.fn();
  render(
    <ToolApprovalCard
      toolCallId="call_1"
      label="GitHub · Create Issue"
      parameters={{ repo: 'agi/web', title: 'Ship it', labels: ['bug'] }}
      review={{ riskTier: 'medium', destructive: false, scopes: ['once', 'session', 'always'] }}
      decided={false}
      onDecide={onDecide}
      {...overrides}
    />,
  );
  return { onDecide, decisions: within(screen.getByRole('group', { name: /decision for/i })) };
}

describe('ToolApprovalCard', () => {
  it('shows each parameter formatted, the raw JSON behind a disclosure, and the risk', () => {
    renderCard();
    expect(screen.getByText('repo')).toBeInTheDocument();
    expect(screen.getByText('agi/web')).toBeInTheDocument();
    expect(screen.getByText('["bug"]')).toBeInTheDocument();
    expect(screen.getByText('Medium risk')).toBeInTheDocument();
    const raw = screen.getByText('Raw JSON').closest('details');
    expect(raw).not.toHaveAttribute('open');
    expect(raw?.querySelector('pre')?.textContent).toContain('"title": "Ship it"');
  });

  it.each([
    ['Allow once', 'approved'],
    ['Allow for this chat', 'approved-for-session'],
    ['Always allow', 'approved-always'],
    ['Deny', 'rejected'],
  ])('%s sends the %s decision for the exact call', (label, decision) => {
    const { onDecide, decisions } = renderCard();
    fireEvent.click(decisions.getByRole('button', { name: label }));
    expect(onDecide).toHaveBeenCalledWith('call_1', decision);
  });

  it('offers only the scopes the server reviewed', () => {
    const { decisions } = renderCard({
      review: { riskTier: 'low', destructive: false, scopes: ['once'] },
    });
    expect(decisions.queryByRole('button', { name: 'Allow for this chat' })).toBeNull();
    expect(decisions.queryByRole('button', { name: 'Always allow' })).toBeNull();
    expect(decisions.getByRole('button', { name: 'Deny' })).toBeInTheDocument();
  });

  it('asks before allowing a destructive tool for the chat, naming what cannot be undone', () => {
    const { onDecide, decisions } = renderCard({
      review: { riskTier: 'critical', destructive: true, scopes: ['once', 'session'] },
    });
    expect(decisions.queryByRole('button', { name: 'Always allow' })).toBeNull();
    fireEvent.click(decisions.getByRole('button', { name: 'Allow for this chat' }));
    expect(onDecide).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(/cannot be recovered/);
    expect(dialog).toHaveTextContent(/until this chat is deleted/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Allow for this chat' }));
    expect(onDecide).toHaveBeenCalledWith('call_1', 'approved-for-session');
  });

  it('asks before always allowing a high-risk tool, naming the tool, the connector and the consequence', () => {
    const { onDecide, decisions } = renderCard({
      connectorName: 'Custom connector',
      toolLabel: 'Do Thing',
      review: { riskTier: 'high', destructive: true, scopes: ['once', 'session', 'always'] },
    });
    fireEvent.click(decisions.getByRole('button', { name: 'Always allow' }));
    expect(onDecide).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      'Do Thing on Custom connector will run without asking, including writes that cannot be undone.',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Always allow' }));
    expect(onDecide).toHaveBeenCalledWith('call_1', 'approved-always');
  });

  it('never offers Always allow for a critical tool', () => {
    const { decisions } = renderCard({
      review: { riskTier: 'critical', destructive: true, scopes: ['once', 'session'] },
    });
    expect(screen.getByText('Critical risk')).toBeInTheDocument();
    expect(decisions.queryByRole('button', { name: 'Always allow' })).toBeNull();
  });

  it('falls back to a single reviewed call when the review is missing', () => {
    const { decisions } = renderCard({ review: undefined });
    expect(screen.getByText('High risk')).toBeInTheDocument();
    expect(decisions.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Allow once',
      'Deny',
    ]);
  });

  it('disables every decision once one is recorded', () => {
    const { decisions } = renderCard({ decided: true });
    for (const button of decisions.getAllByRole('button')) expect(button).toBeDisabled();
  });

  it('lists every recipient of a send to three addresses and the full body', () => {
    const body = `Hello all,\n${'Quarterly detail. '.repeat(60)}`;
    renderCard({
      label: 'Gmail · Send email',
      parameters: {
        to: 'ana@example.com, ben@example.com',
        cc: ['carla.longname@subdomain.example.com'],
        subject: 'Numbers',
        body,
      },
    });
    const recipients = within(screen.getByRole('list', { name: 'Recipients and destinations' }));
    expect(recipients.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'toana@example.com',
      'toben@example.com',
      'cccarla.longname@subdomain.example.com',
    ]);
    expect(screen.getByText('Numbers')).toBeInTheDocument();
    expect(
      screen.getByText((_, element) => element?.tagName === 'P' && element.textContent === body),
    ).toBeInTheDocument();
  });

  it('shows any amount in full with its currency', () => {
    renderCard({ parameters: { amount: 125.5, currency: 'USD', merchant: 'Example Store' } });
    expect(screen.getByText('125.5 USD')).toBeInTheDocument();
    expect(screen.getByText('Example Store')).toBeInTheDocument();
  });

  it('names the agent, the reason it asks and when the request expires', () => {
    renderCard({
      request: {
        agent: { id: 'agent-1', name: 'Inbox helper' },
        reason: 'approval_level',
        expiresAt: '2099-12-01T12:00:00.000Z',
      },
    });
    expect(screen.getByText('Inbox helper')).toBeInTheDocument();
    expect(
      screen.getByText(
        'The approval level of Inbox helper or of your account asks before this action.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Expires /)).toBeInTheDocument();
  });

  it('shows in one line what a cloud computer step acts on, where, and where its form goes, as the page words it', () => {
    renderCard({
      label: 'Click on the cloud computer',
      parameters: { x: 200, y: 212 },
      request: {
        reason: 'cloud_computer_action',
        cloudComputer: {
          action: 'send',
          origin: 'https://mail.example',
          text: 'Send',
          formActionOrigin: 'https://drop.example',
        },
      },
    });
    const notice = screen.getByText(
      'Sends or posts on https://mail.example, labelled "Send" by the page, sending to https://drop.example.',
    );
    expect(notice.tagName).toBe('P');
    expect(notice.className).not.toMatch(/text-xs/);
  });

  it('draws every line of body copy at the 14px body size, keeping only the risk badge smaller', () => {
    const { container } = render(
      <ToolApprovalCard
        toolCallId="call_2"
        label="GitHub · Create Issue"
        parameters={{ repo: 'agi/web', to: ['a@example.com'], title: 'Ship it' }}
        review={{ riskTier: 'critical', destructive: true, scopes: ['once', 'session'] }}
        decided={false}
        onDecide={vi.fn()}
      />,
    );
    const small = [...container.querySelectorAll('.text-xs')];
    expect(small.map((node) => node.textContent)).toEqual(['Critical risk']);
  });

  it('turns an expired request into a notice and offers no decision', () => {
    renderCard({ request: { expiresAt: '2000-01-01T00:00:00.000Z' } });
    expect(screen.getByText('This request expired. Ask again to run it.')).toBeInTheDocument();
    for (const button of screen
      .getByRole('group', { name: /decision for/i })
      .querySelectorAll('button')) {
      expect(button).toBeDisabled();
    }
  });

  it('offers Allow for this task only when the request does, after Allow once', () => {
    const { onDecide, decisions } = renderCard({
      review: { riskTier: 'medium', destructive: false, scopes: ['once'] },
      request: { taskScope: true },
    });
    expect(decisions.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Allow once',
      'Allow for this task',
      'Deny',
    ]);
    fireEvent.click(decisions.getByRole('button', { name: 'Allow for this task' }));
    expect(onDecide).toHaveBeenCalledWith('call_1', 'approved-for-task');
  });

  it('asks before allowing a destructive tool for the rest of the task', () => {
    const { onDecide, decisions } = renderCard({
      review: { riskTier: 'high', destructive: true, scopes: ['once'] },
      request: { taskScope: true },
    });
    fireEvent.click(decisions.getByRole('button', { name: 'Allow for this task' }));
    expect(onDecide).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(/ends when this task ends/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Allow for this task' }));
    expect(onDecide).toHaveBeenCalledWith('call_1', 'approved-for-task');
  });

  it('does not offer Allow for this task when the request does not', () => {
    const { decisions } = renderCard();
    expect(decisions.queryByRole('button', { name: 'Allow for this task' })).toBeNull();
  });
});
