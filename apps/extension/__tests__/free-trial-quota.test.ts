/**
 * Tests for apps/extension/src/features/cloud-bridge/freeTrialClient.ts
 *
 * Covers:
 *   - Constants: FREE_TRIAL_MODEL, FREE_TRIAL_ENDPOINT
 *   - Auth: getAuthToken (session → local fallback → null), storeSessionToken, clearAuthToken
 *   - streamFreeChat: happy-path SSE streaming, quota_exceeded (403), auth_required (401),
 *     server_error (5xx), network failure, abort, input truncation, [DONE] sentinel,
 *     inline stream error, explicit terminal enforcement, and routing options
 *
 * @vitest-environment jsdom
 */

import {
  getDefaultAutoRoutingProfile,
  listCanonicalModels,
  thinkingOnByDefault,
} from '@agiworkforce/types';
import { SURFACE_REQUEST_HEADER } from '@agiworkforce/cloud-contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from '../_locales/en/messages.json';
import { streamFailureText } from '../src/features/side-panel/chat-state';
import {
  canAccessModelForSubscriptionTier,
  classifyManagedQuotaErrorCode,
  getDefaultModelFor,
  INTERACTIVE_CARD_REQUEST_KEY,
  AGENT_EVENT_SCHEMA_VERSION,
} from '@agiworkforce/types';

const chromeMock = vi.hoisted(() => {
  const localStore: Record<string, unknown> = {};
  const sessionStore: Record<string, unknown> = {};

  const mock = {
    runtime: {
      sendMessage: vi.fn(async (): Promise<{ success: boolean }> => ({ success: true })),
    },
    storage: {
      local: {
        get: vi.fn(async (keys: string | string[]): Promise<Record<string, unknown>> => {
          const result: Record<string, unknown> = {};
          const keyList = Array.isArray(keys) ? keys : [keys];
          for (const k of keyList) {
            if (k in localStore) result[k] = localStore[k];
          }
          return result;
        }),
        set: vi.fn(async (items: Record<string, unknown>): Promise<void> => {
          Object.assign(localStore, items);
        }),
        remove: vi.fn(async (keys: string[]): Promise<void> => {
          for (const k of keys) delete localStore[k];
        }),
      },
      session: {
        get: vi.fn(async (keys: string[]): Promise<Record<string, unknown>> => {
          const result: Record<string, unknown> = {};
          for (const k of keys) {
            if (k in sessionStore) result[k] = sessionStore[k];
          }
          return result;
        }),
        set: vi.fn(async (items: Record<string, unknown>): Promise<void> => {
          Object.assign(sessionStore, items);
        }),
        remove: vi.fn(async (keys: string[]): Promise<void> => {
          for (const k of keys) delete sessionStore[k];
        }),
      },
    },
    _localStore: localStore,
    _sessionStore: sessionStore,
  };

  (globalThis as Record<string, unknown>).chrome = mock;
  return mock;
});

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

const clerkAuthMock = vi.hoisted(() => ({
  getFreshClerkAuthContext: vi.fn(
    async (): Promise<{
      token: string;
      owner: { accountId: string; authIncarnation: string };
    } | null> => null,
  ),
  getFreshClerkToken: vi.fn(async (): Promise<string | null> => null),
  endSession: vi.fn(async (): Promise<void> => undefined),
}));

vi.mock('../src/features/cloud-bridge/clerkAuth', () => clerkAuthMock);

import {
  FREE_TRIAL_MODEL,
  FREE_TRIAL_GATEWAY,
  FREE_TRIAL_ENDPOINT,
  MANAGED_APPROVAL_ENDPOINT,
  MANAGED_MODELS_ENDPOINT,
  MANAGED_USAGE_ENDPOINT,
  MANAGED_CHAT_MAX_INPUT_CHARS,
  MANAGED_CHAT_MAX_ATTACHMENTS,
  MANAGED_CHAT_MAX_SSE_FRAME_CHARS,
  MANAGED_CHAT_MAX_STREAMED_TEXT_CHARS,
  getAuthToken,
  clearAuthToken,
  signOutOfAccount,
  getManagedModelAccess,
  ManagedAccessAuthRequiredError,
  ManagedAccessRefusedError,
  ManagedAccessUnavailableError,
  parseQuotaWarningHeader,
  streamFreeChat,
  streamManagedChatApproval,
  createMultimodalUserContent,
  type FreeTrialMessage,
  type FreeTrialChunk,
} from '../src/features/cloud-bridge/freeTrialClient';

const SIGNED_IN = {
  token: 'token-a',
  owner: { accountId: 'account-a', authIncarnation: 'session-a' },
};

async function collectChunks(gen: AsyncGenerator<FreeTrialChunk>): Promise<FreeTrialChunk[]> {
  const chunks: FreeTrialChunk[] = [];
  for await (const chunk of gen) {
    chunks.push(chunk);
  }
  return chunks;
}

function makeSseStream(dataLines: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const lines = dataLines.map((d) => `data: ${d}\n\n`).join('');
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(lines));
      controller.close();
    },
  });
}

function makeStreamResponse(
  dataLines: string[],
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    // Production always answers a stream with this content type
    // (stream-transform.ts). The client now refuses anything else, because a
    // 200 HTML sign-in page used to be parsed as SSE.
    headers: new Headers({ 'content-type': 'text/event-stream', ...headers }),
    body: makeSseStream(dataLines),
    text: vi.fn().mockResolvedValue(''),
  } as unknown as Response;
}

function makeRawStreamResponse(payload: string, status = 200): Response {
  const encoder = new TextEncoder();
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'text/event-stream' }),
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(payload));
        controller.close();
      },
    }),
    text: vi.fn().mockResolvedValue(''),
  } as unknown as Response;
}

function makeErrorResponse(
  status: number,
  bodyText: string,
  headers: Record<string, string> = {},
): Response {
  return {
    ok: false,
    status,
    headers: new Headers(headers),
    body: null,
    text: vi.fn().mockResolvedValue(bodyText),
  } as unknown as Response;
}

const SAMPLE_MESSAGES: FreeTrialMessage[] = [{ role: 'user', content: 'Hello!' }];
const LEGACY_FREE_PROMPTS_USED_KEY = 'agi_free_prompts_used';

