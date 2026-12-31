import { AsyncLocalStorage } from 'node:async_hooks';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/services/provider-availability-service', () => ({
  markProviderDegraded: vi.fn(),
}));

import { modelRegistry } from '@agiworkforce/model-registry';
import { SAFETY_POLICY_REJECTION_CODE } from '@agiworkforce/provider-runtime';
import { getProviderDisplayLabel, getRoutingSlotModel } from '@agiworkforce/types';
import { degradationFor } from '@/lib/server/slo/degradation';
import {
  STREAM_INTERRUPTED_CODE,
  STREAM_INTERRUPTED_MESSAGE,
  FREE_ALLOWANCE_EXHAUSTED_CODE,
  FREE_USAGE_LIMIT_REACHED_MESSAGE,
  PROVIDER_UNREADABLE_IMAGE_MESSAGE,
  PROVIDER_REFUSED_IMAGE_CODE,
  mapClassifiedUpstreamError,
  streamErrorFrame,
  toolFailureMessage,
  upstreamFailureCopy,
} from './upstream-error-copy';
import { logger } from '@/lib/logger';
import { markProviderDegraded } from '@/lib/services/provider-availability-service';
import {
  installTraceStorage,
  runWithTraceContext,
  setRequestId,
  type TraceContext,
} from '@/lib/observability/trace-context';

const PROVIDER = 'anthropic';

/**
 * The verbatim shape observed in the transcript on 2026-09-05: the provider
 * SDK formats its own `message` as the HTTP status followed by the raw JSON
 * error body, and the durable agent workflow emitted it unmapped, so the row
 * read `Failed: 400 {"type":"error"...`.
 */
const RAW_PROVIDER_BODY =
  '400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the API. Please go to Plans & Billing to upgrade or purchase credits."}}';

const PAYLOAD_MARKERS = ['{', '}', '":', 'invalid_request_error'];

describe('mapping a thrown provider failure to copy', () => {
  it('never carries a serialized payload through, whatever the provider wrote', () => {
    const copy = upstreamFailureCopy(new Error(RAW_PROVIDER_BODY), PROVIDER);

    for (const marker of PAYLOAD_MARKERS) expect(copy.message).not.toContain(marker);
    expect(copy.message).not.toContain(RAW_PROVIDER_BODY);
  });

  it('names an unfunded platform account as our problem, not the reader’s request', () => {
    const copy = upstreamFailureCopy(new Error(RAW_PROVIDER_BODY), PROVIDER);

    expect(copy.code).toBe('provider_billing_exhausted');
    expect(copy.message).toContain(
      'This model is unavailable because of a problem on our side. Pick another or try again shortly.',
    );
    expect(copy.message).toContain('on our side');
  });

  it('never repeats the provider’s own words about billing or credit', () => {
    const copy = upstreamFailureCopy(new Error(RAW_PROVIDER_BODY), PROVIDER);

    expect(copy.message.toLowerCase()).not.toContain('credit');
    expect(copy.message.toLowerCase()).not.toContain('billing');
    expect(copy.message.toLowerCase()).not.toContain(PROVIDER);
  });

  it('gives a failure that is not an upstream refusal taxonomy copy, not its internals', () => {
    const copy = upstreamFailureCopy(
      new TypeError('cannot read properties of undefined'),
      PROVIDER,
    );

    expect(copy.code).toBe('provider_error');
    expect(copy.message).not.toContain('undefined');
  });

  it('carries a 402 with no body through the same class', () => {
    const copy = upstreamFailureCopy(Object.assign(new Error(''), { status: 402 }), PROVIDER);

    expect(copy.code).toBe('provider_billing_exhausted');
  });

  /**
   * Classifying and describing the failure was never the gap. Recording it was:
   * on 2026-09-12 every Claude route answered with this body and the catalogue
   * went on offering Claude as selectable, so each turn rediscovered the same
   * empty wallet. The mark is what the catalogue reads.
   */
  it('takes an unfunded provider out of service instead of rediscovering it each turn', () => {
    vi.mocked(markProviderDegraded).mockClear();

    upstreamFailureCopy(new Error(RAW_PROVIDER_BODY), PROVIDER);

    expect(markProviderDegraded).toHaveBeenCalledWith(PROVIDER, 'billing_exhausted');
  });

  it('reports the 402 form the same way', () => {
    vi.mocked(markProviderDegraded).mockClear();

    upstreamFailureCopy(Object.assign(new Error(''), { status: 402 }), PROVIDER);

    expect(markProviderDegraded).toHaveBeenCalledWith(PROVIDER, 'billing_exhausted');
  });

  it('leaves a provider that merely refused our request in service', () => {
    vi.mocked(markProviderDegraded).mockClear();

    upstreamFailureCopy(new TypeError('cannot read properties of undefined'), PROVIDER);

    expect(markProviderDegraded).not.toHaveBeenCalled();
  });

  it('keeps the provider in service when only the promotion account ran out of money', () => {
    vi.mocked(markProviderDegraded).mockClear();

    const copy = upstreamFailureCopy(new Error(RAW_PROVIDER_BODY), PROVIDER, {
      isolatedCredential: true,
    });

    expect(copy.code).toBe('provider_billing_exhausted');
    expect(markProviderDegraded).not.toHaveBeenCalled();
  });
});

