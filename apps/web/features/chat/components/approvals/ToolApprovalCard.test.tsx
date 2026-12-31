import { APPROVAL_MORE_ANSWERS_LABEL } from '@agiworkforce/ui';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { TOOL_APPROVAL_DESTRUCTIVE_NOTICE } from '@agiworkforce/cloud-contracts';
import { describe, expect, it, vi } from 'vitest';
import { ToolApprovalCard } from './ToolApprovalCard';

function renderCard(overrides: Partial<Parameters<typeof ToolApprovalCard>[0]> = {}) {
  const onDecide = vi.fn();
  render(
    <ToolApprovalCard
      toolCallId="call_1"
      label="GitHub, Create Issue"
      parameters={{ repo: 'agi/web', title: 'Ship it', labels: ['bug'] }}
      review={{ riskTier: 'medium', destructive: false, scopes: ['once', 'session', 'always'] }}
      decided={false}
      onDecide={onDecide}
      {...overrides}
    />,
  );
  return { onDecide, decisions: within(screen.getByRole('group', { name: /decision for/i })) };
}

type Decisions = ReturnType<typeof renderCard>['decisions'];

function answerNames(decisions: Decisions): (string | null)[] {
  return decisions
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label') ?? button.textContent);
}

function openMoreAnswers(decisions: Decisions) {
  fireEvent.keyDown(decisions.getByRole('button', { name: APPROVAL_MORE_ANSWERS_LABEL }), {
    key: 'Enter',
  });
  return within(screen.getByRole('menu'));
}

