import { describe, expect, it } from 'vitest';

import {
  CHAT_SYSTEM_PROMPT_VERSIONS,
  chatSystemPromptSection,
  chatSystemPromptSections,
  serializeChatSystemPrompt,
} from '../chat-system-prompt';
import {
  assembleChatSystemPrompt,
  turnNeeds,
  type ChatTurnConversation,
  type ChatTurnState,
} from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const CLOCK = { utc: '2026-11-28T12:00:00.000Z' };
const MARKERS = { html: '<!-- @artifact -->', react: '// @artifact', mermaid: '%% @artifact' };
const CHANGED = [
  'tone',
  'format_and_length',
  'visual_unasked',
  'inline_blocks',
  'inline_blocks_without_artifacts',
  'email_and_writing_cards',
  'live_cards_heading',
  'live_cards_rules',
  'live_card.weather_lookup',
  'live_card.stocks_lookup',
  'live_card.currency_lookup',
  'live_card.world_time_lookup',
] as const;
const v26 = chatSystemPromptSections(26);
const v27 = chatSystemPromptSections(27);
const text = (key: string) => chatSystemPromptSection(v27, key);

function without(sections: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(sections).filter(([key]) => !(CHANGED as readonly string[]).includes(key)),
  );
}

function asked(message: string): ChatTurnConversation {
  return { userTexts: [message], assistantTexts: [], attachments: false };
}

function turn(message: string, overrides: Partial<ChatTurnState> = {}): ChatTurnState {
  return {
    toolNames: [],
    artifactMarkers: MARKERS,
    richInlineBlocks: true,
    writingCards: true,
    conversation: asked(message),
    ...overrides,
  };
}

/** What the turn is told: the cached body and the guidance after the cache boundary. */
function body(state: ChatTurnState, version = 27): string {
  const { body: cached, guidance } = assembleChatSystemPrompt(
    chatSystemPromptSections(version),
    state,
    CLOCK,
  );
  return [cached, guidance].join('\n\n');
}

describe('chat.system@27', () => {
  it('has a recorded release channel', () => {
    expect(['internal', 'canary', 'stable']).toContain(promptReleaseChannel('chat.system', 27));
  });

  it('changes only the depth, visual, email and live lookup sections from v26', () => {
    expect(serializeChatSystemPrompt(without(v27))).toBe(serializeChatSystemPrompt(without(v26)));
    for (const key of CHANGED) expect(v27[key], key).not.toBe(v26[key]);
  });

  it('matches depth to the question instead of keeping every chat reply brief', () => {
    expect(text('tone')).not.toContain('Be brief in chat');
    expect(text('tone')).toContain('answer a simple question briefly');
    expect(text('tone')).toContain('the complete answer plus what the user needs next');
    expect(text('tone')).toContain('No filler or stacked caveats.');
    expect(text('tone')).toContain('close with a recap');
    expect(text('format_and_length')).not.toContain('only for list-like content or when asked');
    expect(text('format_and_length')).toContain('headers, lists or a table when they help');
  });

  it('keeps the length the user set binding', () => {
    expect(text('plain_terms')).toContain('A length they set is a hard limit.');
  });

  it('sends the unasked-visual rule for a calculation, process or comparison', () => {
    for (const message of [
      'If I invest $10,000 at 7% a year, how much will I have after 20 years?',
      'How does HTTPS work, step by step?',
      'Roth IRA vs traditional IRA for a 30-year-old?',
      'Should I put money in a Roth IRA or a traditional IRA?',
    ]) {
      const sent = body(turn(message));
      expect(sent, message).toContain(text('visual_unasked'));
      expect(sent, message).toContain(text('inline_blocks'));
    }
  });

  it('never sends the unasked-visual rule for a simple fact or with visualizations off', () => {
    expect(body(turn('What is the capital of Australia?'))).not.toContain(text('visual_unasked'));
    const off = turn('How does HTTPS work, step by step?', {
      capabilityPreferences: {
        artifacts: true,
        inlineVisualizations: false,
        cloudCodeExecution: true,
      },
    });
    expect(body(off)).not.toContain(text('visual_unasked'));
  });

  it('widens the visual need only for a version that draws visuals unasked', () => {
    const message = asked('If I invest $10,000 at 7% a year, how much will I have?');
    expect(turnNeeds(message).has('visual')).toBe(false);
    expect(turnNeeds(message, { unaskedVisuals: true }).has('visual')).toBe(true);
    expect(body(turn(message.userTexts[0] ?? ''), 26)).not.toContain(
      chatSystemPromptSection(v26, 'inline_blocks'),
    );
  });

  it('draws a growth chart once and keeps diagram nodes short', () => {
    const rule = text('visual_unasked');
    expect(rule).toContain('Never draw one for a simple fact or a one-line answer.');
    expect(rule).toContain('never both for the same data');
    expect(rule).toContain('gets a mermaid sequenceDiagram or flowchart before the numbered steps');
    expect(rule).toContain('Keep diagram and mind-map nodes to a few words');
    for (const key of ['inline_blocks', 'inline_blocks_without_artifacts']) {
      expect(text(key), key).toContain('or when the rule after this list calls for a visual');
    }
  });

  it('ends an email with a sign-off and a marked name placeholder when the name is unknown', () => {
    const cards = text('email_and_writing_cards');
    expect(cards).not.toContain('never a placeholder such as [Your name]');
    expect(cards).toContain(
      "End it with a sign-off and the user's name when you know it, otherwise a [Your name] placeholder",
    );
    expect(cards).toContain('leave To: empty rather than invent an address');
  });

  it('describes live lookups on a surface that cannot draw their cards', () => {
    const sent = body(
      turn('What can you do?', {
        productCapabilities: ['canChat'],
        liveCards: ['weather_lookup', 'stocks_lookup', 'currency_lookup', 'world_time_lookup'],
      }),
    );
    expect(sent).toContain(text('live_cards_heading'));
    for (const id of ['weather', 'stocks', 'currency', 'world_time']) {
      expect(sent, id).toContain(`- ${text(`live_card.${id}_lookup`)}`);
    }
    expect(sent).toContain('a lookup is answered in text');
    expect(text('live_card.weather_lookup')).toBe(
      'live weather for a place, stated with its source and time',
    );
  });

  it('leaves every earlier version unchanged', () => {
    for (const { version } of CHAT_SYSTEM_PROMPT_VERSIONS.filter((entry) => entry.version < 27)) {
      const sections = chatSystemPromptSections(version);
      expect(sections['visual_unasked'], `v${version}`).toBeUndefined();
      expect(sections['live_card.weather_lookup'], `v${version}`).toBeUndefined();
    }
  });
});
