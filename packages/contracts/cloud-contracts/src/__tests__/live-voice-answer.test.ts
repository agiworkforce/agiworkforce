import { describe, expect, it } from 'vitest';

import { isLiveVoiceWebSearchDone, liveVoiceBackendAnswerOf } from '../live-voice-tools';

const done = (item: Record<string, unknown>) => ({ type: 'response.output_item.done', item });

describe('liveVoiceBackendAnswerOf', () => {
  it('reads the written answer from a finished backend message', () => {
    const event = done({
      type: 'message',
      content: [
        { type: 'output_text', text: 'NVIDIA closed at **$150.49**', annotations: [] },
        { type: 'output_text', text: ' today.' },
      ],
    });
    expect(liveVoiceBackendAnswerOf(event)).toBe('NVIDIA closed at **$150.49** today.');
  });

  it('returns nothing for deltas, tool items and empty messages', () => {
    expect(liveVoiceBackendAnswerOf({ type: 'response.output_text.delta', delta: 'x' })).toBeNull();
    expect(liveVoiceBackendAnswerOf(done({ type: 'web_search_call' }))).toBeNull();
    expect(liveVoiceBackendAnswerOf(done({ type: 'message', content: [] }))).toBeNull();
    expect(liveVoiceBackendAnswerOf(null)).toBeNull();
  });
});

describe('isLiveVoiceWebSearchDone', () => {
  it('marks a finished web search item only', () => {
    expect(isLiveVoiceWebSearchDone(done({ type: 'web_search_call' }))).toBe(true);
    expect(isLiveVoiceWebSearchDone(done({ type: 'message', content: [] }))).toBe(false);
    expect(isLiveVoiceWebSearchDone({ type: 'response.output_item.added' })).toBe(false);
  });
});
