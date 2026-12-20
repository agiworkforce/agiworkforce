import { beforeEach, describe, expect, it, vi } from 'vitest';
type RoutingModule = typeof import('@agiworkforce/routing');

type ScanModule1 = typeof import('@/lib/services/provider-adapter-service');
type ScanModule2 = typeof import('@/app/api/llm/v1/chat/completions/lib/adapter-response');

vi.mock('@/lib/server/managed-cloud-routing/policy-source', async () => {
  const { supportPolicySource } = await import('./fixtures/model-mocks');
  return { productionPolicySource: supportPolicySource };
});
vi.mock('@agiworkforce/routing', async (importOriginal) => {
  const actual = await importOriginal<RoutingModule>();
  const { modelMocks } = await import('./fixtures/model-mocks');
  return { ...actual, resolveAutoRoute: modelMocks.resolveAutoRoute };
});
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => {
  const { modelMocks } = await import('./fixtures/model-mocks');
  return {
    ...(await importOriginal<ScanModule1>()),
    buildServerProviderAdapter: modelMocks.buildServerProviderAdapter,
    toGenericUpstreamError: (provider: string) => new Error(`upstream ${provider}`),
  };
});
vi.mock('@/app/api/llm/v1/chat/completions/lib/adapter-response', async (importOriginal) => {
  const { modelMocks } = await import('./fixtures/model-mocks');
  return {
    ...(await importOriginal<ScanModule2>()),
    drainToLlmResponse: modelMocks.drainToLlmResponse,
  };
});

import {
  BILLING_PLAN_PRICING,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  SELF_SERVE_PAID_PLAN_TIERS,
  resolveModelFamilySlot,
} from '@agiworkforce/types';
import { callSupportModel, SUPPORT_MODEL_FAMILY } from '../answer/model-route';
import {
  admitEveryModelCall,
  armModelMocks,
  modelMocks,
  queueModelJson,
  SELECTED_ROUTE,
} from './fixtures/model-mocks';
import type { SupportViewer } from '../types';

const LOWEST_PAID_TIER = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER[0];

const ASKERS: readonly (readonly [label: string, viewer: SupportViewer])[] = [
  ['a signed-out visitor', { isSignedIn: false, userId: null, planTier: null }],
  ['a Free user', { isSignedIn: true, userId: 'user_free', planTier: 'free' }],
  ['a user with no resolved plan', { isSignedIn: true, userId: 'user_unknown', planTier: null }],
  [
    `a ${BILLING_PLAN_PRICING.premium.label} user`,
    { isSignedIn: true, userId: 'user_premium', planTier: 'premium' },
  ],
  ['a Max user', { isSignedIn: true, userId: 'user_max', planTier: 'max' }],
];

function ask(viewer: SupportViewer, admitModelCall = admitEveryModelCall) {
  return {
    userMessage: 'Help excerpts and a product question',
    personal: viewer.isSignedIn,
    promptId: 'support.turn' as const,
    maxOutputTokens: 1000,
    userId: viewer.userId,
    surface: viewer.isSignedIn ? ('app' as const) : ('marketing' as const),
    admitModelCall,
  };
}

function queueGroundedAnswer(): void {
  queueModelJson({ kind: 'answer', answer: 'A grounded answer.', citedChunkIds: ['doc#0'] });
}

describe('the support assistant routes as a company function, not a plan entitlement', () => {
  beforeEach(() => {
    armModelMocks();
    modelMocks.resolveAutoRoute.mockClear();
  });

  it('takes its tier from the paid plan ladder rather than naming one', () => {
    expect(SELF_SERVE_PAID_PLAN_TIERS).toContain(LOWEST_PAID_TIER);
  });

  it.each(ASKERS)(
    'routes %s on the lowest paid tier, never the free one',
    async (_label, viewer) => {
      queueGroundedAnswer();

      const result = await callSupportModel(ask(viewer));

      expect(result.status).toBe('ok');
      expect(modelMocks.resolveAutoRoute).toHaveBeenCalledTimes(1);
      const [request] = modelMocks.resolveAutoRoute.mock.calls[0]!;
      expect(request.subscriptionTier).toBe(LOWEST_PAID_TIER);
      expect(request.subscriptionTier).not.toBe(viewer.planTier === 'free' ? 'free' : null);
      expect(request.taskType).toBe('simple_chat');
      expect(request.trustMode).toBe('managed_cloud');
      expect(request.selection).toBe(resolveModelFamilySlot(SUPPORT_MODEL_FAMILY));
      expect(request.fallbackToAutoForCapabilityMismatch).toBe(false);
    },
  );
});

