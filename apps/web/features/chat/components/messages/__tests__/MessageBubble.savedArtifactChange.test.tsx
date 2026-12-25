import { beforeEach, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { computeDerivedArtifactId } from '@agiworkforce/artifacts';
import { MessageBubble } from '../MessageBubble';
import { useArtifactsStore } from '../../../stores/artifacts-store';

const CONVERSATION = '00000000-0000-4000-8000-00000000c001';
const MESSAGE = '00000000-0000-4000-8000-00000000d001';
const ID = computeDerivedArtifactId(CONVERSATION, MESSAGE, 0);
const MADE =
  '<!DOCTYPE html>\n<html><body><h1>Logo</h1><svg width="20" height="20"><circle r="9"/></svg></body></html>';
const SAVED = '<!DOCTYPE html>\n<html><body><h1>Logo</h1></body></html>';

beforeEach(() => {
  useArtifactsStore.getState().reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({})),
  );
});

function saveOnAnotherDevice(): void {
  useArtifactsStore.getState().applyCloudArtifactDeltas([
    {
      id: ID,
      conversation_id: CONVERSATION,
      message_id: MESSAGE,
      title: 'Logo',
      artifact_type: 'html',
      language: 'html',
      content: SAVED,
      current_version: 2,
      pinned: false,
      tags: [],
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-02T00:00:00.000Z',
      deleted_at: null,
      server_version: '7',
    },
  ]);
}

it('leaves a drawing out that somebody removed from the page and saved', () => {
  saveOnAnotherDevice();

  render(
    <MessageBubble
      message={{
        id: MESSAGE,
        role: 'assistant',
        content: `Here is a page.\n\n\`\`\`html\n${MADE}\n\`\`\`\n`,
        timestamp: new Date('2026-12-01T00:00:00.000Z'),
        sessionId: CONVERSATION,
      }}
    />,
  );

  const state = useArtifactsStore.getState();
  expect(state.artifacts.find((artifact) => artifact.id === ID)?.content).toBe(SAVED);
  expect(state.collectArtifactPushBatch()).toEqual([]);
});