beforeEach(() => {
  for (const k of Object.keys(chromeMock._localStore)) delete chromeMock._localStore[k];
  for (const k of Object.keys(chromeMock._sessionStore)) delete chromeMock._sessionStore[k];
  vi.clearAllMocks();
  fetchMock.mockReset();
  clerkAuthMock.getFreshClerkAuthContext.mockResolvedValue(null);
  clerkAuthMock.getFreshClerkToken.mockResolvedValue(null);
  clerkAuthMock.endSession.mockResolvedValue(undefined);
  (globalThis as Record<string, unknown>).chrome = chromeMock;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('constants', () => {
  it('FREE_TRIAL_MODEL is the free plan default, a model the free plan can reach at no cost', () => {
    expect(FREE_TRIAL_MODEL).toBe(getDefaultModelFor('free', 'chat'));
    expect(canAccessModelForSubscriptionTier(FREE_TRIAL_MODEL, 'free')).toBe(true);
  });

  it('FREE_TRIAL_ENDPOINT points at agiworkforce.com web app (not api.agiworkforce.com)', () => {
    expect(FREE_TRIAL_ENDPOINT).toContain('agiworkforce.com/api/llm/v1/chat/completions');
    expect(FREE_TRIAL_ENDPOINT).not.toContain('api.agiworkforce.com');
  });
});

describe('getManagedModelAccess', () => {
  function accessResponse(body: unknown, status = 200): Response {
    return {
      ok: status >= 200 && status < 300,
      status,
      json: vi.fn().mockResolvedValue(body),
    } as unknown as Response;
  }

  function activeUsageResponse(
    overrides: Partial<{
      plan_tier: string;
      subscription_status: string;
      effective_plan_tier: string;
      usage_percentage: number;
      has_usage_remaining: boolean;
    }> = {},
  ): Response {
    return accessResponse({
      plan_tier: 'premium',
      usage_percentage: 0,
      usage_reset_at: '2026-08-01T00:00:00.000Z',
      has_usage_remaining: true,
      period_start: '2026-07-01T00:00:00.000Z',
      period_end: '2026-08-01T00:00:00.000Z',
      subscription_status: 'active',
      session_usage_percentage: 0,
      session_reset_at: null,
      weekly_usage_percentage: 0,
      weekly_reset_at: null,
      flagship_weekly_usage_percentage: 0,
      flagship_weekly_reset_at: null,
      ...overrides,
    });
  }

  it('uses the bearer credential and forwards cancellation to the model owner', async () => {
    const controller = new AbortController();
    fetchMock
      .mockResolvedValueOnce(
        accessResponse({
          data: [{ id: 'model-a' }],
          x_agi_workforce: { user_tier: 'premium', allowed_auto_modes: ['auto'] },
        }),
      )
      .mockResolvedValueOnce(activeUsageResponse());

    await expect(getManagedModelAccess('session-token', controller.signal)).resolves.toMatchObject({
      subscriptionTier: 'premium',
      modelIds: ['model-a'],
      allowedAutoModes: ['auto'],
    });
    expect(fetchMock).toHaveBeenCalledWith(
      MANAGED_MODELS_ENDPOINT,
      expect.objectContaining({
        method: 'GET',
        signal: controller.signal,
        headers: expect.objectContaining({ Authorization: 'Bearer session-token' }),
      }),
    );
  });

  it('hydrates the canonical Team plan and active status from the usage owner', async () => {
    fetchMock
      .mockResolvedValueOnce(
        accessResponse({
          data: [{ id: 'model-a' }],
          x_agi_workforce: { user_tier: 'premium', allowed_auto_modes: ['auto'] },
        }),
      )
      .mockResolvedValueOnce(
        accessResponse({
          plan_tier: 'team',
          usage_percentage: 37,
          usage_reset_at: '2026-08-01T00:00:00.000Z',
          has_usage_remaining: true,
          period_start: '2026-07-01T00:00:00.000Z',
          period_end: '2026-08-01T00:00:00.000Z',
          subscription_status: 'active',
          session_usage_percentage: 12,
          session_reset_at: '2026-07-26T20:00:00.000Z',
          weekly_usage_percentage: 21,
          weekly_reset_at: '2026-07-31T20:00:00.000Z',
          flagship_weekly_usage_percentage: 5,
          flagship_weekly_reset_at: '2026-07-31T20:00:00.000Z',
          credits: {
            monthly: {
              allowance: 2_000,
              used: 740,
              remaining: 1_260,
              reset_at: '2026-08-01T00:00:00.000Z',
            },
            weekly: { allowance: 500, used: 105, remaining: 395, reset_at: null },
            five_hour: { allowance: 50, used: 6, remaining: 44, reset_at: null },
            flagship_weekly: null,
            purchased: { remaining: 1_200, overage_enabled: true },
          },
        }),
      );

    await expect(getManagedModelAccess('session-token')).resolves.toMatchObject({
      subscriptionTier: 'team',
      subscriptionStatus: 'active',
      usage: {
        plan_tier: 'team',
        usage_percentage: 37,
        usage_reset_at: '2026-08-01T00:00:00.000Z',
        has_usage_remaining: true,
        credits: {
          monthly: { allowance: 2_000, used: 740, remaining: 1_260 },
          flagship_weekly: null,
          purchased: { remaining: 1_200, overage_enabled: true },
        },
      },
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      MANAGED_USAGE_ENDPOINT,
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer session-token' }),
      }),
    );
  });

  it('takes the entitled plan from the server when it states one, as for seats and grace', async () => {
    fetchMock
      .mockResolvedValueOnce(
        accessResponse({
          data: [{ id: 'model-a' }],
          x_agi_workforce: { user_tier: 'premium', allowed_auto_modes: ['auto'] },
        }),
      )
      .mockResolvedValueOnce(
        activeUsageResponse({
          plan_tier: 'enterprise',
          subscription_status: 'past_due',
          effective_plan_tier: 'enterprise',
        }),
      );

    await expect(getManagedModelAccess('session-token')).resolves.toMatchObject({
      subscriptionTier: 'enterprise',
    });

    fetchMock
      .mockResolvedValueOnce(
        accessResponse({
          data: [{ id: 'model-a' }],
          x_agi_workforce: { user_tier: 'premium', allowed_auto_modes: ['auto'] },
        }),
      )
      .mockResolvedValueOnce(
        activeUsageResponse({
          plan_tier: 'team',
          subscription_status: 'active',
          effective_plan_tier: 'free',
        }),
      );

    await expect(getManagedModelAccess('session-token')).resolves.toMatchObject({
      subscriptionTier: 'free',
    });
  });

  it('fails closed to Free when a retained paid plan is no longer entitled', async () => {
    fetchMock
      .mockResolvedValueOnce(
        accessResponse({
          data: [{ id: 'model-a' }],
          x_agi_workforce: { user_tier: 'premium', allowed_auto_modes: ['auto'] },
        }),
      )
      .mockResolvedValueOnce(
        accessResponse({
          plan_tier: 'premium',
          usage_percentage: 100,
          usage_reset_at: null,
          has_usage_remaining: false,
          period_start: null,
          period_end: null,
          subscription_status: 'canceled',
          session_usage_percentage: 100,
          session_reset_at: null,
          weekly_usage_percentage: 100,
          weekly_reset_at: null,
          flagship_weekly_usage_percentage: 100,
          flagship_weekly_reset_at: null,
        }),
      );

    await expect(getManagedModelAccess('session-token')).resolves.toMatchObject({
      subscriptionTier: 'free',
      accountPlanTier: 'premium',
      subscriptionStatus: 'canceled',
    });
  });

  it('normalizes duplicates and caps untrusted server arrays', async () => {
    fetchMock
      .mockResolvedValueOnce(
        accessResponse({
          data: [
            { id: ' model-a ' },
            { id: 'model-a' },
            ...Array.from({ length: 250 }, (_, index) => ({ id: `model-${index}` })),
          ],
          x_agi_workforce: {
            user_tier: 'premium',
            allowed_auto_modes: [
              ' auto ',
              'auto',
              ...Array.from({ length: 100 }, (_, index) => `mode-${index}`),
            ],
          },
        }),
      )
      .mockResolvedValueOnce(activeUsageResponse());

    const access = await getManagedModelAccess('session-token');
    expect(access.modelIds).toHaveLength(200);
    expect(access.modelIds[0]).toBe('model-a');
    expect(access.allowedAutoModes).toHaveLength(50);
    expect(access.allowedAutoModes[0]).toBe('auto');
  });

  it('fails closed on empty auth, rejected auth, and malformed payloads', async () => {
    await expect(getManagedModelAccess('   ')).rejects.toThrow('Authentication is required');
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock
      .mockResolvedValueOnce(accessResponse({}, 401))
      .mockResolvedValueOnce(accessResponse({}, 401));
    await expect(getManagedModelAccess('expired')).rejects.toThrow('Authentication is required');

    fetchMock
      .mockResolvedValueOnce(
        accessResponse({
          data: [{ id: '' }],
          x_agi_workforce: { user_tier: '', allowed_auto_modes: [] },
        }),
      )
      .mockResolvedValueOnce(activeUsageResponse());
    await expect(getManagedModelAccess('token')).rejects.toThrow('Invalid model-access response');
  });

  it('tells a rejected credential, a policy refusal and an unavailable server apart', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(activeUsageResponse());
    await expect(getManagedModelAccess('token')).rejects.toBeInstanceOf(
      ManagedAccessAuthRequiredError,
    );

    const policy = 'This workspace is locked down while an incident is investigated.';
    fetchMock.mockResolvedValueOnce(activeUsageResponse()).mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 'FORBIDDEN', message: policy } }), {
        status: 403,
      }),
    );
    const refused = getManagedModelAccess('token');
    await expect(refused).rejects.toBeInstanceOf(ManagedAccessRefusedError);
    await expect(refused).rejects.toThrow(policy);

    fetchMock
      .mockResolvedValueOnce(new Response('{}', { status: 503, headers: { 'Retry-After': '5' } }))
      .mockResolvedValueOnce(activeUsageResponse());
    const unavailable = getManagedModelAccess('token').catch((error: unknown) => error);
    const error = await unavailable;
    expect(error).not.toBeInstanceOf(ManagedAccessAuthRequiredError);
    expect(error).not.toBeInstanceOf(ManagedAccessRefusedError);
    expect(error).toBeInstanceOf(ManagedAccessUnavailableError);
    expect((error as ManagedAccessUnavailableError).retryAfterSeconds).toBe(5);
  });

  it('tells a plan refusal from a workspace policy by the reason the server gives', async () => {
    const plan = 'Your plan does not include Cloud in the CLI and VS Code.';
    fetchMock
      .mockResolvedValueOnce(activeUsageResponse())
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { code: 'developer_surface_plan_required', message: plan } }),
          { status: 403 },
        ),
      );
    const planRefusal = await getManagedModelAccess('token').catch((error: unknown) => error);
    expect(planRefusal).toBeInstanceOf(ManagedAccessRefusedError);
    expect(planRefusal).toMatchObject({ kind: 'plan', message: plan });

    const policy = 'Your workspace administrator does not allow access from the Chrome extension.';
    fetchMock.mockResolvedValueOnce(activeUsageResponse()).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { type: 'organization_policy', code: 'surface_not_allowed', message: policy },
        }),
        { status: 403 },
      ),
    );
    const policyRefusal = await getManagedModelAccess('token').catch((error: unknown) => error);
    expect(policyRefusal).toMatchObject({ kind: 'policy', message: policy });

    fetchMock.mockResolvedValueOnce(activeUsageResponse()).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            type: 'organization_policy',
            code: 'workspace_policy_unavailable',
            message: 'We could not confirm your workspace security settings.',
          },
        }),
        { status: 503, headers: { 'retry-after': '5' } },
      ),
    );
    const policyOutage = await getManagedModelAccess('token').catch((error: unknown) => error);
    expect(policyOutage).toBeInstanceOf(ManagedAccessUnavailableError);
  });

  it('propagates an abort without retrying or converting it into admission', async () => {
    const controller = new AbortController();
    const abort = new DOMException('Aborted', 'AbortError');
    fetchMock.mockRejectedValue(abort);
    controller.abort();

    await expect(getManagedModelAccess('token', controller.signal)).rejects.toBe(abort);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('getAuthToken', () => {
  it('returns null when both stores are empty', async () => {
    expect(await getAuthToken()).toBeNull();
  });

  it('returns a fresh Clerk Native API session token', async () => {
    clerkAuthMock.getFreshClerkToken.mockResolvedValueOnce('sess-token-abc');
    expect(await getAuthToken()).toBe('sess-token-abc');
  });

  it('falls back to local dev token when session is empty', async () => {
    chromeMock._localStore['agi_dev_bearer_token'] = 'dev-token-xyz';
    expect(await getAuthToken()).toBe('dev-token-xyz');
  });

  it('prefers the Clerk session over a local dev token', async () => {
    clerkAuthMock.getFreshClerkToken.mockResolvedValueOnce('sess-token');
    chromeMock._localStore['agi_dev_bearer_token'] = 'dev-token';
    expect(await getAuthToken()).toBe('sess-token');
  });

  it('ignores empty string tokens', async () => {
    clerkAuthMock.getFreshClerkToken.mockResolvedValueOnce('');
    chromeMock._localStore['agi_dev_bearer_token'] = '';
    expect(await getAuthToken()).toBeNull();
  });

  it('surfaces Clerk failures when the user explicitly checks sign-in', async () => {
    clerkAuthMock.getFreshClerkToken.mockRejectedValueOnce(
      new Error('Extension origin is not allowed by Clerk'),
    );

    await expect(getAuthToken(true)).rejects.toThrow('Extension origin is not allowed by Clerk');
  });
});

describe('clearAuthToken', () => {
  it('removes both session and local tokens', async () => {
    chromeMock._sessionStore['agi_clerk_session_token'] = 'sess';
    chromeMock._localStore['agi_dev_bearer_token'] = 'dev';
    await clearAuthToken();
    expect(clerkAuthMock.endSession).not.toHaveBeenCalled();
    expect(chromeMock._sessionStore['agi_clerk_session_token']).toBeUndefined();
    expect(chromeMock._localStore['agi_dev_bearer_token']).toBeUndefined();
  });

  it('says nothing to the worker and keeps the profile: the account may already be another', async () => {
    const profile = { firstName: 'Ada', email: 'ada@example.test' };
    chromeMock._localStore['agi_autofill_profile'] = profile;
    clerkAuthMock.getFreshClerkAuthContext.mockResolvedValueOnce(SIGNED_IN);
    await clearAuthToken();
    expect(chromeMock._localStore['agi_autofill_profile']).toEqual(profile);
    expect(chromeMock.runtime.sendMessage).not.toHaveBeenCalled();
    expect(clerkAuthMock.endSession).not.toHaveBeenCalled();
  });
});

describe('signOutOfAccount', () => {
  it('ends the session, then stops the work, and only then has the worker clear', async () => {
    const order: string[] = [];
    clerkAuthMock.getFreshClerkAuthContext.mockResolvedValueOnce(SIGNED_IN);
    clerkAuthMock.endSession.mockImplementationOnce(async () => void order.push('ended'));
    chromeMock.runtime.sendMessage.mockImplementationOnce(async (message: unknown) => {
      order.push('cleared');
      expect(message).toEqual({
        type: 'MANAGED_CLOUD_AUTH_CHANGED',
        previousOwner: SIGNED_IN.owner,
      });
      return { success: true, profileCleared: true } as never;
    });
    await expect(
      signOutOfAccount(SIGNED_IN.owner, async () => void order.push('stopped')),
    ).resolves.toEqual({ profileCleared: true });
    expect(order).toEqual(['ended', 'stopped', 'cleared']);
    expect(clerkAuthMock.endSession).toHaveBeenCalledExactlyOnceWith(SIGNED_IN);
  });

  it.each([
    [
      'the session was not ended',
      () => clerkAuthMock.endSession.mockRejectedValueOnce(new Error()),
    ],
    [
      'the sign-in cannot be read',
      () => clerkAuthMock.getFreshClerkAuthContext.mockRejectedValueOnce(new Error('offline')),
    ],
  ])('clears nothing when %s', async (_case, arrange) => {
    clerkAuthMock.getFreshClerkAuthContext.mockResolvedValue(SIGNED_IN);
    arrange();
    chromeMock._sessionStore['agi_clerk_session_token'] = 'session-token';
    const stop = vi.fn();
    await expect(signOutOfAccount(SIGNED_IN.owner, stop)).rejects.toThrow();
    expect(stop).not.toHaveBeenCalled();
    expect(chromeMock.runtime.sendMessage).not.toHaveBeenCalled();
    expect(chromeMock._sessionStore['agi_clerk_session_token']).toBe('session-token');
  });

  it('says that the profile stayed when the worker did not confirm its removal', async () => {
    clerkAuthMock.getFreshClerkAuthContext.mockResolvedValueOnce(SIGNED_IN);
    chromeMock.runtime.sendMessage.mockRejectedValueOnce(new Error('No receiver'));
    await expect(signOutOfAccount(SIGNED_IN.owner)).resolves.toEqual({ profileCleared: false });
  });
});

describe('streamFreeChat, network failure', () => {
  it('yields server_error on network exception', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Failed to fetch'));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'server_error' });
  });

  it('does not create the retired local prompt counter on network failure', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });

  it('yields error with code server_error on AbortError', async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('AbortError'), { name: 'AbortError' }));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'server_error' });
  });
});

