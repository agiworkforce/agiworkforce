import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EXPLICIT_ARTIFACT_DERIVATION_POLICY } from '@agiworkforce/artifacts';
import { MessageBubble } from '../MessageBubble';
import { useArtifactsStore } from '../../../stores/artifacts-store';

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';

function assistantMessage(id: string, content: string) {
  return {
    id,
    role: 'assistant' as const,
    content,
    timestamp: new Date('2026-10-10T00:00:00.000Z'),
    sessionId: CONVERSATION_ID,
    metadata: { artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY },
  };
}

beforeEach(() => {
  useArtifactsStore.getState().reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })),
  );
});

describe('MessageBubble · code block Edit', () => {
  it.each([
    { language: 'html', source: '<main>Hello page</main>' },
    { language: 'python', source: 'print("hello")' },
  ])('asks the artifacts panel to open the $language block for editing', async (block) => {
    const id = `msg-edit-${block.language}`;
    render(
      <MessageBubble
        message={assistantMessage(
          id,
          `Here it is:\n\n\`\`\`${block.language}\n${block.source}\n\`\`\``,
        )}
      />,
    );

    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit this code beside the chat' }),
    );

    const state = useArtifactsStore.getState();
    const [artifact] = state.getConversationArtifacts(CONVERSATION_ID);
    expect(artifact?.content.trimEnd()).toBe(block.source);
    expect(state.selectedArtifactId).toBe(artifact?.id);
    expect(state.editRequestedArtifactId).toBe(artifact?.id);
    expect(state.panelOpen).toBe(true);
  });

  it('leaves the box in the answer and the account alone until something is changed', async () => {
    const id = '22222222-2222-4222-8222-222222222222';
    render(<MessageBubble message={assistantMessage(id, '```python\nprint("hello")\n```')} />);
    const edit = { name: 'Edit this code beside the chat' };

    await userEvent.click(await screen.findByRole('button', edit));
    expect(screen.getByRole('button', edit)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Open artifact/ })).toBeNull();
    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toEqual([]);

    const [artifact] = useArtifactsStore.getState().getConversationArtifacts(CONVERSATION_ID);
    act(() => void useArtifactsStore.getState().saveArtifactEdit(artifact!.id, 'print("bye")'));
    expect(screen.getByRole('button', { name: /^Open artifact/ })).toBeInTheDocument();
    expect(useArtifactsStore.getState().collectArtifactPushBatch()).toHaveLength(1);
  });
});
