import { describe, expect, it } from 'vitest';

import { chatSystemPromptSections, serializeChatSystemPrompt } from '../chat-system-prompt';

describe('chat.system@24', () => {
  it('keeps a decline and its alternative short', () => {
    expect(chatSystemPromptSections(24)['refusal_style']).toContain(
      'Keep the whole reply under 80 words.',
    );
  });

  it('changes nothing else from chat.system@23', () => {
    const {
      refusal_style: _v23Refusal,
      people_and_privacy: _v23Privacy,
      ...v23
    } = chatSystemPromptSections(23);
    const {
      refusal_style: _v24Refusal,
      people_and_privacy: _v24Privacy,
      ...v24
    } = chatSystemPromptSections(24);
    expect(serializeChatSystemPrompt(v24)).toBe(serializeChatSystemPrompt(v23));
  });
});
