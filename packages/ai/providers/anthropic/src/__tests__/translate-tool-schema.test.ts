import { describe, expect, it } from 'vitest';
import type { ChatRequest } from '@agiworkforce/types';
import { translateChatRequest } from '../translate';
import { ANTHROPIC_PREMIUM_MODEL_ID } from './model-fixtures';

describe('translateChatRequest · tool input schemas', () => {
  it('drops top-level oneOf, which Anthropic refuses, and keeps the properties', () => {
    const request: ChatRequest = {
      model: ANTHROPIC_PREMIUM_MODEL_ID,
      messages: [{ role: 'user', content: 'fill the form' }],
      tools: [
        {
          name: 'autofill_form',
          description: 'Fill a form.',
          inputSchema: {
            type: 'object',
            properties: { profile: { type: 'object' }, fields: { type: 'array' } },
            oneOf: [{ required: ['profile'] }, { required: ['fields'] }],
            additionalProperties: false,
          },
        },
      ],
    };

    const tool = translateChatRequest(request).tools?.find(
      (candidate) => 'name' in candidate && candidate.name === 'autofill_form',
    ) as { input_schema: Record<string, unknown> } | undefined;

    expect(tool?.input_schema).toEqual({
      type: 'object',
      properties: { profile: { type: 'object' }, fields: { type: 'array' } },
      additionalProperties: false,
    });
  });

  it('leaves a schema without top-level combinators untouched', () => {
    const inputSchema = {
      type: 'object',
      properties: { kind: { anyOf: [{ type: 'string' }, { type: 'number' }] } },
    };
    const request: ChatRequest = {
      model: ANTHROPIC_PREMIUM_MODEL_ID,
      messages: [{ role: 'user', content: 'x' }],
      tools: [{ name: 'nested', description: 'n', inputSchema }],
    };
    const tool = translateChatRequest(request).tools?.find(
      (candidate) => 'name' in candidate && candidate.name === 'nested',
    ) as { input_schema: Record<string, unknown> } | undefined;
    expect(tool?.input_schema).toEqual(inputSchema);
  });
});
