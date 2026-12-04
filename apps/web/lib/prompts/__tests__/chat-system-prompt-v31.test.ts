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

const CHANGED_KEY = 'account_help_mobile';

function without(
  sections: Readonly<Record<string, string>>,
  key: string,
): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(sections).filter(([name]) => name !== key));
}

function planQuestion(settingsGuidance?: SettingsGuidance): ChatTurnState {
  return {
    toolNames: [],
    ...(settingsGuidance === undefined ? {} : { settingsGuidance }),
    conversation: {
      userTexts: ['Which plan am I on, and where can I see my usage?'],
      assistantTexts: [],
      attachments: false,
    },
  };
}

const NOW = { utc: '2026-12-03T12:00:00.000Z' };

describe('chat.system@31', () => {
  it('enters on internal, so the pin and customer traffic stay on v26', () => {
    expect(promptReleaseChannel('chat.system', 31)).toBe('internal');
  });

  it('is v26 outside the phone account help line', () => {
    expect(serializeChatSystemPrompt(without(v31, CHANGED_KEY))).toBe(
      serializeChatSystemPrompt(without(v26, CHANGED_KEY)),
    );
    expect(v31[CHANGED_KEY]).not.toBe(v26[CHANGED_KEY]);
  });

  it('names the phone plan section by both titles a build can give it', () => {
    const line = v31[CHANGED_KEY] ?? '';
    expect(line).toContain(
      'point them to Usage in Settings, or to the Settings section that shows their plan, ' +
        'listed as Plan or Subscription depending on the app version;',
    );
    expect(line).not.toContain('Usage or Subscription in Settings');
    expect(line).toContain('point them to Help Center in Settings');
  });

  it('names no store, website or way to buy', () => {
    expect(v31[CHANGED_KEY]).not.toMatch(
      /App Store|Google Play|\bweb\b|\bwebsite\b|\bstores?\b|\bbuy\b|\bpurchase|\bupgrade|\bcheckout\b/iu,
    );
  });

  it.each<SettingsGuidance | undefined>(['web', 'account', undefined])(
    'renders a turn with %s Settings guidance exactly as v26, as the eval harness renders it',
    (guidance) => {
      const before = assembleChatSystemPrompt(v26, planQuestion(guidance), NOW);
      const after = assembleChatSystemPrompt(v31, planQuestion(guidance), NOW);

      expect(after.body).toBe(before.body);
      expect(after.guidance).toBe(before.guidance);
    },
  );

  it('changes a phone turn by that one line', () => {
    const before = assembleChatSystemPrompt(v26, planQuestion('mobile'), NOW);
    const after = assembleChatSystemPrompt(v31, planQuestion('mobile'), NOW);

    expect(before.guidance).toContain(v26[CHANGED_KEY]);
    expect(after.guidance).toBe(
      before.guidance.replace(v26[CHANGED_KEY] ?? '', v31[CHANGED_KEY] ?? ''),
    );
    expect(after.body).toBe(before.body);
  });
});
