import i18next from 'i18next';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resources } from '@agiworkforce/i18n/resources';
import { SAFETY_DECLINED_ANSWER } from '@agiworkforce/types';
import type { Message } from '@shared/stores/web-chat-store';

import { toChatMessage } from '../WebChatPage';

function declined(content: string, overrides: Partial<Message> = {}): Message {
  return {
    id: 'assistant-declined',
    role: 'assistant',
    content,
    createdAt: '2026-12-09T10:00:00.000Z',
    ...overrides,
  } as Message;
}

describe('the declined sentence a provider block ends a turn with', () => {
  beforeAll(async () => {
    await i18next.init({
      lng: 'fr',
      fallbackLng: false,
      ns: ['errors'],
      defaultNS: 'errors',
      interpolation: { escapeValue: false },
      resources: { fr: { errors: resources.fr.errors } },
    });
  });

  afterAll(async () => {
    await i18next.changeLanguage('en');
  });

  it('is shown in the reader language, while the stored row keeps the English the model replays', () => {
    const row = declined(SAFETY_DECLINED_ANSWER);
    const shown = toChatMessage(row, 'conversation-id').content;

    expect(shown).toBe(resources.fr.errors.turn.safetyDeclined);
    expect(shown).not.toBe(SAFETY_DECLINED_ANSWER);
    expect(row.content).toBe(SAFETY_DECLINED_ANSWER);
  });

  it('leaves an answer that only contains the sentence, or is still streaming, as it is', () => {
    const longer = `${SAFETY_DECLINED_ANSWER} But here is something related.`;
    expect(toChatMessage(declined(longer), 'conversation-id').content).toBe(longer);
    expect(
      toChatMessage(declined(SAFETY_DECLINED_ANSWER, { isStreaming: true }), 'conversation-id')
        .content,
    ).toBe(SAFETY_DECLINED_ANSWER);
  });
});