describe('a provider refusal is diagnosable from the log', () => {
  const GEMINI_REJECTION =
    '400 {"error":{"code":400,"message":"Invalid value at \'tools[0].function_declarations[0].parameters.properties[0].value.default\' (TYPE_STRING), null","status":"INVALID_ARGUMENT"}}';

  it('writes the provider refusal at warn with the request id, and keeps it out of the copy', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);

    const copy = upstreamFailureCopy(
      Object.assign(new Error(GEMINI_REJECTION), { status: 400 }),
      'google',
    );

    expect(warn).toHaveBeenCalledTimes(1);
    const [fields] = warn.mock.calls[0] as [Record<string, unknown>, string];
    expect(fields['provider']).toBe('google');
    expect(String(fields['providerMessage'])).toContain('function_declarations');
    expect(fields).toHaveProperty('requestId');
    expect(copy.message).not.toContain('function_declarations');
    warn.mockRestore();
  });

  it('says nothing for a failure that is not a refusal of what we sent', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);

    upstreamFailureCopy(new Error('socket hang up'), 'google');

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('a request that is already on Auto', () => {
  const AUTO = modelRegistry.policies.auto.defaultAlias;

  function overloaded(): Error {
    return Object.assign(new Error('{"type":"overloaded_error"}'), { status: 529 });
  }

  it('never tells the reader to choose Auto', () => {
    const copy = upstreamFailureCopy(overloaded(), PROVIDER, { requestedModel: AUTO });

    expect(copy.message).not.toMatch(/Auto to use another available model/);
    expect(copy.message).toContain('pick a specific model from the model picker');
    expect(copy.code).toBe('provider_overloaded');
  });

  it.each([
    ['rate limit', Object.assign(new Error('rate limit exceeded'), { status: 429 })],
    ['unreachable', new Error('fetch failed: ECONNRESET')],
    ['empty answer', Object.assign(new Error('server error'), { status: 500 })],
    ['unknown model', Object.assign(new Error('model not found: nope'), { status: 404 })],
  ])('names the one move left for %s', (_label, error) => {
    const copy = upstreamFailureCopy(error, PROVIDER, { requestedModel: AUTO });

    expect(copy.message).not.toMatch(/choose Auto|switch to Auto/);
    expect(copy.message).toContain('model picker');
  });

  it('keeps the Auto suggestion for a caller who pinned a model', () => {
    const copy = upstreamFailureCopy(overloaded(), PROVIDER, {
      requestedModel: 'some-pinned-model',
    });

    expect(copy.message).toContain('choose Auto');
  });

  it('keeps the Auto suggestion for a caller that reports no selection', () => {
    expect(upstreamFailureCopy(overloaded(), PROVIDER).message).toContain('choose Auto');
  });
});

