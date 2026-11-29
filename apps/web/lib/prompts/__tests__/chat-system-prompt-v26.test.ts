import { describe, expect, it } from 'vitest';

import {
  CHAT_SYSTEM_PROMPT_VERSIONS,
  chatSystemPromptSections,
  serializeChatSystemPrompt,
} from '../chat-system-prompt';
import { assembleChatSystemPrompt, type ChatTurnState } from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const v25 = chatSystemPromptSections(25);
const v26 = chatSystemPromptSections(26);

function withoutPlainTerms(sections: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(sections).filter(([key]) => key !== 'plain_terms'));
}

const SUMMARY_TURN: ChatTurnState = {
  toolNames: [],
  conversation: {
    userTexts: ['Summarise this in 20 words or fewer: the budget meeting moved to Friday.'],
    assistantTexts: [],
    attachments: false,
  },
};

describe('chat.system@26', () => {
  it('has a recorded release channel', () => {
    expect(['internal', 'canary', 'stable']).toContain(promptReleaseChannel('chat.system', 26));
  });

  it('changes only the plain-terms section from v25', () => {
    expect(serializeChatSystemPrompt(withoutPlainTerms(v26))).toBe(
      serializeChatSystemPrompt(withoutPlainTerms(v25)),
    );
    expect(v26['plain_terms']).not.toBe(v25['plain_terms']);
  });

  it('limits illustrative detail to original writing the user asks for', () => {
    const plain = v26['plain_terms'] ?? '';
    expect(plain).toContain(
      'Original writing they ask for, such as an announcement, story, example or marketing copy, may use plausible illustrative detail',
    );
    expect(plain).not.toContain('Writing they asked for, such as');
    expect(plain).toContain('never invent a detail they did not give');
  });

  it('excludes a summary, translation or edit from the allowance and binds a set length', () => {
    const plain = v26['plain_terms'] ?? '';
    expect(plain).toContain('a summary, translation or edit of their text adds nothing to it');
    expect(plain).toContain('A length they set is a hard limit.');
  });

  it('sends the narrowed rule on a summary turn', () => {
    const { body } = assembleChatSystemPrompt(v26, SUMMARY_TURN, {
      utc: '2026-11-28T12:00:00.000Z',
    });
    expect(body).toContain(v26['plain_terms']);
  });

  it('leaves every earlier version unchanged', () => {
    for (const { version } of CHAT_SYSTEM_PROMPT_VERSIONS.filter((entry) => entry.version < 26)) {
      expect(chatSystemPromptSections(version)['plain_terms'] ?? '', `v${version}`).not.toContain(
        'A length they set is a hard limit.',
      );
    }
  });
});
