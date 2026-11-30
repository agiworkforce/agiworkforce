import type { ChatMessage } from '@/types/chat';
import { withReplayedEffortDeclared } from '@/services/streaming';
import { wireHistory } from '../wireHistory';

function message(partial: Partial<ChatMessage> & Pick<ChatMessage, 'id' | 'role' | 'content'>) {
  return { conversationId: 'c1', createdAt: '2026-11-30T10:00:00.000Z', ...partial } as ChatMessage;
}

describe('the history mobile resends', () => {
  it("carries each reply's applied effort, as web does", () => {
    const history = wireHistory(
      [
        message({ id: 'u1', role: 'user', content: 'quick question' }),
        message({
          id: 'a1',
          role: 'assistant',
          content: 'quick answer',
          metadata: { appliedEffort: 'low', requestedEffort: 'high' },
        }),
        message({
          id: 'u2',
          role: 'user',
          content: 'now think hard',
          metadata: { appliedEffort: 'high' },
        }),
      ],
      'cloud',
    );

    expect(history).toEqual([
      { role: 'user', content: 'quick question' },
      { role: 'assistant', content: 'quick answer', effort: 'low' },
      { role: 'user', content: 'now think hard' },
    ]);
  });

  it('sends no effort for a reply that recorded none or an unknown one', () => {
    const history = wireHistory(
      [
        message({ id: 'a1', role: 'assistant', content: 'old reply' }),
        message({
          id: 'a2',
          role: 'assistant',
          content: 'odd',
          metadata: { appliedEffort: 'turbo' },
        }),
      ],
      'cloud',
    );

    expect(history.map((entry) => 'effort' in entry)).toEqual([false, false]);
  });

  it('tells the managed chat route it resends reply effort, and no other endpoint', () => {
    expect(withReplayedEffortDeclared({ model: 'm' }, '/api/llm/v1/chat/completions')).toEqual({
      model: 'm',
      replays_reply_effort: true,
    });
    expect(withReplayedEffortDeclared({ model: 'm' }, '/api/other')).toEqual({ model: 'm' });
  });
});
