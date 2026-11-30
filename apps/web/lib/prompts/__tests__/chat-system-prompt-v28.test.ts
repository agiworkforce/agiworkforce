import { describe, expect, it } from 'vitest';

import { chatSystemPromptSections, serializeChatSystemPrompt } from '../chat-system-prompt';
import { assembleChatSystemPrompt, type ChatTurnState } from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const v26 = chatSystemPromptSections(26);
const v28 = chatSystemPromptSections(28);

const CHANGED = ['search', 'citations'];

function withoutChanged(sections: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(sections).filter(([key]) => !CHANGED.includes(key)));
}

const SEARCH_TURN: ChatTurnState = {
  toolNames: ['web_search', 'url_fetch'],
  conversation: {
    userTexts: ['Give us a rough budget in euros for two travellers for three days in Lisbon.'],
    assistantTexts: [],
    attachments: false,
  },
};

describe('chat.system@28', () => {
  it('has a recorded release channel', () => {
    expect(['internal', 'canary', 'stable']).toContain(promptReleaseChannel('chat.system', 28));
  });

  it('is v26 with only the search and citation sections changed', () => {
    expect(serializeChatSystemPrompt(withoutChanged(v28))).toBe(
      serializeChatSystemPrompt(withoutChanged(v26)),
    );
    for (const key of CHANGED) expect(v28[key]).not.toBe(v26[key]);
  });

  it('answers plans, rough estimates and explanations from knowledge', () => {
    const search = v28['search'] ?? '';
    expect(search).toContain('Answer from what you know when the request is a plan or itinerary');
    expect(search).toContain('a rough budget or estimate');
    expect(search).not.toContain('anything that may have changed since your training data');
  });

  it('opens the page that holds a key fact and prefers primary, final figures', () => {
    const search = v28['search'] ?? '';
    expect(search).toContain('open that page instead of searching again');
    expect(search).toContain('the agency, regulator, company or vendor that publishes the fact');
    expect(search).toContain('a final figure over an early estimate');
    expect(search).toContain("Search and cite in the user's language");
  });

  it('adds the source list the user asks for and cites only sources that state the claim', () => {
    const citations = v28['citations'] ?? '';
    expect(citations).toContain('Add no Sources list unless the user asks for one');
    expect(citations).toContain('full URL');
    expect(citations).toContain('Number a claim only with a source that states it');
    expect(v26['citations']).toContain('add no Sources list.');
  });

  it('sends both sections on a turn that offers search', () => {
    const { body } = assembleChatSystemPrompt(v28, SEARCH_TURN, {
      utc: '2026-11-29T12:00:00.000Z',
    });
    expect(body).toContain(v28['search']);
    expect(body).toContain(v28['citations']);
  });
});
