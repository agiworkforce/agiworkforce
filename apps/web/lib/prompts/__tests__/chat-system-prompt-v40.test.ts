import { describe, expect, it } from 'vitest';

import {
  CHAT_SYSTEM_PROMPT_PINNED_VERSION,
  chatSystemPromptSections,
  serializeChatSystemPrompt,
} from '../chat-system-prompt';
import { promptReleaseChannel } from '../prompt-release';

const v39 = chatSystemPromptSections(39);
const v40 = chatSystemPromptSections(40);

const CHANGED_KEYS = ['settings_help_mobile', 'account_help_mobile'];

function without(
  sections: Readonly<Record<string, string>>,
  keys: readonly string[],
): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(sections).filter(([name]) => !keys.includes(name)));
}

describe('chat.system@40', () => {
  it('enters on internal, so the pin and customer traffic stay where they are', () => {
    expect(promptReleaseChannel('chat.system', 40)).toBe('internal');
    expect(CHAT_SYSTEM_PROMPT_PINNED_VERSION).toBe(26);
  });

  it('is v39 with only the two phone Settings lines changed', () => {
    for (const key of CHANGED_KEYS) expect(v40[key], key).not.toBe(v39[key]);
    expect(serializeChatSystemPrompt(without(v40, CHANGED_KEYS))).toBe(
      serializeChatSystemPrompt(without(v39, CHANGED_KEYS)),
    );
  });

  it('names the row that holds each phone page', () => {
    const settings = String(v40['settings_help_mobile']);
    expect(settings).toContain(
      'Under Customize: Memory for memory and past-chat search; Personalization',
    );
    expect(settings).toContain('Connectors for connected apps; and Capabilities');
    expect(settings).toContain('Under Data controls: Privacy for data and training controls.');
    const account = String(v40['account_help_mobile']);
    expect(account).toContain('point them to Account in Settings, which holds Usage');
    expect(account).toContain('listed as Plan or Subscription depending on the app version');
    expect(account).toContain('Help Center, in the menu behind the info button');
  });

  it('still serves a phone with the older Settings layout', () => {
    expect(v40['settings_help_mobile']).toContain('In an older app version these are rows');
    expect(v40['settings_help_mobile']).toContain('the search field at the top of Settings');
    expect(v40['account_help_mobile']).toContain('in an older app version, a row of Settings');
  });

  it('keeps the plan-locked opening the phone account line carries since v20', () => {
    expect(v40['account_help_mobile']).toMatch(
      /^Apart from the features listed as not on their plan/u,
    );
  });
});
