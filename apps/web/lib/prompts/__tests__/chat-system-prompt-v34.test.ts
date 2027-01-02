import { describe, expect, it, vi } from 'vitest';
import { PRODUCT_NAMES } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import { COMING_SOON_LABEL, SURFACE_STATUS, type SurfaceStatusMap } from '@/lib/surface-status';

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

const v32 = chatSystemPromptSections(32);
const v33 = chatSystemPromptSections(33);
const v34 = chatSystemPromptSections(34);
const NOW = { utc: '2026-12-09T12:00:00.000Z' };

function turn(
  text: string,
  options: {
    guidance?: SettingsGuidance;
    access?: ProductConnectorAccess;
    planLocked?: readonly string[];
    capabilities?: readonly string[];
    conversation?: boolean;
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
    ...(options.conversation === false
      ? {}
      : { conversation: { userTexts: [text], assistantTexts: [], attachments: false } }),
  };
}

function rendered(
  sections: Readonly<Record<string, string>>,
  text: string,
  options: Parameters<typeof turn>[1] = {},
): string {
  const out = assembleChatSystemPrompt(sections, turn(text, options), NOW);
  return `${out.body}\n\n${out.guidance}`;
}

const FREE_WEB = {
  capabilities: [],
  planLocked: ['canUseConnectors'],
  access: 'paid_plan',
} as const;

describe('chat.system@34', () => {
  it('enters on internal, so the pin and customer traffic stay where they are', () => {
    expect(promptReleaseChannel('chat.system', 34)).toBe('internal');
  });

  it('changes only the plan-locked connectors and unreleased apps lines and adds the phone and add-on facts lines', () => {
    const changed = (key: string) =>
      key === 'plan_locked.canUseConnectors' ||
      key === 'product_facts_apps_coming_soon' ||
      key === 'connectors_not_on_plan_mobile' ||
      key === 'product_facts_connect_paid_mobile' ||
      key === 'product_facts_add_ons';
    const strip = (sections: Readonly<Record<string, string>>) =>
      Object.fromEntries(Object.entries(sections).filter(([key]) => !changed(key)));
    expect(serializeChatSystemPrompt(strip(v34))).toBe(serializeChatSystemPrompt(strip(v33)));
  });

  it('never tells a Free web user that a paid plan unlocks their mail, drive or calendar', () => {
    const prompt = rendered(v34, 'can you check my email?', FREE_WEB);

    expect(prompt).not.toContain('a request to read or use their drive, mail, calendar');
    expect(prompt).toContain('say what the product facts say about the app that holds them');
    expect(prompt).toMatch(/Coming soon as apps to connect in chat[^\n]*\bGmail\b/u);
  });

  it('tells a plan-locked phone account that a released app can be connected, naming no plan', () => {
    const prompt = rendered(v34, 'Can you connect my Airtable?', {
      ...FREE_WEB,
      guidance: 'mobile',
    });

    expect(prompt).toMatch(
      /Apps that can be connected, though their plan does not include connecting apps: [^\n]*\bAirtable\b/u,
    );
    expect(prompt).not.toContain('Apps a paid plan can connect');
    expect(prompt).not.toMatch(/^- Plans:/mu);
  });

  it('names no paid plan in the phone setup line for a plan-locked account', () => {
    const setupTurn = (guidance: SettingsGuidance): ChatTurnState => ({
      ...turn('Can you connect my Airtable?', { ...FREE_WEB, guidance }),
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
    });
    const text = (guidance: SettingsGuidance) => {
      const out = assembleChatSystemPrompt(v34, setupTurn(guidance), NOW);
      return `${out.body}\n${out.guidance}`;
    };

    expect(text('mobile')).toContain(String(v34['connectors_not_on_plan_mobile']));
    expect(text('mobile')).not.toContain(String(v34['connectors_not_on_plan']));
    expect(text('web')).toContain(String(v34['connectors_not_on_plan']));
  });

  it('keeps the phone without a connect line on the versions before it', () => {
    for (const sections of [v32, v33]) {
      const prompt = rendered(sections, 'Can you connect my Airtable?', {
        ...FREE_WEB,
        guidance: 'mobile',
      });
      expect(prompt).not.toMatch(/^- Apps [^\n]*\bAirtable\b/mu);
    }
  });

  it('tells an agent turn that connecting apps is not available here, not on this account', () => {
    const prompt = rendered(v34, 'How do I connect Airtable?', {
      capabilities: ['canUseImages'],
      access: 'unavailable',
    });

    expect(prompt).toContain('- Connecting apps is not available here.');
    expect(prompt).not.toContain('on this account');
  });

  it('names the Slack app apart from the Slack connector, on the phone too', () => {
    for (const guidance of ['web', 'mobile'] as const) {
      const prompt = rendered(v34, 'How do I add AGI to Slack?', { guidance });
      expect(prompt).toMatch(/^- Its own add-ons inside other products[^\n]*\bSlack app\b/mu);
      expect(prompt).toMatch(/Coming soon as apps to connect in chat[^\n]*\bSlack\b/u);
    }
  });
});