describe('streamFreeChat, the model it asks for', () => {
  it('asks for Auto when no model is given, so the server may answer with another one', async () => {
    fetchMock.mockResolvedValueOnce(makeErrorResponse(500, 'down'));
    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(options.body as string)).toMatchObject({
      model: getDefaultAutoRoutingProfile().id,
    });
  });
});

describe('streamFreeChat, auth and quota errors', () => {
  it('yields auth_required on 401 without clearing ambient auth in the transport', async () => {
    chromeMock._sessionStore['agi_clerk_session_token'] = 'bad-token';
    fetchMock.mockResolvedValueOnce(makeErrorResponse(401, 'Unauthorized'));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'bad-token'));
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'auth_required' });
    expect(chromeMock._sessionStore['agi_clerk_session_token']).toBe('bad-token');
    expect(clerkAuthMock.endSession).not.toHaveBeenCalled();
  });

  it('yields quota_exceeded on 403 with the server usage-budget code', async () => {
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(
        403,
        JSON.stringify({ error: { code: 'free_trial_token_budget_reached' } }),
      ),
    );
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'quota_exceeded' });
  });

  it('does not publish a local counter on 403 quota_exceeded', async () => {
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(403, '{"error":{"code":"free_trial_token_budget_reached"}}'),
    );
    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });

  it('yields plan_required on 403 without quota keywords', async () => {
    fetchMock.mockResolvedValueOnce(makeErrorResponse(403, 'plan gated'));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'plan_required' });
  });

  it('treats a generic 429 as rate limiting without corrupting the free quota cache', async () => {
    fetchMock.mockResolvedValueOnce(makeErrorResponse(429, '{"error":"rate_limited"}'));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    expect(chunks[0]).toMatchObject({ type: 'error', code: 'rate_limited' });
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });

  it('says which allowance is used up, and not that requests are too many', async () => {
    const message = 'Today’s messages are used up. Save more after midnight UTC.';
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(
        429,
        JSON.stringify({
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message,
            details: { code: 'free_daily_message_limit_reached' },
          },
        }),
      ),
    );

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    expect(chunks[0]).toEqual({ type: 'error', code: 'rate_limited', message });
  });

  it('says what the server says when the account already has an answer running', async () => {
    const message =
      'Your plan allows 1 response at a time and one is already running. Stop a running response or wait for it to finish, then send this message again.';
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(
        429,
        JSON.stringify({ error: { code: 'concurrent_turn_limit_reached', message } }),
      ),
    );

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    expect(chunks[0]).toEqual({ type: 'error', code: 'rate_limited', message });
  });

  it('treats an upgrade-required 403 as a plan gate, not a usage counter', async () => {
    fetchMock.mockResolvedValueOnce(makeErrorResponse(403, 'Upgrade your plan'));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'plan_required' });
  });

  it('treats the free-surface restriction as a plan gate', async () => {
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(403, '{"error":{"code":"free_trial_surface_unavailable"}}'),
    );
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'plan_required' });
  });
});

describe('streamFreeChat, a refusal that names its reason', () => {
  const refusal = (code: string, message: string) =>
    makeErrorResponse(403, JSON.stringify({ error: { code, message } }));

  it.each(['model_may_train', 'no_training_model_available', 'model_not_available'])(
    'shows the server reason for %s and keeps the model switch available',
    async (code) => {
      const message = 'This model may train on your chats. Choose another model.';
      fetchMock.mockResolvedValueOnce(refusal(code, message));
      const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
      expect(chunks[0]).toMatchObject({ type: 'error', code: 'model_refused', message });
    },
  );

  it('shows an administrator refusal in the server words as a policy, not a plan', async () => {
    const message = 'Your workspace administrator has turned off web search.';
    fetchMock.mockResolvedValueOnce(refusal('feature_disabled', message));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'policy_blocked', message });
  });

  it('labels any 403 the workspace policy sends as a policy, whatever its code', async () => {
    const message = 'Your workspace administrator does not allow access from the Chrome extension.';
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(
        403,
        JSON.stringify({
          error: { type: 'organization_policy', code: 'surface_not_allowed', message },
        }),
      ),
    );
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'policy_blocked', message });
  });

  // A passkey or address gate is not a plan limit.
  it.each(['PASSKEY_REQUIRED', 'IP_NOT_ALLOWED'])(
    'refuses an account gate (%s) in the server words without offering plans',
    async (code) => {
      const message = 'Add a passkey to your account to keep using AGI Cloud.';
      fetchMock.mockResolvedValueOnce(refusal(code, message));
      const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
      expect(chunks[0]).toMatchObject({ type: 'error', code: 'policy_blocked', message });
    },
  );

  it('names the account check, not a plan, when an account gate gives no reason', async () => {
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(403, JSON.stringify({ error: { code: 'PASSKEY_REQUIRED' } })),
    );
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'policy_blocked' });
    expect((chunks[0] as { message: string }).message).toMatch(/sign-in check/);
    expect((chunks[0] as { message: string }).message).not.toMatch(/plan/i);
  });

  it('falls back to the fixed sentence when the server gave no reason', async () => {
    fetchMock.mockResolvedValueOnce(makeErrorResponse(403, 'plan gated'));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({
      code: 'plan_required',
      message: 'This AGI Cloud capability is not available for the current account.',
    });
  });
});

