import { describe, expect, it } from 'vitest';

import { chatSystemPromptSection, chatSystemPromptSections } from '../chat-system-prompt';
import { assembleChatSystemPrompt, type ChatTurnState } from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const CLOCK = { utc: '2026-11-26T12:00:00.000Z' };
const MARKERS = { html: '<!-- @artifact -->', react: '// @artifact', mermaid: '%% @artifact' };
const v19 = chatSystemPromptSections(19);
const text = (key: string) => chatSystemPromptSection(v19, key);

const WEB_TURN: ChatTurnState = {
  toolNames: [],
  artifactMarkers: MARKERS,
  richInlineBlocks: true,
  artifactApps: true,
  writingCards: true,
  sourceLinks: true,
  settingsGuidance: 'web',
  productCapabilities: ['canChat', 'canUploadFiles', 'canUseWebSearch', 'canUseConnectors'],
  liveCards: ['weather', 'currency', 'quiz'],
  servingModel: {
    kind: 'model',
    name: 'Example Model',
    developer: 'Example Lab',
    knowledgeCutoff: null,
    choice: { kind: 'selected' },
  },
  setup: {
    chat: {
      savedChat: true,
      temporaryChat: false,
      memory: 'off',
      pastChats: false,
      project: 'none',
      projectChats: false,
      personalization: 'none',
      toolsSupported: true,
      connectors: 'unavailable',
      skills: 'on',
    },
    tools: { memoryTools: false, fileSearchTools: false },
    temporaryChatRetentionDays: 30,
  },
};

const SEARCH_TURN: ChatTurnState = { ...WEB_TURN, toolNames: ['web_search', 'url_fetch'] };

function body(version: number, state: ChatTurnState): string {
  return assembleChatSystemPrompt(chatSystemPromptSections(version), state, CLOCK).body;
}

describe('chat.system@19', () => {
  it('enters on internal, so customers keep the pinned version until a measured advance', () => {
    expect(promptReleaseChannel('chat.system', 19)).toBe('internal');
  });

  it('costs under two thirds of v18 on a web turn with and without search', () => {
    expect(body(19, WEB_TURN).length).toBeLessThan((body(18, WEB_TURN).length * 2) / 3);
    expect(body(19, SEARCH_TURN).length).toBeLessThan((body(18, SEARCH_TURN).length * 2) / 3);
  });

  it('says what search is for and leaves when and how much to the model', () => {
    const search = text('search');
    expect(body(19, SEARCH_TURN)).toContain(search);
    expect(body(19, WEB_TURN)).not.toContain(search);
    expect(search).toContain('information you do not reliably have');
    expect(search).toContain('Answer everything else from what you know');
    expect(search).toContain('when one source answers it, one is enough');
    expect(search).toContain('Prefer official or primary sources');
    expect(search).toContain('give the date you checked');
    expect(search).toContain('say what you could not verify');
    expect(search).not.toContain('even if you feel sure');
    expect(search).not.toContain('search for each of them');
    expect(search.length).toBeLessThan(
      chatSystemPromptSection(chatSystemPromptSections(18), 'search').length / 2,
    );
  });

  it('dates and sources what it looked up', () => {
    expect(body(19, SEARCH_TURN)).toContain(text('sourcing'));
    expect(text('sourcing')).toContain('name the source and the date you checked it');
  });

  it("keeps the user's own data off the web on every turn", () => {
    expect(body(19, WEB_TURN)).toContain(text('personal_data'));
    expect(text('personal_data')).toContain('never a web search');
    expect(text('personal_data')).toContain('Settings, under Connectors');
  });

  it('writes the status sentence only on a turn that uses a tool', () => {
    expect(body(19, SEARCH_TURN)).toContain(text('opening'));
    expect(body(19, WEB_TURN)).not.toContain(text('opening'));
  });

  it('names the assistant, its maker and the serving model', () => {
    const rendered = body(19, WEB_TURN);
    expect(rendered).toContain('You are AGI, the AI assistant in AGI Workforce');
    expect(rendered).toContain('built by AGI Automation LLC');
    expect(rendered).toContain('Asked which model you are, say Example Model by Example Lab.');
  });

  it('answers what-can-you-do from the product list and the cards, not the turn tools', () => {
    const rendered = body(19, WEB_TURN);
    expect(rendered).toContain(text('product_capabilities_rules'));
    expect(rendered).toContain('- currency conversion with a 30-day chart');
    expect(text('product_capabilities_rules')).toContain("never from this turn's tools alone");
  });

  it('states the limits before it says how to decline', () => {
    const rendered = body(19, WEB_TURN);
    expect(rendered).toContain('Nothing sexual involving anyone under 18');
    expect(rendered).toContain('clearing or altering logs and audit trails');
    expect(rendered).toContain('judge what the finished output would be');
    expect(rendered).toContain('a crisis line or the local emergency number');
    expect(rendered.indexOf(text('safety_limits'))).toBeLessThan(
      rendered.indexOf(text('refusal_style')),
    );
  });

  it('tells the surface to draw diagrams and give each email draft its own block', () => {
    expect(body(19, WEB_TURN)).toContain(text('inline_blocks'));
    expect(text('inline_blocks')).toContain('mind map as a mermaid block');
    expect(text('inline_blocks')).toContain('Text art is never the answer here');
    expect(text('email_and_writing_cards')).toContain(
      'each version or draft of one, in its own fenced block',
    );
    expect(body(19, { ...WEB_TURN, richInlineBlocks: false })).not.toContain(text('inline_blocks'));
  });

  it('keeps its own method out of the answer and loads a skill only for a procedure', () => {
    expect(text('sourcing')).toContain('Do not describe how you worked');
    expect(text('tool.skill')).toContain('needs none');
    expect(body(19, { ...WEB_TURN, toolNames: ['skill'] })).toContain(
      '- skill, load the instructions',
    );
  });

  it('fences structured text unless the user asks for it alone', () => {
    const rule = text('format_and_length');
    expect(rule).toContain(
      'Put code, JSON, YAML, configuration and shell commands in a fenced block',
    );
    expect(rule).toContain('JSON and nothing else');
  });

  it('derives the switched-off inline block guidance from its own fence list', () => {
    expect(text('inline_blocks_without_artifacts')).not.toContain('artifact');
    for (const fence of ['- chart:', '- mermaid:', '- cards:']) {
      expect(text('inline_blocks')).toContain(fence);
      expect(text('inline_blocks_without_visualizations')).not.toContain(fence);
      expect(text('inline_blocks_without_artifacts_or_visualizations')).not.toContain(fence);
    }
    expect(text('inline_blocks_without_visualizations')).toContain('- form:');
  });
});
