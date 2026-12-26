import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  canAccessModelForSubscriptionTier,
  getRoutingSlotModel,
  getVoiceLiveBackendModel,
  isModelLive,
  listChatModels,
} from '@agiworkforce/types';
type OriginalModule9 = typeof import('@/lib/api-auth');
type OriginalModule8 = typeof import('@/lib/csrf');
type OriginalModule7 = typeof import('@/lib/rate-limit');
type OriginalModule6 = typeof import('@/lib/server/rls-db');
type OriginalModule5 = typeof import('@/lib/services/entitlement-resolution');
type OriginalModule4 = typeof import('@/lib/managed-compute-gate');
type OriginalModule3 = typeof import('@/lib/server/side-call-training-policy');
type OriginalModule2 = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-approval-policy');
type OriginalModule1 = typeof import('@/lib/services/connector-policy-service');

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  csrf: vi.fn(),
  rateLimit: vi.fn(),
  userScopedDb: vi.fn(),
  entitlement: vi.fn(),
  getRecord: vi.fn(),
  updateBackend: vi.fn(),
  sideband: vi.fn(),
  modelPolicy: vi.fn(),
  managedGate: vi.fn(),
  orgPolicy: vi.fn(),
  apiKey: vi.fn(),
  trainingOptOut: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule9>()),
  getClerkAuthUser: mocks.auth,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule8>()),
  requireCsrfToken: mocks.csrf,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule7>()),
  withRateLimit: mocks.rateLimit,
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule6>()),
  getUserScopedDb: mocks.userScopedDb,
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule5>()),
  resolveEntitlementBundle: mocks.entitlement,
}));
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule4>()),
  buildManagedComputeGateResponse: mocks.managedGate,
  buildOrganizationPolicyGateResponse: mocks.orgPolicy,
  buildModelPolicyGateResponse: mocks.modelPolicy,
}));
vi.mock('@/lib/server/side-call-training-policy', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule3>()),
  sideCallTrainingOptOut: mocks.trainingOptOut,
}));
vi.mock('@/lib/connectors/google-user-data', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  storedConversationCarriesGoogleUserData: vi.fn(async () => false),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-approval-policy', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule2>()),
  loadToolApprovalPolicy: vi.fn(async () => ({ mode: 'auto', overrides: {} })),
}));
vi.mock('@/lib/services/connector-policy-service', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  readWorkspaceWebDomainPolicy: vi.fn(async () => null),
}));
vi.mock('@/lib/voice/live-voice-provider-session', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  liveVoiceProviderApiKey: mocks.apiKey,
  updateProviderLiveSessionDelegation: mocks.sideband,
}));
vi.mock('../../../lib/voice-session-store', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getVoiceSessionByProviderId: mocks.getRecord,
  updateVoiceSessionBackend: mocks.updateBackend,
}));

import { NextRequest } from 'next/server';
import { POST } from '../route';
import { liveVoiceBackendAllowanceMicrousd } from '@/lib/voice/live-voice-billing';

const PLAN = 'max';
const DEFAULT = getVoiceLiveBackendModel(PLAN);
const rate = (id: string) => liveVoiceBackendAllowanceMicrousd(60, id);
const delegable = listChatModels().filter(
  (model) =>
    isModelLive(model) &&
    String(model.provider) === 'openai' &&
    model.capabilities.tools &&
    canAccessModelForSubscriptionTier(model.id, PLAN),
);
const dearer = delegable.find((model) => rate(model.id) > rate(DEFAULT))!;
const cheaper = delegable.find((model) => rate(model.id) < rate(DEFAULT))!;

function record(overrides: Record<string, unknown> = {}) {
  return {
    id: 'vs_1',
    userId: 'user-1',
    organizationId: null,
    conversationId: 'conv-1',
    provider: 'openai',
    providerSessionId: 'live_1',
    modelId: getRoutingSlotModel('voice_live'),
    status: 'active',
    activeTools: [],
    backendModelId: DEFAULT,
    backendPriceModelId: DEFAULT,
    meteredBackendUsage: null,
    ...overrides,
  };
}