describe('a request on the free plan model', () => {
  const FREE_PLAN_MODEL = modelRegistry.policies.auto.slots.free_workhorse.modelKey;

  it.each([
    ['rate limit', Object.assign(new Error('rate limit exceeded'), { status: 429 })],
    ['overload', Object.assign(new Error('{"type":"overloaded_error"}'), { status: 529 })],
    ['unreachable', new Error('fetch failed: ECONNRESET')],
    ['empty answer', Object.assign(new Error('server error'), { status: 500 })],
    ['unknown model', Object.assign(new Error('model not found: nope'), { status: 404 })],
  ])('never points at Auto or a picker the free plan lacks for %s', (_label, error) => {
    const copy = upstreamFailureCopy(error, PROVIDER, { requestedModel: FREE_PLAN_MODEL });

    expect(copy.message).not.toMatch(/Auto|model picker|another model/);
    expect(copy.message).toMatch(/Try again/);
  });

  it('offers Auto after a failure on the free plan other model, since Auto reaches the default', () => {
    const otherFreeModel = getRoutingSlotModel('fast_anthropic');
    expect(otherFreeModel).not.toBe(FREE_PLAN_MODEL);
    const overloaded = Object.assign(new Error('{"type":"overloaded_error"}'), { status: 529 });

    const copy = upstreamFailureCopy(overloaded, PROVIDER, { requestedModel: otherFreeModel });

    expect(copy.message).toMatch(/choose Auto/);
  });

  it('keeps the code a client branches on', () => {
    const limited = Object.assign(new Error('rate limit exceeded'), { status: 429 });
    const free = upstreamFailureCopy(limited, PROVIDER, { requestedModel: FREE_PLAN_MODEL });
    const pinned = upstreamFailureCopy(limited, PROVIDER, { requestedModel: 'some-pinned-model' });

    expect(free.code).toBe(pinned.code);
    expect(free.message).not.toBe(pinned.message);
  });
});

describe('a spent free pool', () => {
  const spentDay = () =>
    Object.assign(new Error('Rate limit exceeded: free-models-per-day'), { status: 429 });

  it('does not take the provider out of service for the plans that pay for it', () => {
    vi.mocked(markProviderDegraded).mockClear();
    const copy = upstreamFailureCopy(spentDay(), PROVIDER, { requestedModel: 'some-pinned-model' });

    expect(copy.code).toBe(FREE_ALLOWANCE_EXHAUSTED_CODE);
    expect(markProviderDegraded).not.toHaveBeenCalled();
  });

  it('has a code of its own, so a client never reads it as a provider quota or a rate limit', () => {
    const shared = upstreamFailureCopy(spentDay(), PROVIDER, FREE_PLAN);
    const paidQuota = upstreamFailureCopy(windowSpent(), PROVIDER, {
      requestedModel: 'some-pinned-model',
    });

    expect(shared.code).toBe('free_allowance_exhausted');
    expect(paidQuota.code).toBe('provider_quota_exhausted');
  });

  it('says whose allowance it is, whoever asked', () => {
    const copy = upstreamFailureCopy(spentDay(), PROVIDER, { requestedModel: 'some-pinned-model' });

    expect(copy.message).toMatch(/everyone on the Free plan shares/);
    expect(copy.message).toMatch(/not a limit on your account/);
  });

  it('leaves the provider in service when one model has spent its free tier', () => {
    vi.mocked(markProviderDegraded).mockClear();
    upstreamFailureCopy(
      Object.assign(new Error('The free tier of the model has been exhausted.'), {
        status: 403,
        code: 'AllocationQuota.FreeTierOnly',
      }),
      'qwen',
      { requestedModel: 'some-pinned-model' },
    );

    expect(markProviderDegraded).not.toHaveBeenCalled();
  });

  it('still marks the provider for a quota window that is the provider own', () => {
    vi.mocked(markProviderDegraded).mockClear();
    upstreamFailureCopy(
      Object.assign(new Error('Quota exceeded for this project'), { status: 429 }),
      PROVIDER,
      { requestedModel: 'some-pinned-model' },
    );

    expect(markProviderDegraded).toHaveBeenCalledTimes(1);
  });
});

describe('the chat degraded mode the status page publishes', () => {
  it('tells the reader what the policy says it will', () => {
    const policy = degradationFor('chat');
    expect(policy).toBeDefined();
    const overload = Object.assign(new Error('{"type":"overloaded_error"}'), { status: 529 });
    expect(upstreamFailureCopy(overload, PROVIDER).message).toContain(policy!.message);
  });
});

