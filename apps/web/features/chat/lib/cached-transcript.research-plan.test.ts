import { afterEach, describe, expect, it } from 'vitest';
import type { Message } from '@shared/stores/web-chat-store';
import {
  __resetSavedCopiesForTests,
  noteMessageSaved,
  reconcileCachedTranscript,
  transcriptBeforeRead,
} from './cached-transcript';

const steps = [
  { id: 'plan-1', type: 'search' as const, description: 'prices', status: 'pending' as const },
];

const reply = (metadata: Message['metadata']): Message => ({
  id: 'plan',
  role: 'assistant',
  content: '',
  createdAt: '2026-01-01T00:00:00.000Z',
  metadata,
});

afterEach(() => __resetSavedCopiesForTests());

describe('a research plan cancelled in another tab', () => {
  it('is cancelled in the page that asked for it, which never read its own save back', () => {
    const asked = reply({ research: { phase: 'awaiting_approval', steps } });
    noteMessageSaved(asked.id);

    const reread = reconcileCachedTranscript({
      before: transcriptBeforeRead([asked]),
      cached: [asked],
      cachedLeafId: null,
      loaded: [reply({ research: { phase: 'interrupted', steps }, researchPlanCancelled: true })],
      serverLeafId: null,
    });

    expect(reread?.rows[0]?.metadata?.research?.phase).toBe('interrupted');
  });
});
