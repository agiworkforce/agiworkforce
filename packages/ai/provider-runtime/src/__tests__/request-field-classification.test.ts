import { describe, expect, it } from 'vitest';
import { classifyError, INVALID_REQUEST_FIELD_CODE } from '../errors';

function providerError(status: number, body: unknown): Error {
  return Object.assign(
    new Error(`Anthropic API error (${status}): ${status} ${JSON.stringify(body)}`),
    { status },
  );
}

describe('classifyError for a provider refusing one request field', () => {
  it('reads a field-named 400 as an invalid request, not a missing model', () => {
    const classified = classifyError(
      providerError(400, {
        type: 'error',
        error: {
          type: 'invalid_request_error',
          message: 'tool_choice: type "tool" and "any" are not supported for this model.',
        },
      }),
    );

    expect(classified).toMatchObject({
      category: 'invalid_input',
      code: INVALID_REQUEST_FIELD_CODE,
      requestField: 'tool_choice',
      retryable: false,
      fallbackable: false,
      status: 400,
    });
  });

  it('reads the field from an OpenAI-shaped param', () => {
    const classified = classifyError(
      providerError(400, {
        error: {
          type: 'invalid_request_error',
          message: "Invalid value for 'tool_choice'.",
          param: 'tool_choice',
        },
      }),
    );

    expect(classified.code).toBe(INVALID_REQUEST_FIELD_CODE);
    expect(classified.requestField).toBe('tool_choice');
  });

  it('still reads a real model-not-found as a missing model', () => {
    const classified = classifyError(
      providerError(404, {
        type: 'error',
        error: { type: 'not_found_error', message: 'model: retired-model was not found' },
      }),
    );

    expect(classified.category).toBe('invalid_model');
    expect(classified.requestField).toBeUndefined();
  });

  it('still reads a 400 about the model field as a missing model', () => {
    const classified = classifyError(
      providerError(400, {
        error: {
          type: 'invalid_request_error',
          message: 'model: invalid model id',
          param: 'model',
        },
      }),
    );

    expect(classified.category).toBe('invalid_model');
  });
});