const TRACE: TraceContext = {
  traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
  spanId: '00f067aa0ba902b7',
  sampled: true,
};

beforeAll(() => {
  const storage = new AsyncLocalStorage<TraceContext>();
  installTraceStorage({
    getStore: () => storage.getStore(),
    run: (store, fn) => storage.run(store, fn),
  });
});

function rateLimited(retryAfterSeconds?: number): Error {
  return Object.assign(new Error('rate limit exceeded'), {
    status: 429,
    ...(retryAfterSeconds !== undefined
      ? { headers: { 'retry-after': String(retryAfterSeconds) } }
      : {}),
  });
}

function windowSpent(retryAfterSeconds?: number): Error {
  return Object.assign(new Error('quota exceeded for this window'), {
    status: 429,
    ...(retryAfterSeconds !== undefined
      ? { headers: { 'retry-after': String(retryAfterSeconds) } }
      : {}),
  });
}

const FREE_PLAN_MODEL = modelRegistry.policies.auto.slots.free_workhorse.modelKey;
const FREE_PLAN = { requestedModel: FREE_PLAN_MODEL };

describe('the free plan default model', () => {
  it('does not describe a momentary limit and a spent provider quota the same way', () => {
    const momentary = upstreamFailureCopy(rateLimited(), PROVIDER, FREE_PLAN);
    const spent = upstreamFailureCopy(windowSpent(), PROVIDER, FREE_PLAN);

    expect(momentary.message).not.toBe(spent.message);
    expect(momentary.code).not.toBe(spent.code);
  });

  it('says the provider is out of capacity, without a picker the free plan lacks', () => {
    const spent = upstreamFailureCopy(windowSpent(), PROVIDER, FREE_PLAN);

    expect(spent.message).toMatch(/capacity for this model is exhausted/i);
    expect(spent.message).not.toMatch(/Auto|model picker|another model/);
    expect(spent.message).not.toMatch(/your account/i);
  });

  it('never invents a reset the provider did not state', () => {
    const spent = upstreamFailureCopy(windowSpent(), PROVIDER, FREE_PLAN);

    expect(spent.message).not.toMatch(/\d/);
    expect(spent.message).not.toMatch(/hours|minutes|tomorrow|later today/i);
  });
});

describe('a wait the provider itself asked for', () => {
  it('reaches the caller as data, in seconds', () => {
    const shape = mapClassifiedUpstreamError(
      {
        category: 'rate_limit',
        code: 'rate_limit_429',
        retryable: true,
        fallbackable: true,
        retryAfterSeconds: 42,
        message: 'slow down',
      },
      PROVIDER,
    );

    expect(shape.retryAfterSeconds).toBe(42);
  });

  it('is the wait the reader is told about, rather than a vague moment', () => {
    const copy = upstreamFailureCopy(rateLimited(45), PROVIDER, FREE_PLAN);

    expect(copy.message).toContain('45 seconds');
  });

  it('reads in minutes once seconds stop being useful', () => {
    const copy = upstreamFailureCopy(rateLimited(600), PROVIDER);

    expect(copy.message).toContain('10 minutes');
  });

  it('states no wait at all when the response carried none', () => {
    const copy = upstreamFailureCopy(rateLimited(), PROVIDER);
    const shape = mapClassifiedUpstreamError(
      {
        category: 'rate_limit',
        code: 'rate_limit_429',
        retryable: true,
        fallbackable: true,
        message: 'slow down',
      },
      PROVIDER,
    );

    expect(copy.message).not.toMatch(/\d/);
    expect(shape.retryAfterSeconds).toBeUndefined();
  });

  it('refuses a figure no honest message could carry', () => {
    const shape = mapClassifiedUpstreamError(
      {
        category: 'rate_limit',
        code: 'rate_limit_429',
        retryable: true,
        fallbackable: true,
        retryAfterSeconds: 400_000,
        message: 'slow down',
      },
      PROVIDER,
    );

    expect(shape.retryAfterSeconds).toBeUndefined();
    expect(shape.message).not.toMatch(/\d/);
  });
});