describe('streamFreeChat, a rate limit that states its wait', () => {
  it('carries the Retry-After header in seconds', async () => {
    fetchMock.mockResolvedValueOnce(makeErrorResponse(429, '{}', { 'Retry-After': '30' }));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({ code: 'rate_limited', retryAfterSeconds: 30 });
  });

  it('reads a Retry-After given as an HTTP date', async () => {
    const at = new Date(Date.now() + 120_000).toUTCString();
    fetchMock.mockResolvedValueOnce(makeErrorResponse(429, '{}', { 'Retry-After': at }));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    const seconds = (chunks[0] as { retryAfterSeconds?: number }).retryAfterSeconds;
    expect(seconds).toBeGreaterThanOrEqual(115);
    expect(seconds).toBeLessThanOrEqual(121);
  });

  it('does not say try again twice once a wait is stated', async () => {
    type Entry = { message: string; placeholders?: Record<string, { content: string }> };
    Object.assign(globalThis.chrome as object, {
      i18n: {
        getUILanguage: () => 'en',
        getMessage: (key: string, substitutions: string[] = []) => {
          const entry = (catalog as Record<string, Entry>)[key];
          if (!entry) return '';
          return entry.message.replace(/\$([A-Z_]+)\$/g, (_match, name: string) => {
            const index = Number(
              (entry.placeholders?.[name.toLowerCase()]?.content ?? '$0').slice(1),
            );
            return substitutions[index - 1] ?? '';
          });
        },
      },
    });
    fetchMock.mockResolvedValueOnce(makeErrorResponse(429, '{}', { 'Retry-After': '30' }));
    const stated = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    fetchMock.mockResolvedValueOnce(makeErrorResponse(429, '{}'));
    const unstated = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    const withWait = streamFailureText((stated[0] as { message: string }).message, {
      retryAfterSeconds: (stated[0] as { retryAfterSeconds?: number }).retryAfterSeconds,
    });
    const withoutWait = streamFailureText((unstated[0] as { message: string }).message, {});
    expect(withWait.match(/Try again/g)).toHaveLength(1);
    expect(withWait).toContain('30 seconds');
    expect(withoutWait.match(/Try again/g)).toHaveLength(1);
  });

  it('falls back to the wait in the response body', async () => {
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(
        429,
        JSON.stringify({
          error: { code: 'RATE_LIMIT_EXCEEDED', retry_after_seconds: 45 },
        }),
      ),
    );
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({ code: 'rate_limited', retryAfterSeconds: 45 });
  });

  it('states no wait when none was given or the figure is not credible', async () => {
    fetchMock.mockResolvedValueOnce(makeErrorResponse(429, '{}'));
    fetchMock.mockResolvedValueOnce(makeErrorResponse(429, '{}', { 'Retry-After': '999999999' }));
    const none = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    const absurd = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(none[0]).not.toHaveProperty('retryAfterSeconds');
    expect(absurd[0]).not.toHaveProperty('retryAfterSeconds');
  });
});

describe('streamFreeChat, plan-limit refusals', () => {
  it('carries the refusing limit and its recovery link to the panel', async () => {
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(
        429,
        JSON.stringify({
          error: {
            message: 'You have used your 50 credits for this 5-hour window.',
            type: 'insufficient_quota',
            code: 'rolling_five_hour_limit_reached',
            resets_at: '2026-09-27T14:00:00.000Z',
            recovery: { action: 'top_up', href: '/settings/billing' },
          },
        }),
      ),
    );

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    expect(chunks).toEqual([
      {
        type: 'error',
        code: 'quota_exceeded',
        message: 'You have used your 50 credits for this 5-hour window.',
        quota: {
          code: 'rolling_five_hour_limit_reached',
          recovery: { action: 'top_up', href: '/settings/billing' },
          resetAt: '2026-09-27T14:00:00.000Z',
        },
      },
    ]);
  });

  it('names when a Free limit lifts, from the refusal itself, in one notice with its upgrade', async () => {
    const resetsAt = new Date(Date.now() + (5 * 60 + 58) * 60_000 + 30_000).toISOString();
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(
        429,
        JSON.stringify({
          error: {
            message: 'You have reached the free usage limit on your account.',
            type: 'insufficient_quota',
            code: 'free_trial_token_budget_reached',
            resets_at: resetsAt,
            recovery: { action: 'upgrade', href: '/pricing' },
          },
        }),
      ),
    );

    const [failure] = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    expect(failure).toMatchObject({
      type: 'error',
      code: 'quota_exceeded',
      quota: {
        code: 'free_trial_token_budget_reached',
        recovery: { action: 'upgrade', href: '/pricing' },
        resetAt: resetsAt,
      },
    });
    const message = failure?.type === 'error' ? failure.message : '';
    expect(streamFailureText(message, { resetLabel: 'Resets in 5 hr 58 min' })).toBe(
      'You have reached the free usage limit on your account. Resets in 5 hr 58 min.',
    );
  });

  // The account's own cap is worded from the catalog (the server's sentence offers an own provider key Chrome does not have); a program stop keeps its sentence.
  it('words the account cap from the catalog, never with an own-key offer', async () => {
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(
        429,
        JSON.stringify({
          error: {
            message:
              "You've reached your free usage limit. Try again after it resets, or use your own provider key.",
            type: 'insufficient_quota',
            code: 'free_trial_token_budget_reached',
            reason: 'account_cap',
            recovery: { action: 'upgrade', href: '/pricing' },
          },
        }),
      ),
    );
    const [failure] = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    const message = failure?.type === 'error' ? failure.message : '';
    expect(failure).toMatchObject({ type: 'error', code: 'quota_exceeded' });
    expect(message).not.toMatch(/provider key/i);
    expect(message).toBe(
      'You have reached the current free usage limit. Upgrade for more models and features.',
    );
  });

  it('keeps the shared daily stop in the server words, so it is never called the reader own limit', async () => {
    const shared =
      "Free cloud usage has reached today's shared limit and is paused until Dec 14, 2026, 00:00 UTC. Upgrade to keep going.";
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(
        429,
        JSON.stringify({
          error: {
            message: shared,
            type: 'insufficient_quota',
            code: 'free_trial_token_budget_reached',
            reason: 'public_budget_exhausted',
          },
        }),
      ),
    );
    const [failure] = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(failure).toMatchObject({ type: 'error', code: 'quota_exceeded', message: shared });
  });

  it('keeps a refusal that states its own clock time free of a second reset', () => {
    const shared =
      "Free cloud usage has reached today's shared limit and is paused until Dec 6, 2026, 00:00 UTC. Upgrade to keep going.";
    expect(streamFailureText(shared, { resetLabel: 'Resets in 27 hr' })).toBe(shared);
  });

  it('drops a reset time the refusal states in a form no clock can read', async () => {
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(
        429,
        JSON.stringify({
          error: {
            type: 'insufficient_quota',
            code: 'free_trial_token_budget_reached',
            resets_at: 'soon',
          },
        }),
      ),
    );

    const [failure] = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    expect(failure).toMatchObject({ quota: { code: 'free_trial_token_budget_reached' } });
    expect(failure).not.toHaveProperty('quota.resetAt');
  });

  it('states the account limit when a credit refusal carries no sentence', async () => {
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(
        402,
        JSON.stringify({ error: { type: 'insufficient_quota', code: 'monthly_limit_exceeded' } }),
      ),
    );

    const [failure] = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    expect(failure).toMatchObject({
      type: 'error',
      code: 'quota_exceeded',
      quota: { code: 'monthly_limit_exceeded' },
    });
    expect(failure).not.toHaveProperty('quota.recovery');
    expect(failure?.type === 'error' ? failure.message : '').toContain(
      "You've reached your usage limit. See Usage in AGI Cloud settings for the reset time, or agiworkforce.com/pricing for plans.",
    );
  });

  it('treats a model or capability the plan excludes as a plan gate', async () => {
    const reason = classifyManagedQuotaErrorCode('free_trial_model_only')?.reason;
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(403, JSON.stringify({ error: { code: 'free_trial_model_only' } })),
    );

    const [failure] = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    expect(failure).toEqual({
      type: 'error',
      code: 'plan_required',
      message: reason,
      quota: { code: 'free_trial_model_only' },
    });
  });

  it('drops a recovery link that could leave AGI Workforce or name an unknown action', async () => {
    for (const recovery of [
      { action: 'top_up', href: 'https://example.invalid/settings/billing' },
      { action: 'top_up', href: '//example.invalid/settings/billing' },
      { action: 'refund', href: '/settings/billing' },
    ]) {
      fetchMock.mockResolvedValueOnce(
        makeErrorResponse(
          429,
          JSON.stringify({ error: { code: 'rolling_weekly_limit_reached', recovery } }),
        ),
      );

      const [failure] = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

      expect(failure, JSON.stringify(recovery)).toMatchObject({
        type: 'error',
        code: 'quota_exceeded',
        quota: { code: 'rolling_weekly_limit_reached' },
      });
      expect(failure, JSON.stringify(recovery)).not.toHaveProperty('quota.recovery');
    }
  });

  it('keeps request-rate throttling out of the plan-limit path', async () => {
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(429, JSON.stringify({ error: { code: 'rate_limit_exceeded' } })),
    );

    const [failure] = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    expect(failure).toMatchObject({ type: 'error', code: 'rate_limited' });
    expect(failure).not.toHaveProperty('quota');
  });

  it('reads a plan limit that arrives on the stream the same way', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({
          error: {
            message: 'You have used your weekly capacity for the most capable models.',
            code: 'flagship_weekly_limit_reached',
            recovery: { action: 'upgrade', href: '/pricing' },
          },
        }),
      ]),
    );

    const [failure] = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    expect(failure).toMatchObject({
      type: 'error',
      code: 'quota_exceeded',
      message: 'You have used your weekly capacity for the most capable models.',
      quota: {
        code: 'flagship_weekly_limit_reached',
        recovery: { action: 'upgrade', href: '/pricing' },
      },
    });
  });
});

