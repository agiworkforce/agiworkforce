import { describe, expect, it } from 'vitest';

import {
  CHAT_SYSTEM_PROMPT_PINNED_VERSION,
  chatSystemPromptSections,
  serializeChatSystemPrompt,
} from '../chat-system-prompt';
import { assembleChatSystemPrompt } from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const v41 = chatSystemPromptSections(41);
const v42 = chatSystemPromptSections(42);

const ADDED_KEYS = ['product_capability.canUseCouncil', 'plan_locked.canUseCouncil'];

function render(state: Parameters<typeof assembleChatSystemPrompt>[1]): string {
  return assembleChatSystemPrompt(v42, state, { utc: '2026-12-26T12:00:00.000Z' }).body;
}

describe('chat.system@42', () => {
  it('enters on internal, so the pin and customer traffic stay where they are', () => {
    expect(promptReleaseChannel('chat.system', 42)).toBe('internal');
    expect(CHAT_SYSTEM_PROMPT_PINNED_VERSION).toBe(26);
  });

  it('is v41 with only the two lines on Council added', () => {
    for (const key of ADDED_KEYS) expect(v41[key], key).toBeUndefined();
    expect(
      serializeChatSystemPrompt(
        Object.fromEntries(Object.entries(v42).filter(([name]) => !ADDED_KEYS.includes(name))),
      ),
    ).toBe(serializeChatSystemPrompt(v41));
  });

  it('says the user starts a council, from the composer, and the assistant cannot', () => {
    const body = render({ toolNames: [], productCapabilities: ['canChat', 'canUseCouncil'] });

    expect(body).toContain('only the user can start it');
    expect(body).toContain('choosing Council from the + menu in the composer');
    expect(body).toContain('never start one or say you did');
  });

  it('names it as outside the plan where the plan leaves it out, and is silent where it is closed', () => {
    const locked = render({
      toolNames: [],
      productCapabilities: ['canChat'],
      planLockedFeatures: ['canUseCouncil'],
    });
    const closed = render({
      toolNames: [],
      productCapabilities: ['canChat'],
      planLockedFeatures: [],
    });

    expect(locked).toContain('- Council, where several models work on one request as a team');
    expect(locked).not.toContain('only the user can start it');
    expect(closed).not.toContain('Council');
  });
});
