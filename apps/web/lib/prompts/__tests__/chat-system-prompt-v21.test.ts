import { describe, expect, it } from 'vitest';

import {
  CHAT_SYSTEM_PROMPT_VERSIONS,
  chatSystemPromptSection,
  chatSystemPromptSections,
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
const v21 = chatSystemPromptSections(21);
const text = (key: string, values: Record<string, string> = {}) =>
  chatSystemPromptSection(v21, key, values);

function asked(message: string, assistantTexts: string[] = []): ChatTurnConversation {
  return { userTexts: [message], assistantTexts, attachments: false };
}

const WEB_TURN: ChatTurnState = {
  toolNames: [],
  artifactMarkers: MARKERS,
  richInlineBlocks: true,
  artifactApps: true,
  writingCards: true,
  sourceLinks: true,
  settingsGuidance: 'web',
  productCapabilities: ['canChat', 'canUploadFiles', 'canUseWebSearch'],
  planLockedFeatures: ['canUseConnectors', 'schedules'],
  liveCards: ['weather'],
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

function body(state: ChatTurnState, version = 21): string {
  return assembleChatSystemPrompt(chatSystemPromptSections(version), state, CLOCK).body;
}

function guidance(state: ChatTurnState, version = 21): string {
  return assembleChatSystemPrompt(chatSystemPromptSections(version), state, CLOCK).guidance;
}

/** Everything the turn is told: the cached body and the guidance after the cache boundary. */
function sent(state: ChatTurnState, version = 21): string {
  return [body(state, version), guidance(state, version)].join('\n\n');
}

const INLINE = text('inline_blocks');
const WRITING = text('email_and_writing_cards');
const ARTIFACTS = text('artifacts', {
  htmlMarker: MARKERS.html,
  reactMarker: MARKERS.react,
  mermaidMarker: MARKERS.mermaid,
});
const OVERVIEW = text('product_capabilities_rules');
const PERSONAL = text('personal_data');
const SETTINGS = text('settings_help_web');
const IDENTITY = text('identity_rules');

describe('chat.system@21', () => {
  it('enters on internal until a measured advance', () => {
    expect(promptReleaseChannel('chat.system', 21)).not.toBe('stable');
  });

  it('renders every earlier version exactly as before when a turn carries its conversation', () => {
    const withConversation = { ...WEB_TURN, conversation: asked('What is 17 times 23?') };
    for (const { version } of CHAT_SYSTEM_PROMPT_VERSIONS.filter((entry) => entry.version < 21)) {
      expect(body(withConversation, version), `v${version}`).toBe(body(WEB_TURN, version));
    }
  });

  it('sends every section to a caller that passes no conversation', () => {
    const all = body(WEB_TURN);
    for (const block of [INLINE, WRITING, ARTIFACTS, OVERVIEW, PERSONAL, SETTINGS, IDENTITY]) {
      expect(all).toContain(block);
    }
  });

  it('keeps a plain turn to the stable sections, the safety limits and the plan line', () => {
    const plain = sent({ ...WEB_TURN, conversation: asked('What is 17 multiplied by 23?') });
    for (const block of [INLINE, WRITING, ARTIFACTS, OVERVIEW, PERSONAL, SETTINGS, IDENTITY]) {
      expect(plain).not.toContain(block);
    }
    expect(plain).toContain(text('safety_limits'));
    expect(plain).toContain(text('refusal_style'));
    expect(plain).toContain(text('plan_locked_rules_web'));
    expect(plain).not.toContain(text('turn_guidance'));
  });

  it('keeps the cached body the same whatever the wording asks for, and sends the rest as guidance', () => {
    const plainTurn = { ...WEB_TURN, conversation: asked('What is 17 multiplied by 23?') };
    const emailTurn = { ...WEB_TURN, conversation: asked('Draft an email to my landlord') };
    expect(body(emailTurn)).toBe(body(plainTurn));
    expect(guidance(plainTurn)).toBe('');
    expect(guidance(emailTurn)).toContain(text('turn_guidance'));
    expect(guidance(emailTurn)).toContain(WRITING);
    expect(body(emailTurn)).not.toContain(WRITING);
  });

  it.each([
    ['Draw a flowchart of how a pull request goes from opened to merged.', INLINE],
    ['make a calculator', ARTIFACTS],
    ['Draft a short email to my landlord about the heater.', WRITING],
    ['who built you, and what model are you?', IDENTITY],
    ['what can you do in this session?', OVERVIEW],
    ['do i have any interviews this week.', PERSONAL],
    ['Did anyone email me about the lease?', SETTINGS],
    ['please forget what I told you about my boss', SETTINGS],
  ])('attaches what %s needs', (message, block) => {
    expect(sent({ ...WEB_TURN, conversation: asked(message) })).toContain(block);
  });

  it('keeps artifact and block rules for a follow-up to a reply that held a block', () => {
    const followUp = sent({
      ...WEB_TURN,
      conversation: asked('make it blue', ['```html\n<!-- @artifact -->\n<p>hi</p>\n```']),
    });
    expect(followUp).toContain(ARTIFACTS);
    expect(followUp).toContain(INLINE);
  });

  it('keeps a section for the rest of the conversation once a request called for it', () => {
    const later = sent({
      ...WEB_TURN,
      conversation: {
        userTexts: ['Draft an email to my landlord', 'shorter please'],
        assistantTexts: ['Here you go.'],
        attachments: false,
      },
    });
    expect(later).toContain(WRITING);
  });

  it('sends every section to a message the patterns cannot read', () => {
    const french = sent({
      ...WEB_TURN,
      conversation: asked('Écris-moi un courriel à mon propriétaire'),
    });
    for (const block of [INLINE, WRITING, ARTIFACTS, OVERVIEW, PERSONAL]) {
      expect(french).toContain(block);
    }
  });

  it('sends the document rules when the turn has attachments', () => {
    expect(
      sent({
        ...WEB_TURN,
        conversation: {
          userTexts: ['summarise this please'],
          assistantTexts: [],
          attachments: true,
        },
      }),
    ).toContain(text('user_documents'));
  });

  it('tells search never to run for drawing something known, and dates lookups only with search', () => {
    expect(text('search')).toContain(
      'Drawing or diagramming something you already know, such as a flowchart, never needs a search.',
    );
    const conversation = asked('What is the latest Node.js release?');
    expect(sent({ ...WEB_TURN, toolNames: ['web_search'], conversation })).toContain(
      text('sourcing_lookups'),
    );
    expect(sent({ ...WEB_TURN, conversation })).not.toContain(text('sourcing_lookups'));
  });
});

describe('turnNeeds', () => {
  it.each([
    ['Can you sketch a diagram of our deploy pipeline?', 'visual'],
    ['Build me a tip calculator', 'artifacts'],
    ['Rewrite this LinkedIn post so it sounds warmer', 'writing'],
    ['Which model is answering me?', 'identity'],
    ['What else can you do?', 'capabilities'],
    ['Check my calendar for Friday', 'personal'],
    ['How do I turn memory off?', 'setup'],
    ['Here is my CV, tighten it up', 'documents'],
  ] as const)('reads %s as needing %s', (message, need) => {
    expect(turnNeeds(asked(message)).has(need)).toBe(true);
  });

  it('reads a plain question as needing none of them', () => {
    expect([...turnNeeds(asked('How many minutes are in 3.5 hours?'))]).toEqual([]);
  });
});