describe('quota warning header', () => {
  it('reads the scope and share used from x-quota-warning', () => {
    expect(parseQuotaWarningHeader('scope=rolling_weekly; used_percent=82')).toEqual({
      scope: 'rolling_weekly',
      usedPercent: 82,
    });
    expect(parseQuotaWarningHeader('used_percent=140;scope=billing_period')).toEqual({
      scope: 'billing_period',
      usedPercent: 100,
    });
  });

  it('ignores a header it cannot state honestly', () => {
    expect(parseQuotaWarningHeader(null)).toBeNull();
    expect(parseQuotaWarningHeader('')).toBeNull();
    expect(parseQuotaWarningHeader('scope=daily; used_percent=90')).toBeNull();
    expect(parseQuotaWarningHeader('scope=rolling_weekly; used_percent=soon')).toBeNull();
    expect(parseQuotaWarningHeader('scope=rolling_weekly')).toBeNull();
  });

  it('hands the warning to the panel before the reply streams', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse(
        [JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] })],
        200,
        { 'x-quota-warning': 'scope=rolling_five_hour; used_percent=91' },
      ),
    );

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    expect(chunks[0]).toEqual({
      type: 'quota-warning',
      warning: { scope: 'rolling_five_hour', usedPercent: 91 },
    });
    expect(chunks.map((chunk) => chunk.type)).toEqual(['quota-warning', 'text', 'done']);
  });
});

describe('streamFreeChat, 5xx server error', () => {
  it('yields server_error on 500 response', async () => {
    fetchMock.mockResolvedValueOnce(makeErrorResponse(500, 'Internal Server Error'));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'server_error' });
  });

  it('does not snap counter to limit on 5xx', async () => {
    fetchMock.mockResolvedValueOnce(makeErrorResponse(502, 'Bad Gateway'));
    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });
});

describe('streamFreeChat, SSE happy path', () => {
  it('keeps reading after a provider tool step until delayed final text and a terminal stop arrive', async () => {
    const encoder = new TextEncoder();
    let cancelled = false;
    let deliveredFinal = false;
    const cancel = vi.fn(() => {
      cancelled = true;
    });
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-a', type: 'function', function: { name: 'web_fetch', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] })}\n\n`,
          ),
        );
        setTimeout(() => {
          if (cancelled) return;
          deliveredFinal = true;
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ choices: [{ delta: { content: 'The final page summary follows the completed tool step.' }, finish_reason: null }] })}\n\n`,
            ),
          );
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`,
            ),
          );
          controller.close();
        }, 25);
      },
      cancel,
    });
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/event-stream' }),
      body,
    });

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));

    expect(deliveredFinal).toBe(true);
    expect(chunks).toEqual([
      { type: 'text', text: 'The final page summary follows the completed tool step.' },
      { type: 'done' },
    ]);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('yields text chunks and a done chunk on successful stream', async () => {
    const sseLines = [
      JSON.stringify({ choices: [{ delta: { content: 'Hello' }, finish_reason: null }] }),
      JSON.stringify({ choices: [{ delta: { content: ' world' }, finish_reason: null }] }),
      JSON.stringify({ choices: [{ delta: { content: '' }, finish_reason: 'stop' }] }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));
    const textChunks = chunks.filter((c) => c.type === 'text');
    const doneChunks = chunks.filter((c) => c.type === 'done');

    expect(textChunks).toHaveLength(2);
    expect((textChunks[0] as { type: 'text'; text: string }).text).toBe('Hello');
    expect((textChunks[1] as { type: 'text'; text: string }).text).toBe(' world');
    expect(doneChunks).toHaveLength(1);
  });

  it('removes empty and arbitrarily chunked thinking markers from public answer chunks', async () => {
    const wire = '<thinking></thinking>Before<thinking>private reasoning</thinking>After';
    const deltas = Array.from(wire).map((content) =>
      JSON.stringify({ choices: [{ delta: { content }, finish_reason: null }] }),
    );
    deltas.push(JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] }));
    fetchMock.mockResolvedValueOnce(makeStreamResponse(deltas));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));
    const publicText = chunks
      .filter((chunk): chunk is Extract<FreeTrialChunk, { type: 'text' }> => chunk.type === 'text')
      .map((chunk) => chunk.text)
      .join('');
    expect(publicText).toBe('BeforeAfter');
    expect(JSON.stringify(chunks)).not.toContain('private reasoning');
    expect(JSON.stringify(chunks)).not.toContain('<thinking>');
    expect(chunks.at(-1)).toEqual({ type: 'done' });
  });

  it('does not mistake an unclosed reasoning block for a rendered answer', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({
          choices: [
            { delta: { content: '<thinking>private reasoning</thin' }, finish_reason: null },
          ],
        }),
        JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] }),
      ]),
    );
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));
    expect(chunks.some((chunk) => chunk.type === 'text')).toBe(false);
    expect(chunks.at(-1)).toMatchObject({ type: 'error', code: 'protocol_error' });
    expect(JSON.stringify(chunks)).not.toContain('private reasoning');
  });

  it('preserves ordinary code text and a trailing partial tag at stream completion', async () => {
    const answer = '```ts\nif (a < b) return "<think>";\n```\nPartial <thin';
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: answer }, finish_reason: 'stop' }] }),
      ]),
    );
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));
    expect(
      chunks
        .filter(
          (chunk): chunk is Extract<FreeTrialChunk, { type: 'text' }> => chunk.type === 'text',
        )
        .map((chunk) => chunk.text)
        .join(''),
    ).toBe(answer);
    expect(chunks.at(-1)).toEqual({ type: 'done' });
  });

  it('does not publish a local prompt counter on successful stream', async () => {
    const sseLines = [
      JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));

    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });

  it('does not mutate the free-tier display cache for a paid account', async () => {
    const sseLines = [
      JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));

    await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'valid-token', { model: FREE_TRIAL_MODEL }),
    );

    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });

  it('handles [DONE] sentinel without an explicit finish_reason', async () => {
    const sseLines = [
      JSON.stringify({ choices: [{ delta: { content: 'hi' }, finish_reason: null }] }),
      '[DONE]',
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));
    expect(chunks.filter((c) => c.type === 'done')).toHaveLength(1);
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });

  it('accepts alternative done format: parsed.done = true', async () => {
    const sseLines = [
      JSON.stringify({ content: 'hello', done: false }),
      JSON.stringify({ content: '', done: true }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));
    expect(chunks.some((c) => c.type === 'done')).toBe(true);
    const textChunks = chunks.filter((c) => c.type === 'text');
    expect((textChunks[0] as { type: 'text'; text: string }).text).toBe('hello');
  });

  it('fails closed when the server reports success without any visible text', async () => {
    fetchMock.mockResolvedValueOnce(makeStreamResponse(['[DONE]']));

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));

    expect(chunks).toEqual([expect.objectContaining({ type: 'error', code: 'protocol_error' })]);
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });

  it('decodes CR-only SSE framing', async () => {
    fetchMock.mockResolvedValueOnce(
      makeRawStreamResponse(
        `data: ${JSON.stringify({ content: 'hello', done: false })}\r\rdata: [DONE]\r\r`,
      ),
    );

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));

    expect(chunks).toEqual([{ type: 'text', text: 'hello' }, { type: 'done' }]);
  });

  it('joins multiple data lines into one standards-compliant SSE event', async () => {
    fetchMock.mockResolvedValueOnce(
      makeRawStreamResponse(
        'data: {"content":\n' + 'data: "hello","done":false}\n\n' + 'data: [DONE]\n\n',
      ),
    );

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));

    expect(chunks).toEqual([{ type: 'text', text: 'hello' }, { type: 'done' }]);
  });

  it('preserves validated generated-file and interactive-card deltas', async () => {
    const card = {
      schemaVersion: 1,
      cardId: 'tool-call-1',
      kind: 'clarify.v1',
      createdAt: '2026-08-13T00:00:00.000Z',
      fallback: { headline: 'One question', text: 'Which format do you prefer?' },
      producedBy: { toolCallId: 'tool-call-1', toolName: 'ask_clarifying_questions' },
      body: {
        questions: [
          {
            id: 'q1',
            header: 'Format',
            question: 'Which format do you prefer?',
            options: [{ id: 'csv', label: 'CSV', description: 'Spreadsheet-friendly' }],
            multiSelect: false,
            isOther: true,
            isSecret: false,
          },
        ],
        state: { status: 'pending' },
      },
    };
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({
          choices: [
            {
              delta: {
                x_generated_files: {
                  files: [
                    {
                      id: 'file-1',
                      file_name: 'result.csv',
                      mime_type: 'text/csv',
                      uri: '/api/files/file-1',
                      byte_count: 12,
                      kind: 'csv',
                      surface: 'file',
                      previewable: true,
                    },
                  ],
                },
                x_interactive_card: { card },
              },
              finish_reason: null,
            },
          ],
        }),
        '[DONE]',
      ]),
    );

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));

    expect(chunks).toEqual([
      { type: 'generated-files', files: [expect.objectContaining({ id: 'file-1' })] },
      { type: 'interactive-card', card: expect.objectContaining({ cardId: 'tool-call-1' }) },
      { type: 'done' },
    ]);
  });

  it('rejects unknown JSON events instead of silently drifting to a later terminal', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([JSON.stringify({ unexpected: true }), '[DONE]']),
    );

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));

    expect(chunks).toEqual([expect.objectContaining({ type: 'error', code: 'protocol_error' })]);
  });

  it('rejects an oversized unterminated SSE frame', async () => {
    fetchMock.mockResolvedValueOnce(
      makeRawStreamResponse(`data: ${'x'.repeat(MANAGED_CHAT_MAX_SSE_FRAME_CHARS + 1)}`),
    );

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));

    expect(chunks).toEqual([expect.objectContaining({ type: 'error', code: 'protocol_error' })]);
  });

  it('bounds total visible streamed output across individually valid frames', async () => {
    const frameText = 'x'.repeat(Math.floor(MANAGED_CHAT_MAX_SSE_FRAME_CHARS * 0.9));
    const frameCount = Math.floor(MANAGED_CHAT_MAX_STREAMED_TEXT_CHARS / frameText.length) + 1;
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        ...Array.from({ length: frameCount }, () =>
          JSON.stringify({ content: frameText, done: false }),
        ),
        '[DONE]',
      ]),
    );

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));

    expect(chunks.filter((chunk) => chunk.type === 'text')).toHaveLength(frameCount - 1);
    expect(chunks.at(-1)).toEqual({
      type: 'error',
      message: 'AGI Cloud returned more output than this surface can safely render.',
      code: 'protocol_error',
    });
  });

  it('sends Authorization: Bearer header with the token', async () => {
    const sseLines = [
      JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));
    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'my-clerk-token'));

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = fetchOpts.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer my-clerk-token');
  });

  it('advertises exactly the cards Chrome can render and answer', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
      ]),
    );

    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(fetchOpts.body as string) as Record<string, unknown>;
    expect(body[INTERACTIVE_CARD_REQUEST_KEY]).toEqual({
      supported: [
        'clarify.v1',
        'image.v1',
        'itinerary.v1',
        'map-search.v1',
        'product-comparison.v1',
      ],
      canRespond: true,
    });
  });

  it('sends the browser time zone so a scheduled task defaults to the user zone', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
      ]),
    );

    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'valid-token'));

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(fetchOpts.body as string) as Record<string, unknown>;
    expect(body['client_timezone']).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it('sends the caller-owned retry-stable idempotency key', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
      ]),
    );
    await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', {
        idempotencyKey: 'agi.chrome.task.request-1',
      }),
    );

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = fetchOpts.headers as Record<string, string>;
    expect(headers['Idempotency-Key']).toBe('agi.chrome.task.request-1');
  });

  it('generates a valid identity for direct transport callers', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
      ]),
    );
    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = fetchOpts.headers as Record<string, string>;
    expect(headers['Idempotency-Key']).toMatch(/^agi\.chrome\.chat\.[A-Za-z0-9-]{36}$/);
  });

  it('rejects a malformed request identity without touching the network', async () => {
    const chunks = await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', { idempotencyKey: 'bad key' }),
    );

    expect(chunks).toEqual([expect.objectContaining({ type: 'error', code: 'protocol_error' })]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends X-Requested-With: XMLHttpRequest header', async () => {
    const sseLines = [
      JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));
    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = fetchOpts.headers as Record<string, string>;
    expect(headers['X-Requested-With']).toBe('XMLHttpRequest');
    expect(headers[SURFACE_REQUEST_HEADER]).toBe('chrome');
  });

  it('posts to FREE_TRIAL_ENDPOINT', async () => {
    const sseLines = [
      JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));
    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe(FREE_TRIAL_ENDPOINT);
  });
});

