import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import { FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS } from '@agiworkforce/unified-chat/follow-ups';
import type { AgentActivityState } from '@agiworkforce/client-runtime';
import type { DesktopRuntimeEvent } from '@agiworkforce/local-runtime-contract';
import { waitForDeviceSteps } from '@/features/desktop-host';
import { hostBridgeStub } from '@/test/host-bridge-stub';

type SessionModule = typeof import('@/lib/identity/useSessionSnapshot');

vi.mock('@/lib/identity/useSessionSnapshot', async (original) => ({
  ...(await original<SessionModule>()),
  useReadonlyIdentityLifetime: () => () => ({ isCurrent: () => true }),
  useSessionSnapshot: () => () => null,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: vi.fn(async (base?: Record<string, string>) => base ?? {}),
}));

import { ChatMessageList } from '../ChatMessageList';
import { MessageBubble } from '../MessageBubble';

type Metadata = ComponentProps<typeof MessageBubble>['message']['metadata'];

const NO_RESPONSE = /finished without returning a response/;
const MINUTE_MS = 60_000;
const TTL_MS = 15 * MINUTE_MS;

function activity(
  status: AgentActivityState['status'],
  step: string,
  expiresAtMs = Date.now() + TTL_MS,
): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: 'session-1',
    turnId: 'turn-1',
    lastSequence: 3,
    startedAtMs: 0,
    updatedAtMs: 0,
    status,
    entries: [
      {
        kind: 'tool',
        id: 'tool:call_1',
        toolCallId: 'call_1',
        name: 'device_read_file',
        category: 'other',
        summary: 'Read notes.txt in folder',
        status: step,
        startedAtMs: 0,
        deviceStep: { deviceId: 'mac', deviceName: 'Mac Studio', expiresAtMs },
      },
    ],
  } as AgentActivityState;
}

function reply(metadata: Metadata, content = '', isStreaming = false) {
  return {
    id: 'reply-1',
    role: 'assistant' as const,
    content,
    timestamp: new Date('2026-12-26T10:00:00.000Z'),
    sessionId: 'chat-1',
    isStreaming,
    metadata,
  };
}

const button = (name: string) => screen.queryByRole('button', { name });

function expectNothingToJudge(): void {
  expect(screen.queryByText(NO_RESPONSE)).not.toBeInTheDocument();
  expect(button('Good response')).not.toBeInTheDocument();
  expect(button('Bad response')).not.toBeInTheDocument();
  expect(button('Regenerate response')).not.toBeInTheDocument();
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })),
  );
});

afterEach(() => {
  vi.useRealTimers();
  delete window.agiHost;
  vi.unstubAllGlobals();
});

describe('a reply whose step is with a device', () => {
  it.each([
    ['while it is followed', true],
    ['as it was saved', false],
  ])('says where it waits and offers no verdict %s', (_name, isStreaming) => {
    render(
      <MessageBubble
        message={reply(
          { agentActivity: activity('paused', 'awaiting-device') },
          "I'll read notes.txt in your folder.",
          isStreaming,
        )}
        onRegenerate={vi.fn()}
      />,
    );
    expect(
      screen.getByText('Waiting for Mac Studio: Read notes.txt in folder', {
        selector: '[data-activity-label]',
      }),
    ).toBeInTheDocument();
    expectNothingToJudge();
  });

  it('says that the question is open here, and that the step runs once it is answered', async () => {
    let emit: (event: DesktopRuntimeEvent) => void = () => undefined;
    window.agiHost = hostBridgeStub({
      deviceSteps: { rejoin: true },
      onRuntimeEvent: (listener) => {
        emit = listener;
        return () => undefined;
      },
      invokeRuntime: ((command: string) =>
        command === 'device_host_declaration'
          ? Promise.resolve({ ok: true, value: { deviceId: 'mac', capabilities: [], roots: [] } })
          : new Promise(() => undefined)) as never,
    });
    render(
      <MessageBubble
        message={reply({ agentActivity: activity('paused', 'awaiting-device') }, '', true)}
      />,
    );
    const page = new AbortController();
    await act(async () => {
      void waitForDeviceSteps({
        runId: 'run-1',
        conversationId: 'chat-1',
        steps: [
          {
            toolCallId: 'call_1',
            name: 'device_read_file',
            deviceId: 'mac',
            deviceName: 'Mac Studio',
            summary: 'Read notes.txt in folder',
            input: {},
          },
        ],
        lastSequence: 3,
        runs: {
          getRun: async () =>
            ({ run: { state: 'awaiting_input', pendingDeviceStep: {} }, events: [] }) as never,
        },
        post: () => new Promise(() => undefined),
        refusal: async () => new Error('refused'),
        signal: page.signal,
        wasStopped: () => true,
      }).catch(() => undefined);
    });
    act(() => emit({ kind: 'device-prompt-changed', open: true, stepIds: ['run-1:call_1'] }));
    expect(
      screen.getByText('Waiting for your answer on this computer: Read notes.txt in folder', {
        selector: '[data-activity-label]',
      }),
    ).toBeInTheDocument();
    act(() => emit({ kind: 'device-prompt-changed', open: false, stepIds: [] }));
    expect(
      screen.getByText('Working on this computer: Read notes.txt in folder', {
        selector: '[data-activity-label]',
      }),
    ).toBeInTheDocument();
    act(() => page.abort());
  });

  it('still says that a turn gave no response when it is over and gave none', () => {
    render(
      <MessageBubble
        message={reply({ agentActivity: activity('completed', 'completed') })}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText(NO_RESPONSE)).toBeInTheDocument();
    expect(button('Regenerate response')).toBeInTheDocument();
  });
});

