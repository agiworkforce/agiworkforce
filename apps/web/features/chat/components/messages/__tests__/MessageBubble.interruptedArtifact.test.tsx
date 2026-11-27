import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
type ScanModule0 = typeof import('@agiworkforce/unified-chat');

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), message: vi.fn() }));
vi.mock('sonner', () => ({ toast: toastMock }));

vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
  };
});

import { MessageBubble } from '../MessageBubble';
import { computeDerivedArtifactId } from '@agiworkforce/artifacts';
import { _sharedArtifactStore, useArtifactsStore } from '../../../stores/artifacts-store';

const MESSAGE_ID = 'msg-interrupted';
const CONVERSATION_ID = 'conv-1';
const NOTICE = 'interrupted-artifact-notice';

function assistantMessage() {
  return {
    id: MESSAGE_ID,
    role: 'assistant' as const,
    content: 'Here is the page.',
    timestamp: new Date('2026-09-07T00:00:00.000Z'),
    sessionId: CONVERSATION_ID,
  };
}

function storeArtifact(interrupted: boolean) {
  useArtifactsStore.getState().upsertArtifact({
    id: 'artifact-1',
    type: 'html',
    language: 'html',
    title: 'Stopped artifact',
    content: '<!DOCTYPE html>\n<html>\n  <body>',
    messageId: MESSAGE_ID,
    conversationId: CONVERSATION_ID,
    ...(interrupted ? { interrupted: true } : {}),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  useArtifactsStore.getState().reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })),
  );
});

