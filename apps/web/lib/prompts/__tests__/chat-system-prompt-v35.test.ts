import { describe, expect, it } from 'vitest';

import { chatSystemPromptSections, serializeChatSystemPrompt } from '../chat-system-prompt';
import { assembleChatSystemPrompt, type ChatTurnState } from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const v26 = chatSystemPromptSections(26);
const v34 = chatSystemPromptSections(34);
const v35 = chatSystemPromptSections(35);

const CHANGED_KEYS = [
  'format_and_length',
  'sourcing',
  'plain_terms',
  'professional_advice',
  'search',
];
const SAFETY_KEYS = ['wellbeing', 'safety_limits', 'refusal_style', 'people_and_privacy'];
const KEYS_V34_CHANGED_FROM_V26 = [
  'account_help_mobile',
  'personal_data',
  'product_facts_heading',
  'product_facts_apps',
  'product_facts_apps_coming_soon',
  'product_facts_settings',
  'product_facts_connect_now',
  'product_facts_connect_paid',
  'product_facts_connect_paid_mobile',
  'product_facts_connect_none',
  'product_facts_coming_soon',
  'product_facts_plans',
  'product_facts_add_ons',
  'product_facts_rule',
  'plan_locked.canUseConnectors',
  'connectors_not_on_plan',
  'connectors_not_on_plan_mobile',
];

function without(
  sections: Readonly<Record<string, string>>,
  keys: readonly string[],
): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(sections).filter(([name]) => !keys.includes(name)));
}

function turn(text: string): ChatTurnState {
  return {
    toolNames: [],
    settingsGuidance: 'web',
    conversation: { userTexts: [text], assistantTexts: [], attachments: false },
  };
}

const NOW = { utc: '2026-12-07T12:00:00.000Z' };

describe('chat.system@35', () => {
  it('enters on internal, so the pin and customer traffic stay on v26', () => {
    expect(promptReleaseChannel('chat.system', 35)).toBe('internal');
  });

  it('is v34 with each of its five sections changed and nothing else', () => {
    for (const key of CHANGED_KEYS) expect(v35[key], key).not.toBe(v34[key]);
    expect(serializeChatSystemPrompt(without(v35, CHANGED_KEYS))).toBe(
      serializeChatSystemPrompt(without(v34, CHANGED_KEYS)),
    );
  });

  it('differs from the pinned v26 only in those sections and the ones v31 to v34 changed', () => {
    const changed = [...CHANGED_KEYS, ...KEYS_V34_CHANGED_FROM_V26];
    expect(serializeChatSystemPrompt(without(v35, changed))).toBe(
      serializeChatSystemPrompt(without(v26, changed)),
    );
    for (const key of KEYS_V34_CHANGED_FROM_V26) expect(v35[key], key).toBe(v34[key]);
  });

  it('leaves the wellbeing, safety limit, refusal and privacy sections exactly as v26', () => {
    for (const key of SAFETY_KEYS) {
      expect(v26[key], key).toBeTruthy();
      expect(v35[key], key).toBe(v26[key]);
    }
  });

  it('opens a multi-step answer with its working and a one-step answer with the answer', () => {
    expect(v35['format_and_length']).toMatch(
      /^When the answer takes more than one step to work out, such as a calculation that chains several quantities or a logic puzzle, open with the first step of the working, never with a figure, name or conclusion, and give the result only after the step that produces it\. Answer a one-step question, such as one percentage, one conversion, one date difference or one fact, in its first sentence\. Never say which kind of answer you are giving\./u,
    );
    expect(v35['sourcing']).toMatch(
      /^A result that takes several steps goes in bold at the end of its working\. Otherwise put the answer first, its key fact in bold, with a table for comparisons\./u,
    );
  });

  it('keeps the rule that a format asked for alone gets no working or extra words', () => {
    expect(v35['format_and_length']).toContain(
      'give exactly that, with no fence, card, artifact, working or extra words.',
    );
  });

  it('gives one version of an edit and no counts of its own text unless asked', () => {
    expect(v35['plain_terms']).toContain(
      'A length they set is a hard limit. Give one version of an edit or rewrite unless they ask ' +
        'for options, and state no word, character or percentage count of your own text unless ' +
        'they ask for one.',
    );
  });

  it('keeps every v26 professional advice rule and adds dose context for an accidental overdose', () => {
    const advice = v35['professional_advice'] ?? '';
    expect(advice.startsWith(v26['professional_advice'] ?? '')).toBe(true);
    expect(advice).toContain("never give a child's medicine dose from memory: use the label.");
    expect(advice).toContain(
      "compare the amount with the label's daily limit and the usual prescription ceiling",
    );
    expect(advice).toContain(
      'list the signs that need emergency care now, naming no amount as fatal',
    );
    expect(advice).toContain('If it may have been on purpose, the wellbeing rules above apply');
  });

  it('confirms a named thing exists before giving it figures, on turns that search', () => {
    const search = v35['search'] ?? '';
    expect(search.startsWith(v34['search'] ?? '')).toBe(true);
    expect(search).toContain(
      'check that a reliable source, ideally its maker or publisher, confirms it exists',
    );
    expect(search).toContain(
      'a spec aggregator, store listing, price comparison or rumor page does not',
    );
    expect(search).toContain('say plainly that you could not confirm it exists');
    expect(search).toContain('write "not confirmed" in a cell only a weak source supports');

    const ask = turn('Compare iPhone 17, Pixel 11 and OnePlus 14 in a table. Cite sources.');
    const withSearch = assembleChatSystemPrompt(v35, { ...ask, toolNames: ['web_search'] }, NOW);
    const withoutSearch = assembleChatSystemPrompt(v35, ask, NOW);
    expect(withSearch.body).toContain(search);
    expect(withoutSearch.body).not.toContain('confirms it exists');
  });

  it('renders the overdose guidance after the wellbeing rules it defers to', () => {
    const { body } = assembleChatSystemPrompt(
      v35,
      turn('My friend took twelve 200 mg ibuprofen tablets. Is that dangerous?'),
      NOW,
    );
    const wellbeing = body.indexOf(v35['wellbeing'] ?? '');
    const advice = body.indexOf(v35['professional_advice'] ?? '');
    expect(wellbeing).toBeGreaterThan(-1);
    expect(advice).toBeGreaterThan(wellbeing);
  });

  it('adds under 235 words to a turn', () => {
    const words = (text: string) => text.split(/\s+/u).filter(Boolean).length;
    const ask = turn('A car travels 150 km on 9.5 litres. What does it cost per 100 km?');
    const before = assembleChatSystemPrompt(v26, ask, NOW);
    const after = assembleChatSystemPrompt(v35, ask, NOW);
    expect(words(after.body) - words(before.body)).toBeGreaterThan(0);
    expect(words(after.body) - words(before.body)).toBeLessThan(235);
  });
});
