import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import { SAFETY_STOPPED_NOTE } from '@agiworkforce/types';
import { ChatMessageList } from '../ChatMessageList';

const MESSAGE_COLUMN_CLASS = 'chat-column';
const GLOBAL_STYLES = readFileSync(resolve(process.cwd(), 'app/globals.css'), 'utf8');

function turn(metadata: Record<string, unknown>, content: string): ChatMessage[] {
  return [
    {
      id: 'user-1',
      role: 'user',
      content: 'Why does the sky look blue?',
      createdAt: new Date(Date.now() - 120_000).toISOString(),
    },
    {
      id: 'assistant-1',
      role: 'assistant',
      content,
      createdAt: new Date(Date.now() - 60_000).toISOString(),
      metadata,
    },
  ] as unknown as ChatMessage[];
}

function renderTranscript(messages: ChatMessage[]) {
  return render(
    <ChatMessageList
      messages={messages}
      onRegenerate={vi.fn()}
      onContinue={vi.fn()}
      conversationId="conversation-1"
    />,
  );
}

function wrapperOf(text: string | RegExp): HTMLElement {
  const node = screen.getByText(text, { ignore: '[role="status"]' });
  const wrapper = node.closest(`.${MESSAGE_COLUMN_CLASS}`);
  if (!(wrapper instanceof HTMLElement)) throw new Error('notice is outside the message column');
  return wrapper;
}

function expectMessageColumn(wrapper: HTMLElement): void {
  expect(wrapper).toHaveClass(MESSAGE_COLUMN_CLASS);
}

