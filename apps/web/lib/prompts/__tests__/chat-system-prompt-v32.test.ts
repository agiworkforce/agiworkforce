import { describe, expect, it, vi } from 'vitest';
import {
  CONNECTOR_RELEASE_STATE,
  PRODUCT_NAMES,
  SELECTIVELY_RELEASED_CONNECTOR_IDS,
} from '@agiworkforce/types';
import type { SettingsNavGroupResolved } from '@agiworkforce/ui/settings-nav';

vi.mock('server-only', () => ({}));

import { chatSystemPromptSections, serializeChatSystemPrompt } from '../chat-system-prompt';
import {
  assembleChatSystemPrompt,
  asksAboutProduct,
  type ChatTurnState,
} from '../chat-system-prompt-assembly';
import { productFactValues } from '../product-facts';
import { promptReleaseChannel } from '../prompt-release';
import {
  STACKED_SECTION_HEADINGS,
  WEB_SETTINGS_NAV_GROUPS,
  webSettingsEntryHeldLabels,
} from '@/features/settings/components/web-settings-navigation';
import { estimateTokens } from '@agiworkforce/routing';

const v26 = chatSystemPromptSections(26);
const v31 = chatSystemPromptSections(31);
const v32 = chatSystemPromptSections(32);
const NOW = { utc: '2026-12-09T12:00:00.000Z' };

const GMAIL_QUESTION =
  'In this app, how do I connect my Gmail so you can read my email, and how do I see how much of my plan I have used?';

function turn(text: string, state: Partial<ChatTurnState> = {}): ChatTurnState {
  return {
    toolNames: ['web_search'],
    settingsGuidance: 'web',
    productCapabilities: ['canUseConnectors'],
    planLockedFeatures: [],
    productFacts: productFactValues({ settingsGuidance: 'web', connectorAccess: 'granted' }),
    setup: {
      chat: {
        savedChat: true,
        temporaryChat: false,
        memory: 'on',
        pastChats: true,
        project: 'none',
        projectChats: false,
        personalization: 'none',
        toolsSupported: true,
        connectors: 'off',
        skills: 'on',
      },
      tools: { memoryTools: true, fileSearchTools: false },
      temporaryChatRetentionDays: 30,
    },
    conversation: { userTexts: [text], assistantTexts: [], attachments: false },
    ...state,
  };
}

function rendered(text: string, state: Partial<ChatTurnState> = {}): string {
  const out = assembleChatSystemPrompt(v32, turn(text, state), NOW);
  return `${out.body}\n\n${out.guidance}`;
}

const ONLY_ADDED_OR_CHANGED = (key: string) =>
  key === 'personal_data' || key.startsWith('product_facts_');

describe('chat.system@32', () => {
  it('enters on internal, so the pin and customer traffic stay on v26', () => {
    expect(promptReleaseChannel('chat.system', 32)).toBe('internal');
  });

  it('is v31 apart from personal_data and the product facts lines', () => {
    const strip = (sections: Readonly<Record<string, string>>) =>
      Object.fromEntries(Object.entries(sections).filter(([key]) => !ONLY_ADDED_OR_CHANGED(key)));
    expect(serializeChatSystemPrompt(strip(v32))).toBe(serializeChatSystemPrompt(strip(v31)));
  });

  it('no longer tells the model to send a user to Connectors or blame their plan', () => {
    expect(v26['personal_data']).toContain('they can connect one in Settings, under Connectors');
    expect(v32['personal_data']).not.toContain('under Connectors');
    expect(v32['personal_data']).not.toContain('plan does not include');
    expect(v32['personal_data']).toContain('only as the product facts say');
  });

  it('answers the production Gmail question with Gmail named as not available yet', () => {
    const prompt = rendered(GMAIL_QUESTION);
    expect(prompt).toMatch(/Coming soon, so they cannot be connected yet: [^\n]*\bGmail\b/u);
    expect(prompt).toContain('give no steps for connecting it');
    expect(prompt).toContain('Prices are on the pricing page');
    expect(prompt).toContain('point them to Help in Settings');
    expect(prompt).toContain(PRODUCT_NAMES.chat);
    expect(prompt).not.toMatch(/\$\d/u);
  });

  it('leaves the facts out of an ordinary turn', () => {
    const prompt = rendered('Explain how photosynthesis works.');
    expect(prompt).not.toContain('Facts about this product');
  });

  it('keeps the facts small enough to ride on product questions', () => {
    const out = assembleChatSystemPrompt(v32, turn(GMAIL_QUESTION), NOW);
    const plain = assembleChatSystemPrompt(
      v32,
      turn(GMAIL_QUESTION, { productFacts: undefined }),
      NOW,
    );
    const cost = estimateTokens(out.guidance) - estimateTokens(plain.guidance);
    expect(cost).toBeGreaterThan(0);
    // About 410 tokens today, most of it the coming-soon list; it shrinks as apps are released.
    expect(cost).toBeLessThan(450);
  });

  it('sends no product facts through v26', () => {
    const out = assembleChatSystemPrompt(v26, turn(GMAIL_QUESTION), NOW);
    expect(`${out.body}${out.guidance}`).not.toContain('Facts about this product');
  });
});

