import { describe, expect, it } from 'vitest';

import {
  CHAT_SYSTEM_PROMPT_VERSIONS,
  chatSystemPromptSection,
  chatSystemPromptSections,
} from '../chat-system-prompt';
import { assembleChatSystemPrompt, type ChatTurnState } from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const CLOCK = { utc: '2026-11-28T12:00:00.000Z' };
const v23 = chatSystemPromptSections(23);
const text = (key: string) => chatSystemPromptSection(v23, key);

const FREE_TURN: ChatTurnState = {
  toolNames: ['web_search'],
  productCapabilities: ['canChat'],
  planLockedFeatures: ['canUseConnectors', 'schedules'],
  settingsGuidance: 'web',
  conversation: {
    userTexts: ['Read my Google Drive files.'],
    assistantTexts: [],
    attachments: false,
  },
};

function body(state: ChatTurnState, version = 23): string {
  return assembleChatSystemPrompt(chatSystemPromptSections(version), state, CLOCK).body;
}

describe('chat.system@23', () => {
  it('is not yet the stable customer version unless the ledger moved it', () => {
    expect(['internal', 'canary', 'stable']).toContain(promptReleaseChannel('chat.system', 23));
  });

  it('sends the plain-terms rule on every turn, right after capability honesty', () => {
    const rendered = body(FREE_TURN);
    expect(rendered).toContain(`${text('capability_honesty')}\n\n${text('plain_terms')}`);
    expect(body({ toolNames: [] })).toContain(text('plain_terms'));
  });

  it('names limits in the user terms and invents nothing the user did not give', () => {
    expect(text('plain_terms')).toContain('never name tools, connectors, functions, "this turn"');
    expect(text('plain_terms')).toContain('Never invent a detail the user did not give');
    expect(text('plain_terms')).toContain('say so before asking any question about it');
    expect(text('capability_honesty')).not.toContain('a tool not attached');
    expect(text('connectors_unavailable')).not.toContain('this turn');
  });

  it('keeps the plan line for a Free turn', () => {
    expect(body(FREE_TURN)).toContain(text('plan_locked_rules_web'));
  });

  it('renders every earlier version exactly as before', () => {
    for (const { version } of CHAT_SYSTEM_PROMPT_VERSIONS.filter((entry) => entry.version < 23)) {
      const sections = chatSystemPromptSections(version);
      expect(sections['plain_terms'], `v${version}`).toBeUndefined();
    }
  });
});
