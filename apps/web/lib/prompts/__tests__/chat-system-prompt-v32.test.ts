import { describe, expect, it } from 'vitest';

import { chatSystemPromptSections, serializeChatSystemPrompt } from '../chat-system-prompt';
import {
  assembleChatSystemPrompt,
  type ChatTurnState,
  type SettingsGuidance,
} from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const v26 = chatSystemPromptSections(26);
const v31 = chatSystemPromptSections(31);
const v32 = chatSystemPromptSections(32);

const CHANGED_KEYS = ['settings_help_mobile', 'account_help_mobile'] as const;

function without(
  sections: Readonly<Record<string, string>>,
  keys: readonly string[],
): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(sections).filter(([name]) => !keys.includes(name)));
}

function settingsQuestion(settingsGuidance?: SettingsGuidance): ChatTurnState {
  return {
    toolNames: [],
    ...(settingsGuidance === undefined ? {} : { settingsGuidance }),
    conversation: {
      userTexts: ['Where do I turn off memory, and where can I see my usage?'],
      assistantTexts: [],
      attachments: false,
    },
  };
}

const NOW = { utc: '2026-12-04T12:00:00.000Z' };

describe('chat.system@32', () => {
  it('enters on internal, so the pin and customer traffic stay on v26', () => {
    expect(promptReleaseChannel('chat.system', 32)).toBe('internal');
  });

  it('is v31 outside the two phone Settings lines', () => {
    expect(serializeChatSystemPrompt(without(v32, CHANGED_KEYS))).toBe(
      serializeChatSystemPrompt(without(v31, CHANGED_KEYS)),
    );
    for (const key of CHANGED_KEYS) expect(v32[key]).not.toBe(v31[key]);
  });

  it('names the home row that holds each phone Settings page, for old and new builds', () => {
    const settings = v32['settings_help_mobile'] ?? '';
    expect(settings).toContain('Under Customize: Memory for memory and past-chat search;');
    expect(settings).toContain('Under Data controls: Privacy for data and training controls.');
    expect(settings).toContain('In an older app version these are rows of Settings itself');
    expect(settings).toContain('the search field at the top of Settings finds each by name');

    const account = v32['account_help_mobile'] ?? '';
    expect(account).toContain('point them to Account in Settings, which holds Usage');
    expect(account).toContain('listed as Plan or Subscription depending on the app version');
    expect(account).toContain('point them to Help Center, in the menu behind the info button');
  });

  it('keeps v31 naming no store, website or way to buy', () => {
    expect(v32['account_help_mobile']).not.toMatch(
      /App Store|Google Play|\bweb\b|\bwebsite\b|\bstores?\b|\bbuy\b|\bpurchase|\bupgrade|\bcheckout\b/iu,
    );
  });

  it.each<SettingsGuidance | undefined>(['web', 'account', undefined])(
    'renders a turn with %s Settings guidance exactly as v26, as the eval harness renders it',
    (guidance) => {
      const before = assembleChatSystemPrompt(v26, settingsQuestion(guidance), NOW);
      const after = assembleChatSystemPrompt(v32, settingsQuestion(guidance), NOW);

      expect(after.body).toBe(before.body);
      expect(after.guidance).toBe(before.guidance);
    },
  );

  it('changes a phone turn by those two lines only', () => {
    const before = assembleChatSystemPrompt(v31, settingsQuestion('mobile'), NOW);
    const after = assembleChatSystemPrompt(v32, settingsQuestion('mobile'), NOW);

    let expected = before.guidance;
    for (const key of CHANGED_KEYS) {
      expect(before.guidance).toContain(v31[key]);
      expected = expected.replace(v31[key] ?? '', v32[key] ?? '');
    }
    expect(after.guidance).toBe(expected);
    expect(after.body).toBe(before.body);
  });
});