describe('streamFreeChat, input truncation', () => {
  it('truncates message content exceeding MANAGED_CHAT_MAX_INPUT_CHARS', async () => {
    const longContent = 'x'.repeat(40_000);
    const messages: FreeTrialMessage[] = [{ role: 'user', content: longContent }];

    const sseLines = [
      JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));
    await collectChunks(streamFreeChat(messages, 'token'));

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(fetchOpts.body as string) as {
      messages: FreeTrialMessage[];
    };
    expect(body.messages[0]!.content.length).toBe(MANAGED_CHAT_MAX_INPUT_CHARS);
  });

  it('does not truncate messages within the char limit', async () => {
    const shortContent = 'Hello!';
    const messages: FreeTrialMessage[] = [{ role: 'user', content: shortContent }];

    const sseLines = [
      JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));
    await collectChunks(streamFreeChat(messages, 'token'));

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(fetchOpts.body as string) as {
      messages: FreeTrialMessage[];
    };
    expect(body.messages[0]!.content).toBe(shortContent);
  });

  it('applies the character cap across the entire request, not once per message', async () => {
    const messages: FreeTrialMessage[] = Array.from({ length: 8 }, (_, index) => ({
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
      content: String(index).repeat(10_000),
    }));
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
      ]),
    );

    await collectChunks(streamFreeChat(messages, 'token'));

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(fetchOpts.body as string) as { messages: FreeTrialMessage[] };
    const totalText = body.messages.reduce(
      (sum, message) => sum + (typeof message.content === 'string' ? message.content.length : 0),
      0,
    );
    expect(totalText).toBe(32_000);
    expect(body.messages.at(-1)?.content).toBe(messages.at(-1)?.content);
  });
});

describe('managed-cloud attachment payloads', () => {
  it('preserves image data as OpenAI-compatible multimodal content', () => {
    const image = 'data:image/png;base64,aGVsbG8=';

    expect(createMultimodalUserContent('Describe this image', [image])).toEqual([
      { type: 'text', text: 'Describe this image' },
      { type: 'image_url', image_url: { url: image, detail: 'auto' } },
    ]);
  });

  it('rejects malformed or non-image data URLs instead of silently summarizing them', () => {
    expect(() =>
      createMultimodalUserContent('Read this', ['data:text/plain;base64,aGVsbG8=']),
    ).toThrow('Unsupported attachment');
  });

  it('rejects an attachment-count overflow before constructing a request', () => {
    const image = 'data:image/png;base64,aGVsbG8=';
    expect(() =>
      createMultimodalUserContent(
        'Describe these',
        Array.from({ length: MANAGED_CHAT_MAX_ATTACHMENTS + 1 }, () => image),
      ),
    ).toThrow('Too many attachments');
  });
});

describe('the sentence the reader’s own usage limit ends on', () => {
  it('names the account, because these codes are the account’s own budget', async () => {
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(429, JSON.stringify({ error: { code: 'quota_exceeded' } })),
    );
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    const failure = chunks.find((chunk) => chunk.type === 'error');
    expect(failure?.code).toBe('quota_exceeded');
    expect(failure?.message).toContain(
      "You've reached your usage limit. See Usage in AGI Cloud settings for the reset time, or agiworkforce.com/pricing for plans.",
    );
    expect(failure?.message).not.toMatch(/shares|not a limit on your account/);
    expect(failure?.message).toContain('agiworkforce.com/pricing');
    expect(failure?.message).not.toMatch(/waitlist|access code/i);
    expect(failure?.message).not.toMatch(/^Usage limit reached/);
  });
});

describe('streamFreeChat, inline stream error', () => {
  it('yields quota_exceeded on inline stream error with limit_reached code', async () => {
    const sseLines = [
      JSON.stringify({
        error: { message: 'Trial limit reached', code: 'free_trial_limit_reached' },
      }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'quota_exceeded' });
  });

  it('yields server_error on inline stream error with other code', async () => {
    const sseLines = [
      JSON.stringify({
        error: { message: 'Temporary outage', code: 'service_unavailable' },
      }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'server_error' });
  });

  it('keeps the wait and the reference the gateway put on the failure frame', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({
          choices: [
            {
              delta: {
                x_stream_error: {
                  message: 'This model is overloaded right now.',
                  code: 'provider_overloaded',
                  retryable: true,
                  retryAfterSeconds: 120,
                  requestId: 'req_ext_stream',
                },
              },
            },
          ],
        }),
      ]),
    );
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks.at(-1)).toMatchObject({
      type: 'error',
      message: 'This model is overloaded right now.',
      retryAfterSeconds: 120,
      requestId: 'req_ext_stream',
    });
  });

  it('keeps neither field when the gateway sent neither, and rejects one nobody could believe', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({
          error: { message: 'Temporary outage', code: 'service_unavailable', retryAfterSeconds: 0 },
        }),
      ]),
    );
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks[0]).not.toHaveProperty('retryAfterSeconds');
    expect(chunks[0]).not.toHaveProperty('requestId');
  });

  it('does not publish a counter on inline quota error', async () => {
    const sseLines = [
      JSON.stringify({
        error: { message: 'Quota hit', code: 'free_trial_limit_reached' },
      }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));
    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });

  it('honors the gateway x_stream_error delta instead of counting finish_reason error as success', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'partial' }, finish_reason: null }] }),
        JSON.stringify({
          choices: [
            {
              delta: {
                x_stream_error: {
                  message: 'Provider failed mid-stream',
                  code: 'provider_unavailable',
                  retryable: true,
                },
              },
              finish_reason: 'error',
            },
          ],
        }),
      ]),
    );

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    expect(chunks).toEqual([
      { type: 'text', text: 'partial' },
      expect.objectContaining({ type: 'error', code: 'server_error' }),
    ]);
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });

  it('fails closed on finish_reason error even when a malformed server omits x_stream_error', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'partial' }, finish_reason: null }] }),
        JSON.stringify({ choices: [{ delta: {}, finish_reason: 'error' }] }),
      ]),
    );

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    expect(chunks.at(-1)).toMatchObject({ type: 'error', code: 'server_error' });
    expect(chunks.some((chunk) => chunk.type === 'done')).toBe(false);
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });
});

