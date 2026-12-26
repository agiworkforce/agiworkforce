import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Message } from '@shared/stores/web-chat-store';

import { useCouncilTurns } from '../hooks/use-council-turns';
import { councilApi } from '../lib/council-client';
import { councilReferenceFrom } from '../lib/council-reference';
import { receiveCouncilRun, resetCouncilRuns } from '../stores/council-run-store';
import { runFixture } from './council-fixtures';

beforeEach(() => {
  vi.spyOn(councilApi, 'poll').mockReturnValue(new Promise(() => {}));
});
afterEach(() => {
  resetCouncilRuns();
  vi.restoreAllMocks();
});

function stopFor(run: ReturnType<typeof runFixture>) {
  receiveCouncilRun(run);
  const message = {
    id: run.messageId,
    role: 'assistant',
    content: '',
    metadata: { council: councilReferenceFrom(run) },
  } as unknown as Message;
  const messages = [message];
  return renderHook(() => useCouncilTurns(run.conversationId, messages)).result.current.requestStop;
}

describe('the Stop of the composer', () => {
  it('stops the council while it works', () => {
    expect(stopFor(runFixture())).not.toBeNull();
  });

  it('is left to the replies of the chat while the council is held', () => {
    const held = runFixture({ hold: { reason: 'person', message: 'You paused the council.' } });
    expect(stopFor(held)).toBeNull();
  });
});
