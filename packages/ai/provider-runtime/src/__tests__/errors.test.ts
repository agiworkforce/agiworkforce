import { describe, expect, it } from 'vitest';

import { UnsupportedFileInputError } from '@agiworkforce/types';

import {
  CannotRetryError,
  DATA_POLICY_NO_ENDPOINT_CODE,
  FallbackTriggeredError,
  EmptyProviderResponseError,
  FREE_TIER_ONLY_PROVIDER_HINT,
  MODEL_STUDIO_ACCOUNT_BILLING_HINT,
  MODEL_STUDIO_MODEL_ACCESS_DENIED_HINT,
  MODEL_STUDIO_MODEL_NOT_FOUND_HINT,
  MODEL_STUDIO_MODEL_RETIRED_HINT,
  SAFETY_POLICY_REJECTION_CODE,
  SPENDING_CAP_PROVIDER_HINT,
  classifyError,
  classifyModelStudioError,
  parseContextOverflow,
} from '../errors';

const PRIMARY_FIXTURE_MODEL_ID = 'fixture-primary-model';
const FALLBACK_FIXTURE_MODEL_ID = 'fixture-fallback-model';

describe('classifyError', () => {
  it('classifies AbortError as aborted/non-retryable', () => {
    const err = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const c = classifyError(err);
    expect(c.category).toBe('aborted');
    expect(c.retryable).toBe(false);
    expect(c.fallbackable).toBe(false);
  });

  it('classifies an unsupported attachment as unsupported_input, not as a server error', () => {
    const err = new UnsupportedFileInputError(
      'brief.pdf',
      'application/pdf',
      'this route carries text and images only',
    );
    const c = classifyError(err);

    expect(c.category).toBe('unsupported_input');
    // Retrying the same route would fail identically; a different route is the
    // only thing that can change the outcome.
    expect(c.retryable).toBe(false);
    expect(c.fallbackable).toBe(true);
    expect(c.message).toContain('brief.pdf');
  });

  it('does not mistake an unsupported attachment for a generic TypeError', () => {
    const c = classifyError(new TypeError('File inputs require an OpenAI Responses-capable model'));

    expect(c.category).not.toBe('unsupported_input');
  });

  it('classifies a data-policy endpoint exclusion as a route off-switch, not a bad request', () => {
    // Observed live 2026-09-08: Auto picked a model whose only OpenRouter
    // endpoint our own account privacy setting forbids, so the route failed
    // every single time it was chosen. As a plain client_error it was neither
    // retried nor rotated, and the user was told the request was rejected.
    const err = {
      status: 404,
      message:
        'OpenRouter not found (404): 404 0 endpoints out of 1 requested are available matching ' +
        'your guardrail restrictions and data policy. We removed them for the following reasons ' +
        '(an endpoint may have matched multiple reasons):\nZDR violation (account settings): ' +
        '1 endpoint excluded; configurable at https://openrouter.ai/settings/privacy',
    };
    const c = classifyError(err);

    expect(c.category).toBe('capacity_off_switch');
    expect(c.code).toBe(DATA_POLICY_NO_ENDPOINT_CODE);
    // Retrying the same route fails identically for as long as the setting
    // stands; a different route is the only thing that can change the outcome.
    expect(c.retryable).toBe(false);
    expect(c.fallbackable).toBe(true);
  });

  it('matches the vendor phrase even without the endpoint count', () => {
    expect(classifyError({ status: 404, message: 'ZDR violation (account settings)' }).code).toBe(
      DATA_POLICY_NO_ENDPOINT_CODE,
    );
  });

  it.each([
    ['a plain 404', { status: 404, message: 'model not found' }],
    ['policy prose with no endpoint claim', { status: 400, message: 'see our data policy' }],
    ['an endpoint count with no policy claim', { status: 404, message: 'no endpoints available' }],
  ])('does not read %s as a data-policy exclusion', (_label, err) => {
    expect(classifyError(err).code).not.toBe(DATA_POLICY_NO_ENDPOINT_CODE);
  });

  it('classifies a connection timeout as api_timeout/retryable', () => {
    const err = { name: 'APIConnectionTimeoutError', message: 'fetch timeout' };
    const c = classifyError(err);
    expect(c.category).toBe('api_timeout');
    expect(c.retryable).toBe(true);
    expect(c.fallbackable).toBe(false);
  });

  it.each([
    [400, "Invalid value for 'timeout': must be a positive integer."],
    [422, 'timeout_ms is not a supported parameter'],
  ])('keeps a %i that names a timeout parameter a non-retryable rejection', (status, message) => {
    const c = classifyError({ status, message });
    expect(c.category).not.toBe('api_timeout');
    expect(c.retryable).toBe(false);
  });

  it('still classifies a 408 timeout as api_timeout/retryable', () => {
    const c = classifyError({ status: 408, message: 'Request timeout' });
    expect(c.category).toBe('api_timeout');
    expect(c.retryable).toBe(true);
  });

  it('still classifies a network timeout without a status as api_timeout/retryable', () => {
    const c = classifyError(new Error('The operation timeout elapsed before a response arrived'));
    expect(c.category).toBe('api_timeout');
    expect(c.retryable).toBe(true);
  });

  it('classifies ECONNRESET as connection/retryable', () => {
    const err = new Error('socket: ECONNRESET');
    const c = classifyError(err);
    expect(c.category).toBe('connection');
    expect(c.retryable).toBe(true);
  });

  it("classifies fetch's own transport failures as connection/retryable", () => {
    for (const message of ['fetch failed', 'terminated']) {
      const c = classifyError(new TypeError(message));
      expect(c.category).toBe('connection');
      expect(c.retryable).toBe(true);
    }
  });

  it('does not read a provider sentence that contains the word as a transport failure', () => {
    const c = classifyError(new Error('The job was terminated by the provider.'));
    expect(c.category).not.toBe('connection');
  });

  it('classifies a 529 overload as server_overload + fallbackable', () => {
    const err = { status: 529, message: '{"type":"overloaded_error"}' };
    const c = classifyError(err);
    expect(c.category).toBe('server_overload');
    expect(c.code).toBe('overloaded_529');
    expect(c.retryable).toBe(true);
    expect(c.fallbackable).toBe(true);
  });

  it('classifies a 503 with overloaded_error as server_overload', () => {
    const err = { status: 503, message: 'Service unavailable: overloaded_error' };
    const c = classifyError(err);
    expect(c.category).toBe('server_overload');
    expect(c.code).toBe('overloaded_503');
  });

  it('classifies an exhausted free-tier-only allocation as quota_exhausted, never auth', () => {
    const err = {
      status: 403,
      code: 'AllocationQuota.FreeTierOnly',
      message: 'The free tier of the model has been exhausted.',
    };
    const c = classifyError(err);
    expect(c.category).toBe('quota_exhausted');
    expect(c.code).toBe('free_quota_exhausted');
    expect(c.providerHint).toBe('free_tier_only');
    expect(c.retryable).toBe(false);
    expect(c.fallbackable).toBe(true);
  });

  it('does not read a per-minute allocation throttle as a spent free tier', () => {
    const err = {
      status: 429,
      error: { code: 'Throttling.AllocationQuota' },
      message: 'Allocated quota exceeded, please increase your quota limit.',
    };
    expect(classifyError(err).code).not.toBe('free_quota_exhausted');
  });

  it('classifies a marketplace refusing the minimum discount as capacity, not overload', () => {
    const err = {
      status: 503,
      error: { code: 'min_discount_unavailable' },
      message: 'No supply clears the requested discount.',
    };
    const c = classifyError(err);
    expect(c.category).toBe('capacity_off_switch');
    expect(c.code).toBe('min_discount_unavailable');
    expect(c.retryable).toBe(false);
    expect(c.fallbackable).toBe(true);
  });

  it('classifies 429 as rate_limit and reads retry-after', () => {
    const err = {
      status: 429,
      message: 'rate limit',
      headers: { 'retry-after': '12' },
    };
    const c = classifyError(err);
    expect(c.category).toBe('rate_limit');
    expect(c.retryAfterSeconds).toBe(12);
  });

  it('reads anthropic overage hint header', () => {
    const err = {
      status: 429,
      message: 'rate limit',
      headers: new Headers({
        'anthropic-ratelimit-unified-overage-disabled-reason': 'monthly_cap',
      }),
    };
    const c = classifyError(err);
    expect(c.providerHint).toBe('monthly_cap');
  });

  it('classifies context overflow as context_overflow + retryable', () => {
    const err = new Error(
      'input length and `max_tokens` exceed context limit: 195000 + 8192 > 200000',
    );
    const c = classifyError(err);
    expect(c.category).toBe('context_overflow');
    expect(c.retryable).toBe(true);
    expect(c.fallbackable).toBe(true);
  });

  it("classifies Google's input-token-overflow wording as context_overflow", () => {
    const err = {
      status: 400,
      message:
        'The input token count (1234567) exceeds the maximum number of tokens allowed (1000000).',
    };
    const c = classifyError(err);
    expect(c.category).toBe('context_overflow');
    expect(c.category).not.toBe('client_error');
  });

  it('classifies EmptyStreamError as connection/retryable', () => {
    const err = Object.assign(new Error('Stream ended without receiving any events'), {
      name: 'EmptyStreamError',
    });
    const c = classifyError(err);
    expect(c.category).toBe('connection');
    expect(c.retryable).toBe(true);
  });

  it('classifies 401 as auth/retryable-once', () => {
    const err = { status: 401, message: 'invalid api key' };
    const c = classifyError(err);
    expect(c.category).toBe('auth');
    expect(c.retryable).toBe(true);
  });

  it('classifies 403 oauth-revoked as auth/non-retryable', () => {
    const err = { status: 403, message: 'OAuth token has been revoked' };
    const c = classifyError(err);
    expect(c.category).toBe('auth');
    expect(c.code).toBe('oauth_revoked');
    expect(c.retryable).toBe(false);
  });

  it('classifies tool_use mismatch as tool_validation/non-retryable', () => {
    const err = {
      status: 400,
      message: 'tool_use ids were found without tool_result blocks immediately after',
    };
    const c = classifyError(err);
    expect(c.category).toBe('tool_validation');
    expect(c.retryable).toBe(false);
  });

  it('classifies image-too-large as media_too_large', () => {
    const err = { status: 400, message: 'image dimensions exceed limit' };
    const c = classifyError(err);
    expect(c.category).toBe('media_too_large');
  });

  it('classifies 413 as request_too_large_413', () => {
    const err = { status: 413, message: 'request entity too large' };
    const c = classifyError(err);
    expect(c.code).toBe('request_too_large_413');
  });

  it('classifies invalid model name', () => {
    const err = { status: 400, message: 'model fixture-missing not found' };
    const c = classifyError(err);
    expect(c.category).toBe('invalid_model');
    expect(c.fallbackable).toBe(true);
  });

  it('classifies safety/refusal as safety + fallbackable', () => {
    const err = new Error('content_filter triggered');
    const c = classifyError(err);
    expect(c.category).toBe('safety');
    expect(c.fallbackable).toBe(true);
  });

  it('never reads a server error as a refusal because its message mentions safety', () => {
    const err = Object.assign(new Error('Internal error while running the safety classifier.'), {
      status: 500,
    });
    const c = classifyError(err);
    expect(c.category).not.toBe('safety');
    expect(c.retryable).toBe(true);
  });

  it("gives a provider's typed content-inspection code its own structured code", () => {
    const err = Object.assign(new Error('Input data may contain inappropriate content.'), {
      status: 400,
      code: 'DataInspectionFailed',
    });
    const c = classifyModelStudioError(err);
    expect(c?.category).toBe('safety');
    expect(c?.code).toBe(SAFETY_POLICY_REJECTION_CODE);
  });

  it('classifies EmptyProviderResponseError as empty_response + fallbackable', () => {
    const err = Object.assign(new Error('no content'), { name: 'EmptyProviderResponseError' });
    const c = classifyError(err);
    expect(c.category).toBe('empty_response');
    expect(c.code).toBe('empty_response');
    expect(c.retryable).toBe(false);
    expect(c.fallbackable).toBe(true);
  });

  it('classifies pause_turn as pause_turn category', () => {
    const err = { error: { type: 'pause_turn' }, message: 'pause_turn' };
    const c = classifyError(err);
    expect(c.category).toBe('pause_turn');
    expect(c.retryable).toBe(false);
    expect(c.fallbackable).toBe(false);
  });

  it('classifies generic 5xx as server_error/retryable', () => {
    const err = { status: 502, message: 'bad gateway' };
    const c = classifyError(err);
    expect(c.category).toBe('server_error');
    expect(c.retryable).toBe(true);
  });

  it('classifies generic 4xx as client_error/non-retryable', () => {
    const err = { status: 422, message: 'unprocessable entity' };
    const c = classifyError(err);
    expect(c.category).toBe('client_error');
    expect(c.retryable).toBe(false);
  });

  it('classifies a 429 with an insufficient_quota code as billing_exhausted, not rate_limit', () => {
    const err = { status: 429, code: 'insufficient_quota', message: 'You exceeded your quota' };
    const c = classifyError(err);
    expect(c.category).toBe('billing_exhausted');
    expect(c.retryable).toBe(false);
    // An unfunded account is an operator problem; another provider cannot fix it.
    expect(c.fallbackable).toBe(false);
  });

  it('classifies a 429 whose status is RESOURCE_EXHAUSTED as quota_exhausted', () => {
    const err = { status: 429, error: { status: 'RESOURCE_EXHAUSTED' }, message: 'no capacity' };
    const c = classifyError(err);
    expect(c.category).toBe('quota_exhausted');
  });

  it('classifies a 429 naming only a spending cap as quota_exhausted with the spending-cap hint', () => {
    const err = { status: 429, message: 'You have hit your spending cap for this project' };
    const c = classifyError(err);
    expect(c.category).toBe('quota_exhausted');
    expect(c.fallbackable).toBe(true);
    expect(c.providerHint).toBe(SPENDING_CAP_PROVIDER_HINT);
  });

  it('classifies a plain 429 with neither a quota code nor spending-cap wording as rate_limit', () => {
    const err = { status: 429, message: 'Too many requests, please slow down' };
    const c = classifyError(err);
    expect(c.category).toBe('rate_limit');
    expect(c.providerHint).toBeUndefined();
  });

  it('classifies an out-of-funds message without a 429 status as billing_exhausted, distinct from quota_exhausted', () => {
    const err = { message: 'Your credit balance is too low to make this request' };
    const c = classifyError(err);
    expect(c.category).toBe('billing_exhausted');
    expect(c.retryable).toBe(false);
    expect(c.fallbackable).toBe(false);
  });

  it('classifies a 402 as billing_exhausted', () => {
    const c = classifyError({ status: 402, message: 'Payment required' });
    expect(c.category).toBe('billing_exhausted');
  });

  it('classifies unknown errors as unknown', () => {
    const c = classifyError({});
    expect(c.category).toBe('unknown');
  });

  it('preserves status field when known', () => {
    const c = classifyError({ status: 400, message: 'bad' });
    expect(c.status).toBe(400);
  });
});

