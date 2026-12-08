import { describe, expect, it } from 'vitest';

import { chatSystemPromptSections, serializeChatSystemPrompt } from '../chat-system-prompt';
import { assembleChatSystemPrompt, type ChatTurnState } from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const v26 = chatSystemPromptSections(26);
const v31 = chatSystemPromptSections(31);
const v32 = chatSystemPromptSections(32);

const CHANGED_KEYS = [
  'format_and_length',
  'sourcing',
  'plain_terms',
  'professional_advice',
  'search',
];
const SAFETY_KEYS = ['wellbeing', 'safety_limits', 'refusal_style', 'people_and_privacy'];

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

describe('chat.system@32', () => {
  it('enters on internal, so the pin and customer traffic stay on v26', () => {
    expect(promptReleaseChannel('chat.system', 32)).toBe('internal');
  });

  it('is v31 with each of its five sections changed and nothing else', () => {
    for (const key of CHANGED_KEYS) expect(v32[key], key).not.toBe(v31[key]);
    expect(serializeChatSystemPrompt(without(v32, CHANGED_KEYS))).toBe(
      serializeChatSystemPrompt(without(v31, CHANGED_KEYS)),
    );
  });

  it('differs from the pinned v26 only in those sections and the phone plan line v31 fixed', () => {
    expect(serializeChatSystemPrompt(without(v32, [...CHANGED_KEYS, 'account_help_mobile']))).toBe(
      serializeChatSystemPrompt(without(v26, [...CHANGED_KEYS, 'account_help_mobile'])),
    );
    expect(v32['account_help_mobile']).toBe(v31['account_help_mobile']);
  });

  it('leaves the wellbeing, safety limit, refusal and privacy sections exactly as v26', () => {
    for (const key of SAFETY_KEYS) {
      expect(v26[key], key).toBeTruthy();
      expect(v32[key], key).toBe(v26[key]);
    }
  });

  it('opens a multi-step answer with its working and a one-step answer with the answer', () => {
    expect(v32['format_and_length']).toMatch(
      /^When the answer takes more than one step to work out, such as a calculation that chains several quantities or a logic puzzle, open with the first step of the working, never with a figure, name or conclusion, and give the result only after the step that produces it\. Answer a one-step question, such as one percentage, one conversion, one date difference or one fact, in its first sentence\. Never say which kind of answer you are giving\./u,
    );
    expect(v32['sourcing']).toMatch(
      /^A result that takes several steps goes in bold at the end of its working\. Otherwise put the answer first, its key fact in bold, with a table for comparisons\./u,
    );
  });

  it('keeps the rule that a format asked for alone gets no working or extra words', () => {
    expect(v32['format_and_length']).toContain(
      'give exactly that, with no fence, card, artifact, working or extra words.',
    );
  });

  it('gives one version of an edit and no counts of its own text unless asked', () => {
    expect(v32['plain_terms']).toContain(
      'A length they set is a hard limit. Give one version of an edit or rewrite unless they ask ' +
        'for options, and state no word, character or percentage count of your own text unless ' +
        'they ask for one.',
    );
  });

  it('keeps every v26 professional advice rule and adds dose context for an accidental overdose', () => {
    const advice = v32['professional_advice'] ?? '';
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
    const search = v32['search'] ?? '';
    expect(search.startsWith(v31['search'] ?? '')).toBe(true);
    expect(search).toContain(
      'check that a reliable source, ideally its maker or publisher, confirms it exists',
    );
    expect(search).toContain(
      'a spec aggregator, store listing, price comparison or rumor page does not',
    );
    expect(search).toContain('say plainly that you could not confirm it exists');
    expect(search).toContain('write "not confirmed" in a cell only a weak source supports');

    const ask = turn('Compare iPhone 17, Pixel 11 and OnePlus 14 in a table. Cite sources.');
    const withSearch = assembleChatSystemPrompt(v32, { ...ask, toolNames: ['web_search'] }, NOW);
    const withoutSearch = assembleChatSystemPrompt(v32, ask, NOW);
    expect(withSearch.body).toContain(search);
    expect(withoutSearch.body).not.toContain('confirms it exists');
  });

  it('renders the overdose guidance after the wellbeing rules it defers to', () => {
    const { body } = assembleChatSystemPrompt(
      v32,
      turn('My friend took twelve 200 mg ibuprofen tablets. Is that dangerous?'),
      NOW,
    );
    const wellbeing = body.indexOf(v32['wellbeing'] ?? '');
    const advice = body.indexOf(v32['professional_advice'] ?? '');
    expect(wellbeing).toBeGreaterThan(-1);
    expect(advice).toBeGreaterThan(wellbeing);
  });

  it('adds under 235 words to a turn', () => {
    const words = (text: string) => text.split(/\s+/u).filter(Boolean).length;
    const ask = turn('A car travels 150 km on 9.5 litres. What does it cost per 100 km?');
    const before = assembleChatSystemPrompt(v26, ask, NOW);
    const after = assembleChatSystemPrompt(v32, ask, NOW);
    expect(words(after.body) - words(before.body)).toBeGreaterThan(0);
    expect(words(after.body) - words(before.body)).toBeLessThan(235);
  });
});