describe('product facts come from the registries', () => {
  it('lists every connector the release registry has not released as coming soon', () => {
    const facts = productFactValues({ settingsGuidance: 'web', connectorAccess: 'granted' });
    if (CONNECTOR_RELEASE_STATE === 'released') {
      expect(facts.connectorsComingSoon).toBeUndefined();
      return;
    }
    expect(facts.connectorsComingSoon?.split(', ')).toContain('Gmail');
    expect(facts.connectorsConnectable?.split(', ')).toContain('Cloudflare');
    expect(SELECTIVELY_RELEASED_CONNECTOR_IDS).toContain('cloudflare');
  });

  it('moves a connector to available when it is released', () => {
    const released = new Set(['gmail']);
    const facts = productFactValues(
      { settingsGuidance: 'web', connectorAccess: 'granted' },
      {
        connectors: [
          { connectorId: 'gmail', name: 'Gmail' },
          { connectorId: 'slack', name: 'Slack' },
        ],
        releasedConnectorIds: [],
        isReleased: (id) => released.has(id),
        allReleased: false,
      },
    );
    expect(facts.connectorsConnectable).toBe('Gmail');
    expect(facts.connectorsComingSoon).toBe('Slack');
  });

  it('follows a renamed or moved Settings pane', () => {
    const moved: SettingsNavGroupResolved[] = WEB_SETTINGS_NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items
        .filter((item) => item.key !== 'connectors' && item.key !== 'skills')
        .map((item) =>
          item.key === 'plugins' ? { ...item, label: 'Plugins and connectors' } : item,
        ),
    }));
    const facts = productFactValues(
      { settingsGuidance: 'web', connectorAccess: 'granted' },
      { navGroups: moved },
    );
    expect(facts.connectorsPane).toBe('Settings, under Plugins and connectors');
    expect(facts.settingsSections).toContain('Plugins and connectors');
    expect(facts.settingsSections).not.toMatch(/\bConnectors\b/u);
  });

  it('names the web panes from the navigation the web app renders', () => {
    const facts = productFactValues({ settingsGuidance: 'web', connectorAccess: 'granted' });
    for (const item of WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items)) {
      expect(facts.settingsSections).toContain(item.label);
    }
  });

  it('says beside each entry which sections its pane holds, so none of them is lost', () => {
    const facts = productFactValues({ settingsGuidance: 'web', connectorAccess: 'granted' });
    for (const [label, key] of Object.entries(STACKED_SECTION_HEADINGS)) {
      const holder = WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find(
        (item) => item.key !== key && webSettingsEntryHeldLabels(item.key).includes(label),
      );
      if (!holder) continue;
      expect(facts.settingsSections).toMatch(
        new RegExp(`${holder.label} \\(holds [^)]*\\b${label}\\b[^)]*\\)`, 'u'),
      );
    }
    expect(facts.settingsSections).toContain('Account (holds Security)');
    expect(facts.settingsSections).toContain('Plugins (holds Connectors, Skills)');
  });

  it('adds nothing to a navigation the caller supplies unless the caller says what it holds', () => {
    const groups = WEB_SETTINGS_NAV_GROUPS.map((group) => ({ ...group }));
    const input = { settingsGuidance: 'web', connectorAccess: 'granted' } as const;
    expect(productFactValues(input, { navGroups: groups }).settingsSections).not.toContain(
      '(holds',
    );
    expect(
      productFactValues(input, {
        navGroups: groups,
        heldLabels: (key) => (key === 'account' ? ['Sign-in'] : []),
      }).settingsSections,
    ).toContain('Account (holds Sign-in)');
  });

  it('gives the phone no web pane names', () => {
    const facts = productFactValues({ settingsGuidance: 'mobile', connectorAccess: 'unavailable' });
    expect(facts.settingsSections).toBeUndefined();
    expect(facts.plans).toBeUndefined();
  });
});

describe('a product question', () => {
  it.each([
    GMAIL_QUESTION,
    'Which plan am I on?',
    'Where do I change my settings?',
    'What does this app cost?',
  ])('is recognised: %s', (text) => {
    expect(asksAboutProduct({ userTexts: [text], assistantTexts: [], attachments: false })).toBe(
      true,
    );
  });

  it.each(['Explain how photosynthesis works.', 'Plan a three day trip to Rome.'])(
    'is not raised by: %s',
    (text) => {
      expect(asksAboutProduct({ userTexts: [text], assistantTexts: [], attachments: false })).toBe(
        false,
      );
    },
  );
});