function post(body: unknown) {
  return POST(
    new NextRequest('http://localhost/api/voice/live/sessions/live_1/backend', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ sessionId: 'live_1' }) },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ userId: 'user-1' });
  mocks.csrf.mockResolvedValue(null);
  mocks.rateLimit.mockResolvedValue(null);
  mocks.userScopedDb.mockResolvedValue({
    db: { query: vi.fn() },
    userId: 'user-1',
    organizationId: null,
  });
  mocks.entitlement.mockResolvedValue({ plan: PLAN });
  mocks.getRecord.mockResolvedValue(record());
  mocks.updateBackend.mockImplementation(async (input: Record<string, unknown>) => record(input));
  mocks.sideband.mockResolvedValue(true);
  mocks.modelPolicy.mockResolvedValue(null);
  mocks.managedGate.mockReturnValue(null);
  mocks.orgPolicy.mockResolvedValue(null);
  mocks.apiKey.mockReturnValue('sk-test');
  mocks.trainingOptOut.mockResolvedValue(false);
});

describe('POST /api/voice/live/sessions/[sessionId]/backend', () => {
  it('moves the call to a dearer model and prices it there before the provider moves', async () => {
    expect(dearer).toBeDefined();
    const response = await post({ backendModel: dearer.id, reasoning: 'thinking' });

    expect(await response.json()).toEqual({ backendModel: dearer.id, applied: true });
    expect(mocks.updateBackend).toHaveBeenCalledWith(
      expect.objectContaining({ backendModelId: dearer.id, priceModelId: dearer.id }),
    );
    expect(mocks.updateBackend.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.sideband.mock.invocationCallOrder[0]!,
    );
    expect(mocks.sideband).toHaveBeenCalledWith(
      expect.objectContaining({
        providerSessionId: 'live_1',
        delegation: expect.objectContaining({ model: dearer.apiModelId ?? dearer.id }),
      }),
    );
    expect(mocks.modelPolicy).toHaveBeenCalledWith(
      'user-1',
      expect.anything(),
      { provider: 'openai', modelId: dearer.id },
      expect.anything(),
    );
    expect(mocks.managedGate).toHaveBeenCalled();
    expect(mocks.orgPolicy).toHaveBeenCalled();
  });

  it('keeps pricing a call at the dearer model after it moves to a cheaper one', async () => {
    expect(cheaper).toBeDefined();
    mocks.getRecord.mockResolvedValue(
      record({ backendModelId: dearer.id, backendPriceModelId: dearer.id }),
    );
    await post({ backendModel: cheaper.id });
    expect(mocks.updateBackend).toHaveBeenCalledWith(
      expect.objectContaining({ backendModelId: cheaper.id, priceModelId: dearer.id }),
    );
  });

  it('refuses a model the plan cannot use and leaves the call where it was', async () => {
    mocks.entitlement.mockResolvedValue({ plan: 'free' });
    const response = await post({ backendModel: dearer.id });
    expect(await response.json()).toMatchObject({ applied: false });
    expect(mocks.sideband).not.toHaveBeenCalled();
    expect(mocks.updateBackend).not.toHaveBeenCalled();
  });

  it('returns the policy refusal and moves nothing when the workspace forbids the model', async () => {
    mocks.modelPolicy.mockResolvedValue(new Response(null, { status: 403 }));
    const response = await post({ backendModel: dearer.id });
    expect(response.status).toBe(403);
    expect(mocks.sideband).not.toHaveBeenCalled();
    expect(mocks.updateBackend).not.toHaveBeenCalled();
  });

  it('puts the delegate back, keeping the higher price, when the provider refuses', async () => {
    mocks.sideband.mockResolvedValue(false);
    const response = await post({ backendModel: dearer.id });
    expect(await response.json()).toMatchObject({ backendModel: DEFAULT, applied: false });
    expect(mocks.updateBackend).toHaveBeenLastCalledWith(
      expect.objectContaining({ backendModelId: DEFAULT, priceModelId: dearer.id }),
    );
  });
});
