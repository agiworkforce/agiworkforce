import { describe, expect, it } from 'vitest';
import type { ChatRequest } from '@agiworkforce/types';
import type { OpenAICompletionsCompatDefaults } from '@agiworkforce/provider-protocol';
import { translateChatRequestToResponses } from '../translate-responses';
import { OPENAI_DEFAULT_MODEL_ID } from './model-fixtures';

const compat: OpenAICompletionsCompatDefaults = {
  supportsStore: true,
  supportsDeveloperRole: true,
  supportsReasoningEffort: true,
  supportsUsageInStreaming: true,
  maxTokensField: 'max_completion_tokens',
  thinkingFormat: 'openai',
  visibleReasoningDetailTypes: [],
  supportsStrictMode: true,
};
const request: ChatRequest = {
  model: OPENAI_DEFAULT_MODEL_ID,
  messages: [{ role: 'user', content: 'Who won?' }],
};

describe('a limit on the tools OpenAI runs itself', () => {
  it('is sent for the whole response, which is where the Responses API takes it', () => {
    const params = translateChatRequestToResponses(
      { ...request, rawVendorTools: [{ type: 'web_search', max_uses: 3 }] },
      { compat },
    );
    expect(params.max_tool_calls).toBe(3);
    expect(params.tools).toEqual([{ type: 'web_search' }]);
  });

  it('is left out when a request sets none', () => {
    const params = translateChatRequestToResponses(
      { ...request, rawVendorTools: [{ type: 'web_search' }] },
      { compat },
    );
    expect(params).not.toHaveProperty('max_tool_calls');
  });
});
