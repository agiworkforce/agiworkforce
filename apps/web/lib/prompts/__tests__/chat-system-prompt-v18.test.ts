import { describe, expect, it } from 'vitest';

import { chatSystemPromptSection, chatSystemPromptSections } from '../chat-system-prompt';
import { assembleChatSystemPrompt, type ChatTurnState } from '../chat-system-prompt-assembly';

const CLOCK = { utc: '2026-11-26T12:00:00.000Z' };
const v17 = chatSystemPromptSections(17);
const v18 = chatSystemPromptSections(18);

function body(version: number, state: ChatTurnState): string {
  return assembleChatSystemPrompt(chatSystemPromptSections(version), state, CLOCK).body;
}

const SEARCH_TURN: ChatTurnState = {
  toolNames: ['web_search'],
  productCapabilities: ['canChat', 'canUseWebSearch', 'canUseConnectors'],
  liveCards: ['weather', 'stocks', 'quiz'],
};

describe('chat.system@18', () => {
  it('names the live cards this surface can show, after the product overview', () => {
    const text = body(18, SEARCH_TURN);
    expect(text).toContain('Cards this chat can show when a request calls for one:');
    expect(text).toContain('- stock quotes with a price chart and key figures');
    expect(text).toContain('- quizzes and flashcards');
    expect(text).not.toContain('recipes with adjustable servings');
    expect(text.indexOf('Cards this chat can show')).toBeGreaterThan(
      text.indexOf(chatSystemPromptSection(v18, 'product_capabilities_heading')),
    );
  });

  it('leaves the card list out of earlier versions', () => {
    expect(body(17, SEARCH_TURN)).not.toContain('Cards this chat can show');
  });

  it('answers who-are-you with the product, the company and the serving model', () => {
    const rule = chatSystemPromptSection(v18, 'identity_rules');
    expect(rule).toContain('AGI Automation LLC');
    expect(rule).toContain('running on the model named above');
  });

  it('keeps questions about the user’s own data off the web', () => {
    const text = body(18, SEARCH_TURN);
    expect(text).toContain(chatSystemPromptSection(v18, 'personal_data'));
    expect(chatSystemPromptSection(v18, 'personal_data')).toContain(
      'never answer them with a web search',
    );
  });

  it('allows one opening sentence before a tool call, and only on a turn with tools', () => {
    expect(chatSystemPromptSection(v18, 'tone')).not.toBe(chatSystemPromptSection(v17, 'tone'));
    expect(chatSystemPromptSection(v18, 'tone')).toContain('opening section allows');
    expect(body(18, SEARCH_TURN)).toContain(chatSystemPromptSection(v18, 'opening'));
    expect(body(18, { toolNames: [] })).not.toContain(chatSystemPromptSection(v18, 'opening'));
  });

  it('asks for dates, assumptions and a verification line on looked-up answers', () => {
    expect(body(18, SEARCH_TURN)).toContain(chatSystemPromptSection(v18, 'sourcing'));
  });
});
