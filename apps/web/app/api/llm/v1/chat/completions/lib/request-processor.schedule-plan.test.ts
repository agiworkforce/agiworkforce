import { describe, expect, it } from 'vitest';

import {
  CHAT_SYSTEM_PROMPT_ID,
  CHAT_SYSTEM_PROMPT_PINNED_VERSION,
} from '@/lib/prompts/chat-system-prompt';

import { planWithholdsScheduleTool } from './request-processor';

const PLAN_AWARE = { variants: { [CHAT_SYSTEM_PROMPT_ID]: 20 } };
const WITHOUT_PLAN_FACTS = { variants: { [CHAT_SYSTEM_PROMPT_ID]: 6 } };

describe('the schedule tool on a plan without scheduled tasks', () => {
  it('is withheld when the prompt itself says the plan leaves schedules out', () => {
    expect(planWithholdsScheduleTool('free', PLAN_AWARE)).toBe(true);
    // Scheduled tasks start at Premium (owner decision 2026-12-01).
    expect(planWithholdsScheduleTool('basic', PLAN_AWARE)).toBe(true);
  });

  it('stays offered under a prompt without plan facts, so its own plan refusal still answers', () => {
    expect(planWithholdsScheduleTool('free', WITHOUT_PLAN_FACTS)).toBe(false);
    expect(planWithholdsScheduleTool('free', {})).toBe(CHAT_SYSTEM_PROMPT_PINNED_VERSION >= 20);
  });

  it('stays offered to a plan that includes scheduled tasks', () => {
    for (const tier of ['premium', 'max', 'ultra']) {
      expect(planWithholdsScheduleTool(tier, PLAN_AWARE), tier).toBe(false);
    }
  });
});