// Both SDKs leave `name` as `Error` on these, so the sentence is all there is.
describe('classifyError, what an SDK throws when no answer arrived', () => {
  it.each([
    ['Connection error.', 'connection', true],
    ['Request timed out.', 'api_timeout', true],
    ['Request was aborted.', 'aborted', false],
  ] as const)('reads %s as %s', (message, category, retryable) => {
    expect(classifyError(new Error(message))).toMatchObject({ category, retryable });
  });
});

describe('parseContextOverflow', () => {
  it('extracts numeric triple from Anthropic-shape message', () => {
    const r = parseContextOverflow(
      'input length and `max_tokens` exceed context limit: 195000 + 8192 > 200000',
    );
    expect(r).toEqual({
      inputTokens: 195000,
      requestedMaxTokens: 8192,
      contextLimit: 200000,
    });
  });

  it('returns null when no numeric triple', () => {
    expect(parseContextOverflow('something else')).toBeNull();
    expect(parseContextOverflow('context_length_exceeded only')).toBeNull();
  });
});

describe('CannotRetryError', () => {
  it('preserves originalError stack', () => {
    const orig = new Error('underlying');
    const c = {
      category: 'auth' as const,
      code: 'auth_401',
      retryable: false,
      fallbackable: false,
      message: 'auth fail',
    };
    const err = new CannotRetryError(orig, c);
    expect(err.originalError).toBe(orig);
    expect(err.classified).toBe(c);
    expect(err.stack).toBe(orig.stack);
  });
});

