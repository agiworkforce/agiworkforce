import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { AgentActivityState } from '@agiworkforce/client-runtime';
type UnifiedChatModule = typeof import('@agiworkforce/unified-chat');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: vi.fn(async (base?: Record<string, string>) => base ?? {}),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));

vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<UnifiedChatModule>();
  return {
    ...actual,
    MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
    StreamingMarkdownContent: ({ content }: { content: string }) => (
      <div data-testid="answer-body">{content}</div>
    ),
  };
});

import { MessageBubble } from '../MessageBubble';

// The W06 and W10 turns: one sentence, a skill load, then an html artifact.
const NOTE = "I'll check the design guidance for the browser calculator before building it.";
const OPEN_FENCE = '```html\n<!-- @artifact -->\n<!doctype html>\n<html><head><title>Loan';

function activity(status: AgentActivityState['status']): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: 'session-1',
    turnId: 'turn-1',
    lastSequence: 4,
    status,
    startedAtMs: 1_000,
    updatedAtMs: 3_000,
    ...(status === 'running' ? {} : { completedAtMs: 3_000 }),
    entries: [
      {
        kind: 'tool',
        id: 'tool:skill-1',
        toolCallId: 'skill-1',
        name: 'skill',
        category: 'skill',
        summary: 'Loading skill Web app design',
        status: 'completed',
        input: { name: 'web-app-design' },
        startedAtMs: 1_100,
        completedAtMs: 1_400,
        elapsedMs: 300,
      },
    ],
  };
}

function streamingTurn() {
  return {
    id: 'msg-streaming-note',
    role: 'assistant' as const,
    content: `${NOTE}\n\n${OPEN_FENCE}`,
    timestamp: new Date('2026-11-29T09:00:00.000Z'),
    sessionId: 'conv-streaming-note',
    isStreaming: true,
    metadata: { toolTextOffsets: [NOTE.length], agentActivity: activity('running') },
  };
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('text written before a tool step, while an artifact streams', () => {
  it('shows once, as the step note, and not again in the answer body', async () => {
    render(<MessageBubble message={streamingTurn()} />);

    expect((await screen.findByTestId('answer-body')).textContent).not.toContain(NOTE);
    const text = document.body.textContent ?? '';
    expect(text.split(NOTE).length - 1).toBe(1);
    expect(text).not.toContain('<!-- @artifact -->');
  });
});
