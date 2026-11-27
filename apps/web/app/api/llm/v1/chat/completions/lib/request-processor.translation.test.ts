import { describe, expect, it } from 'vitest';
import { applyTranslationToolCapability, type ChatCompletionRequest } from './request-processor';

const PROMPT =
  'Translate into Spanish, French and Japanese: "Where is the nearest train station, and how much is a ticket to the airport?"';

function offered(supported: string[], surface: 'web' | 'mobile' | 'api' = 'web'): string[] {
  const request: ChatCompletionRequest = {
    model: 'auto',
    messages: [{ role: 'user', content: PROMPT }],
    stream: true,
    x_interactive_cards: { supported, canRespond: true },
  };
  applyTranslationToolCapability(request, { surface, toolsCapable: true, userMessage: PROMPT });
  return (request.tools ?? []).map(
    (tool) => (tool as { function?: { name?: string } }).function?.name ?? '',
  );
}

describe('applyTranslationToolCapability', () => {
  it('offers show_translation to a client that draws the compact translation card', () => {
    expect(offered(['answer-ui.v1', 'translation.v1'])).toEqual(['show_translation']);
    expect(offered(['translation.v1'], 'mobile')).toEqual(['show_translation']);
  });

  it('leaves a build that only knows answer UI cards to answer in text', () => {
    expect(offered(['answer-ui.v1'])).toEqual([]);
    expect(offered(['answer-ui.v1'], 'mobile')).toEqual([]);
  });

  it('never offers it on the API surface', () => {
    expect(offered(['translation.v1'], 'api')).toEqual([]);
  });
});