describe('a reply whose step no device will carry out any more', () => {
  const TOO_LONG = 'This step waited too long for Mac Studio. Ask again on that device.';
  const LEFT =
    'A newer message came before Mac Studio finished this step. Ask again on that device.';
  const text = "I'll read notes.txt in your folder.";

  const thread = (metadata: Metadata, { followed = true, content = text } = {}) =>
    [
      { id: 'user-1', role: 'user', content: 'Read the file' },
      { id: 'reply-1', role: 'assistant', content, metadata },
      ...(followed
        ? [
            { id: 'user-2', role: 'user', content: 'Also say the word Hibiscus' },
            { id: 'reply-2', role: 'assistant', content: 'Hibiscus' },
          ]
        : []),
    ].map((row) => ({ createdAt: new Date().toISOString(), ...row })) as unknown as ChatMessage[];
  const show = (messages: ChatMessage[]) =>
    render(<ChatMessageList messages={messages} onRegenerate={vi.fn()} onSendMessage={vi.fn()} />);
  const waitingFor = () => screen.queryAllByText(/^Waiting for Mac Studio/);

  it.each([
    ['when its time passed days ago', -6 * 24 * 60 * MINUTE_MS, TOO_LONG],
    ['when the person went on before its time was over', TTL_MS, LEFT],
  ])('says so under a newer turn %s, and can be judged again', (_name, left, sentence) => {
    show(
      thread({
        agentActivity: activity('paused', 'awaiting-device', Date.now() + (left as number)),
      }),
    );
    expect(waitingFor()).toEqual([]);
    expect(screen.getAllByText(sentence as string).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Good response' })).toHaveLength(2);
  });

  it('is not told as one the model left empty', () => {
    show(
      thread(
        { agentActivity: activity('paused', 'awaiting-device', Date.now() - 1) },
        { content: '' },
      ),
    );
    expect(screen.queryByText(NO_RESPONSE)).not.toBeInTheDocument();
  });

  it('stops waiting on the page when the time is over and nothing follows the run', () => {
    vi.useFakeTimers();
    show(thread({ agentActivity: activity('paused', 'awaiting-device') }, { followed: false }));
    expect(waitingFor()).not.toEqual([]);
    act(() => void vi.advanceTimersByTime(TTL_MS + 1_000));
    expect(waitingFor()).toEqual([]);
    expect(screen.getAllByText(TOO_LONG).length).toBeGreaterThan(0);
  });

  it('goes on waiting for as long as the run is followed, whatever this clock says', () => {
    render(
      <MessageBubble
        message={reply(
          { agentActivity: activity('paused', 'awaiting-device', Date.now() - 1) },
          text,
          true,
        )}
        isSuperseded
      />,
    );
    expect(waitingFor()).not.toEqual([]);
    expectNothingToJudge();
  });
});

describe('a reply that waits for the person in the chat', () => {
  it.each([
    [
      'an approval',
      {
        id: 'tool-1',
        name: 'mcp__github__merge',
        status: 'awaiting_approval',
        requiresApproval: true,
        toolCallId: 'call_1',
      },
    ],
    [
      'an answer to a question',
      {
        id: 'tool-1',
        name: 'mcp__github__merge',
        status: 'awaiting_input',
        toolCallId: 'call_1',
        inputRequests: {},
      },
    ],
  ] as const)('for %s offers no verdict and no next question yet', (_name, tool) => {
    vi.useFakeTimers();
    const beIdle = () =>
      act(() => void vi.advanceTimersByTime(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS));
    const metadata = { tools: [tool] } as unknown as Metadata;
    const content = 'I will merge the pull request for you as soon as you say so.';
    const { unmount } = render(
      <MessageBubble message={reply(metadata, content)} onRegenerate={vi.fn()} />,
    );
    expectNothingToJudge();
    unmount();

    const rows = (last: Metadata) =>
      [
        { id: 'user-1', role: 'user', content: 'Merge it', createdAt: new Date().toISOString() },
        {
          id: 'reply-1',
          role: 'assistant',
          content,
          createdAt: new Date().toISOString(),
          metadata: { followUpSuggestions: ['Show the diff'], ...last },
        },
      ] as unknown as ChatMessage[];
    const list = render(
      <ChatMessageList messages={rows(metadata)} onRegenerate={vi.fn()} onSendMessage={vi.fn()} />,
    );
    beIdle();
    expect(button('Show the diff')).not.toBeInTheDocument();
    list.rerender(
      <ChatMessageList messages={rows({})} onRegenerate={vi.fn()} onSendMessage={vi.fn()} />,
    );
    beIdle();
    expect(button('Show the diff')).toBeInTheDocument();
  });
});