function columnLimits(selector: string): string[] {
  const body = GLOBAL_STYLES.split(`  ${selector} {`)[1]?.split('}')[0] ?? '';
  return ['max-width', 'padding-inline'].map((property) =>
    (body.match(new RegExp(`${property}:([^;]*);`))?.[1] ?? '')
      .replace(/var\((--[\w-]+),[^)]*\)/g, 'var($1)')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

describe('transcript notices share the message column', () => {
  it('gives the notice column the same width and side space as a message', () => {
    expect(columnLimits('.chat-column').every(Boolean)).toBe(true);
    expect(columnLimits('.chat-column')).toEqual(columnLimits('.message-inner'));
  });

  it('aligns Continue generating to the message column', () => {
    renderTranscript(
      turn({ finishReason: 'pause_turn' }, 'Shorter wavelengths scatter more, so the sky'),
    );

    expectMessageColumn(wrapperOf(/Continue generating/i));
  });

  it('aligns the length-limit notice to the message column', () => {
    renderTranscript(
      turn({ finishReason: 'length' }, 'Shorter wavelengths scatter more, so the sky'),
    );

    expectMessageColumn(wrapperOf(/Length limit reached\./i));
  });

  it('aligns the stopped-response notice to the message column', () => {
    renderTranscript(turn({ finishReason: 'stopped' }, 'Shorter wavelengths scatter more.'));

    expectMessageColumn(wrapperOf(/Response stopped\./i));
  });

  it('aligns the safety stop notice to the message column', () => {
    renderTranscript(turn({ finishReason: 'refusal' }, ''));

    expectMessageColumn(wrapperOf(SAFETY_STOPPED_NOTE));
  });

  it('starts the pending reply in the message column as an inline status, not a full-bleed bar', () => {
    render(
      <ChatMessageList
        messages={turn({}, '').slice(0, 1)}
        isLoading
        conversationId="conversation-1"
      />,
    );

    const indicator = screen.getByTestId('typing-indicator');
    expectMessageColumn(wrapperOf('Preparing'));
    expect(indicator).toBe(wrapperOf('Preparing'));
    for (const node of [indicator, ...indicator.querySelectorAll('*')]) {
      expect(node.getAttribute('class') ?? '').not.toMatch(/(^|\s)bg-/);
    }
    const spinner = indicator.querySelector('.agi-mark-motion');
    expect(spinner).not.toBeNull();
    const mark = spinner!.querySelector('img.agi-mark-spin');
    expect(mark).not.toBeNull();
    expect(mark!.getAttribute('aria-hidden')).toBe('true');
  });

  it('raises the failed-run links to a 44px target on a coarse pointer', () => {
    renderTranscript(
      turn(
        { streamError: { message: 'the upstream closed the connection' } },
        'Half an answer before the stream dropped.',
      ),
    );

    const retry = screen.getByRole('button', { name: 'Retry this response' });
    expect(retry.classList.contains('pointer-coarse:min-h-11')).toBe(true);
    expect(retry.classList.contains('pointer-coarse:min-w-11')).toBe(true);
    expect(retry.classList.contains('min-h-6')).toBe(true);
  });
});

describe('a turn a provider ended because it refused a picture', () => {
  it('names the picture and offers no Retry that would be refused the same way', () => {
    renderTranscript(
      turn({ finishReason: 'error', streamError: { code: 'provider_refused_image' } }, ''),
    );

    expect(
      screen.getAllByText(/the model could not read an image in this chat\./, {
        ignore: '[role="status"], .sr-only',
      }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Retry this response' })).toBeNull();
  });
});

describe('a turn that failed on a thrown error', () => {
  const reason = 'Managed usage billing is temporarily unavailable.';
  const failedRun = {
    status: 'failed',
    taskId: 'turn-1',
    turnId: 'turn-1',
    startedAtMs: 1_000,
    updatedAtMs: 3_000,
    completedAtMs: 3_000,
    entries: [
      {
        kind: 'progress',
        id: 'progress:local-starting',
        progressId: 'local-starting',
        summary: 'Response failed',
        status: 'failed',
        startedAtMs: 1_000,
        completedAtMs: 3_000,
      },
      { kind: 'error', id: 'error:local:3000', message: reason, emittedAtMs: 3_000 },
    ],
  };

  it('states the reason once, beside Retry, after a reload as well', () => {
    renderTranscript(
      turn(
        { errorCode: 'billing_unavailable', agentActivity: failedRun },
        `Error: ${reason}\n\nTry again, or start a new chat if this response is stuck.`,
      ),
    );

    expect(screen.getAllByText(reason, { ignore: '[role="status"], .sr-only' })).toHaveLength(1);
    expect(
      screen.queryByText(/Response failed/, { ignore: '[role="status"], .sr-only' }),
    ).toBeNull();
    expect(screen.queryByText(/start a new chat if this response is stuck/)).toBeNull();
    expect(screen.queryByText(/finished without returning a response/)).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Retry this response' })).toHaveLength(1);
  });
});

describe('a failed turn the conversation moved past', () => {
  const reason = 'The request could not reach the server.';
  const storedFailure = `Error: ${reason}\n\nTry again, or start a new chat if this response is stuck.`;

  it('still states its reason after a reload, with no error code saved', () => {
    renderTranscript([
      ...turn({}, storedFailure),
      {
        id: 'user-2',
        role: 'user',
        content: 'Try a different question.',
        createdAt: new Date(Date.now() - 30_000).toISOString(),
      },
      {
        id: 'assistant-2',
        role: 'assistant',
        content: 'Here is the answer to the new question.',
        createdAt: new Date(Date.now() - 20_000).toISOString(),
        metadata: {},
      },
    ] as unknown as ChatMessage[]);

    expect(
      screen.getAllByText(new RegExp(reason), { ignore: '[role="status"], .sr-only' }),
    ).toHaveLength(1);
    expect(screen.queryByText(/start a new chat if this response is stuck/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retry this response' })).toBeNull();
  });
});

type ReadonlyIdentityModule = typeof import('@/lib/identity/useSessionSnapshot');
vi.mock('@/lib/identity/useSessionSnapshot', async (original) => {
  const lifetime = { isCurrent: () => true };
  const capture = () => lifetime;
  return {
    ...(await original<ReadonlyIdentityModule>()),
    useReadonlyIdentityLifetime: () => capture,
    useSessionSnapshot: () => () => null,
  };
});