describe('the apps not publicly released', () => {
  const unreleased: SurfaceStatusMap = {
    ...SURFACE_STATUS,
    mobile: COMING_SOON_LABEL,
    desktop: COMING_SOON_LABEL,
  };

  it('are named in one sentence that holds for a tester already using one', () => {
    const facts = productFactValues(
      { settingsGuidance: 'web', connectorAccess: 'granted' },
      { surfaceStatus: unreleased },
    );
    const out = assembleChatSystemPrompt(
      v34,
      { ...turn('How do I use voice in AGI Mobile?'), productFacts: facts },
      NOW,
    );
    const prompt = `${out.body}\n\n${out.guidance}`;

    expect(prompt).toContain(
      `- Its apps not publicly released yet (coming soon): ${facts.productsComingSoon}. If the ` +
        'user asks how to get one, say it is coming soon and give no steps for getting it. If ' +
        'the user is already using one, for example as a tester, help them with it as usual.',
    );
    for (const name of [PRODUCT_NAMES.mobile, PRODUCT_NAMES.desktop]) {
      expect(facts.productsComingSoon?.split(', ')).toContain(name);
    }
  });

  it('read the same whichever app the turn comes from', () => {
    const lines = (['web', 'account', 'mobile'] as const).map((guidance) => {
      const out = assembleChatSystemPrompt(
        v34,
        {
          ...turn('How do I use voice in AGI Mobile?', { guidance }),
          productFacts: productFactValues(
            { settingsGuidance: guidance, connectorAccess: 'granted' },
            { surfaceStatus: unreleased },
          ),
        },
        NOW,
      );
      return `${out.body}\n\n${out.guidance}`
        .split('\n')
        .filter((line) => line.startsWith('- Its apps not publicly released yet'));
    });

    expect(lines[0]).toHaveLength(1);
    expect(lines[1]).toEqual(lines[0]);
    expect(lines[2]).toEqual(lines[0]);
  });
});

describe('when the product facts attach', () => {
  const facts = productFactValues({ settingsGuidance: 'web', connectorAccess: 'granted' });
  const asks = (text: string) =>
    asksAboutProduct({ userTexts: [text], assistantTexts: [], attachments: false }, facts);

  it.each([
    'Can you add Gmail?',
    'Can you add Slack?',
    'Can you use Gmail?',
    'Can you integrate with Gmail?',
    'integrate Airtable with my workspace',
    'Is Gmail supported?',
    'Search Gmail for the invoice',
    'Find the invoice in Gmail',
    'Summarize my Gmail',
    'Summarize my latest Gmail messages',
    'Can you check my Slack?',
    'Can you read my Gmail?',
    'check my gmail for the invoice',
    'Open my Google Drive',
    'Do you have access to Gmail?',
    'How do I add AGI to Slack?',
    'How do I add you to Slack so my team can message you there?',
    'Which plan am I on?',
    'Where do I change my settings?',
    'What does this app cost?',
    'add Gmail',
    'integrate Airtable',
    'Can you add Google Drive so you can find my budget spreadsheet?',
    'What can you connect to?',
    'Can you connect to other services?',
    'Which services can I connect?',
    'Can I connect other tools?',
    'When will Gmail be available?',
    'Is Gmail coming soon?',
    'Does Gmail work here?',
    'Where is Settings?',
    'What settings do you have?',
    'Which settings can I change?',
    'How do I set up the Slack app?',
    'How do I change my password?',
    'How do I turn on dark mode?',
    'Does the app work offline?',
  ])('on a question about this product: %s', (text) => {
    expect(asks(text)).toBe(true);
  });

  it.each([
    'Can you check my linear algebra homework?',
    'How do I open a box without a knife?',
    'How do I change my default browser in Windows settings?',
    'How do I turn on dark mode on my iPhone settings?',
    'My React app crashes when the app starts',
    'How do I use a for loop in Python?',
    'The cat is in the box on the shelf.',
    'Use square brackets for the list.',
    'Add linear interpolation between the points.',
    'Put the gifts in a box.',
    'What is linear regression?',
    'Explain the square root.',
    'How do I convert from linear to log scale?',
    'A model with linear and nonlinear layers',
    'I tend to slack.',
    'Paint the sign in neon and pink',
    'Switch to linear.',
    'How do I add Stripe to my React app?',
    'How do I deploy to Vercel?',
    'Add Datadog to my Express server',
    'How do I send events to Datadog?',
    'Use Cloudflare for DNS',
    'Design a logo in Airtable',
    'Explain how to use Airtable for project management',
    'How do I connect to a Postgres database?',
    'How do I change a flat tire on my bike?',
    'What settings should I use for night photos?',
  ])('not on an ordinary turn: %s', (text) => {
    expect(asks(text)).toBe(false);
  });

  it('attaches to a question about the user mail that names no app', () => {
    const out = assembleChatSystemPrompt(v34, turn('can you check my email?', FREE_WEB), NOW);
    expect(out.guidance).toContain(String(v34['product_facts_heading']));
  });

  it('stays off an ordinary turn', () => {
    const out = assembleChatSystemPrompt(
      v34,
      turn('Can you check my linear algebra homework?', FREE_WEB),
      NOW,
    );
    expect(`${out.body}\n${out.guidance}`).not.toContain(String(v34['product_facts_heading']));
  });
});
