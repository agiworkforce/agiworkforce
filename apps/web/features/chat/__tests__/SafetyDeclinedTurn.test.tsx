import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { applyAgentActivityEvent, type AgentActivityState } from '@agiworkforce/client-runtime';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/cloud-contracts';
import { SAFETY_DECLINED_ANSWER, type AgentEventEnvelope } from '@agiworkforce/types';
import type { Message } from '@shared/stores/web-chat-store';
import { toChatMessage } from '../pages/WebChatPage';
import { MessageBubble } from '../components/messages/MessageBubble';
type ScanModule0 = typeof import('@/lib/identity/client');
type ScanModule1 = typeof import('@agiworkforce/unified-chat');

vi.mock('@clerk/nextjs', async (importOriginal) => {
  const { createClerkSessionFixture } =
    await import('@/lib/identity/__tests__/clerk-session-fixture');
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    ...createClerkSessionFixture(() => ({
      isLoaded: true,
      isSignedIn: true,
      userId: 'user_test',
      sessionId: 'session-1',
      getToken: vi.fn(),
    })),
  };
});

vi.mock('@/lib/identity/client', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    useSession: () => ({
      isLoaded: true,
      isSignedIn: true,
      userId: 'user_test',
      getToken: vi.fn(),
    }),
  };
});

vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return {
    ...actual,
    MarkdownContent: ({ content }: { content: string }) => <span>{content}</span>,
  };
});

const BLOCKED_COPY =
  'The model blocked this response before returning any content. Rephrase the request, or try a different model.';

/** The activity a blocked turn was saved with before the fix, built by the real reducer. */
function blockedActivity(): AgentActivityState {
  const events: AgentEventEnvelope['event'][] = [
    { type: 'lifecycle', phase: 'started' },
    { type: 'error', message: BLOCKED_COPY, code: 'content_blocked', retryable: false },
    {
      type: 'task-state-changed',
      taskId: 'task-1',
      state: 'failed',
      summary: 'Agent work ended with an error.',
    },
    { type: 'stop', reason: 'refusal' },
  ];
  let state: AgentActivityState | undefined;
  events.forEach((event, sequence) => {
    state = applyAgentActivityEvent(state, {
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: 'conv-1',
      turnId: 'turn-1',
      sequence,
      emittedAtMs: 1_000 + sequence * 500,
      event,
    } as AgentEventEnvelope);
  });
  return state!;
}

describe('a turn the provider blocked before any content, reopened from history', () => {
  it('reads as the declined sentence with no failure, the way a model-written refusal does', () => {
    const activity = blockedActivity();
    expect(activity.status).toBe('failed');
    const stored = {
      id: 'assistant-1',
      role: 'assistant',
      content: '​',
      createdAt: '2026-12-09T00:00:05.000Z',
      metadata: {
        truncated: true,
        finishReason: 'refusal',
        streamError: { code: 'content_blocked', message: BLOCKED_COPY, retryable: false },
        agentActivity: activity,
      },
    } as unknown as Message;

    const projected = toChatMessage(stored, 'conv-1');
    expect(projected.role).toBe('assistant');
    render(
      <MessageBubble
        message={{
          id: projected.id,
          role: 'assistant',
          content: projected.content,
          timestamp: new Date('2026-12-09T00:00:05.000Z'),
          metadata: projected.metadata as Parameters<
            typeof MessageBubble
          >[0]['message']['metadata'],
        }}
        onRegenerate={vi.fn()}
        isLatestTurn
      />,
    );

    // The projection is what the bubble draws; this harness does not render
    // message prose, so the text itself is asserted on the projected row.
    expect(projected.content).toBe(SAFETY_DECLINED_ANSWER);
    expect(projected.metadata).not.toHaveProperty('streamError');
    expect(document.body.textContent).not.toMatch(/failed|different model|rephrase/i);
    expect(screen.queryByRole('button', { name: /^retry this response$/i })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