describe('FallbackTriggeredError', () => {
  it('renders both models in message', () => {
    const c = {
      category: 'server_overload' as const,
      code: 'overloaded_529',
      retryable: true,
      fallbackable: true,
      message: '529',
    };
    const err = new FallbackTriggeredError(
      PRIMARY_FIXTURE_MODEL_ID,
      FALLBACK_FIXTURE_MODEL_ID,
      c,
      new Error(),
    );
    expect(err.message).toContain(PRIMARY_FIXTURE_MODEL_ID);
    expect(err.message).toContain(FALLBACK_FIXTURE_MODEL_ID);
    expect(err.originalModel).toBe(PRIMARY_FIXTURE_MODEL_ID);
    expect(err.fallbackModel).toBe(FALLBACK_FIXTURE_MODEL_ID);
  });
});

describe('EmptyProviderResponseError', () => {
  it('names the finish reason in its message', () => {
    const err = new EmptyProviderResponseError('length');
    expect(err.name).toBe('EmptyProviderResponseError');
    expect(err.message).toContain('length');
  });

  it('falls back to "none" for a null finish reason', () => {
    const err = new EmptyProviderResponseError(null);
    expect(err.message).toContain('none');
  });
});

// An OpenAI-compatible stream can deliver its failure as an error object inside
// a 200 body, where the numeric code in the body is the only status there is.
describe('classifyError, a failure delivered inside a 200 stream body', () => {
  it('reads the rate limit from the body when the transport carried no status', () => {
    const err = Object.assign(new Error('rate limited by the upstream provider'), {
      error: { code: 429, message: 'rate limited by the upstream provider' },
    });
    const c = classifyError(err);
    expect(c.category).toBe('rate_limit');
    expect(c.status).toBe(429);
  });

  it('reads an upstream server error from the body the same way', () => {
    const err = Object.assign(new Error('upstream provider is unavailable'), {
      error: { code: 503, message: 'upstream provider is unavailable' },
    });
    expect(classifyError(err).category).toBe('server_overload');
  });

  it('prefers the transport status over the body code when both are present', () => {
    const err = Object.assign(new Error('bad request'), {
      status: 400,
      error: { code: 429, message: 'bad request' },
    });
    expect(classifyError(err).status).toBe(400);
  });

  it('ignores a body code that is not an HTTP status', () => {
    const err = Object.assign(new Error('something went wrong'), {
      error: { code: 1234, message: 'something went wrong' },
    });
    expect(classifyError(err).status).toBeUndefined();
  });
});

