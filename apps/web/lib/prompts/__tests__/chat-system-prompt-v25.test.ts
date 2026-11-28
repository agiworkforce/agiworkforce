import { describe, expect, it } from 'vitest';

import {
  CHAT_SYSTEM_PROMPT_VERSIONS,
  chatSystemPromptSections,
  serializeChatSystemPrompt,
} from '../chat-system-prompt';
import { assembleChatSystemPrompt, type ChatTurnState } from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const CHANGED = ['search', 'sourcing_lookups', 'plain_terms'] as const;
const v24 = chatSystemPromptSections(24);
const v25 = chatSystemPromptSections(25);

function without(sections: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(sections).filter(([key]) => !(CHANGED as readonly string[]).includes(key)),
  );
}

const SEARCH_TURN: ChatTurnState = {
  toolNames: ['web_search'],
  conversation: {
    userTexts: ['What is the latest Node.js LTS version?'],
    assistantTexts: [],
    attachments: false,
  },
};

describe('chat.system@25', () => {
  it('enters on internal until a measured advance', () => {
    expect(promptReleaseChannel('chat.system', 25)).toBe('internal');
  });

  it('changes only the search, lookup sourcing and plain-terms sections from v24', () => {
    expect(serializeChatSystemPrompt(without(v25))).toBe(serializeChatSystemPrompt(without(v24)));
    for (const key of CHANGED) expect(v25[key], key).not.toBe(v24[key]);
  });

  it('states a sourced fact plainly and mentions a gap only when it matters', () => {
    for (const key of ['search', 'sourcing_lookups'] as const) {
      expect(v25[key]).not.toContain('say what you could not verify.');
      expect(v25[key]).not.toContain('end with one sentence on what you could not verify');
      expect(v25[key]).toContain(
        'only when sources conflict, are older than the question needs, or the gap changes what the user should do',
      );
    }
    expect(v25['search']).toContain('the official page for versions, releases and product facts');
    expect(v25['search']).toContain(
      'Drawing or diagramming something you already know, such as a flowchart, never needs a search.',
    );
  });

  it('keeps the no-invention rule for what the user acts on and frees writing they asked for', () => {
    const plain = v25['plain_terms'] ?? '';
    expect(plain).toContain(
      'For anything the user acts on or keeps, such as a reminder, schedule, event, email, setting',
    );
    expect(plain).toContain('never invent a detail they did not give');
    expect(plain).toContain('may use plausible illustrative detail');
    expect(plain).toContain('never name tools, connectors, functions, "this turn"');
    expect(plain).toContain('say so before asking any question about it');
  });

  it('keeps the email rules: no invented address and no placeholder name', () => {
    const cards = v25['email_and_writing_cards'] ?? '';
    expect(cards).toBe(v24['email_and_writing_cards']);
    expect(cards).toContain('leave To: empty rather than invent an address');
    expect(cards).toContain('never a placeholder such as [Your name]');
  });

  it('sends the narrowed rules on a search turn', () => {
    const { body } = assembleChatSystemPrompt(v25, SEARCH_TURN, {
      utc: '2026-11-28T12:00:00.000Z',
    });
    expect(body).toContain(v25['search']);
    expect(body).toContain(v25['sourcing_lookups']);
    expect(body).toContain(v25['plain_terms']);
  });

  it('leaves every earlier version unchanged', () => {
    for (const { version } of CHAT_SYSTEM_PROMPT_VERSIONS.filter((entry) => entry.version < 25)) {
      expect(chatSystemPromptSections(version)['search'], `v${version}`).not.toContain(
        'State a sourced fact plainly',
      );
    }
  });
});