describe('the id a reader can quote to support', () => {
  it('rides on the failure the same way it rides on the log line', () => {
    const shape = runWithTraceContext({ ...TRACE }, () => {
      setRequestId('req_abc123def456');
      return mapClassifiedUpstreamError(
        {
          category: 'server_overload',
          code: 'overloaded_529',
          retryable: true,
          fallbackable: true,
          message: 'overloaded',
        },
        PROVIDER,
      );
    });

    expect(shape.requestId).toBe('req_abc123def456');
    expect(shape.message).not.toContain('req_abc123def456');
  });

  it('is absent rather than invented when nothing recorded one', () => {
    const shape = mapClassifiedUpstreamError(
      {
        category: 'server_overload',
        code: 'overloaded_529',
        retryable: true,
        fallbackable: true,
        message: 'overloaded',
      },
      PROVIDER,
    );

    expect(shape.requestId).toBeUndefined();
  });

  it('travels on the mid-stream frame a client reads, with the wait beside it', () => {
    const shape = runWithTraceContext({ ...TRACE }, () => {
      setRequestId('req_abc123def456');
      return mapClassifiedUpstreamError(
        {
          category: 'rate_limit',
          code: 'rate_limit_429',
          retryable: true,
          fallbackable: true,
          retryAfterSeconds: 30,
          message: 'slow down',
        },
        PROVIDER,
      );
    });

    expect(streamErrorFrame(shape, true)).toEqual({
      message: shape.message,
      code: 'provider_rate_limited',
      retryable: true,
      retryAfterSeconds: 30,
      requestId: 'req_abc123def456',
    });
  });
});

describe('naming the provider a reader is waiting on', () => {
  it('uses the name the picker shows, never the internal key', () => {
    const copy = upstreamFailureCopy(windowSpent(), 'open_router');

    expect(copy.message).toContain(getProviderDisplayLabel('open_router'));
    expect(copy.message).not.toContain('open_router');
  });

  it('keeps a provider-side shortfall off the reader’s account', () => {
    const copy = upstreamFailureCopy(Object.assign(new Error(''), { status: 402 }), PROVIDER);

    // Our provider account ran short. Naming the reader's own is the implication to avoid.
    expect(copy.message).toMatch(
      /This model is unavailable because of a problem on our side\. Pick another or try again shortly\./i,
    );
    expect(copy.message).not.toMatch(/your (credit|balance|account)/i);
  });
});

describe('an attachment refusal carries the reader’s own filename', () => {
  it('states the refusal on one line, whatever the file was called', () => {
    const crafted = `report\n\n    at Object.<anonymous> (/Users/someone/secret/path.ts:4:11)`;
    const copy = mapClassifiedUpstreamError(
      {
        category: 'unsupported_input',
        code: 'unsupported_input',
        retryable: false,
        fallbackable: true,
        message: `${crafted} is a application/zip file, which this model cannot read: documents. Choose a model that accepts documents, or attach the content as text.`,
      },
      PROVIDER,
    );

    expect(copy.message).not.toContain('\n');
    expect(copy.message).not.toContain('/Users/someone');
    expect(copy.message).toContain('which this model cannot read');
  });
});

describe('a tool that threw on its way to the transcript', () => {
  it('keeps the stack and the machine it ran on out of what the reader sees', () => {
    const thrown = new Error('ENOENT: no such file or directory, open /Users/someone/.env.local');
    thrown.stack = `${thrown.message}\n    at readFile (/Users/someone/app/node_modules/x/index.js:22:9)`;

    const text = toolFailureMessage('read_file', thrown);

    expect(text).not.toContain('/Users/someone');
    expect(text).not.toContain('at readFile');
    expect(text).toContain('read_file');
  });

  it('says something usable when the thrown value carried no words at all', () => {
    expect(toolFailureMessage('web_search', {})).toContain('web_search');
    expect(toolFailureMessage('web_search', {})).not.toContain('[object Object]');
  });
});

describe('a provider the catalogue must stop offering', () => {
  it.each([
    [
      'overloaded',
      Object.assign(new Error('{"type":"overloaded_error"}'), { status: 529 }),
      'server_overload',
    ],
    ['spent for the window', windowSpent(), 'quota_exhausted'],
  ])('is marked degraded when it is %s', (_label, error, category) => {
    vi.mocked(markProviderDegraded).mockClear();

    upstreamFailureCopy(error, PROVIDER);

    expect(markProviderDegraded).toHaveBeenCalledWith(PROVIDER, category);
  });
});

