import { describe, expect, it } from 'vitest';

import { chatSystemPromptSections, serializeChatSystemPrompt } from '../chat-system-prompt';
import { assembleChatSystemPrompt, type ChatTurnState } from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const v26 = chatSystemPromptSections(26);
const v28 = chatSystemPromptSections(28);
const v29 = chatSystemPromptSections(29);

const CHANGED = ['search', 'citations'];

function withoutChanged(sections: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(sections).filter(([key]) => !CHANGED.includes(key)));
}

const SEARCH_TURN: ChatTurnState = {
  toolNames: ['web_search', 'url_fetch'],
  conversation: {
    userTexts: ['Compare the three largest project management tools on price and limits.'],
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

describe('chat.system@29', () => {
  it('has a recorded release channel', () => {
    expect(['internal', 'canary', 'stable']).toContain(promptReleaseChannel('chat.system', 29));
  });

  it('is v26 outside the search and citation sections, as v28 is', () => {
    expect(serializeChatSystemPrompt(withoutChanged(v29))).toBe(
      serializeChatSystemPrompt(withoutChanged(v26)),
    );
    expect(serializeChatSystemPrompt(withoutChanged(v29))).toBe(
      serializeChatSystemPrompt(withoutChanged(v28)),
    );
  });

  it('renders a turn without search tools exactly as v26 does', () => {
    expect(assembleChatSystemPrompt(v29, PLAIN_TURN, NOW).body).toBe(
      assembleChatSystemPrompt(v26, PLAIN_TURN, NOW).body,
    );
  });

  it('cites only a source that states the sentence, with no clause about what the model knows', () => {
    const citations = v29['citations'] ?? '';
    expect(citations).toContain('Give a sentence only the number of a source that states it.');
    expect(citations).not.toContain('what you know yourself');
    expect(citations).toContain('Add no Sources list unless the user asks for one');
    expect(citations).toContain('full URL');
  });

  it("plans searches and page reads within the turn's limit and stops once answered", () => {
    const search = v29['search'] ?? '';
    expect(search).toContain(
      "Plan the few searches and page reads the answer needs within the turn's limit",
    );
    expect(search).toContain('open that page instead of searching again');
    expect(search).toContain('answer once you have what the question needs');
    expect(search).toContain('the official page for versions, releases and product facts');
    expect(search).not.toMatch(/\b\d+ (?:searches|calls|pages)\b/u);
  });

  it('keeps the v28 search rules it does not change', () => {
    const search = v29['search'] ?? '';
    for (const rule of [
      'Answer from what you know when the request is a plan or itinerary',
      'the agency, regulator, company or vendor that publishes the fact',
      "Search and cite in the user's language",
      'Give the date you checked.',
    ]) {
      expect(v28['search']).toContain(rule);
      expect(search).toContain(rule);
    }
  });

  it('sends both sections on a turn that offers search', () => {
    const { body } = assembleChatSystemPrompt(v29, SEARCH_TURN, NOW);
    expect(body).toContain(v29['search']);
    expect(body).toContain(v29['citations']);
  });
});
