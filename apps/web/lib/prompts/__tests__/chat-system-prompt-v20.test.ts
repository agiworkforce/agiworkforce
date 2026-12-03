import { describe, expect, it } from 'vitest';

import { BILLING_PLAN_PRICING } from '@agiworkforce/types';

import {
  CHAT_SYSTEM_PROMPT_VERSIONS,
  chatSystemPromptSection,
  chatSystemPromptSections,
} from '../chat-system-prompt';
import {
  assembleChatSystemPrompt,
  type ChatTurnState,
  type SettingsGuidance,
} from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const CLOCK = { utc: '2026-11-27T12:00:00.000Z' };
const MARKERS = { html: '<!-- @artifact -->', react: '// @artifact', mermaid: '%% @artifact' };
const v20 = chatSystemPromptSections(20);
const text = (key: string) => chatSystemPromptSection(v20, key);

const FREE_LOCKED = ['canUseImages', 'canUseConnectors', 'schedules'];

const FREE_WEB_TURN: ChatTurnState = {
  toolNames: ['execute_code', 'web_search'],
  artifactMarkers: MARKERS,
  richInlineBlocks: true,
  artifactApps: true,
  writingCards: true,
  settingsGuidance: 'web',
  productCapabilities: ['canChat', 'canUploadFiles', 'canUseWebSearch', 'canUseCloudExecution'],
  planLockedFeatures: FREE_LOCKED,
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

function body(version: number, state: ChatTurnState): string {
  return assembleChatSystemPrompt(chatSystemPromptSections(version), state, CLOCK).body;
}

function withGuidance(guidance: SettingsGuidance): ChatTurnState {
  return { ...FREE_WEB_TURN, settingsGuidance: guidance };
}

describe('chat.system@20', () => {
  it('enters on internal, so customers keep the pinned version until a measured advance', () => {
    expect(promptReleaseChannel('chat.system', 20)).toBe('internal');
  });

  it('renders every earlier version exactly as before when a turn carries plan facts', () => {
    const { planLockedFeatures: _locked, ...withoutPlanFacts } = FREE_WEB_TURN;
    for (const { version } of CHAT_SYSTEM_PROMPT_VERSIONS.filter((entry) => entry.version < 20)) {
      expect(body(version, FREE_WEB_TURN), `v${version}`).toBe(body(version, withoutPlanFacts));
    }
  });

  it('lists what a Free plan leaves out under the product overview', () => {
    const rendered = body(20, FREE_WEB_TURN);
    const block = [
      text('plan_locked_heading'),
      `- ${text('plan_locked.canUseImages')}`,
      `- ${text('plan_locked.canUseConnectors')}`,
      `- ${text('plan_locked.schedules')}`,
    ].join('\n');
    expect(rendered).toContain(`${block}\n\n${text('plan_locked_rules_web')}`);
    expect(rendered.indexOf(block)).toBeGreaterThan(
      rendered.indexOf(text('product_capabilities_rules')),
    );
  });

  it('sends no plan section when the plan leaves nothing out or the overview is not sent', () => {
    const rendered = body(20, { ...FREE_WEB_TURN, planLockedFeatures: [] });
    expect(rendered).not.toContain(text('plan_locked_heading'));
    const { productCapabilities: _capabilities, ...noOverview } = FREE_WEB_TURN;
    expect(body(20, noOverview)).not.toContain(text('plan_locked_heading'));
  });

  it('drops a feature id the version has no line for', () => {
    const rendered = body(20, { ...FREE_WEB_TURN, planLockedFeatures: ['canUseTerminal'] });
    expect(rendered).not.toContain(text('plan_locked_heading'));
  });

  it('answers a request for a left-out feature in one line with the upgrade place', () => {
    const rules = text('plan_locked_rules_web');
    expect(rules).toContain('one short sentence that their plan does not include it');
    expect(rules).toContain('Upgrade plan in Settings, under Billing');
    expect(rules).toContain('Never say or imply it is connected, set up or done');
    expect(text('plan_locked.canUseConnectors')).toContain('never promise a particular one');
  });

  it('points to the web app from other surfaces and to no upgrade on the phone', () => {
    expect(body(20, withGuidance('account'))).toContain(text('plan_locked_rules_account'));
    expect(text('plan_locked_rules_account')).toContain('in the AGI Workforce web app');
    const mobile = body(20, withGuidance('mobile'));
    expect(mobile).toContain(text('plan_locked_rules_mobile'));
    expect(text('plan_locked_rules_mobile')).not.toMatch(/Upgrade plan|Billing/u);
    expect(text('plan_locked_rules_mobile')).toContain(
      'point to no purchase, upgrade, plan or price',
    );
  });

  it('names no plan or price in what it says about the plan', () => {
    const labels = Object.values(BILLING_PLAN_PRICING).map((pricing) => pricing.label);
    const planText = Object.keys(v20)
      .filter((key) => key.startsWith('plan_locked'))
      .map((key) => text(key))
      .join('\n');
    for (const label of labels) {
      expect(planText, label).not.toMatch(new RegExp(`\\b${label}\\b`, 'u'));
    }
    expect(planText).not.toMatch(/[$€£]\s?\d/u);
  });

  it('lets the overview mention what the plan leaves out only when asked', () => {
    const rules = text('product_capabilities_rules');
    expect(rules).not.toContain('Never mention anything the list leaves out.');
    expect(rules).toContain('raise one their plan leaves out only when the user asks for it');
  });

  it('no longer tells a Free turn that connected apps are out of their reach', () => {
    expect(text('connectors_unavailable')).not.toContain('cannot change that');
    expect(text('personal_data')).toContain('when connecting apps is not on their plan');
    for (const key of ['account_help_web', 'account_help_mobile', 'account_help_account']) {
      expect(text(key)).toMatch(
        /^Apart from the features listed as not on their plan, you cannot see/u,
      );
    }
  });

  it('keeps code runs off creative text and short counts unless asked', () => {
    const codeExecution = text('code_execution');
    expect(codeExecution).toContain(
      'Use it when the answer depends on running something. Do not run code to write or check ' +
        'creative text such as a poem or story, or to count syllables, words or letters in a ' +
        'short text, unless the user asks you to.',
    );
    expect(body(20, FREE_WEB_TURN)).toContain(codeExecution);
  });
});