describe('a connection that drops after part of the answer arrived', () => {
  const dropped = () => Object.assign(new TypeError('terminated'), {});

  it('says the model could not be reached only when nothing had arrived yet', () => {
    const before = upstreamFailureCopy(dropped(), PROVIDER, {
      requestedModel: 'some-pinned-model',
    });

    expect(before.code).toBe('provider_unreachable');
    expect(before.message).toMatch(/This model can['’]t be reached\. Try again or choose Auto\./);
  });

  it('says the answer stopped part way and that the part that arrived is kept', () => {
    const after = upstreamFailureCopy(dropped(), PROVIDER, {
      requestedModel: 'some-pinned-model',
      answerStarted: true,
    });

    expect(after.code).toBe(STREAM_INTERRUPTED_CODE);
    expect(after.message).toBe(STREAM_INTERRUPTED_MESSAGE);
    expect(after.message).not.toMatch(
      /This model can['’]t be reached\. Try again or choose Auto\./,
    );
  });

  it('keeps every other failure its own sentence even after text arrived', () => {
    const limited = Object.assign(new Error('rate limit exceeded'), { status: 429 });
    const copy = upstreamFailureCopy(limited, PROVIDER, {
      requestedModel: 'some-pinned-model',
      answerStarted: true,
    });

    expect(copy.code).toBe('provider_rate_limited');
  });
});

describe('a free account that reached its own usage limit', () => {
  it('is not sent to Usage for a reset time that page never shows a free account', () => {
    expect(FREE_USAGE_LIMIT_REACHED_MESSAGE).not.toMatch(/\bUsage\b/);
    expect(FREE_USAGE_LIMIT_REACHED_MESSAGE).not.toMatch(/\bresets? (at|in|on)\b/i);
    expect(FREE_USAGE_LIMIT_REACHED_MESSAGE).toMatch(/your own provider key/);
  });
});

describe('a provider that could not read an attached image', () => {
  // Representative wording; the providers do not publish the exact text.
  it.each([
    'Could not process image',
    'Unable to process input image. Please retry or report the problem.',
    'You uploaded an unsupported image. Please make sure your image is valid.',
    'messages.0.content.1.image.source.base64: The image was specified using the image/png media type, but does not appear to be a valid png image',
  ])('says the image could not be read, not that the request was rejected: %s', (message) => {
    for (const category of ['client_error', 'invalid_input'] as const) {
      const copy = mapClassifiedUpstreamError(
        {
          category,
          code: `${category}_400`,
          retryable: false,
          fallbackable: false,
          status: 400,
          message,
        },
        PROVIDER,
      );
      expect(copy.code).toBe(PROVIDER_REFUSED_IMAGE_CODE);
      expect(copy.message).toBe(PROVIDER_UNREADABLE_IMAGE_MESSAGE);
      expect(copy.message).not.toContain('rejected this request');
    }
  });

  it('names a move a developer API caller and a chat reader can both make', () => {
    expect(PROVIDER_UNREADABLE_IMAGE_MESSAGE).toMatch(
      /This model couldn['’]t read an image in this conversation\. Send a new message without it\./u,
    );
    expect(PROVIDER_UNREADABLE_IMAGE_MESSAGE).not.toMatch(/\bchat\b|continue without it/u);
  });

  it('keeps the generic copy for a refusal that does not name an image', () => {
    const copy = mapClassifiedUpstreamError(
      {
        category: 'client_error',
        code: 'client_error_400',
        retryable: false,
        fallbackable: false,
        status: 400,
        message: 'image_url is not supported for this route',
      },
      PROVIDER,
    );
    expect(copy.code).toBe('provider_rejected_request');
  });

  it('leaves a size refusal to its own copy', () => {
    const copy = mapClassifiedUpstreamError(
      {
        category: 'media_too_large',
        code: 'media_too_large',
        retryable: false,
        fallbackable: false,
        status: 400,
        message: 'image exceeds 5 MB maximum',
      },
      PROVIDER,
    );
    expect(copy.code).toBe('attachment_too_large');
  });
});

describe('a provider safety refusal', () => {
  it('reports a typed policy refusal as content_blocked, which a reload shows as declined', () => {
    const copy = mapClassifiedUpstreamError(
      {
        category: 'safety',
        code: SAFETY_POLICY_REJECTION_CODE,
        retryable: false,
        fallbackable: false,
        status: 400,
        message: 'Input data may contain inappropriate content.',
      },
      PROVIDER,
    );
    expect(copy.code).toBe('content_blocked');
  });

  it('keeps content_filter for a safety reading inferred from the words of a message', () => {
    const copy = mapClassifiedUpstreamError(
      {
        category: 'safety',
        code: 'safety_400',
        retryable: false,
        fallbackable: false,
        status: 400,
        message: 'A safety check failed upstream.',
      },
      PROVIDER,
    );
    expect(copy.code).toBe('content_filter');
  });
});

describe('reading a long provider refusal', () => {
  it('decides on a 1 MB message quickly, reading only its start', () => {
    const message = `${'image '.repeat(200_000)}x`;
    const started = performance.now();
    const copy = mapClassifiedUpstreamError(
      {
        category: 'client_error',
        code: 'client_error_400',
        retryable: false,
        fallbackable: false,
        status: 400,
        message,
      },
      PROVIDER,
    );
    expect(performance.now() - started).toBeLessThan(200);
    expect(copy.code).toBe('provider_rejected_request');
  });
});

describe('a production refusal log says why without saying what was sent', () => {
  it('logs the reason class and the named field, never the provider message', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    mapClassifiedUpstreamError(
      {
        category: 'invalid_input',
        code: 'invalid_request_field',
        retryable: false,
        fallbackable: false,
        status: 400,
        message:
          'messages.1.content.1.image.source.base64: Could not process image of my secret plan',
        requestField: 'messages.1.content.1.image.source.base64',
      },
      PROVIDER,
    );
    const [fields] = warn.mock.calls[0] as [Record<string, unknown>, string];
    expect(fields['reasonClass']).toBe('unreadable_image');
    expect(fields['requestField']).toBe('messages.1.content.1.image.source.base64');
    expect(JSON.stringify(fields)).not.toContain('secret plan');
    warn.mockRestore();
    vi.unstubAllEnvs();
  });

  it('leaves out a named field that is not a plain field path', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    mapClassifiedUpstreamError(
      {
        category: 'invalid_input',
        code: 'invalid_request_field',
        retryable: false,
        fallbackable: false,
        status: 400,
        message: 'bad field',
        requestField: 'messages.0 says hello to the user',
      },
      PROVIDER,
    );
    const [fields] = warn.mock.calls[0] as [Record<string, unknown>, string];
    expect(fields).not.toHaveProperty('requestField');
    expect(fields['reasonClass']).toBe('request_field');
    warn.mockRestore();
  });
});

// A gateway that refuses the account the model (Vercel AI Gateway on a free tier answered 403 "Free
// tier users do not have access to this model" for a current Claude model on 2026-12-13) is not a retired
// model: the copy says the route cannot reach it now and offers the ways forward.
describe('a provider route that refuses the account the model', () => {
  it('never calls a current model retired', () => {
    const shape = mapClassifiedUpstreamError(
      {
        category: 'invalid_model',
        code: 'model_tier_restricted',
        retryable: false,
        fallbackable: true,
        status: 403,
        message: 'Free tier users do not have access to this model.',
      },
      'vercel_gateway',
    );

    expect(shape.message).not.toContain('retired');
    expect(shape.message).toContain('This model can’t be reached right now.');
    expect(shape.message).toContain('Try again');
    expect(shape.message).toContain('Auto');
    expect(shape.message).not.toContain('Free tier');
  });

  it('keeps the retired wording for a model id the provider does not know', () => {
    const shape = mapClassifiedUpstreamError(
      {
        category: 'invalid_model',
        code: 'invalid_model',
        retryable: false,
        fallbackable: true,
        status: 404,
        message: 'model not found',
      },
      PROVIDER,
    );
    expect(shape.message).toContain(
      "This model isn't available and may be retired. Choose another or switch to Auto.",
    );
  });
});
