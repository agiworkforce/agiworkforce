import { describe, expect, it } from 'vitest';

import {
  CHAT_SYSTEM_PROMPT_PINNED_VERSION,
  chatSystemPromptSections,
  serializeChatSystemPrompt,
} from '../chat-system-prompt';
import { promptReleaseChannel } from '../prompt-release';

const v40 = chatSystemPromptSections(40);
const v41 = chatSystemPromptSections(41);

const CHANGED_KEYS = ['product_capability.canUseAgiWork', 'plan_locked.canUseAgiWork'];

function without(
  sections: Readonly<Record<string, string>>,
  keys: readonly string[],
): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(sections).filter(([name]) => !keys.includes(name)));
}

describe('chat.system@41', () => {
  it('enters on internal, so the pin and customer traffic stay where they are', () => {
    expect(promptReleaseChannel('chat.system', 41)).toBe('internal');
    expect(CHAT_SYSTEM_PROMPT_PINNED_VERSION).toBe(26);
  });

  it('is v40 with only the two lines on multi-step tasks changed', () => {
    for (const key of CHANGED_KEYS) expect(v41[key], key).not.toBe(v40[key]);
    expect(serializeChatSystemPrompt(without(v41, CHANGED_KEYS))).toBe(
      serializeChatSystemPrompt(without(v40, CHANGED_KEYS)),
    );
  });

  it('names no separate product and says how a task starts', () => {
    for (const key of CHANGED_KEYS) expect(v41[key]).not.toMatch(/AGI Work\b/u);
    expect(v41['product_capability.canUseAgiWork']).toContain(
      'when the user asks for one in the chat',
    );
  });
});