describe('ToolApprovalCard', () => {
  it('asks a short question with two answers in sight, Deny and Allow', () => {
    const { decisions } = renderCard({ label: 'Create Issue in GitHub' });
    expect(screen.getByText('Create Issue in GitHub?')).toBeInTheDocument();
    expect(answerNames(decisions)).toEqual(['Deny', 'Allow', APPROVAL_MORE_ANSWERS_LABEL]);
  });

  it('asks in plain words when it has them, and keeps the name of the action for the buttons', () => {
    renderCard({ label: 'Send Email in Gmail', question: 'Send this email from Gmail?' });
    expect(screen.getByText('Send this email from Gmail?')).toBeInTheDocument();
    expect(screen.queryByText('Send Email in Gmail?')).toBeNull();
    expect(screen.getByRole('group', { name: 'Decision for Send Email in Gmail' })).toBeVisible();
  });

  it('never speaks of risk', () => {
    for (const riskTier of ['low', 'medium', 'high', 'critical'] as const) {
      const { container, unmount } = render(
        <ToolApprovalCard
          toolCallId="call_1"
          label="Create Issue in GitHub"
          parameters={{ repo: 'agi/web' }}
          review={{ riskTier, destructive: true, scopes: ['once'] }}
          decided={false}
          onDecide={vi.fn()}
        />,
      );
      expect(container.textContent).not.toMatch(/risk/i);
      unmount();
    }
  });

  it('shows each parameter in full and nothing twice', () => {
    renderCard();
    expect(screen.getByText('repo')).toBeInTheDocument();
    expect(screen.getByText('agi/web')).toBeInTheDocument();
    expect(screen.getByText('bug')).toBeInTheDocument();
    expect(screen.getAllByText('Ship it')).toHaveLength(1);
    expect(screen.queryByText('All details')).toBeNull();
  });

  it.each([
    ['Allow in this chat', 'approved-for-session'],
    ['Always allow', 'approved-always'],
  ])('%s, in the menu, sends the %s decision for the exact call', (label, decision) => {
    const { onDecide, decisions } = renderCard();
    fireEvent.click(openMoreAnswers(decisions).getByRole('menuitem', { name: label }));
    expect(onDecide).toHaveBeenCalledWith('call_1', decision);
  });

  it.each([
    ['Allow', 'approved'],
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
    expect(answerNames(decisions)).toEqual(['Deny', 'Allow']);
  });

  it('asks before allowing a destructive tool for the chat, naming what cannot be undone', () => {
    const { onDecide, decisions } = renderCard({
      review: { riskTier: 'critical', destructive: true, scopes: ['once', 'session'] },
    });
    const menu = openMoreAnswers(decisions);
    expect(menu.queryByRole('menuitem', { name: 'Always allow' })).toBeNull();
    fireEvent.click(menu.getByRole('menuitem', { name: 'Allow in this chat' }));
    expect(onDecide).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      /runs in this chat without asking\. It can change or delete data for good\. This lasts until the chat is deleted or you reset it in Settings, Connectors\./,
    );
    expect(dialog).toHaveTextContent(
      /runs in this chat without asking\. It can change or delete data for good\. This lasts until the chat is deleted or you reset it in Settings, Connectors\./,
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Allow in this chat' }));
    expect(onDecide).toHaveBeenCalledWith('call_1', 'approved-for-session');
  });

  it('asks before always allowing a high-risk tool, naming the tool, the connector and the consequence', () => {
    const { onDecide, decisions } = renderCard({
      connectorName: 'Custom connector',
      toolLabel: 'Do Thing',
      review: { riskTier: 'high', destructive: true, scopes: ['once', 'session', 'always'] },
    });
    fireEvent.click(openMoreAnswers(decisions).getByRole('menuitem', { name: 'Always allow' }));
    expect(onDecide).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      "Do Thing on Custom connector runs in every chat without asking, even for changes that can't be undone.",
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Always allow' }));
    expect(onDecide).toHaveBeenCalledWith('call_1', 'approved-always');
  });

  it('never offers Always allow for a critical tool', () => {
    const { decisions } = renderCard({
      review: { riskTier: 'critical', destructive: true, scopes: ['once', 'session'] },
    });
    const menu = openMoreAnswers(decisions);
    expect(menu.getAllByRole('menuitem').map((item) => item.getAttribute('aria-label'))).toEqual([
      'Allow in this chat',
    ]);
  });

  it('falls back to a single reviewed call when the review is missing', () => {
    const { decisions } = renderCard({ review: undefined });
    expect(screen.getByText(TOOL_APPROVAL_DESTRUCTIVE_NOTICE)).toBeInTheDocument();
    expect(answerNames(decisions)).toEqual(['Deny', 'Allow']);
  });

  it('disables every decision once one is recorded', () => {
    const { decisions } = renderCard({ decided: true });
    for (const button of decisions.getAllByRole('button')) expect(button).toBeDisabled();
  });

  it('lists every recipient of a send to three addresses and the full body', () => {
    const body = `Hello all,\n${'Quarterly detail. '.repeat(60)}`;
    renderCard({
      label: 'Gmail, Send email',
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

  it('names the agent and leaves out the approval level and a far expiry', () => {
    const { decisions } = renderCard({
      request: {
        agent: { id: 'agent-1', name: 'Inbox helper' },
        reason: 'approval_level',
        expiresAt: '2099-12-01T12:00:00.000Z',
      },
    });
    expect(screen.getByText('Inbox helper asks.')).toBeInTheDocument();
    expect(screen.queryByText(/approval level/)).toBeNull();
    expect(screen.queryByText(/^Expires /)).toBeNull();
    expect(decisions.getByRole('button', { name: 'Allow' })).toBeEnabled();
  });

  it('says why when the reason is about this action', () => {
    renderCard({ request: { reason: 'untrusted_content_can_send' } });
    expect(
      screen.getByText(
        /This chat contains outside content, and this action could send your data out of the chat\./,
      ),
    ).toBeInTheDocument();
  });

  it('says when it expires once less than an hour is left', () => {
    renderCard({
      request: { expiresAt: new Date(Date.now() + 20 * 60 * 1000).toISOString() },
    });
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

  it('draws every line of body copy at the 14px body size', () => {
    const { container } = render(
      <ToolApprovalCard
        toolCallId="call_2"
        label="GitHub, Create Issue"
        parameters={{ repo: 'agi/web', to: ['a@example.com'], title: 'Ship it' }}
        review={{ riskTier: 'critical', destructive: true, scopes: ['once', 'session'] }}
        decided={false}
        onDecide={vi.fn()}
      />,
    );
    expect(container.querySelectorAll('.text-xs, .text-caption')).toHaveLength(0);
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

  it('offers Allow for this task only when the request does, in the menu', () => {
    const { onDecide, decisions } = renderCard({
      review: { riskTier: 'medium', destructive: false, scopes: ['once'] },
      request: { taskScope: true },
    });
    expect(answerNames(decisions)).toEqual(['Deny', 'Allow', APPROVAL_MORE_ANSWERS_LABEL]);
    fireEvent.click(
      openMoreAnswers(decisions).getByRole('menuitem', { name: 'Allow for this task' }),
    );
    expect(onDecide).toHaveBeenCalledWith('call_1', 'approved-for-task');
  });

  it('asks before allowing a destructive tool for the rest of the task', () => {
    const { onDecide, decisions } = renderCard({
      review: { riskTier: 'high', destructive: true, scopes: ['once'] },
      request: { taskScope: true },
    });
    fireEvent.click(
      openMoreAnswers(decisions).getByRole('menuitem', { name: 'Allow for this task' }),
    );
    expect(onDecide).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      /runs in this task without asking\. It can change or delete data for good\. This ends with the task\./,
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Allow for this task' }));
    expect(onDecide).toHaveBeenCalledWith('call_1', 'approved-for-task');
  });

  it('does not offer Allow for this task when the request does not', () => {
    const { decisions } = renderCard();
    expect(
      openMoreAnswers(decisions).queryByRole('menuitem', { name: 'Allow for this task' }),
    ).toBeNull();
  });
});
