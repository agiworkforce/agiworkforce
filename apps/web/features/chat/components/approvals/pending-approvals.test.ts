import { describe, expect, it } from 'vitest';
import type { Message } from '@shared/stores/web-chat-store';
import { collectPendingApprovals } from './pending-approvals';

function assistantMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: 'assistant-1',
    role: 'assistant',
    content: 'I need permission to continue.',
    createdAt: '2026-07-30T12:00:00.000Z',
    ...overrides,
  };
}

describe('the requests of a chat that wait for a decision', () => {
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
        label: 'Create Issue in GitHub',
      }),
    ]);
  });

  it('takes the review of a persisted cloud call from its tool entry', () => {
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
});
