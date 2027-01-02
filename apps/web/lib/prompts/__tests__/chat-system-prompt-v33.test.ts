import { describe, expect, it, vi } from 'vitest';
import { PRODUCT_NAMES } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import { chatSystemPromptSections, serializeChatSystemPrompt } from '../chat-system-prompt';
import {
  assembleChatSystemPrompt,
  asksAboutProduct,
  type ChatTurnState,
  type ProductConnectorAccess,
  type SettingsGuidance,
} from '../chat-system-prompt-assembly';
import { productFactValues } from '../product-facts';
import { promptReleaseChannel } from '../prompt-release';
import { SURFACE_STATUS, UNRELEASED_SURFACES } from '@/lib/surface-status';

const v32 = chatSystemPromptSections(32);
const v33 = chatSystemPromptSections(33);
const NOW = { utc: '2026-12-09T12:00:00.000Z' };

const GMAIL_QUESTION =
  'In this app, how do I connect my Gmail so you can read my email, and how do I see how much of my plan I have used?';

const UNRELEASED_APP_NAMES: Readonly<Record<string, string>> = {
  desktop: PRODUCT_NAMES.desktop,
  mobile: PRODUCT_NAMES.mobile,
};

function turn(
  text: string,
  options: {
    guidance?: SettingsGuidance;
    access?: ProductConnectorAccess;
    planLocked?: readonly string[];
    capabilities?: readonly string[] | undefined;
  } = {},
): ChatTurnState {
  const guidance = options.guidance ?? 'web';
  return {
    toolNames: ['web_search'],
    settingsGuidance: guidance,
    ...(options.capabilities === undefined ? {} : { productCapabilities: options.capabilities }),
    planLockedFeatures: options.planLocked ?? [],
    productFacts: productFactValues({
      settingsGuidance: guidance,
      connectorAccess: options.access ?? 'granted',
    }),
    conversation: { userTexts: [text], assistantTexts: [], attachments: false },
  };
}

function rendered(text: string, options: Parameters<typeof turn>[1] = {}): string {
  const out = assembleChatSystemPrompt(v33, turn(text, options), NOW);
  return `${out.body}\n\n${out.guidance}`;
}

describe('chat.system@33', () => {
  it('enters on internal, so the pin and customer traffic stay where they are', () => {
    expect(promptReleaseChannel('chat.system', 33)).toBe('internal');
  });

  it('changes only the plan-locked connector lines and the product facts lines from v32', () => {
    const changed = (key: string) =>
      key === 'plan_locked.canUseConnectors' ||
      key === 'connectors_not_on_plan' ||
      key.startsWith('product_facts_');
    const strip = (sections: Readonly<Record<string, string>>) =>
      Object.fromEntries(Object.entries(sections).filter(([key]) => !changed(key)));
    expect(serializeChatSystemPrompt(strip(v33))).toBe(serializeChatSystemPrompt(strip(v32)));
  });

  it('never tells a Free user that an upgrade adds Gmail, which is coming soon on every plan', () => {
    const prompt = rendered(GMAIL_QUESTION, {
      capabilities: [],
      planLocked: ['canUseConnectors'],
      access: 'paid_plan',
    });

    expect(prompt).toMatch(/Coming soon as apps to connect in chat[^\n]*\bGmail\b/u);
    expect(prompt).toContain('never put it down to their plan or offer an upgrade for it');
    expect(prompt).toMatch(
      /Apps a paid plan can connect, in Settings, under [^:]+: [^\n]*Cloudflare/u,
    );
    expect(prompt).not.toContain('No app can be connected');
  });

  it('lists only released apps as available and the rest as coming soon', () => {
    const facts = productFactValues({ settingsGuidance: 'web', connectorAccess: 'granted' });
    for (const surface of UNRELEASED_SURFACES) {
      const name = UNRELEASED_APP_NAMES[surface];
      if (!name) continue;
      expect(facts.productNames.split(', ')).not.toContain(name);
      expect(facts.productsComingSoon?.split(', ')).toContain(name);
    }
    expect(facts.productNames.split(', ')).toContain(PRODUCT_NAMES.chat);
  });

  it('follows the release registry when an app is released', () => {
    const facts = productFactValues(
      { settingsGuidance: 'web', connectorAccess: 'granted' },
      { surfaceStatus: { ...SURFACE_STATUS, mobile: 'Available now' } },
    );
    expect(facts.productNames.split(', ')).toContain(PRODUCT_NAMES.mobile);
  });

  it('gives the phone no plans or pricing line', () => {
    const prompt = rendered(GMAIL_QUESTION, { guidance: 'mobile' });
    expect(prompt).not.toContain('Prices are on the pricing page');
    expect(prompt).not.toMatch(/^- Plans:/mu);
  });

  it('gives a plan-locked phone account no line about what a paid plan connects', () => {
    const prompt = rendered(GMAIL_QUESTION, {
      guidance: 'mobile',
      capabilities: [],
      planLocked: ['canUseConnectors'],
      access: 'paid_plan',
    });
    expect(prompt).not.toContain('Apps a paid plan can connect');
    expect(prompt).toMatch(/Coming soon as apps to connect in chat[^\n]*\bGmail\b/u);
  });

  it('claims nothing about connecting when the caller does not know the account', () => {
    const prompt = rendered(GMAIL_QUESTION, { access: 'unknown' });
    expect(prompt).not.toContain('Connecting apps is not available here');
    expect(prompt).not.toContain('Apps the user can connect now');
    expect(prompt).toMatch(/Coming soon as apps to connect in chat[^\n]*\bGmail\b/u);
  });

  it('scopes the closing rule to this product and names no single help pane', () => {
    const rule = v33['product_facts_rule'] ?? '';
    expect(rule).toContain('Never describe a screen, menu, flow or step of this product');
    expect(rule).not.toContain('Help in Settings');
  });

  it('says the coming-soon list is about connecting an app as a data source', () => {
    expect(v33['product_facts_coming_soon']).toContain('not about any separate app of ours');
  });
});

describe('a question that names an app it wants to use', () => {
  const facts = productFactValues({ settingsGuidance: 'web', connectorAccess: 'granted' });
  const asks = (text: string) =>
    asksAboutProduct({ userTexts: [text], assistantTexts: [], attachments: false }, facts);

  it.each(['Can you read my Gmail?', 'check my gmail for the invoice', 'Open my Google Drive'])(
    'attaches the facts: %s',
    (text) => {
      expect(asks(text)).toBe(true);
    },
  );

  it.each(['Put the gifts in a box.', 'What is linear regression?', 'Explain the square root.'])(
    'leaves an ordinary sentence alone: %s',
    (text) => {
      expect(asks(text)).toBe(false);
    },
  );
});
