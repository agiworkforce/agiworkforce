import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { OUT_TOKENS, TOKENS } from '../usage-aggregation';

describe('usage token columns', () => {
  it('read the camelCase keys that settlement writes, then the older snake_case ones', () => {
    for (const key of ['inputTokens', 'input_tokens', 'promptTokens', 'prompt_tokens']) {
      expect(TOKENS).toContain(`usage->>'${key}'`);
    }
    for (const key of ['outputTokens', 'output_tokens', 'completionTokens', 'completion_tokens']) {
      expect(OUT_TOKENS).toContain(`usage->>'${key}'`);
    }
    expect(TOKENS.indexOf('inputTokens')).toBeLessThan(TOKENS.indexOf('input_tokens'));
  });
});