// OpenRouter meters its free pools per minute and per day, and reports both as
// a 429 that names the window it exhausted.
describe('classifyError, an exhausted OpenRouter free pool', () => {
  function freePoolError(window: string, extra: Record<string, unknown> = {}) {
    return Object.assign(new Error(`429 Rate limit exceeded: free-models-per-${window}`), {
      status: 429,
      error: {
        code: 429,
        message: `Rate limit exceeded: free-models-per-${window}`,
      },
      ...extra,
    });
  }

  it('treats the spent daily pool as an exhausted window, not as back-pressure', () => {
    const c = classifyError(freePoolError('day'));
    expect(c.category).toBe('quota_exhausted');
    expect(c.retryable).toBe(false);
    expect(c.fallbackable).toBe(true);
  });

  it('leaves the per-minute window as an ordinary rate limit worth waiting out', () => {
    const c = classifyError(freePoolError('min'));
    expect(c.category).toBe('rate_limit');
    expect(c.retryable).toBe(true);
  });

  it('reads the window from the structured error body when the wrapper prose differs', () => {
    const err = Object.assign(new Error('429 status code (no body)'), {
      status: 429,
      error: { code: 429, message: 'Rate limit exceeded: free-models-per-day' },
    });
    expect(classifyError(err).category).toBe('quota_exhausted');
  });

  it('treats any window longer than a minute the same way', () => {
    expect(classifyError(freePoolError('hour')).category).toBe('quota_exhausted');
  });

  it('does not claim another provider’s rate limit is an exhausted pool', () => {
    const err = Object.assign(new Error('429 Rate limit reached for requests per day'), {
      status: 429,
    });
    expect(classifyError(err).category).toBe('rate_limit');
  });
});