describe('streamFreeChat, abort signal', () => {
  it('yields cancelled without issuing a fetch when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token', controller.signal));
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'cancelled' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('distinguishes the gateway deadline from user cancellation', async () => {
    fetchMock.mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener(
            'abort',
            () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
            { once: true },
          );
        }),
    );

    const chunks = await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', {
        model: FREE_TRIAL_MODEL,
        timeoutMs: 5,
      }),
    );
    expect(chunks).toEqual([expect.objectContaining({ type: 'error', code: 'timeout' })]);
  });

  it('treats the timeout as an inactivity watchdog for long-running agent streams', async () => {
    const encoder = new TextEncoder();
    const frames = [
      JSON.stringify({ choices: [{ delta: { content: 'one ' }, finish_reason: null }] }),
      JSON.stringify({ choices: [{ delta: { content: 'two ' }, finish_reason: null }] }),
      JSON.stringify({ choices: [{ delta: { content: 'three' }, finish_reason: 'stop' }] }),
    ];
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/event-stream' }),
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          frames.forEach((frame, index) => {
            setTimeout(
              () => {
                controller.enqueue(encoder.encode(`data: ${frame}\n\n`));
                if (index === frames.length - 1) controller.close();
              },
              12 * (index + 1),
            );
          });
        },
      }),
    } as Response);

    const chunks = await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', {
        model: FREE_TRIAL_MODEL,
        workMode: 'agiwork',
        timeoutMs: 20,
      }),
    );

    expect(chunks).toEqual([
      { type: 'text', text: 'one ' },
      { type: 'text', text: 'two ' },
      { type: 'text', text: 'three' },
      { type: 'done' },
    ]);
  });
});

describe('streamFreeChat, stream ends without finish_reason', () => {
  it('fails closed and does not increment when a stream closes after partial text', async () => {
    const sseLines = [
      JSON.stringify({ choices: [{ delta: { content: 'hello' }, finish_reason: null }] }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks.at(-1)).toMatchObject({ type: 'error', code: 'protocol_error' });
    expect(chunks.some((c) => c.type === 'done')).toBe(false);
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });

  it('fails closed when the response body closes without any terminal event', async () => {
    fetchMock.mockResolvedValueOnce(makeStreamResponse([]));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks).toEqual([expect.objectContaining({ type: 'error', code: 'protocol_error' })]);
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });

  it('fails closed on a malformed data frame instead of silently skipping it', async () => {
    fetchMock.mockResolvedValueOnce(makeStreamResponse(['{not-json}', '[DONE]']));
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks).toEqual([expect.objectContaining({ type: 'error', code: 'protocol_error' })]);
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });
});

