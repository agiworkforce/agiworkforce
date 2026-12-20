import { describe, expect, it } from 'vitest';

import { chatSystemPromptSections, serializeChatSystemPrompt } from '../chat-system-prompt';
import { promptReleaseChannel } from '../prompt-release';

const v37 = chatSystemPromptSections(37);
const v38 = chatSystemPromptSections(38);

const CHANGED_KEYS = ['settings_help_web', 'settings_help_account'];

function without(
  sections: Readonly<Record<string, string>>,
  keys: readonly string[],
): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(sections).filter(([name]) => !keys.includes(name)));
}

function names(text: string | undefined, label: string): boolean {
  return new RegExp(`\\b${label}\\b`, 'u').test(text ?? '');
}

describe('chat.system@38', () => {
  it('enters on internal, so the pin and customer traffic stay where they are', () => {
    expect(promptReleaseChannel('chat.system', 38)).toBe('internal');
  });

  it('is v37 with only the web and account Settings guidance changed', () => {
    for (const key of CHANGED_KEYS) expect(v38[key], key).not.toBe(v37[key]);
    expect(serializeChatSystemPrompt(without(v38, CHANGED_KEYS))).toBe(
      serializeChatSystemPrompt(without(v37, CHANGED_KEYS)),
    );
  });

  it('sends connected apps and skills to Plugins and names no Connectors or Skills entry', () => {
    for (const key of CHANGED_KEYS) {
      expect(v38[key], key).toContain('Plugins for connected apps');
      expect(names(v38[key], 'Connectors'), key).toBe(false);
      expect(names(v38[key], 'Skills'), key).toBe(false);
      expect(names(v37[key], 'Connectors'), `v37 ${key}`).toBe(true);
    }
    expect(v38['settings_help_web']).toContain('Plugins for connected apps, skills and plugins');
    expect(v38['settings_help_account']).toContain('Plugins for connected apps and skills');
  });

  it('keeps the phone guidance, whose Settings still has a Connectors screen', () => {
    expect(v38['settings_help_mobile']).toBe(v37['settings_help_mobile']);
    expect(names(v38['settings_help_mobile'], 'Connectors')).toBe(true);
  });

  it('keeps the account guidance pointing to the web app', () => {
    expect(v38['settings_help_account']).toContain('in Settings in the AGI Workforce web app');
    expect(v38['settings_help_web']).toContain('General under Settings');
  });
});