describe('the support tier against the real router', () => {
  it('resolves a managed route on the lowest paid tier', async () => {
    const { resolveAutoRoute } = await vi.importActual<RoutingModule>('@agiworkforce/routing');

    const support = resolveAutoRoute({
      selection: resolveModelFamilySlot(SUPPORT_MODEL_FAMILY),
      taskType: 'simple_chat',
      trustMode: 'managed_cloud',
      runtimeProfileId: 'web/cloud-chat',
      subscriptionTier: LOWEST_PAID_TIER,
    });

    expect(support.status).toBe('selected');
    if (support.status === 'selected')
      expect(support.modelKey).toBe(resolveModelFamilySlot(SUPPORT_MODEL_FAMILY));
  });
});

describe('support model confinement', () => {
  beforeEach(() => armModelMocks());

  it('offers no tools and uses concise JSON with reasoning disabled', async () => {
    await callSupportModel({
      userMessage: 'Retrieved help excerpts and a product question',
      personal: false,
      promptId: 'support.turn',
      maxOutputTokens: 1000,
      userId: null,
      surface: 'marketing',
      admitModelCall: admitEveryModelCall,
    });
    const request = modelMocks.streamedRequests.at(-1) as Record<string, unknown>;
    expect(request['model']).toBe(SELECTED_ROUTE.providerModelId);
    expect(request['effort']).toBe('none');
    expect(request['responseFormat']).toEqual({ type: 'json_object' });
    expect(request['tools']).toBeUndefined();
    expect(request['rawVendorTools']).toBeUndefined();
  });

  it('refuses an unexpected model without making a provider call or spending budget', async () => {
    modelMocks.resolveAutoRoute.mockReturnValue({ ...SELECTED_ROUTE, modelKey: 'test.other' });
    const admitModelCall = vi.fn(async () => true);
    const answer = await callSupportModel({
      userMessage: 'A product-support question',
      personal: false,
      promptId: 'support.turn',
      maxOutputTokens: 1000,
      userId: null,
      surface: 'marketing',
      admitModelCall,
    });
    expect(answer).toMatchObject({ status: 'unavailable', reason: 'no_route', route: null });
    expect(admitModelCall).not.toHaveBeenCalled();
    expect(modelMocks.buildServerProviderAdapter).not.toHaveBeenCalled();
  });
});

describe('the model-call gate', () => {
  beforeEach(() => {
    armModelMocks();
  });

  const viewer: SupportViewer = { isSignedIn: false, userId: null, planTier: null };

  it('is consumed exactly once, and only when a model call is about to be made', async () => {
    const admitModelCall = vi.fn(async () => true);
    queueGroundedAnswer();

    const result = await callSupportModel(ask(viewer, admitModelCall));

    expect(result.status).toBe('ok');
    expect(admitModelCall).toHaveBeenCalledTimes(1);
    expect(modelMocks.drainToLlmResponse).toHaveBeenCalledTimes(1);
  });

  it('turns a refusal into limit_reached without calling the provider', async () => {
    queueGroundedAnswer();

    const result = await callSupportModel(ask(viewer, async () => false));

    expect(modelMocks.drainToLlmResponse).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: 'unavailable', reason: 'limit_reached' });
  });

  it('refuses the call when the gate itself fails', async () => {
    queueGroundedAnswer();

    const result = await callSupportModel(
      ask(viewer, async () => {
        throw new Error('limiter down');
      }),
    );

    expect(modelMocks.drainToLlmResponse).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: 'unavailable', reason: 'limit_reached' });
  });
});