describe('streamFreeChat, model routing', () => {
  it('sends the concrete routed model supplied by the caller', async () => {
    const sseLines = [
      JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));
    await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', { model: 'routed-model-from-registry' }),
    );

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(fetchOpts.body as string) as { model: string };
    expect(body.model).toBe('routed-model-from-registry');
  });

  it('forwards the documented thinking_mode request flag', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
      ]),
    );
    await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', {
        model: FREE_TRIAL_MODEL,
        extendedThinking: true,
      }),
    );

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(fetchOpts.body as string) as { thinking_mode?: boolean };
    expect(body.thinking_mode).toBe(true);
  });

  it('sends an explicit off only for a model that thinks unless told not to', async () => {
    const sentFor = async (model: string, extendedThinking: boolean | undefined) => {
      fetchMock.mockResolvedValueOnce(
        makeStreamResponse([
          JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
        ]),
      );
      await collectChunks(
        streamFreeChat(SAMPLE_MESSAGES, 'token', {
          model,
          ...(extendedThinking === undefined ? {} : { extendedThinking }),
        }),
      );
      const [, fetchOpts] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
      return JSON.parse(fetchOpts.body as string) as Record<string, unknown>;
    };
    const startsOn = listCanonicalModels().find((model) => thinkingOnByDefault(model.id))!;
    const other = listCanonicalModels().find((model) => !thinkingOnByDefault(model.id))!;

    expect(await sentFor(startsOn.id, false)).toMatchObject({
      thinking_mode: false,
      thinking: { type: 'disabled' },
    });
    expect(await sentFor(startsOn.id, undefined)).not.toHaveProperty('thinking');
    expect(await sentFor(other.id, false)).not.toHaveProperty('thinking');
  });

  it('forwards the catalog-reconciled reasoning effort', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
      ]),
    );
    await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', {
        model: FREE_TRIAL_MODEL,
        effort: 'high',
      }),
    );

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(fetchOpts.body as string) as { effort?: string };
    expect(body.effort).toBe('high');
  });

  it('requests stream=true', async () => {
    const sseLines = [
      JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
    ];
    fetchMock.mockResolvedValueOnce(makeStreamResponse(sseLines));
    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(fetchOpts.body as string) as { stream: boolean };
    expect(body.stream).toBe(true);
  });

  it('requests the paid Chrome agent loop instead of a thin chat completion', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
      ]),
    );

    await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', {
        model: FREE_TRIAL_MODEL,
        workMode: 'agiwork',
      }),
    );

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(fetchOpts.body as string) as { work_mode?: string };
    expect(body.work_mode).toBe('agiwork');
  });

  it('asks the server for Deep Research only when the turn chose it', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
      ]),
    );
    await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', { model: FREE_TRIAL_MODEL, research: true }),
    );
    const [, researchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((JSON.parse(researchOpts.body as string) as { research?: boolean }).research).toBe(true);

    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
      ]),
    );
    await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token', { model: FREE_TRIAL_MODEL }));
    const [, plainOpts] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(plainOpts.body as string)).not.toHaveProperty('research');
  });

  it('names the selected skill in the request body', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
      ]),
    );

    await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', {
        model: FREE_TRIAL_MODEL,
        skillName: 'release-notes',
      }),
    );

    const [, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(fetchOpts.body as string) as { skill_name?: string };
    expect(body.skill_name).toBe('release-notes');
  });

  it('reads canonical completion after a provider finish frame on a durable run', async () => {
    const runId = '11111111-1111-4111-8111-111111111111';
    const running = {
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: 'conversation-1',
      turnId: 'turn-1',
      sequence: 0,
      emittedAtMs: 1_752_000_000_123,
      event: { type: 'task-state-changed', taskId: 'task-1', state: 'running' },
    } as const;
    const ready = {
      ...running,
      sequence: 1,
      emittedAtMs: running.emittedAtMs + 1,
      event: {
        type: 'task-state-changed',
        taskId: 'task-1',
        previousState: 'running',
        state: 'ready_for_review',
      },
    } as const;
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse(
        [
          JSON.stringify({ choices: [{ delta: { x_agent_event: running }, finish_reason: null }] }),
          JSON.stringify({
            choices: [{ delta: { content: 'Document answer' }, finish_reason: 'stop' }],
          }),
          JSON.stringify({ choices: [{ delta: { x_agent_event: ready }, finish_reason: null }] }),
          '[DONE]',
        ],
        200,
        {
          'X-AGI-Agent-Run-Id': runId,
          'X-AGI-Agent-Run-URL': `/api/llm/v1/chat/completions/runs/${runId}`,
        },
      ),
    );
    const chunks = await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', { model: FREE_TRIAL_MODEL }),
    );
    expect(chunks).toContainEqual({ type: 'agent-event', envelope: ready });
    expect(chunks).toContainEqual({
      type: 'run',
      run: expect.objectContaining({ runId, lastSequence: 1, state: 'ready_for_review' }),
    });
    expect(chunks.at(-1)).toEqual({ type: 'done' });
    expect(chunks.filter((chunk) => chunk.type === 'done')).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('passes on the name of the action a step asks about, only a valid one, and whether the chat asks', async () => {
    const ask = (tool_call_id: string, action_hash: string, agent?: unknown) =>
      JSON.stringify({
        choices: [
          {
            delta: {
              x_tool_approval_request: { tool_call_id, name: 'write_file', action_hash, agent },
            },
            finish_reason: null,
          },
        ],
      });
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        ask('call-1', 'a'.repeat(64)),
        ask('call-2', 'not a hash', { id: 'agent-1', name: 'Notes' }),
        ask('call-3', 'a'.repeat(64), { id: 7 }),
        '[DONE]',
      ]),
    );
    const chunks = await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', { model: FREE_TRIAL_MODEL }),
    );
    expect(chunks.filter((chunk) => chunk.type === 'approval-actions')).toEqual([
      {
        type: 'approval-actions',
        actions: [{ toolCallId: 'call-1', actionHash: 'a'.repeat(64), ofChat: true }],
      },
      { type: 'approval-actions', actions: [{ toolCallId: 'call-2' }] },
      { type: 'approval-actions', actions: [{ toolCallId: 'call-3', actionHash: 'a'.repeat(64) }] },
    ]);
  });

  it('emits the validated run handle and canonical activity event', async () => {
    const runId = '11111111-1111-4111-8111-111111111111';
    const envelope = {
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: 'conversation-1',
      turnId: 'turn-1',
      sequence: 0,
      emittedAtMs: 1_752_000_000_123,
      event: {
        type: 'progress-update',
        progressId: 'research-plan',
        summary: 'Searching official sources',
        status: 'running',
      },
    } as const;
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse(
        [
          JSON.stringify({
            choices: [{ delta: { x_agent_event: envelope }, finish_reason: null }],
          }),
          JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
          '[DONE]',
        ],
        200,
        {
          'X-AGI-Agent-Run-Id': runId,
          'X-AGI-Agent-Run-URL': `/api/llm/v1/chat/completions/runs/${runId}`,
        },
      ),
    );

    const chunks = await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', {
        model: FREE_TRIAL_MODEL,
        workMode: 'agiwork',
      }),
    );

    expect(chunks).toContainEqual({
      type: 'run',
      run: {
        runId,
        runPath: `/api/llm/v1/chat/completions/runs/${runId}`,
        lastSequence: -1,
        detachable: false,
      },
    });
    expect(chunks).toContainEqual({ type: 'agent-event', envelope });
  });

  it('continues the exact durable run after the live response disconnects', async () => {
    const runId = '11111111-1111-4111-8111-111111111111';
    const runPath = `/api/llm/v1/chat/completions/runs/${runId}`;
    fetchMock
      .mockResolvedValueOnce(
        makeStreamResponse(
          [JSON.stringify({ choices: [{ delta: { content: 'Hello ' }, finish_reason: null }] })],
          200,
          {
            'X-AGI-Agent-Run-Id': runId,
            'X-AGI-Agent-Run-URL': runPath,
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            run: {
              id: runId,
              userId: 'user-1',
              requestId: 'request-1',
              conversationId: 'conversation-1',
              originSurface: 'chrome',
              workMode: 'agiwork',
              state: 'completed',
              provider: 'openai',
              model: FREE_TRIAL_MODEL,
              lastEventSequence: 1,
              cancellationRequestedAt: null,
              completedAt: '2026-07-17T20:00:00.000Z',
              createdAt: '2026-07-17T19:00:00.000Z',
              updatedAt: '2026-07-17T20:00:00.000Z',
            },
            events: [
              {
                schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
                sessionId: 'conversation-1',
                turnId: 'turn-1',
                sequence: 0,
                emittedAtMs: 1_752_000_000_123,
                event: { type: 'text-delta', delta: 'Hello world' },
              },
              {
                schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
                sessionId: 'conversation-1',
                turnId: 'turn-1',
                sequence: 1,
                emittedAtMs: 1_752_000_000_124,
                event: { type: 'stop', reason: 'end-turn' },
              },
            ],
            nextAfterSequence: 1,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const chunks = await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', {
        model: FREE_TRIAL_MODEL,
        workMode: 'agiwork',
      }),
    );

    expect(chunks.filter((chunk) => chunk.type === 'text')).toEqual([
      { type: 'text', text: 'Hello ' },
      { type: 'text', text: 'world' },
    ]);
    expect(chunks.filter((chunk) => chunk.type === 'agent-event')).toHaveLength(2);
    expect(chunks.at(-1)).toEqual({ type: 'done' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`${FREE_TRIAL_GATEWAY}${runPath}?after=-1&limit=100`);
  });

  it('reads text deltas by message kind so a live acknowledgement shortens the replay', async () => {
    const runId = '11111111-1111-4111-8111-111111111111';
    const runPath = `/api/llm/v1/chat/completions/runs/${runId}`;
    const liveDelta = {
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: 'conversation-1',
      turnId: 'turn-1',
      sequence: 0,
      emittedAtMs: 1_752_000_000_123,
      event: { type: 'text-delta', delta: 'Hel' },
    } as const;
    fetchMock
      .mockResolvedValueOnce(
        makeStreamResponse(
          [
            JSON.stringify({ choices: [{ delta: { content: 'Hello ' }, finish_reason: null }] }),
            JSON.stringify({
              choices: [{ delta: { x_agent_event: liveDelta }, finish_reason: null }],
            }),
          ],
          200,
          {
            'X-AGI-Agent-Run-Id': runId,
            'X-AGI-Agent-Run-URL': runPath,
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            run: {
              id: runId,
              userId: 'user-1',
              requestId: 'request-1',
              conversationId: 'conversation-1',
              originSurface: 'chrome',
              workMode: 'agiwork',
              state: 'completed',
              provider: 'openai',
              model: FREE_TRIAL_MODEL,
              lastEventSequence: 2,
              cancellationRequestedAt: null,
              completedAt: '2026-07-17T20:00:00.000Z',
              createdAt: '2026-07-17T19:00:00.000Z',
              updatedAt: '2026-07-17T20:00:00.000Z',
            },
            events: [
              {
                schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
                sessionId: 'conversation-1',
                turnId: 'turn-1',
                sequence: 1,
                emittedAtMs: 1_752_000_000_124,
                event: { type: 'text-delta', delta: 'lo world' },
              },
              {
                schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
                sessionId: 'conversation-1',
                turnId: 'turn-1',
                sequence: 2,
                emittedAtMs: 1_752_000_000_125,
                event: { type: 'stop', reason: 'end-turn' },
              },
            ],
            nextAfterSequence: 2,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const chunks = await collectChunks(
      streamFreeChat(SAMPLE_MESSAGES, 'token', {
        model: FREE_TRIAL_MODEL,
        workMode: 'agiwork',
      }),
    );

    expect(chunks.filter((chunk) => chunk.type === 'text')).toEqual([
      { type: 'text', text: 'Hello ' },
      { type: 'text', text: 'world' },
    ]);
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`${FREE_TRIAL_GATEWAY}${runPath}?after=0&limit=100`);
  });

  it('rejects a runtime-invalid role without calling the gateway', async () => {
    const chunks = await collectChunks(
      streamFreeChat([{ role: 'tool' as 'user', content: 'untrusted' }], 'token', {
        model: FREE_TRIAL_MODEL,
      }),
    );
    expect(chunks).toEqual([expect.objectContaining({ type: 'error', code: 'protocol_error' })]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('emits one terminal for each of two concurrent explicit-success streams', async () => {
    const success = () =>
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
      ]);
    fetchMock.mockResolvedValueOnce(success()).mockResolvedValueOnce(success());

    const results = await Promise.all([
      collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token')),
      collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token')),
    ]);

    expect(results.map((chunks) => chunks.filter((chunk) => chunk.type === 'done').length)).toEqual(
      [1, 1],
    );
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });

  it('emits exactly one terminal when the server sends duplicate terminals', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
        '[DONE]',
      ]),
    );
    const chunks = await collectChunks(streamFreeChat(SAMPLE_MESSAGES, 'token'));
    expect(chunks.filter((chunk) => chunk.type === 'done')).toHaveLength(1);
    expect(chromeMock._localStore[LEGACY_FREE_PROMPTS_USED_KEY]).toBeUndefined();
  });
});

describe('streamManagedChatApproval', () => {
  const runId = '11111111-1111-4111-8111-111111111111';

  it('posts only the durable run id and explicit decisions to the approval endpoint', async () => {
    fetchMock.mockResolvedValueOnce(
      makeStreamResponse([
        JSON.stringify({ choices: [{ delta: { content: 'continued' }, finish_reason: 'stop' }] }),
      ]),
    );

    const chunks = await collectChunks(
      streamManagedChatApproval(
        runId,
        [{ tool_call_id: 'call-1', decision: 'approved' }],
        'token',
        { idempotencyKey: 'agi.chrome.approval.request-1' },
      ),
    );

    const [url, fetchOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(MANAGED_APPROVAL_ENDPOINT);
    expect(JSON.parse(fetchOpts.body as string)).toEqual({
      run_id: runId,
      tool_approvals: [{ tool_call_id: 'call-1', decision: 'approved' }],
    });
    expect((fetchOpts.headers as Record<string, string>)['Idempotency-Key']).toBe(
      'agi.chrome.approval.request-1',
    );
    expect(chunks).toContainEqual({ type: 'text', text: 'continued' });
    expect(chunks.at(-1)).toEqual({ type: 'done' });
  });

  it('rejects malformed decisions before network access', async () => {
    const chunks = await collectChunks(
      streamManagedChatApproval(runId, [{ tool_call_id: '', decision: 'approved' }], 'token'),
    );

    expect(chunks[0]).toMatchObject({ type: 'error', code: 'protocol_error' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('surfaces the bounded server-owned approval error', async () => {
    fetchMock.mockResolvedValueOnce(
      makeErrorResponse(
        409,
        JSON.stringify({
          error: {
            message: 'This approval is already being resumed.',
            type: 'invalid_request_error',
            code: 'tool_approval_invalid',
          },
        }),
      ),
    );

    const chunks = await collectChunks(
      streamManagedChatApproval(runId, [{ tool_call_id: 'call-1', decision: 'rejected' }], 'token'),
    );

    expect(chunks[0]).toMatchObject({
      type: 'error',
      code: 'server_error',
      message: 'This approval is already being resumed.',
    });
  });
});