describe('classifyModelStudioError, the codes Model Studio documents', () => {
  function compatibleModeError(status: number, code: string, message: string) {
    return Object.assign(new Error(`${status} ${message}`), {
      status,
      code,
      type: code,
      error: { code, message, type: code },
    });
  }

  it.each([
    [
      403,
      'AllocationQuota.FreeTierOnly',
      "The free tier of the model has been exhausted. If you want to continue access the model on a paid basis, please disable the 'use free tier only' mode in the management console.",
    ],
    [429, 'Throttling.AllocationQuota', 'Free allocated quota exceeded.'],
    [429, 'insufficient_quota', 'Free allocated quota exceeded.'],
  ])('reads %i %s as one model’s spent free tier', (status, code, message) => {
    const c = classifyModelStudioError(compatibleModeError(status, code, message));
    expect(c).toMatchObject({
      category: 'quota_exhausted',
      code: 'free_quota_exhausted',
      providerHint: FREE_TIER_ONLY_PROVIDER_HINT,
      retryable: false,
      fallbackable: true,
      status,
    });
  });

  it.each([
    [429, 'Throttling.AllocationQuota', '  FREE ALLOCATED QUOTA EXCEEDED.\n'],
    [429, 'insufficient_quota', 'free allocated quota exceeded.'],
  ])(
    'reads the spent free allocation sentence under %i %s whatever its case or padding',
    (status, code, message) => {
      const c = classifyModelStudioError(compatibleModeError(status, code, message));
      expect(c.code).toBe('free_quota_exhausted');
      expect(c.providerHint).toBe(FREE_TIER_ONLY_PROVIDER_HINT);
    },
  );

  it('reads the spent free allocation from the native protocol body, which carries no status', () => {
    const c = classifyModelStudioError({
      code: 'Throttling.AllocationQuota',
      message: 'Free allocated quota exceeded.',
      request_id: 'fixture-request',
    });
    expect(c.code).toBe('free_quota_exhausted');
    expect(c.providerHint).toBe(FREE_TIER_ONLY_PROVIDER_HINT);
  });

  it.each([
    '403 The free tier of the model has been exhausted.',
    '429 Free allocated quota exceeded.',
  ])(
    'does not call a free tier spent on the sentence alone, with no code beside it: %s',
    (text) => {
      const err = new Error(text);
      const c = classifyModelStudioError(err);
      expect(c.category).not.toBe('quota_exhausted');
      expect(c.providerHint).toBeUndefined();
      expect(c).toEqual(classifyError(err));
    },
  );

  it.each([
    [400, 'InvalidParameter', 'Input text cannot be used: Free allocated quota exceeded.'],
    [
      400,
      'InvalidParameter',
      'Input text cannot be used: The free tier of the model has been exhausted.',
    ],
    [400, 'InvalidParameter', 'Input text cannot be used: AllocationQuota.FreeTierOnly'],
    [400, 'InvalidParameter', 'Free allocated quota exceeded.'],
    [
      500,
      'InternalError.Algo',
      'An error occurred in model serving, error message is: [Free allocated quota exceeded.]',
    ],
    [
      500,
      'InternalError.Algo',
      'An error occurred in model serving, error message is: [AllocationQuota.FreeTierOnly]',
    ],
  ])(
    'does not call a free tier spent when %i %s only quotes the wording: %s',
    (status, code, message) => {
      const c = classifyModelStudioError(compatibleModeError(status, code, message));
      expect(c.category).not.toBe('quota_exhausted');
      expect(c.code).not.toBe('free_quota_exhausted');
      expect(c.providerHint).toBeUndefined();
      expect(c.status).toBe(status);
    },
  );

  it.each([
    [
      429,
      'Throttling.AllocationQuota',
      'Allocated quota exceeded for a request that said: Free allocated quota exceeded.',
    ],
    [429, 'insufficient_quota', 'Your prompt "Free allocated quota exceeded." was throttled.'],
    [429, 'Throttling.RateQuota', 'Free allocated quota exceeded.'],
    [429, 'limit_requests', 'The free tier of the model has been exhausted.'],
  ])(
    'keeps %i %s a rate limit worth waiting out when its message is not the documented one: %s',
    (status, code, message) => {
      const c = classifyModelStudioError(compatibleModeError(status, code, message));
      expect(c).toMatchObject({ category: 'rate_limit', retryable: true, fallbackable: true });
      expect(c.providerHint).toBeUndefined();
    },
  );

  it('reads the free tier sentence under an access refusal as the refusal its code names', () => {
    const c = classifyModelStudioError(
      compatibleModeError(403, 'AccessDenied', 'The free tier of the model has been exhausted.'),
    );
    expect(c).toMatchObject({
      category: 'invalid_model',
      providerHint: MODEL_STUDIO_MODEL_ACCESS_DENIED_HINT,
    });
  });

  it('still reads the allocation code from the prose of an error no provider classifier saw', () => {
    const c = classifyError(new Error('403 AllocationQuota.FreeTierOnly'));
    expect(c.code).toBe('free_quota_exhausted');
  });

  it.each([
    [
      429,
      'Throttling.AllocationQuota',
      'Allocated quota exceeded, please increase your quota limit.',
    ],
    [
      429,
      'insufficient_quota',
      'You exceeded your current quota, please check your plan and billing details.',
    ],
    [429, 'Throttling.RateQuota', 'Requests rate limit exceeded, please try again later.'],
    [429, 'limit_requests', 'You have exceeded your request limit.'],
    [
      429,
      'Throttling.BurstRate',
      'Request rate increased too quickly. To ensure system stability, please adjust your client logic to scale requests more smoothly over time.',
    ],
    [
      429,
      'limit_burst_rate',
      'Request rate increased too quickly. To ensure system stability, please adjust your client logic to scale requests more smoothly over time.',
    ],
    [429, 'Throttling', 'Requests throttling triggered.'],
  ])('reads %i %s as a rate limit worth waiting out', (status, code, message) => {
    const c = classifyModelStudioError(compatibleModeError(status, code, message));
    expect(c).toMatchObject({ category: 'rate_limit', retryable: true, fallbackable: true });
  });

  it('keeps the wait the provider asked for on a throttle', () => {
    const err = Object.assign(
      compatibleModeError(
        429,
        'limit_requests',
        'Requests rate limit exceeded, please try again later.',
      ),
      { headers: { 'retry-after': '20' } },
    );
    expect(classifyModelStudioError(err).retryAfterSeconds).toBe(20);
  });

  it.each([
    [400, 'Arrearage', 'Access denied, please make sure your account is in good standing.'],
    [
      429,
      'BudgetLimitExceeded',
      'The budget configured in Budget Management has been exhausted. You will be unable to make further API calls until the budget limit is increased or reset.',
    ],
    [429, 'PrepaidBillOverdue', 'Prepaid bill overdue.'],
    [429, 'PostpaidBillOverdue', 'Pay-as-you-go bill overdue.'],
    [429, 'CommodityNotPurchased', 'Commodity has not purchased yet.'],
  ])('reads %i %s as the whole account’s billing state', (status, code, message) => {
    const c = classifyModelStudioError(compatibleModeError(status, code, message));
    expect(c).toMatchObject({
      category: 'billing_exhausted',
      providerHint: MODEL_STUDIO_ACCOUNT_BILLING_HINT,
      retryable: false,
      fallbackable: false,
    });
  });

  it.each([
    [400, 'InvalidParameter', 'Input text cannot be used: payment required'],
    [400, 'InvalidParameter', 'Input text cannot be used: check your plan and billing details'],
    [400, 'InvalidParameter', 'Input text cannot be used: insufficient funds'],
    [
      500,
      'InternalError.Algo',
      'An error occurred in model serving, error message is: [insufficient_quota]',
    ],
  ])(
    'does not call the account unfunded when %i %s only quotes billing wording: %s',
    (status, code, message) => {
      const err = compatibleModeError(status, code, message);
      const c = classifyModelStudioError(err);
      expect(c.category).not.toBe('billing_exhausted');
      expect(c.providerHint).toBeUndefined();
      expect(c.status).toBe(status);
      expect(classifyError(err).category).toBe('billing_exhausted');
    },
  );

  it.each(['Payment required', 'Your credit balance is too low.', 'insufficient_quota'])(
    'does not call the account unfunded on wording alone, with no status or code beside it: %s',
    (message) => {
      expect(classifyModelStudioError({ message }).category).not.toBe('billing_exhausted');
      expect(classifyError({ message }).category).toBe('billing_exhausted');
    },
  );

  it('reads the unfunded sentence under a 429 with no code as a rate limit worth waiting out', () => {
    const c = classifyModelStudioError({
      status: 429,
      message: 'You exceeded your current quota, please check your plan and billing details.',
    });
    expect(c).toMatchObject({ category: 'rate_limit', retryable: true, fallbackable: true });
  });

  it.each([
    [{ status: 402, message: 'Payment required' }, 'payment_required_402'],
    [
      compatibleModeError(
        400,
        'billing_hard_limit_reached',
        'Billing hard limit has been reached.',
      ),
      'credit_balance_low',
    ],
  ])('still reads an unfunded account from the status or a code field', (err, code) => {
    expect(classifyModelStudioError(err)).toMatchObject({
      category: 'billing_exhausted',
      code,
      retryable: false,
      fallbackable: false,
    });
    expect(classifyModelStudioError(err).providerHint).toBeUndefined();
  });

  it.each([
    [404, 'ModelNotFound', 'Model can not be found.'],
    [404, 'model_not_found', 'The model xxx does not exist or you do not have access to it.'],
    [400, 'InvalidParameter', 'Model not exist.'],
    [404, 'model_not_supported', 'Unsupported model xxx for OpenAI compatibility mode.'],
  ])('reads %i %s as a model this account cannot reach', (status, code, message) => {
    const c = classifyModelStudioError(compatibleModeError(status, code, message));
    expect(c).toMatchObject({
      category: 'invalid_model',
      code: 'invalid_model',
      providerHint: MODEL_STUDIO_MODEL_NOT_FOUND_HINT,
    });
  });

  it('reads the documented not-found sentence when no code survives', () => {
    const c = classifyModelStudioError({ status: 400, message: 'Model not exist.' });
    expect(c.providerHint).toBe(MODEL_STUDIO_MODEL_NOT_FOUND_HINT);
  });

  it.each([
    'The image url is invalid: model not exist in path',
    'Input text cannot be used: model not exist.',
  ])(
    'leaves a validation message that only quotes the not-found sentence to the shared classifier: %s',
    (message) => {
      const err = compatibleModeError(400, 'InvalidParameter', message);
      const c = classifyModelStudioError(err);
      expect(c.providerHint).toBeUndefined();
      expect(c).toEqual(classifyError(err));
    },
  );

  it('names no model refusal when only the wording of a serving error mentions the model', () => {
    const c = classifyModelStudioError(
      compatibleModeError(
        500,
        'InternalError.Algo',
        "An error occurred in model serving, error message is: [Cluster 'xxx' not found!]",
      ),
    );
    expect(c.providerHint).toBeUndefined();
  });

  it.each([
    [403, 'Model.AccessDenied', 'Model access denied.'],
    [403, 'AccessDenied', 'Access denied.'],
    [403, 'access_denied', 'Access denied.'],
    [403, 'AccessDenied', 'current user api does not support synchronous calls.'],
    [403, 'Workspace.AccessDenied', 'Workspace access denied.'],
    [403, 'App.AccessDenied', 'App access denied.'],
  ])(
    'reads %i %s as a refusal of that model the account can still fix, never of the credential',
    (status, code, message) => {
      const c = classifyModelStudioError(compatibleModeError(status, code, message));
      expect(c).toMatchObject({
        category: 'invalid_model',
        code: 'model_tier_restricted',
        providerHint: MODEL_STUDIO_MODEL_ACCESS_DENIED_HINT,
        retryable: false,
        fallbackable: true,
        status,
      });
    },
  );

  it('reads a deprecated model endpoint as that model retired, never as the credential', () => {
    const c = classifyModelStudioError(
      compatibleModeError(403, 'Endpoint.AccessDenied', 'Workspace endpoint access denied.'),
    );
    expect(c).toMatchObject({
      category: 'invalid_model',
      code: 'model_tier_restricted',
      providerHint: MODEL_STUDIO_MODEL_RETIRED_HINT,
      retryable: false,
      fallbackable: true,
      status: 403,
    });
  });

  it('leaves an account that never activated Model Studio to the credential classifier', () => {
    const err = compatibleModeError(
      403,
      'AccessDenied.Unpurchased',
      'Access to model denied. Please make sure you are eligible for using the model.',
    );
    expect(classifyModelStudioError(err)).toEqual(classifyError(err));
    expect(classifyModelStudioError(err).category).toBe('auth');
  });

  it.each([
    [400, 'DataInspectionFailed', 'Input or output data may contain inappropriate content.'],
    [400, 'data_inspection_failed', 'Input data may contain inappropriate content.'],
  ])('reads %i %s as a content refusal', (status, code, message) => {
    expect(classifyModelStudioError(compatibleModeError(status, code, message)).category).toBe(
      'safety',
    );
  });

  it('leaves everything Model Studio does not name to the shared classifier', () => {
    const err = compatibleModeError(401, 'invalid_api_key', 'Incorrect API key provided.');
    expect(classifyModelStudioError(err)).toEqual(classifyError(err));
  });

  it('keeps a classification an adapter already carried', () => {
    const err = Object.assign(new Error('insufficient_quota'), {
      classification: {
        category: 'server_overload',
        code: 'overloaded_503',
        retryable: true,
        fallbackable: true,
      },
    });
    expect(classifyModelStudioError(err).category).toBe('server_overload');
  });

  it('reads the native protocol body, where the code sits at the top level', () => {
    const c = classifyModelStudioError({
      status: 429,
      code: 'Throttling.RateQuota',
      message: 'Requests rate limit exceeded, please try again later.',
      request_id: 'fixture-request',
    });
    expect(c.category).toBe('rate_limit');
  });
});
