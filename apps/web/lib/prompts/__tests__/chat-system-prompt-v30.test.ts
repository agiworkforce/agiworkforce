import { describe, expect, it } from 'vitest';

import { chatSystemPromptSections, serializeChatSystemPrompt } from '../chat-system-prompt';
import { assembleChatSystemPrompt, type ChatTurnState } from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const v26 = chatSystemPromptSections(26);
const v30 = chatSystemPromptSections(30);

function withoutSearch(sections: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(sections).filter(([key]) => key !== 'search'));
}

const SEARCH_TURN: ChatTurnState = {
  toolNames: ['web_search', 'url_fetch'],
  conversation: {
    userTexts: ['Who won the most recent Formula 1 Grand Prix?'],
    assistantTexts: [],
    attachments: false,
  },
};

const PLAIN_TURN: ChatTurnState = {
  toolNames: [],
  conversation: {
    userTexts: ['Summarise the plot of Hamlet in two sentences.'],
    assistantTexts: [],
    attachments: false,
  },
};

const NOW = { utc: '2026-11-30T12:00:00.000Z' };

describe('chat.system@30', () => {
  it('enters on internal, so the pin and customer traffic stay on v26', () => {
    expect(promptReleaseChannel('chat.system', 30)).toBe('internal');
  });

  it('is v26 outside the search section', () => {
    expect(serializeChatSystemPrompt(withoutSearch(v30))).toBe(
      serializeChatSystemPrompt(withoutSearch(v26)),
    );
    expect(v30['search']).not.toBe(v26['search']);
  });

  it('renders a turn without search tools exactly as v26 does', () => {
    expect(assembleChatSystemPrompt(v30, PLAIN_TURN, NOW).body).toBe(
      assembleChatSystemPrompt(v26, PLAIN_TURN, NOW).body,
    );
  });

  it('names what to search for and what not to, as lists', () => {
    const search = v30['search'] ?? '';
    for (const trigger of [
      'scores and results',
      'who holds an office or runs a company',
      'versions and releases',
      'latest, current, now or today',
    ]) {
      expect(search).toContain(trigger);
    }
    for (const stable of ['definitions', 'how things work', 'code and error messages']) {
      expect(search).toContain(stable);
    }
  });

  it('sends weather, quotes, rates and times to their cards and says plainly what was not confirmed', () => {
    const search = v30['search'] ?? '';
    expect(search).toContain('show the card when it is listed instead of searching');
    expect(search).toContain('say so in one sentence instead of filling it from memory');
  });

  it('stays about as short as the section it replaces', () => {
    const words = (text: string | undefined) => (text ?? '').split(/\s+/u).length;
    expect(words(v30['search'])).toBeLessThanOrEqual(Math.ceil(words(v26['search']) * 1.3));
  });

  it('sends the search section on a turn that offers search', () => {
    expect(assembleChatSystemPrompt(v30, SEARCH_TURN, NOW).body).toContain(v30['search']);
  });
});