describe('WEB-USE-STREAMING-ARTIFACT-INTERRUPTING-01 · transcript card', () => {
  it('says the artifact on the card is a fragment and offers the way to a whole one', async () => {
    const onRegenerate = vi.fn();
    storeArtifact(true);

    render(<MessageBubble message={assistantMessage()} onRegenerate={onRegenerate} />);

    expect(screen.getByTestId(NOTICE)).toHaveTextContent('saved from a partial response');
    expect(screen.getByTestId(NOTICE)).toHaveTextContent('may not include later output');

    await userEvent.click(screen.getByRole('button', { name: 'Regenerate' }));

    expect(onRegenerate).toHaveBeenCalledWith(MESSAGE_ID);
  });

  it('offers no regenerate control to a host that cannot run one', () => {
    storeArtifact(true);

    render(<MessageBubble message={assistantMessage()} />);

    expect(screen.getByTestId(NOTICE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Regenerate' })).toBeNull();
  });

  it('stays silent for an artifact that finished', () => {
    storeArtifact(false);

    render(<MessageBubble message={assistantMessage()} onRegenerate={vi.fn()} />);

    expect(screen.queryByTestId(NOTICE)).toBeNull();
  });
});

type BubbleMessage = Parameters<typeof MessageBubble>[0]['message'];
type Metadata = NonNullable<BubbleMessage['metadata']>;
const pendingTool: NonNullable<Metadata['tools']>[number] = {
  id: 'tool-1',
  name: 'file_read',
  status: 'awaiting_approval',
  requiresApproval: true,
  toolCallId: 'call-1',
};
const projection: NonNullable<Metadata['cloudApproval']> = {
  schemaVersion: 1,
  runId: '5c8e9b8e-cbad-4e76-87cf-e17e7d828c40',
  calls: [{ toolCallId: 'call-1', name: 'file_read' }],
};

describe('partial artifact approval presentation', () => {
  it.each<Metadata>([
    { cloudApproval: projection },
    { tools: [pendingTool] },
    {
      cloudApproval: {
        ...projection,
        calls: [
          { toolCallId: 'decided', name: 'file_read', approvalDecision: 'approved' },
          ...projection.calls,
        ],
      },
    },
  ])('withholds recovery for pending metadata %j', (metadata) => {
    storeArtifact(true);
    const snapshot = useArtifactsStore.getState().getMessageArtifacts(MESSAGE_ID);
    const onRegenerate = vi.fn();
    render(
      <MessageBubble message={{ ...assistantMessage(), metadata }} onRegenerate={onRegenerate} />,
    );
    const notice = screen.getByTestId(NOTICE);
    expect(notice).toHaveTextContent(
      'This saved artifact is partial. The response awaits approval',
    );
    expect(notice).toHaveTextContent('may not include later output');
    expect(notice).not.toHaveTextContent(/stopped|regenerate/i);
    expect(within(notice).queryByRole('button')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Regenerate response' })).toBeNull();
    expect(onRegenerate).not.toHaveBeenCalled();
    expect(useArtifactsStore.getState().getMessageArtifacts(MESSAGE_ID)).toEqual(snapshot);
  });

  it.each(['approved', 'rejected'] as const)(
    'restores recovery after a metadata-only %s projection despite stale tools',
    async (approvalDecision) => {
      storeArtifact(true);
      const onRegenerate = vi.fn();
      const message = assistantMessage();
      const pending = { ...message, metadata: { cloudApproval: projection, tools: [pendingTool] } };
      const { rerender } = render(<MessageBubble message={pending} onRegenerate={onRegenerate} />);
      expect(screen.getByTestId(NOTICE)).toHaveTextContent('awaits approval');
      rerender(
        <MessageBubble
          message={{
            ...pending,
            metadata: {
              ...pending.metadata,
              cloudApproval: {
                ...projection,
                calls: projection.calls.map((call) => ({ ...call, approvalDecision })),
              },
            },
          }}
          onRegenerate={onRegenerate}
        />,
      );
      expect(screen.getByTestId(NOTICE)).toHaveTextContent('saved from a partial response');
      await userEvent.click(
        within(screen.getByTestId(NOTICE)).getByRole('button', { name: 'Regenerate' }),
      );
      expect(onRegenerate).toHaveBeenCalledWith(MESSAGE_ID);
      expect(pending.metadata.cloudApproval.calls[0]).not.toHaveProperty('approvalDecision');
    },
  );

  it.each<Metadata>([
    { finishReason: 'stopped' },
    { tools: [{ ...pendingTool, status: 'failed' }] },
    { tools: [{ ...pendingTool, approved: false }] },
  ])('keeps ordinary recovery without pending approval %j', (metadata) => {
    storeArtifact(true);
    render(<MessageBubble message={{ ...assistantMessage(), metadata }} onRegenerate={vi.fn()} />);
    expect(
      within(screen.getByTestId(NOTICE)).getByRole('button', { name: 'Regenerate' }),
    ).toBeInTheDocument();
  });

  it('does not invent partial evidence for a finished artifact awaiting approval', () => {
    storeArtifact(false);
    render(
      <MessageBubble
        message={{ ...assistantMessage(), metadata: { cloudApproval: projection } }}
      />,
    );
    expect(screen.queryByTestId(NOTICE)).toBeNull();
  });

  it('does not reconstruct interrupted evidence on a cold open-fence message', () => {
    render(
      <MessageBubble
        message={{
          ...assistantMessage(),
          content: '```html\n<div>partial',
          metadata: { cloudApproval: projection },
        }}
      />,
    );
    expect(screen.queryByTestId(NOTICE)).toBeNull();
    expect(useArtifactsStore.getState().getMessageArtifacts(MESSAGE_ID)).toHaveLength(0);
  });
});

describe('partial artifact lifecycle boundaries (characterization)', () => {
  it('does not infer a partial marker from the shared snapshot used after rehydration', () => {
    storeArtifact(true);
    const shared = _sharedArtifactStore.getState().artifacts[0]!;
    expect(shared).not.toHaveProperty('interrupted');
    useArtifactsStore.getState().reset();
    if (shared.type !== 'html') throw new Error('Expected the HTML fixture');
    _sharedArtifactStore.setState({
      artifacts: [shared],
      versionsById: { [shared.id]: [shared] },
    });
    render(
      <MessageBubble
        message={{ ...assistantMessage(), metadata: { cloudApproval: projection } }}
      />,
    );
    expect(screen.queryByTestId(NOTICE)).toBeNull();
    expect(useArtifactsStore.getState().getMessageArtifacts(MESSAGE_ID)[0]?.content).toBe(
      shared.content,
    );
    expect(
      useArtifactsStore.getState().getMessageArtifacts(MESSAGE_ID)[0]?.createdAt.toISOString(),
    ).toBe(shared.createdAt);
  });

  it('characterizes an existing partial winning over parsed completion after the fence closes', () => {
    const id = computeDerivedArtifactId(CONVERSATION_ID, MESSAGE_ID, 0);
    useArtifactsStore.getState().upsertArtifact({
      id,
      messageId: MESSAGE_ID,
      conversationId: CONVERSATION_ID,
      type: 'html',
      language: 'html',
      title: 'My draft',
      content: '<!DOCTYPE html>\n<html>\n<body>',
      interrupted: true,
    });
    const message = {
      ...assistantMessage(),
      content:
        '```html\n<!DOCTYPE html>\n<html>\n<head><title>Finished page</title></head>\n<body><main><h1>Complete</h1><p>The complete document.</p></main></body>\n</html>\n```',
    };
    render(<MessageBubble message={message} onRegenerate={vi.fn()} />);
    expect(screen.getByTestId(NOTICE)).toHaveTextContent('saved from a partial response');
    const artifact = useArtifactsStore
      .getState()
      .getMessageArtifacts(MESSAGE_ID)
      .find((item) => item.id === id);
    expect(artifact?.content).toBe('<!DOCTYPE html>\n<html>\n<body>');
    expect(artifact?.interrupted).toBe(true);
    expect(artifact?.title).toBe('My draft');
  });
});

describe('stopped turn with an open artifact fence', () => {
  it('keeps the unfinished source out of the chat body after Stop or a reload', () => {
    render(
      <MessageBubble
        message={{
          ...assistantMessage(),
          content:
            'Here is the page.\n\n```html\n<!DOCTYPE html>\n<html>\n<head><title>Calc</title></head>\n<body><div class="keys">',
          metadata: { finishReason: 'stopped' },
        }}
      />,
    );
    expect(screen.getByText(/Here is the page\./)).toBeInTheDocument();
    expect(screen.queryByText(/<!DOCTYPE html>/)).toBeNull();
  });
});

describe('stopped or truncated turn opened after a reload', () => {
  const OPEN_PAGE =
    'Here is the page.\n\n```html\n<!-- @artifact -->\n<!DOCTYPE html>\n<html><body><div class="keys">';
  const PAGE_BODY = '<!-- @artifact -->\n<!DOCTYPE html>\n<html><body><div class="keys">';
  const RAW = '<div class="keys">';
  const CREATED_ROW = 'artifact-created-row';
  const artifactId = computeDerivedArtifactId(CONVERSATION_ID, MESSAGE_ID, 0);

  function stoppedMessage(metadata: Metadata = { finishReason: 'stopped' }): BubbleMessage {
    return { ...assistantMessage(), content: OPEN_PAGE, metadata };
  }

  function messageArtifacts() {
    return useArtifactsStore.getState().getMessageArtifacts(MESSAGE_ID);
  }

  function seedAsReloaded(content = PAGE_BODY) {
    useArtifactsStore.getState().upsertArtifact({
      id: artifactId,
      type: 'html',
      language: 'html',
      title: 'Desk Calculator',
      content,
      messageId: MESSAGE_ID,
      conversationId: CONVERSATION_ID,
      interrupted: true,
    });
    const shared = _sharedArtifactStore.getState().artifacts[0]!;
    useArtifactsStore.getState().reset();
    _sharedArtifactStore.setState({ artifacts: [shared], versionsById: { [shared.id]: [shared] } });
  }

  function seedAsCloudCopy(overrides: { deleted_at?: string | null } = {}) {
    useArtifactsStore.getState().applyCloudArtifactDeltas([
      {
        id: artifactId,
        conversation_id: CONVERSATION_ID,
        message_id: MESSAGE_ID,
        title: 'Desk Calculator',
        artifact_type: 'html',
        language: 'html',
        content: PAGE_BODY,
        current_version: 1,
        pinned: false,
        tags: [],
        created_at: '2026-07-17T00:00:00.000Z',
        updated_at: '2026-07-17T00:01:00.000Z',
        deleted_at: overrides.deleted_at ?? null,
        server_version: '5',
      },
    ]);
  }

  it('shows one partial card and the notice for a stopped turn with nothing stored', () => {
    render(<MessageBubble message={stoppedMessage()} onRegenerate={vi.fn()} />);
    expect(screen.queryByText(RAW)).toBeNull();
    expect(screen.getByTestId(NOTICE)).toHaveTextContent('saved from a partial response');
    expect(screen.queryByTestId(CREATED_ROW)).toBeNull();
    expect(messageArtifacts()).toEqual([
      expect.objectContaining({ id: artifactId, interrupted: true }),
    ]);
    expect(toastMock.message).not.toHaveBeenCalled();
  });

  it('marks the stored copy partial when it comes back from browser storage', () => {
    seedAsReloaded();
    render(<MessageBubble message={stoppedMessage()} onRegenerate={vi.fn()} />);
    expect(screen.getByTestId(NOTICE)).toBeInTheDocument();
    expect(screen.queryByTestId(CREATED_ROW)).toBeNull();
    expect(screen.queryByText(RAW)).toBeNull();
    expect(messageArtifacts()).toHaveLength(1);
    expect(messageArtifacts()[0]?.interrupted).toBe(true);
    expect(messageArtifacts()[0]?.title).toBe('Desk Calculator');
  });

  it('marks the stored copy partial when it only exists in the cloud', () => {
    seedAsCloudCopy();
    render(<MessageBubble message={stoppedMessage()} onRegenerate={vi.fn()} />);
    expect(screen.getByTestId(NOTICE)).toBeInTheDocument();
    expect(screen.queryByTestId(CREATED_ROW)).toBeNull();
    expect(messageArtifacts()).toHaveLength(1);
    expect(messageArtifacts()[0]?.interrupted).toBe(true);
    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toEqual([]);
  });

  it('treats a retry cut by a reload, saved as truncated, the same way', () => {
    seedAsReloaded();
    render(
      <MessageBubble
        message={stoppedMessage({ truncated: true } as Metadata)}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByTestId(NOTICE)).toBeInTheDocument();
    expect(screen.queryByTestId(CREATED_ROW)).toBeNull();
    expect(screen.queryByText(RAW)).toBeNull();
  });

  it('is already right in the very first render, before any effect runs', () => {
    seedAsReloaded();
    const html = renderToString(
      <MessageBubble message={stoppedMessage()} onRegenerate={vi.fn()} />,
    );
    expect(html).toContain(NOTICE);
    expect(html).not.toContain(CREATED_ROW);
    expect(html).not.toContain('keys');
  });

  it('keeps the open source out of the answer even when the turn carries no stopped mark', () => {
    render(<MessageBubble message={stoppedMessage({})} />);
    expect(screen.getByText(/Here is the page\./)).toBeInTheDocument();
    expect(screen.queryByText(RAW)).toBeNull();
    expect(screen.queryByTestId(NOTICE)).toBeNull();
    expect(messageArtifacts()).toHaveLength(0);
  });

  it('keeps the open source out of the answer when the saved copy was deleted', () => {
    seedAsCloudCopy({ deleted_at: '2026-07-18T00:00:00.000Z' });
    render(<MessageBubble message={stoppedMessage()} />);
    expect(screen.queryByText(RAW)).toBeNull();
    expect(screen.queryByTestId(NOTICE)).toBeNull();
    expect(messageArtifacts()).toHaveLength(0);
  });

  it('retains nothing for a truncated turn that awaits approval', () => {
    render(
      <MessageBubble
        message={stoppedMessage({ truncated: true, cloudApproval: projection } as Metadata)}
      />,
    );
    expect(messageArtifacts()).toHaveLength(0);
    expect(screen.queryByTestId(NOTICE)).toBeNull();
  });

  it('never marks an artifact the person edited after the stop', () => {
    seedAsReloaded('<!DOCTYPE html><html><body>Finished by hand</body></html>');
    useArtifactsStore.getState().upsertArtifact({
      id: artifactId,
      type: 'html',
      language: 'html',
      title: 'Desk Calculator',
      content: '<!DOCTYPE html><html><body>Finished by hand</body></html>',
      messageId: MESSAGE_ID,
      conversationId: CONVERSATION_ID,
    });
    render(<MessageBubble message={stoppedMessage()} onRegenerate={vi.fn()} />);
    expect(screen.queryByTestId(NOTICE)).toBeNull();
    expect(messageArtifacts()[0]?.interrupted).toBeFalsy();
  });

  it('never marks a finished artifact when the fence closed', () => {
    const closed = `${OPEN_PAGE}</div></body></html>\n\`\`\``;
    render(
      <MessageBubble
        message={{ ...stoppedMessage(), content: closed, metadata: { finishReason: 'stopped' } }}
      />,
    );
    expect(screen.queryByTestId(NOTICE)).toBeNull();
    expect(messageArtifacts().every((artifact) => !artifact.interrupted)).toBe(true);
  });

  it('flags only the cut-off second artifact and keeps the finished first one as created', () => {
    const first = '<!-- @artifact -->\n<!DOCTYPE html><html><body>One</body></html>';
    const content = `\`\`\`html\n${first}\n\`\`\`\n\n\`\`\`html\n<!-- @artifact -->\n<!DOCTYPE html><html><body>Two`;
    render(
      <MessageBubble
        message={{ ...assistantMessage(), content, metadata: { finishReason: 'stopped' } }}
      />,
    );
    const secondId = computeDerivedArtifactId(CONVERSATION_ID, MESSAGE_ID, 1);
    const flagged = messageArtifacts().filter((artifact) => artifact.interrupted);
    expect(flagged.map((artifact) => artifact.id)).toEqual([secondId]);
    expect(screen.getByTestId(CREATED_ROW)).toBeInTheDocument();
  });

  it('turns the partial into the finished artifact when a reloaded stopped turn is continued', () => {
    seedAsReloaded();
    const { rerender } = render(
      <MessageBubble message={stoppedMessage()} onRegenerate={vi.fn()} />,
    );
    expect(screen.getByTestId(NOTICE)).toBeInTheDocument();
    const more = `${OPEN_PAGE}</div><p>more</p>`;
    rerender(
      <MessageBubble
        message={{ ...stoppedMessage({}), content: more, isStreaming: true }}
        onRegenerate={vi.fn()}
      />,
    );
    const finished = `${more}</body></html>\n\`\`\``;
    rerender(
      <MessageBubble
        message={{ ...stoppedMessage({ truncated: false } as Metadata), content: finished }}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.queryByTestId(NOTICE)).toBeNull();
    expect(screen.getByTestId(CREATED_ROW)).toBeInTheDocument();
    expect(messageArtifacts()).toHaveLength(1);
    expect(messageArtifacts()[0]?.interrupted).toBeFalsy();
    expect(messageArtifacts()[0]?.content).toContain('<p>more</p>');
    expect(messageArtifacts()[0]?.title).toBe('Desk Calculator');
  });

  it('keeps an edited artifact as the person left it when the turn is continued', () => {
    seedAsReloaded();
    useArtifactsStore.getState().upsertArtifact({
      id: artifactId,
      type: 'html',
      language: 'html',
      title: 'Desk Calculator',
      content: `${PAGE_BODY}</div><p>my edit</p>`,
      messageId: MESSAGE_ID,
      conversationId: CONVERSATION_ID,
    });
    const finished = `${OPEN_PAGE}</div><p>more</p></body></html>\n\`\`\``;
    render(
      <MessageBubble
        message={{ ...stoppedMessage({ truncated: false } as Metadata), content: finished }}
      />,
    );
    expect(messageArtifacts()[0]?.content).toContain('my edit');
    expect(screen.queryByTestId(NOTICE)).toBeNull();
  });

  it.each([
    ['the saved copy is a little longer than the message text', 'PLUS'],
    ['the saved copy is a little shorter than the message text', 'MINUS'],
  ])('still shows the partial card when %s after a reload', (_name, direction) => {
    const body = direction === 'PLUS' ? `${PAGE_BODY}<span>x` : PAGE_BODY.slice(0, -6);
    seedAsReloaded(body);
    render(<MessageBubble message={stoppedMessage()} onRegenerate={vi.fn()} />);
    expect(screen.getByTestId(NOTICE)).toBeInTheDocument();
    expect(screen.queryByTestId(CREATED_ROW)).toBeNull();
    expect(messageArtifacts()[0]?.interrupted).toBe(true);
    expect(messageArtifacts()[0]?.content).toBe(body);
    expect(useArtifactsStore.getState().getArtifactVersions(artifactId)).toHaveLength(1);
  });

  it('survives the real path: stream, stop, rehydrate with the side map emptied, open cold', () => {
    const live = render(<MessageBubble message={{ ...stoppedMessage({}), isStreaming: true }} />);
    live.rerender(<MessageBubble message={stoppedMessage()} onRegenerate={vi.fn()} />);
    expect(messageArtifacts()[0]?.interrupted).toBe(true);
    live.unmount();
    const shared = _sharedArtifactStore.getState().artifacts[0]!;
    useArtifactsStore.getState().reset();
    _sharedArtifactStore.setState({ artifacts: [shared], versionsById: { [shared.id]: [shared] } });
    expect(messageArtifacts()[0]?.interrupted).toBeUndefined();
    render(<MessageBubble message={stoppedMessage()} onRegenerate={vi.fn()} />);
    expect(screen.getByTestId(NOTICE)).toBeInTheDocument();
    expect(screen.queryByTestId(CREATED_ROW)).toBeNull();
    expect(useArtifactsStore.getState().getArtifactVersions(artifactId)).toHaveLength(1);
  });

  it('does not treat an artifact edited by appending to the partial as partial', () => {
    seedAsReloaded();
    useArtifactsStore.getState().upsertArtifact({
      id: artifactId,
      type: 'html',
      language: 'html',
      title: 'Desk Calculator',
      content: `${PAGE_BODY}</div></body></html>`,
      messageId: MESSAGE_ID,
      conversationId: CONVERSATION_ID,
    });
    render(<MessageBubble message={stoppedMessage()} onRegenerate={vi.fn()} />);
    expect(screen.queryByTestId(NOTICE)).toBeNull();
    expect(screen.getByTestId(CREATED_ROW)).toBeInTheDocument();
  });

  it('leaves a message that is still streaming to the live path', () => {
    render(<MessageBubble message={{ ...stoppedMessage(), isStreaming: true }} />);
    expect(messageArtifacts()).toHaveLength(0);
    expect(screen.queryByTestId(NOTICE)).toBeNull();
    expect(screen.queryByTestId(CREATED_ROW)).toBeNull();
  });
});

describe('activity of a stopped turn', () => {
  const stoppedActivity = (entries: unknown[]) =>
    ({
      schemaVersion: 1,
      sessionId: CONVERSATION_ID,
      turnId: MESSAGE_ID,
      lastSequence: 4,
      status: 'cancelled',
      startedAtMs: 1_000,
      updatedAtMs: 4_000,
      completedAtMs: 4_000,
      entries,
    }) as unknown as NonNullable<Metadata['agentActivity']>;

  const placeholder = {
    kind: 'progress',
    id: 'progress:local-starting',
    progressId: 'local-starting',
    summary: 'Response cancelled',
    status: 'cancelled',
    startedAtMs: 1_000,
    completedAtMs: 4_000,
  };
  const writing = {
    kind: 'progress',
    id: 'progress:generation:3',
    progressId: 'generation',
    summary: 'Writing response',
    status: 'cancelled',
    startedAtMs: 2_000,
    completedAtMs: 4_000,
  };

  it('shows no Writing response row once the turn was stopped', () => {
    render(
      <MessageBubble
        message={{
          ...assistantMessage(),
          metadata: {
            finishReason: 'stopped',
            agentActivity: stoppedActivity([placeholder, writing]),
          },
        }}
      />,
    );
    expect(screen.queryByText('Writing response')).toBeNull();
    expect(screen.queryByLabelText('Agent activity')).toBeNull();
  });

  it('keeps the real steps of a stopped run and drops only the writing row', () => {
    const search = {
      kind: 'tool',
      id: 'tool:call-1',
      toolCallId: 'call-1',
      name: 'web_search',
      category: 'web-search',
      summary: 'Searched the web',
      status: 'completed',
      startedAtMs: 1_500,
      completedAtMs: 1_900,
    };
    render(
      <MessageBubble
        message={{
          ...assistantMessage(),
          metadata: {
            finishReason: 'stopped',
            agentActivity: stoppedActivity([placeholder, search, writing]),
          },
        }}
      />,
    );
    expect(screen.getByLabelText('Agent activity')).toBeInTheDocument();
    expect(screen.queryByText('Writing response')).toBeNull();
  });

  it('drops the writing row of a saved turn whose activity was never closed', () => {
    render(
      <MessageBubble
        message={{
          ...assistantMessage(),
          metadata: {
            truncated: true,
            agentActivity: {
              ...stoppedActivity([
                placeholder,
                { ...writing, status: 'running', completedAtMs: undefined },
              ]),
              status: 'running',
            },
          } as Metadata,
        }}
      />,
    );
    expect(screen.queryByText('Writing response')).toBeNull();
  });

  it('shows the streaming answer as the live progress, not a writing row, while the turn runs', () => {
    const running = {
      ...stoppedActivity([{ ...writing, status: 'running', completedAtMs: undefined }]),
      status: 'running',
    } as NonNullable<Metadata['agentActivity']>;
    const { container } = render(
      <MessageBubble
        message={{ ...assistantMessage(), isStreaming: true, metadata: { agentActivity: running } }}
      />,
    );
    expect(screen.queryByText('Writing response')).toBeNull();
    const streaming = container.querySelector('[data-streaming="true"]');
    expect(streaming?.textContent).toContain('Here is the page.');
  });
});
