import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TOOL_APPROVAL_DESTRUCTIVE_NOTICE } from '@agiworkforce/cloud-contracts';
import type { Message } from '@shared/stores/web-chat-store';
import { ApprovalInbox, collectPendingApprovals } from './ApprovalInbox';

function assistantMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: 'assistant-1',
    role: 'assistant',
    content: 'I need permission to continue.',
    createdAt: '2026-07-30T12:00:00.000Z',
    ...overrides,
  };
}

describe('ApprovalInbox', () => {
  it('prefers the persisted cloud projection and omits already decided calls', () => {
    const messages: Message[] = [
      assistantMessage({
        metadata: {
          cloudApproval: {
            schemaVersion: 1,
            runId: '5c8e9b8e-cbad-4e76-87cf-e17e7d828c40',
            calls: [
              {
                toolCallId: 'call-read',
                name: 'file_read',
                input: '{"path":"/tmp/report.md"}',
              },
              {
                toolCallId: 'call-write',
                name: 'file_write',
                input: '{"path":"/tmp/report.md"}',
                approvalDecision: 'approved',
              },
            ],
          },
          tools: [
            {
              name: 'file_read',
              status: 'awaiting_approval',
              requiresApproval: true,
              toolCallId: 'call-read',
            },
          ],
        },
      }),
    ];

    expect(collectPendingApprovals(messages)).toEqual([
      expect.objectContaining({
        assistantMessageId: 'assistant-1',
        toolCallId: 'call-read',
        label: 'Read file',
        parameters: { path: '/tmp/report.md' },
      }),
    ]);
  });

  it('falls back to legacy awaiting tool metadata', () => {
    const messages: Message[] = [
      assistantMessage({
        metadata: {
          tools: [
            {
              name: 'shell_command',
              status: 'awaiting_approval',
              requiresApproval: true,
              toolCallId: 'call-shell',
              parameters: { command: 'pnpm test' },
            },
            {
              name: 'file_write',
              status: 'awaiting_approval',
              requiresApproval: true,
              toolCallId: 'call-decided',
              approved: false,
            },
          ],
        },
      }),
    ];

    expect(collectPendingApprovals(messages)).toEqual([
      expect.objectContaining({
        toolCallId: 'call-shell',
        label: 'Run command',
        parameters: { command: 'pnpm test' },
      }),
    ]);
  });

  it('humanizes the connector tool name half of an MCP approval label', () => {
    const messages: Message[] = [
      assistantMessage({
        metadata: {
          tools: [
            {
              name: 'mcp__github__create_issue',
              status: 'awaiting_approval',
              requiresApproval: true,
              toolCallId: 'call-mcp',
            },
          ],
        },
      }),
    ];

    expect(collectPendingApprovals(messages)).toEqual([
      expect.objectContaining({
        toolCallId: 'call-mcp',
        name: 'mcp__github__create_issue',
        label: 'GitHub · Create Issue',
      }),
    ]);
  });

  it('routes decisions through the canonical resolver', async () => {
    const onResolve = vi.fn().mockResolvedValue(undefined);
    const messages: Message[] = [
      assistantMessage({
        metadata: {
          cloudApproval: {
            schemaVersion: 1,
            runId: '5c8e9b8e-cbad-4e76-87cf-e17e7d828c40',
            calls: [{ toolCallId: 'call-read', name: 'file_read' }],
          },
        },
      }),
    ];

    render(<ApprovalInbox messages={messages} onResolve={onResolve} isApprovalLive={() => true} />);

    fireEvent.click(screen.getByRole('button', { name: 'Approvals (1 pending)' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve Read file' }));

    await waitFor(() => {
      expect(onResolve).toHaveBeenCalledWith('assistant-1', 'call-read', 'approved', undefined);
    });
  });

  it('sends typed guidance with the decision so a run can be redirected without stopping it', async () => {
    const onResolve = vi.fn(async () => {});
    render(
      <ApprovalInbox
        messages={[
          assistantMessage({
            metadata: {
              cloudApproval: {
                schemaVersion: 1,
                runId: '5c8e9b8e-cbad-4e76-87cf-e17e7d828c40',
                calls: [{ toolCallId: 'call-read', name: 'file_read' }],
              },
            },
          }),
        ]}
        onResolve={onResolve}
        isApprovalLive={() => true}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Approvals (1 pending)' }));
    fireEvent.change(await screen.findByLabelText('Guidance for Read file'), {
      target: { value: '  Read the changelog instead.  ' },
    });
    expect(screen.getByRole('button', { name: 'Deny Read file' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Reject/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Approve Read file' }));

    await waitFor(() => {
      expect(onResolve).toHaveBeenCalledWith(
        'assistant-1',
        'call-read',
        'approved',
        'Read the changelog instead.',
      );
    });
  });

  it('keeps expired approvals visible without actionable decision buttons', async () => {
    render(
      <ApprovalInbox
        messages={[
          assistantMessage({
            metadata: {
              cloudApproval: {
                schemaVersion: 1,
                runId: '5c8e9b8e-cbad-4e76-87cf-e17e7d828c40',
                calls: [{ toolCallId: 'call-read', name: 'file_read' }],
              },
            },
          }),
        ]}
        onResolve={vi.fn()}
        isApprovalLive={() => false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Approvals (1 pending)' }));

    expect(await screen.findByText(/this request expired/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve Read file' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Deny Read file' })).not.toBeInTheDocument();
  });

  it('shows the risk label and destructive notice the in-chat approval card shows', async () => {
    const messages: Message[] = [
      assistantMessage({
        metadata: {
          tools: [
            {
              name: 'file_write',
              status: 'awaiting_approval',
              requiresApproval: true,
              toolCallId: 'call-reviewed',
              approvalReview: { riskTier: 'medium', destructive: true, scopes: ['once'] },
            },
            {
              name: 'file_read',
              status: 'awaiting_approval',
              requiresApproval: true,
              toolCallId: 'call-safe',
              approvalReview: { riskTier: 'low', destructive: false, scopes: ['once'] },
            },
            {
              name: 'unknown_tool',
              status: 'awaiting_approval',
              requiresApproval: true,
              toolCallId: 'call-unreviewed',
            },
          ],
        },
      }),
    ];
    const [reviewed, safe, unreviewed] = collectPendingApprovals(messages);
    expect(reviewed?.review?.riskTier).toBe('medium');
    expect(safe?.review?.destructive).toBe(false);
    expect(unreviewed?.review).toBeUndefined();

    render(<ApprovalInbox messages={messages} onResolve={vi.fn()} isApprovalLive={() => true} />);
    fireEvent.click(screen.getByRole('button', { name: /Approvals/ }));

    const articles = await screen.findAllByRole('article');
    expect(articles[0]?.textContent).toContain('Medium risk');
    expect(articles[0]?.textContent).toContain(TOOL_APPROVAL_DESTRUCTIVE_NOTICE);
    expect(articles[1]?.textContent).toContain('Low risk');
    expect(articles[1]?.textContent).not.toContain(TOOL_APPROVAL_DESTRUCTIVE_NOTICE);
    expect(articles[2]?.textContent).toContain('High risk');
    expect(articles[2]?.textContent).toContain(TOOL_APPROVAL_DESTRUCTIVE_NOTICE);
  });

  it('takes the risk review of a persisted cloud call from its tool entry', () => {
    const messages: Message[] = [
      assistantMessage({
        metadata: {
          cloudApproval: {
            schemaVersion: 1,
            runId: '5c8e9b8e-cbad-4e76-87cf-e17e7d828c40',
            calls: [{ toolCallId: 'call-read', name: 'file_read', input: '{}' }],
          },
          tools: [
            {
              name: 'file_read',
              status: 'awaiting_approval',
              requiresApproval: true,
              toolCallId: 'call-read',
              approvalReview: { riskTier: 'low', destructive: false, scopes: ['once'] },
            },
          ],
        },
      }),
    ];
    expect(collectPendingApprovals(messages)[0]?.review?.riskTier).toBe('low');
  });

  it('shows every recipient and the whole message, the way the card does', () => {
    const body = `Hello all,\n${'Quarterly detail. '.repeat(120)}`;
    const messages: Message[] = [
      assistantMessage({
        metadata: {
          tools: [
            {
              name: 'mcp__gmail__send_email',
              status: 'awaiting_approval',
              requiresApproval: true,
              toolCallId: 'call-send',
              parameters: {
                to: ['ana@example.com', 'ben@example.com'],
                cc: 'carla@example.com',
                subject: 'Numbers',
                body,
              },
              approvalRequest: {
                agent: { id: 'agent-1', name: 'Inbox helper' },
                reason: 'approval_level',
              },
            },
          ],
        },
      }),
    ];
    render(<ApprovalInbox messages={messages} onResolve={vi.fn()} isApprovalLive={() => true} />);
    fireEvent.click(screen.getByRole('button', { name: /approvals/i }));

    expect(
      screen
        .getAllByRole('listitem')
        .map((item) => item.textContent)
        .filter((text) => text?.includes('@')),
    ).toEqual(['toana@example.com', 'toben@example.com', 'cccarla@example.com']);
    expect(
      screen.getByText((_, element) => element?.tagName === 'P' && element.textContent === body),
    ).toBeInTheDocument();
    expect(screen.getByText('Inbox helper')).toBeInTheDocument();
  });

  it('shows the message behind a request and closes over it', async () => {
    const onShowMessage = vi.fn();
    render(
      <ApprovalInbox
        messages={[
          assistantMessage({
            metadata: {
              cloudApproval: {
                schemaVersion: 1,
                runId: '5c8e9b8e-cbad-4e76-87cf-e17e7d828c40',
                calls: [{ toolCallId: 'call-read', name: 'file_read' }],
              },
            },
          }),
        ]}
        onResolve={vi.fn()}
        onShowMessage={onShowMessage}
        isApprovalLive={() => true}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Approvals (1 pending)' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show in conversation' }));

    expect(onShowMessage).toHaveBeenCalledWith('assistant-1');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Show in conversation' })).toBeNull(),
    );
  });
});
