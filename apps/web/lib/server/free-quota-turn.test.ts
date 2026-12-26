// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CLIENT_CAPABILITIES_REQUEST_HEADER,
  PLAN_UPGRADE_CAPABILITY,
} from '@agiworkforce/cloud-contracts';
import { imageGenerationPlanLine } from '@/lib/prompts/plan-locked-request';
import { NextRequest, NextResponse } from 'next/server';
import { createMemoryKeyValueStore, type MemoryKeyValueStore } from '@agiworkforce/key-value';
import { FreeOfferingRequestSchema } from '@agiworkforce/cloud-contracts';
import { extractEmbeddedProvenance } from '@agiworkforce/compliance';
import { providerTransportQualified } from '@agiworkforce/model-registry';
import { getProviderOfferings } from '@agiworkforce/types';
import { FREE_QUOTA_FAILURE_CODES } from '@/features/models/lib/free-quota-copy';
import {
  credentialSha256,
  readFreeQuotaDailyUse,
  readFreeQuotaState,
  reserveFreeQuotaAllowance,
  usableAllowance,
  writeQuotaAttestation,
} from '@/lib/free-quota-authorization';
import {
  PROJECT_FILE_CITATIONS_HEADER,
  readProjectSourcesHeaderValue,
} from '@/lib/chat-project-sources';
import {
  buildManagedComputeGateResponse,
  buildOrganizationPolicyGateResponse,
} from '@/lib/managed-compute-gate';
import { logger } from '@/lib/logger';
import {
  MODEL_MAY_TRAIN_MESSAGE,
  PROVIDER_TRAINING_OPT_OUT_KEY,
} from '@/lib/server/provider-training-opt-out';
import { loadFreePools } from '@/lib/server/free-pools';
import { loadFreeQuotaPolicy } from '@/lib/server/free-quota-catalogue';
import type { UserScopedDb } from '@/lib/server/rls-db';
import {
  acceptedProviderConsent,
  freeQuotaFixtureNow,
  servableFreeQuotaOfferings,
} from '@/test/free-quota-fixtures';
import { StatementScanPostgres } from '@/lib/services/__tests__/statement-scan-postgres';
import { composeStudyInstruction } from '@/features/study/lib/study-session';
import { freeFeatureAdmission } from '@/lib/early-access/free-usage-program';
type FreeUsageProgramModule = typeof import('@/lib/early-access/free-usage-program');
type ModelRegistryModule = typeof import('@agiworkforce/model-registry');
type ScanModule0 = typeof import('next/server');
type ScanModule1 = typeof import('@/lib/server/key-value');
type ScanModule2 = typeof import('@/lib/services/entitlement-resolution');
type ScanModule3 = typeof import('@/lib/managed-compute-gate');
type ScanModule4 = typeof import('@/lib/services/organization-policy-gate');
type ScanModule5 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule6 = typeof import('@/lib/moderation');
type ScanModule7 = typeof import('@/lib/server/media-storage');
type ScanModule8 = typeof import('@/lib/server/generated-file-persist');
type ScanModule9 = typeof import('@/app/api/llm/v1/chat/completions/lib/secret-handling-gate');
type ScanModule10 = typeof import('@/lib/server/free-pools');
type ScanModule11 = typeof import('@/lib/server/free-quota-catalogue-cache');
type ScanModule12 =
  typeof import('@/app/api/llm/v1/chat/completions/lib/assistant-turn-persistence');

type RequestClassifierModule = typeof import('@/lib/moderation/image-request-classifier');

const mocks = vi.hoisted(() => ({
  store: null as unknown as MemoryKeyValueStore,
  query: vi.fn(),
  stream: vi.fn(),
  media: vi.fn(),
  otherProvider: vi.fn(),
  plan: vi.fn(),
  download: vi.fn(),
  persist: vi.fn(),
  persistTurn: vi.fn(),
  moderateMedia: vi.fn(),
  screenRequest: vi.fn(),
  expireCatalogue: vi.fn(),
  after: vi.fn(),
  consent: vi.fn(),
  keepsOutOfTraining: vi.fn<(providerId: string) => boolean | null>(() => null),
  transportQualified: vi.fn<(providerId: string) => boolean | null>(() => true),
}));

vi.mock('@/lib/early-access/free-usage-program', async (importOriginal) => ({
  ...(await importOriginal<FreeUsageProgramModule>()),
  // The Free program's decisions run against Postgres in
  // free-usage-program.live.test.ts; here the account is in the cohort.
  freeFeatureAdmission: vi.fn(async () => ({
    admitted: true,
    fundingClass: 'provider_promotion',
    ceilingMicrousd: null,
    windows: null,
    exitReason: null,
    resetAt: null,
    disabledFeatures: [],
    networkDailyMicrousd: null,
  })),
}));
vi.mock('@agiworkforce/model-registry', async (importOriginal) => {
  const actual = await importOriginal<ModelRegistryModule>();
  return {
    ...actual,
    providerKeepsInputsOutOfTraining: (providerId: string) =>
      mocks.keepsOutOfTraining(providerId) ?? actual.providerKeepsInputsOutOfTraining(providerId),
    providerTransportQualified: (providerId: string) =>
      mocks.transportQualified(providerId) ?? actual.providerTransportQualified(providerId),
  };
});
vi.mock('@/lib/server/named-provider-consent', () => ({
  loadNamedProviderConsent: mocks.consent,
}));

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  after: mocks.after,
}));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  getKeyValueStore: () => mocks.store,
  getKeyValueProvider: () => 'upstash',
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  resolveEntitledPlanTier: mocks.plan,
}));
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  buildManagedComputeGateResponse: vi.fn(() => null),
  buildOrganizationPolicyGateResponse: vi.fn(async () => null),
  buildModelPolicyGateResponse: vi.fn(async () => null),
  buildProviderEgressGateResponse: vi.fn(async () => null),
}));
vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  evaluateActiveWorkspacePolicy: vi.fn(async () => ({ allowed: true })),
  resolveZeroDataRetentionPolicy: vi.fn(async () => ({ required: false })),
}));
vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  enforceManagedContentSafetyPreference: vi.fn(async () => ({ enabled: false, allowed: true })),
}));
vi.mock('@/lib/moderation', async (importOriginal) => ({
  ...(await importOriginal<ScanModule6>()),
  moderateGeneratedMedia: mocks.moderateMedia,
}));
vi.mock('@/lib/moderation/image-request-classifier', async (importOriginal) => ({
  ...(await importOriginal<RequestClassifierModule>()),
  screenImageRequest: mocks.screenRequest,
}));
vi.mock('@/lib/server/media-storage', async (importOriginal) => ({
  ...(await importOriginal<ScanModule7>()),
  bytesFromUrl: mocks.download,
  isGeneratedMediaStorageConfigured: () => true,
}));
vi.mock('@/lib/server/generated-file-persist', async (importOriginal) => ({
  ...(await importOriginal<ScanModule8>()),
  persistGeneratedFileBytes: mocks.persist,
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/secret-handling-gate', async (importOriginal) => ({
  ...(await importOriginal<ScanModule9>()),
  applySecretHandlingToTexts: vi.fn(async (_user: string, texts: string[]) => ({
    action: 'clean',
    texts,
  })),
}));
vi.mock(
  '@/app/api/llm/v1/chat/completions/lib/assistant-turn-persistence',
  async (importOriginal) => ({
    ...(await importOriginal<ScanModule12>()),
    persistAssistantTurn: mocks.persistTurn,
  }),
);
const PROJECT_TURN_SHARE_TOKENS = 1_000_000;

vi.mock('@/lib/server/free-pools', async (importOriginal) => {
  const actual = await importOriginal<ScanModule10>();
  return {
    ...actual,
    loadFreePools: () => {
      const document = actual.loadFreePools();
      const inventory = document.inventory!;
      return {
        ...document,
        freeChatDailyShare: document.freeChatDailyShare && {
          ...document.freeChatDailyShare,
          tokensPerUser: PROJECT_TURN_SHARE_TOKENS,
        },
        inventory: {
          ...inventory,
          termsReview: {
            terms: {
              commercialUseAllowed: true,
              thirdPartyServingAllowed: true,
              proxyingAllowed: true,
              promptsExcludedFromTraining: true,
            },
            evidenceUrl: 'https://provider.example/terms',
            reviewedBy: 'fixture-reviewer',
            verifiedAtMs: Date.now() - 60_000,
            expiresAtMs: Date.now() + 86_400_000,
            approvedOfferingKeys: inventory.entries.map((entry) => entry.offeringKey),
          },
        },
      };
    },
  };
});
vi.mock('@/lib/server/free-quota-catalogue-cache', async (importOriginal) => ({
  ...(await importOriginal<ScanModule11>()),
  expireFreeQuotaCatalogue: mocks.expireCatalogue,
}));
vi.mock('@agiworkforce/providers-factory', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const guarded = Object.fromEntries(
    Object.entries(actual).map(([name, value]) => [
      name,
      typeof value === 'function'
        ? (...args: unknown[]) => {
            mocks.otherProvider(name, ...args);
            throw new Error(`${name} is not a free quota path`);
          }
        : value,
    ]),
  );
  return { ...guarded, streamQwenQuotaChat: mocks.stream, runQwenQuotaProbe: mocks.media };
});

const { serveFreeQuotaTurn } = await import('./free-quota-turn');

const API_KEY = 'fixture-provider-key';
const USER_ID = 'fixture-user';
const ARTIFACT_URL = 'https://provider.example/generated/artifact';
const MEDIA_ASSET_ID = 'a2d14f7e-0b3d-40c7-952d-987e841033c5';
const MEDIA_PLAN = 'ultra';
const OVER_CLIP_WARNING = expect.stringContaining('more seconds than the catalogued clip length');
const inventory = loadFreePools().inventory!;
const NOW = freeQuotaFixtureNow(inventory);
const policy = loadFreeQuotaPolicy();
const servable = servableFreeQuotaOfferings(inventory, { apiKey: API_KEY, nowMs: NOW });
const videos = servable.filter(({ offering }) => offering.quotaProbeProtocol === 'video-async');
const clipLengths = [...new Set(videos.map(({ offering }) => offering.quotaVideoSeconds!))];
const VIDEO_BY_CLIP_LENGTH = clipLengths.map(
  (seconds) =>
    [seconds, videos.find(({ offering }) => offering.quotaVideoSeconds === seconds)!.key] as const,
);
const syncImage = servable.find(
  ({ offering }) => offering.quotaProbeProtocol === 'image-sync',
)!.key;
const polledImage = inventory.entries.find(
  (entry) =>
    entry.quotaOnlyObserved &&
    getProviderOfferings()[entry.offeringKey]!.quotaProbeProtocol === 'image-async',
)!.offeringKey;
const chatModel = servable.find(
  ({ offering }) => offering.quotaProbeProtocol === 'chat' && !offering.quotaThinkingRequired,
)!.key;
const scoped = {
  userId: USER_ID,
  organizationId: null,
  surface: 'web',
  db: { query: mocks.query },
} as unknown as UserScopedDb;

function send(
  model: string,
  turn: string,
  plan: string = getProviderOfferings()[model]?.category === 'chat' ? 'free' : MEDIA_PLAN,
  scope: UserScopedDb = scoped,
) {
  mocks.plan.mockResolvedValue(plan);
  return serveFreeQuotaTurn(
    new NextRequest('https://agiworkforce.com/api/models/free-quota/completions', {
      method: 'POST',
      headers: { 'Idempotency-Key': turn },
    }),
    scope,
    FreeOfferingRequestSchema.parse({
      model,
      conversation_id: '52d14f7e-0b3d-40c7-952d-987e841033c5',
      assistant_message_id: '62d14f7e-0b3d-40c7-952d-987e841033c5',
      messages: [{ role: 'user', content: 'A paper boat crossing a pond' }],
    }),
  );
}

function sse(...events: string[]): Response {
  return new Response(events.map((event) => `data: ${event}\n\n`).join(''), {
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

async function sharedState(key: string) {
  return readFreeQuotaState(mocks.store, {
    apiKey: API_KEY,
    observedOn: inventory.observedOn,
    offeringKeys: [key],
  });
}

async function meterReads(key: string): Promise<number> {
  return (await sharedState(key)).used.get(key)!;
}

function usableFor(key: string): number {
  return usableAllowance(
    inventory.entries.find((entry) => entry.offeringKey === key)!,
    policy,
  );
}

async function leaveOnMeter(key: string, unitsLeft: number): Promise<void> {
  const usable = usableFor(key);
  await reserveFreeQuotaAllowance(mocks.store, {
    apiKey: API_KEY,
    observedOn: inventory.observedOn,
    offeringKey: key,
    expiresOn: inventory.entries.find((entry) => entry.offeringKey === key)!.expiresOn,
    units: usable - unitsLeft,
    usable,
    nowMs: Date.now(),
  });
}

const GENERATED_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const GENERATED_MP4 = Buffer.concat([
  Buffer.from('00000014667479706d703432000000006d703432', 'hex'),
  Buffer.from('00000010', 'hex'),
  Buffer.from('mdat', 'latin1'),
  Buffer.alloc(8),
]);

function generates(mimeType: string, result: Record<string, unknown> = {}) {
  const reserved: { units?: number } = {};
  mocks.media.mockImplementation(async (key: string) => {
    reserved.units = await meterReads(key);
    return { status: 'succeeded', elapsedMs: 1, artifactUrl: ARTIFACT_URL, ...result };
  });
  mocks.download.mockResolvedValue({
    data: mimeType.startsWith('video/') ? GENERATED_MP4 : GENERATED_PNG,
    contentType: mimeType,
  });
  return reserved;
}

function refuses(providerCode: string, providerMessage: string) {
  mocks.media.mockResolvedValue({ status: 'failed', elapsedMs: 1, providerCode, providerMessage });
}

async function runAfterResponse(): Promise<void> {
  for (const [task] of mocks.after.mock.calls) await (task as () => unknown)();
}

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('QWEN_API_KEY', API_KEY);
  mocks.store = createMemoryKeyValueStore();
  mocks.query.mockResolvedValue([{ id: 'conversation', data_region: null }]);
  mocks.plan.mockResolvedValue('free');
  mocks.consent
    .mockReset()
    .mockImplementation(async (_db, _userId, providerId) =>
      acceptedProviderConsent(providerId, Date.now()),
    );
  mocks.moderateMedia.mockResolvedValue({ allowed: true, contentSha256: 'a'.repeat(64) });
  mocks.screenRequest
    .mockReset()
    .mockResolvedValue({ allowed: true, classifierModel: 'fixture-classifier' });
  mocks.persist.mockResolvedValue({
    ok: true,
    version: 1,
    parentFileId: null,
    file: { id: MEDIA_ASSET_ID, uri: `/api/files/${MEDIA_ASSET_ID}` },
  });
  mocks.keepsOutOfTraining.mockReset().mockReturnValue(null);
  // The other gates are tested with the direct transport's legal hold lifted; the
  // hold itself is tested against the real registry below.
  mocks.transportQualified.mockReset().mockReturnValue(true);
  await writeQuotaAttestation(mocks.store, {
    sourceUrl: 'https://home.qwencloud.com/benefits',
    checkedAtMs: Date.now() - 60_000,
    credentialSha256: credentialSha256(API_KEY),
    quotaOnlyOfferings: 'all',
    attestedBy: 'fixture-operator',
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('a free model whose provider transport is held', () => {
  it('refuses before any provider request while the registry holds the transport', async () => {
    mocks.transportQualified.mockReturnValue(null);
    expect(providerTransportQualified('qwen')).toBe(false);

    const response = await send(chatModel, 'turn-transport-held');

    expect(response.status).not.toBe(200);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe(FREE_QUOTA_FAILURE_CODES.unavailable);
    expect(mocks.stream).not.toHaveBeenCalled();
    expect(mocks.media).not.toHaveBeenCalled();
    expect(mocks.otherProvider).not.toHaveBeenCalled();
    expect(await meterReads(chatModel)).toBe(0);
  });
});

describe('a free model when the user keeps chats out of training', () => {
  function optedOut(value: boolean | 'unreadable') {
    mocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from public.user_settings')) {
        if (value === 'unreadable') throw new Error('settings unreadable');
        return [{ opted_out: value }];
      }
      return [{ id: 'conversation', data_region: null }];
    });
  }

  it.each([true, 'unreadable'] as const)(
    'refuses an offering whose provider may train before any provider request (setting %s)',
    async (value) => {
      mocks.keepsOutOfTraining.mockReturnValue(false);
      optedOut(value);

      const response = await send(chatModel, 'turn-no-training-refused');

      expect(response.status).toBe(403);
      const body = (await response.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('model_may_train');
      expect(body.error.message).toBe(MODEL_MAY_TRAIN_MESSAGE);
      expect(mocks.stream).not.toHaveBeenCalled();
      expect(mocks.media).not.toHaveBeenCalled();
      expect(await meterReads(chatModel)).toBe(0);
    },
  );

  it('does not read the setting for an offering whose provider keeps inputs out of training', async () => {
    mocks.keepsOutOfTraining.mockReturnValue(true);
    optedOut(true);
    mocks.stream.mockResolvedValue(sse('[DONE]'));

    const response = await send(chatModel, 'turn-no-training-allowed');

    expect(response.status).not.toBe(403);
    expect(mocks.stream).toHaveBeenCalled();

    expect(
      mocks.query.mock.calls.some(([, params]) =>
        (params as unknown[] | undefined)?.includes(PROVIDER_TRAINING_OPT_OUT_KEY),
      ),
    ).toBe(false);
  });
});

describe('what a free video takes from its allowance', () => {
  it('has offerings with different clip lengths, none of them the fallback length', () => {
    expect(clipLengths.length).toBeGreaterThan(1);
    expect(clipLengths).not.toContain(policy.videoSeconds);
  });

  it.each(VIDEO_BY_CLIP_LENGTH)(
    'reserves %i seconds before the provider request and settles them',
    async (clipSeconds, key) => {
      const reserved = generates('video/mp4');

      const response = await send(key, `clip-${clipSeconds}`);

      expect(response.status).toBe(200);
      expect(await response.text()).toContain(`/api/files/${MEDIA_ASSET_ID}`);
      expect(reserved.units).toBe(clipSeconds);
      expect(await meterReads(key)).toBe(clipSeconds);
    },
  );

  it.each(VIDEO_BY_CLIP_LENGTH)(
    'settles the seconds the provider reports for a %i second clip, rounded up',
    async (clipSeconds, key) => {
      const warn = vi.spyOn(logger, 'warn');
      generates('video/mp4', { consumedSeconds: clipSeconds - 1.5 });

      expect((await send(key, `reported-${clipSeconds}`)).status).toBe(200);

      expect(await meterReads(key)).toBe(clipSeconds - 1);
      expect(warn).not.toHaveBeenCalledWith(expect.anything(), OVER_CLIP_WARNING);
    },
  );

  it.each(VIDEO_BY_CLIP_LENGTH)(
    'settles more than the %i second clip when the provider reports more, and warns',
    async (clipSeconds, key) => {
      const warn = vi.spyOn(logger, 'warn');
      const consumedSeconds = clipSeconds + 0.2;
      generates('video/mp4', { consumedSeconds, clipSecondsExceeded: true });

      expect((await send(key, `over-${clipSeconds}`)).status).toBe(200);

      expect(await meterReads(key)).toBe(clipSeconds + 1);
      expect(warn).toHaveBeenCalledWith(
        { offering: key, consumedSeconds, clipSeconds },
        OVER_CLIP_WARNING,
      );
    },
  );

  it('writes the AI-generated claim into the video it stores', async () => {
    const [, key] = VIDEO_BY_CLIP_LENGTH[0]!;
    generates('video/mp4');

    expect((await send(key, 'marked-video')).status).toBe(200);

    const stored = mocks.persist.mock.calls[0]?.[0] as { data: Buffer };
    expect(extractEmbeddedProvenance(stored.data)).toMatchObject({ kind: 'video' });
    expect(stored.data.subarray(0, GENERATED_MP4.byteLength)).toEqual(GENERATED_MP4);
  });

  it('writes the AI-generated claim into the image it stores', async () => {
    generates('image/png');

    expect((await send(syncImage, 'marked-image')).status).toBe(200);

    const stored = mocks.persist.mock.calls[0]?.[0] as { data: Buffer };
    expect(extractEmbeddedProvenance(stored.data)).toMatchObject({ kind: 'image' });
  });

  it('stores nothing and keeps the allowance spent when the output cannot carry the claim', async () => {
    const [clipSeconds, key] = VIDEO_BY_CLIP_LENGTH[0]!;
    mocks.media.mockResolvedValue({
      status: 'succeeded',
      elapsedMs: 1,
      artifactUrl: ARTIFACT_URL,
      consumedSeconds: clipSeconds,
    });
    mocks.download.mockResolvedValue({
      data: Buffer.from('not a video'),
      contentType: 'video/mp4',
    });

    expect((await send(key, 'unmarkable-video')).status).toBe(502);

    expect(mocks.persist).not.toHaveBeenCalled();
    expect(await meterReads(key)).toBe(clipSeconds);
  });

  it('keeps the reported seconds on the meter when the finished video cannot be stored', async () => {
    const [clipSeconds, key] = VIDEO_BY_CLIP_LENGTH[0]!;
    generates('video/mp4', { consumedSeconds: clipSeconds + 2 });
    mocks.persist.mockResolvedValue({ ok: false, reason: 'storage_error' });

    expect((await send(key, 'unstored-video')).status).toBe(502);

    expect(await meterReads(key)).toBe(clipSeconds + 2);
  });

  it.each(VIDEO_BY_CLIP_LENGTH)(
    'refuses a %i second offering with less than one clip left, before any provider request',
    async (clipSeconds, key) => {
      const secondsLeft = clipSeconds - 1;
      expect(secondsLeft).toBeGreaterThanOrEqual(policy.videoSeconds);
      await leaveOnMeter(key, secondsLeft);

      const response = await send(key, `short-${clipSeconds}`);

      expect(response.status).toBe(409);
      expect((await response.json()).error.code).toBe('free_quota_exhausted');
      expect(mocks.media).not.toHaveBeenCalled();
      expect(await meterReads(key)).toBe(usableFor(key) - secondsLeft);
    },
  );

  it.each(VIDEO_BY_CLIP_LENGTH)(
    'serves a %i second offering with exactly one clip left',
    async (clipSeconds, key) => {
      await leaveOnMeter(key, clipSeconds);
      generates('video/mp4');

      expect((await send(key, `last-${clipSeconds}`)).status).toBe(200);

      expect(mocks.media).toHaveBeenCalledOnce();
      expect(await meterReads(key)).toBe(usableFor(key));
    },
  );
});

describe('what a free image takes from its allowance', () => {
  it.each([
    ['answered at once', syncImage],
    ['made through a polled task', polledImage],
  ])('counts an image %s as one image', async (_label, key) => {
    const reserved = generates('image/png');

    const response = await send(key, `image-${key}`);

    expect(response.status).toBe(200);
    expect(await response.text()).toContain(`![Generated image](</api/files/${MEDIA_ASSET_ID}>)`);
    expect(mocks.media).toHaveBeenCalledOnce();
    expect(mocks.media.mock.calls[0]![0]).toBe(key);
    expect(mocks.stream).not.toHaveBeenCalled();
    expect(reserved.units).toBe(1);
    expect(await meterReads(key)).toBe(1);
  });

  it('serves the last image of a polled offering and refuses the next before any provider request', async () => {
    await leaveOnMeter(polledImage, 1);
    generates('image/png');

    expect((await send(polledImage, 'last-polled-image')).status).toBe(200);
    const refused = await send(polledImage, 'no-polled-image-left');

    expect(refused.status).toBe(409);
    expect((await refused.json()).error.code).toBe('free_quota_exhausted');
    expect(mocks.media).toHaveBeenCalledOnce();
    expect(await meterReads(polledImage)).toBe(usableFor(polledImage));
  });

  it('never settles an image allowance in seconds', async () => {
    generates('image/png', { consumedSeconds: 4 });

    expect((await send(polledImage, 'image-with-seconds')).status).toBe(200);

    expect(await meterReads(polledImage)).toBe(1);
  });
});

describe('a free image or video on the Free plan', () => {
  it.each([
    ['an image answered at once', syncImage],
    ['an image made through a polled task', polledImage],
    ['a video', VIDEO_BY_CLIP_LENGTH[0]![1]],
  ])('serves %s under the limited offer', async (_label, key) => {
    generates(getProviderOfferings()[key]!.category === 'video' ? 'video/mp4' : 'image/png');
    const response = await send(key, `free-plan-${key}`, 'free');

    expect(response.status).toBe(200);
    expect(mocks.media).toHaveBeenCalledOnce();
    expect(mocks.stream).not.toHaveBeenCalled();
    expect(mocks.persist).toHaveBeenCalledOnce();
  });

  it('still serves free chat on the Free plan', async () => {
    mocks.stream.mockResolvedValue(
      sse(
        JSON.stringify({ choices: [{ index: 0, delta: { content: 'Hi' }, finish_reason: null }] }),
        '[DONE]',
      ),
    );

    expect((await send(chatModel, 'free-plan-chat')).status).toBe(200);
    expect(mocks.stream).toHaveBeenCalledOnce();
  });

  it('names why the Free program refused, beside the Free limit code, before any provider request', async () => {
    const resetAt = '2026-12-14T00:00:00.000Z';
    vi.mocked(freeFeatureAdmission).mockResolvedValueOnce({
      admitted: false,
      reason: 'public_budget_exhausted',
      resetAt,
    });

    const response = await send(chatModel, 'free-program-refused');

    expect(response.status).toBe(429);
    expect((await response.json()).error).toMatchObject({
      code: 'free_trial_token_budget_reached',
      free_reason: 'public_budget_exhausted',
      resets_at: resetAt,
    });
    expect(mocks.stream).not.toHaveBeenCalled();
  });
});

describe('a provider answer that only words a spent allowance or an unpaid bill', () => {
  it.each([
    [
      'a 429 with the spent allocation sentence and no code',
      429,
      { error: { message: 'Free allocated quota exceeded.' } },
      429,
      'provider_rate_limited',
    ],
    [
      'a 429 under a code that is not documented',
      429,
      {
        error: {
          code: 'SomethingNew',
          message: 'Allocated quota exceeded, please increase your quota limit.',
        },
      },
      429,
      'provider_rate_limited',
    ],
    [
      'a 429 with the unfunded account sentence and no code',
      429,
      {
        error: {
          message: 'You exceeded your current quota, please check your plan and billing details.',
        },
      },
      429,
      'provider_rate_limited',
    ],
    [
      'a rejected prompt that quotes a billing sentence',
      400,
      {
        error: {
          code: 'InvalidParameter',
          message: 'Input text cannot be used: payment required',
        },
      },
      502,
      'provider_unreachable',
    ],
  ])(
    'holds no model on %s before a chat reply starts',
    async (_label, status, body, refusedStatus, refusedCode) => {
      mocks.stream.mockResolvedValue(Response.json(body, { status }));

      const response = await send(chatModel, 'worded-refusal');

      expect(response.status).toBe(refusedStatus);
      expect((await response.json()).error.code).toBe(refusedCode);
      expect((await sharedState(chatModel)).holds.has(chatModel)).toBe(false);
      expect(mocks.expireCatalogue).not.toHaveBeenCalled();
      expect(await meterReads(chatModel)).toBe(0);
    },
  );

  it('holds no model when an error inside a streaming reply only words an unpaid bill', async () => {
    mocks.stream.mockResolvedValue(
      sse(JSON.stringify({ error: { message: 'Payment required' } }), '[DONE]'),
    );

    await (await send(chatModel, 'worded-mid-stream')).text();
    await runAfterResponse();

    expect((await sharedState(chatModel)).holds.has(chatModel)).toBe(false);
    expect(mocks.expireCatalogue).not.toHaveBeenCalled();
  });

  it('holds no image model when a failed generation only words an unpaid bill', async () => {
    refuses('InvalidParameter', 'Input text cannot be used: payment required');

    const response = await send(syncImage, 'worded-image');

    expect(response.status).toBe(502);
    expect((await sharedState(syncImage)).holds.has(syncImage)).toBe(false);
    expect(mocks.expireCatalogue).not.toHaveBeenCalled();
  });

  it('holds an image model for billing when the provider answers payment required with no code', async () => {
    mocks.media.mockResolvedValue({
      status: 'failed',
      elapsedMs: 1,
      providerCode: 'provider_http_402',
      providerStatus: 402,
    });

    await send(syncImage, 'unpaid-image');

    expect((await sharedState(syncImage)).holds.get(syncImage)).toBe('billing');
    expect(mocks.expireCatalogue).toHaveBeenCalledOnce();
  });
});

describe('the cached catalogue the picker reads, after a provider answer', () => {
  it('is expired once the hold on a spent offering is recorded', async () => {
    const hold = vi.spyOn(mocks.store, 'hashSet');
    refuses('Throttling.AllocationQuota', 'Free allocated quota exceeded.');

    const response = await send(syncImage, 'spent-image');

    expect(response.status).toBe(409);
    expect((await sharedState(syncImage)).holds.get(syncImage)).toBe('exhausted');
    expect(mocks.expireCatalogue).toHaveBeenCalledOnce();
    expect(hold.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.expireCatalogue.mock.invocationCallOrder[0]!,
    );
  });

  it('is expired once an account billing state is recorded', async () => {
    const suspension = vi.spyOn(mocks.store, 'set');
    refuses('Arrearage', 'Access denied, please make sure your account is in good standing.');

    const response = await send(syncImage, 'billing-image');

    expect(response.status).toBe(503);
    expect((await sharedState(syncImage)).suspendedAtMs).not.toBeNull();
    expect(mocks.expireCatalogue).toHaveBeenCalledOnce();
    expect(suspension.mock.invocationCallOrder.at(-1)).toBeLessThan(
      mocks.expireCatalogue.mock.invocationCallOrder[0]!,
    );
  });

  it('is left to age when the provider fails one request only, or serves it', async () => {
    refuses('InternalError', 'Internal error.');
    expect((await send(syncImage, 'failed-image')).status).toBe(502);
    generates('image/png');
    expect((await send(syncImage, 'served-image')).status).toBe(200);

    expect(mocks.expireCatalogue).not.toHaveBeenCalled();
  });

  it('gives the reservation back and keeps the hold when the expiry itself fails', async () => {
    mocks.expireCatalogue.mockImplementation(() => {
      throw new Error('no request scope');
    });
    refuses('Throttling.AllocationQuota', 'Free allocated quota exceeded.');

    const response = await send(syncImage, 'spent-image-unexpired');

    expect(response.status).toBe(409);
    expect((await sharedState(syncImage)).holds.get(syncImage)).toBe('exhausted');
    expect(await meterReads(syncImage)).toBe(0);
  });

  it('is expired at once when a chat request is refused before the reply starts', async () => {
    mocks.stream.mockResolvedValue(
      Response.json(
        {
          error: { code: 'Throttling.AllocationQuota', message: 'Free allocated quota exceeded.' },
        },
        { status: 429 },
      ),
    );

    const response = await send(chatModel, 'spent-chat');

    expect(response.status).toBe(409);
    expect((await sharedState(chatModel)).holds.get(chatModel)).toBe('exhausted');
    expect(mocks.expireCatalogue).toHaveBeenCalledOnce();
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it('is expired after the response closes when the hold arrives inside a streaming reply', async () => {
    mocks.stream.mockResolvedValue(
      sse(
        JSON.stringify({ choices: [{ index: 0, delta: { content: 'Par' }, finish_reason: null }] }),
        JSON.stringify({
          error: { code: 'AllocationQuota.FreeTierOnly', message: 'raw provider sentence' },
        }),
        '[DONE]',
      ),
    );

    const response = await send(chatModel, 'spent-mid-stream');
    await response.text();

    expect((await sharedState(chatModel)).holds.get(chatModel)).toBe('exhausted');
    expect(mocks.expireCatalogue).not.toHaveBeenCalled();
    await runAfterResponse();
    expect(mocks.expireCatalogue).toHaveBeenCalledOnce();
  });

  it('is expired when the reader leaves and the response closes before the hold is recorded', async () => {
    const refusal = new TextEncoder().encode(
      `data: ${JSON.stringify({
        error: { code: 'AllocationQuota.FreeTierOnly', message: 'raw provider sentence' },
      })}\n\n`,
    );
    mocks.stream.mockResolvedValue(
      new Response(
        new ReadableStream<Uint8Array>({
          start: (controller) => controller.enqueue(refusal),
        }),
        { headers: { 'Content-Type': 'text/event-stream' } },
      ),
    );

    const response = await send(chatModel, 'left-mid-stream');
    const reader = response.body!.getReader();
    await reader.read();
    const afterResponse = runAfterResponse();
    expect((await sharedState(chatModel)).holds.has(chatModel)).toBe(false);
    await reader.cancel();
    await afterResponse;

    expect((await sharedState(chatModel)).holds.get(chatModel)).toBe('exhausted');
    expect(mocks.expireCatalogue).toHaveBeenCalledOnce();
  });

  it('is left to age after a streamed reply that held no model', async () => {
    mocks.stream.mockResolvedValue(
      sse(
        JSON.stringify({ choices: [{ index: 0, delta: { content: 'Hi' }, finish_reason: null }] }),
        '[DONE]',
      ),
    );

    await (await send(chatModel, 'served-chat')).text();
    await runAfterResponse();

    expect(mocks.after).toHaveBeenCalledOnce();
    expect(mocks.expireCatalogue).not.toHaveBeenCalled();
  });

  it('is expired from inside the stream when nothing can be scheduled after the response', async () => {
    mocks.after.mockImplementation(() => {
      throw new Error('`after` was called outside a request scope');
    });
    mocks.stream.mockResolvedValue(
      sse(
        JSON.stringify({
          error: { code: 'AllocationQuota.FreeTierOnly', message: 'raw provider sentence' },
        }),
        '[DONE]',
      ),
    );

    await (await send(chatModel, 'spent-without-scope')).text();

    expect(mocks.expireCatalogue).toHaveBeenCalledOnce();
  });
});

function systemMessages(): string[] {
  const [, , , turn] = mocks.stream.mock.calls[0] as [
    string,
    string,
    unknown,
    { messages: Array<{ role: string; content: unknown }> },
  ];
  return turn.messages
    .filter((message) => message.role === 'system')
    .map((message) => String(message.content));
}

describe('a chat inside a project on a free model', () => {
  const PROJECT_ID = '1f6c2a4e-8d3b-4c5a-9e7f-0a1b2c3d4e5f';
  const FILE_ID = '2f6c2a4e-8d3b-4c5a-9e7f-0a1b2c3d4e5f';
  const SIBLING_ID = '3f6c2a4e-8d3b-4c5a-9e7f-0a1b2c3d4e5f';

  const PRICING_FILE = {
    id: FILE_ID,
    file_name: 'pricing.md',
    summary: 'Tier table',
    extracted_text: 'Premium costs $20 per month.',
    extracted_anchors: null,
  };
  const PRICING_CHAT = [
    {
      id: SIBLING_ID,
      title: 'Pricing chat',
      updated_at: '2026-10-01T12:00:00.000Z',
      role: 'user',
      content: 'Should Premium stay at twenty dollars?',
      created_at: '2026-10-01T11:59:00.000Z',
    },
  ];

  interface ProjectFixture {
    temporary?: boolean;
    organizationId?: string | null;
    workspaceAllowsMemory?: boolean;
    files?: unknown[];
    siblingRows?: unknown[];
    memories?: unknown[];
    memorySettingsUnreadable?: boolean;
  }

  function inProject(project: () => unknown[] = () => [], fixture: ProjectFixture = {}) {
    mocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from web_conversations c left join organizations')) {
        return [
          {
            id: 'conversation',
            data_region: null,
            project_id: PROJECT_ID,
            is_temporary: fixture.temporary ?? false,
          },
        ];
      }
      if (sql.includes('from user_projects') && sql.includes('is_archived = false'))
        return project();
      if (sql.includes('from project_knowledge_files')) return fixture.files ?? [PRICING_FILE];
      if (sql.includes('sibling_candidates')) return fixture.siblingRows ?? PRICING_CHAT;
      if (sql.includes('from organization_admin_policies')) {
        const allow = fixture.workspaceAllowsMemory ?? true;
        return [
          {
            allow_memory: allow,
            allow_connector_context: true,
            allow_web_result_context: true,
            retention_days: null,
            retention_enforced: false,
          },
        ];
      }
      if (fixture.memories && sql.includes("settings -> 'capabilities'")) {
        return [{ capabilities: { memory: true, searchPastChats: true } }];
      }
      if (fixture.memories && sql.includes('from user_memories')) return fixture.memories;
      if (fixture.memorySettingsUnreadable && sql.includes("settings -> 'memory'")) {
        throw new Error('connection reset');
      }
      return [];
    });
  }

  const LAUNCH_PLAN = () => [
    {
      id: PROJECT_ID,
      name: 'Launch plan',
      description: null,
      instructions: 'Answer in Spanish.',
      organization_id: null,
    },
  ];

  function sendInProject(
    turn: string,
    request: Record<string, unknown> = {},
    as: UserScopedDb = scoped,
  ) {
    return serveFreeQuotaTurn(
      new NextRequest('https://agiworkforce.com/api/models/free-quota/completions', {
        method: 'POST',
        headers: { 'Idempotency-Key': turn },
      }),
      as,
      FreeOfferingRequestSchema.parse({
        model: chatModel,
        conversation_id: '52d14f7e-0b3d-40c7-952d-987e841033c5',
        assistant_message_id: '62d14f7e-0b3d-40c7-952d-987e841033c5',
        messages: [{ role: 'user', content: 'What does Premium cost?' }],
        ...request,
      }),
    );
  }

  beforeEach(() => {
    mocks.stream.mockReset();
    mocks.stream.mockResolvedValue(
      sse(
        JSON.stringify({
          choices: [{ index: 0, delta: { content: 'Veinte' }, finish_reason: null }],
        }),
        '[DONE]',
      ),
    );
  });

  it.each([
    ['web', { [CLIENT_CAPABILITIES_REQUEST_HEADER]: PLAN_UPGRADE_CAPABILITY }, true],
    ['an unknown or store client', {}, false],
  ])(
    'answers a Free picture request on this route with the plan line for %s',
    async (_label, headers, offersUpgrade) => {
      mocks.plan.mockResolvedValue('free');
      inProject(LAUNCH_PLAN);
      const response = await serveFreeQuotaTurn(
        new NextRequest('https://agiworkforce.com/api/models/free-quota/completions', {
          method: 'POST',
          headers: { 'Idempotency-Key': `picture-${String(offersUpgrade)}`, ...headers },
        }),
        scoped,
        FreeOfferingRequestSchema.parse({
          model: chatModel,
          conversation_id: '52d14f7e-0b3d-40c7-952d-987e841033c5',
          assistant_message_id: '62d14f7e-0b3d-40c7-952d-987e841033c5',
          messages: [
            {
              role: 'user',
              content: 'Generate an image of a red bicycle leaning against a white wall.',
            },
          ],
        }),
      );
      await response.text();

      expect(response.status).toBe(200);
      const system = systemMessages().join('\n');
      expect(system).toContain(imageGenerationPlanLine(offersUpgrade));
      if (!offersUpgrade) expect(system).not.toContain('[Upgrade]');
    },
  );

  it('sends the project instructions, knowledge, other chats and memory, and names the files it used', async () => {
    inProject(LAUNCH_PLAN, {
      memories: [
        {
          id: 'memory-1',
          content: 'Quotes prices in euros.',
          category: null,
          pinned: false,
          updated_at: '2026-10-01T12:00:00.000Z',
        },
      ],
    });

    const response = await sendInProject('project-chat');
    await response.text();

    expect(response.status).toBe(200);
    const system = systemMessages().join('\n');
    expect(system).toContain('Answer in Spanish.');
    expect(system).toContain('Premium costs $20 per month.');
    expect(system).toContain('Should Premium stay at twenty dollars?');
    expect(system).toContain('Quotes prices in euros.');
    expect(
      readProjectSourcesHeaderValue(response.headers.get(PROJECT_FILE_CITATIONS_HEADER)),
    ).toEqual([expect.objectContaining({ fileName: 'pricing.md', projectId: PROJECT_ID })]);
  });

  it.each([
    ['with what was said in them', PRICING_CHAT],
    [
      'when only their titles are known',
      [
        {
          id: SIBLING_ID,
          title: 'Pricing chat',
          updated_at: '2026-10-01T12:00:00.000Z',
          role: null,
          content: null,
          created_at: null,
        },
      ],
    ],
  ])('keeps other chats in the project out of a temporary chat, %s', async (_, siblingRows) => {
    inProject(LAUNCH_PLAN, { temporary: true, siblingRows });

    await (await sendInProject(`temporary-project-chat-${siblingRows[0]!.role}`)).text();

    const system = systemMessages().join('\n');
    expect(system).toContain('Answer in Spanish.');
    expect(system).toContain('Premium costs $20 per month.');
    expect(system).not.toContain('Pricing chat');
    expect(system).not.toContain('Should Premium stay at twenty dollars?');
  });

  it('withdraws other chats a workspace keeps out of memory before the project budget is spent', async () => {
    const quoted = (marker: string) =>
      `${marker} Premium costs $20 per month. ${'"'.repeat(8_300)}`.padEnd(15_000, 'x');
    const siblingRows = Array.from({ length: 10 }, (_, index) => {
      const id = `4f6c2a4e-8d3b-4c5a-9e7f-0a1b2c3d4e${String(index).padStart(2, '0')}`;
      return ['user', 'assistant'].map((role) => ({
        id,
        title: `Older thread ${index}`,
        updated_at: '2026-10-01T12:00:00.000Z',
        role,
        content: `Earlier pricing talk ${index}. ${'y'.repeat(790)}`,
        created_at: '2026-10-01T11:59:00.000Z',
      }));
    }).flat();
    inProject(
      () => [
        {
          ...LAUNCH_PLAN()[0],
          instructions: `Answer in Spanish. ${'z'.repeat(9_000)}`,
          organization_id: 'workspace-1',
        },
      ],
      {
        organizationId: 'workspace-1',
        workspaceAllowsMemory: false,
        files: ['alpha', 'beta', 'gamma'].map((name, index) => ({
          ...PRICING_FILE,
          id: `5f6c2a4e-8d3b-4c5a-9e7f-0a1b2c3d4e${String(index).padStart(2, '0')}`,
          file_name: `${name}.md`,
          extracted_text: quoted(`${name}-marker`),
        })),
        siblingRows,
      },
    );

    await (
      await sendInProject('workspace-without-memory', {}, {
        ...scoped,
        organizationId: 'workspace-1',
      } as UserScopedDb)
    ).text();

    const system = systemMessages().join('\n');
    expect(system).toContain('Answer in Spanish.');
    expect(system).not.toContain('Earlier pricing talk');
    expect(system).toContain('alpha-marker');
    expect(system).toContain('gamma-marker');
  });

  it('keeps the project instructions when personalization is off', async () => {
    inProject(LAUNCH_PLAN);

    await (await sendInProject('project-chat-unpersonalized', { personalization: false })).text();

    expect(systemMessages().join('\n')).toContain('Answer in Spanish.');
  });

  it('refuses before any model request when the project is archived or gone', async () => {
    inProject(() => []);

    const response = await sendInProject('archived-project');

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('project_context_unavailable');
    expect(mocks.stream).not.toHaveBeenCalled();
  });

  it('refuses before any model request when what the project may carry cannot be decided', async () => {
    inProject(LAUNCH_PLAN, { memories: [], memorySettingsUnreadable: true });

    const response = await sendInProject('undecided-project');

    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('project_context_load_failed');
    expect(mocks.stream).not.toHaveBeenCalled();
  });

  it('refuses before any model request when the project cannot be read', async () => {
    inProject(() => {
      throw new Error('connection reset');
    });

    const response = await sendInProject('unreadable-project');

    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('project_context_load_failed');
    expect(mocks.stream).not.toHaveBeenCalled();
  });
});

describe('a study chat on a free model', () => {
  const CONVERSATION_ID = '52d14f7e-0b3d-40c7-952d-987e841033c5';
  const STUDY = { topic: 'photosynthesis', mode: 'practice', level: 'beginner' } as const;

  function studying(endedAt: string | null) {
    const sessions = new StatementScanPostgres({
      study_sessions: [
        {
          id: 'study-1',
          user_id: USER_ID,
          conversation_id: CONVERSATION_ID,
          ...STUDY,
          started_at: '2026-10-01T09:00:00.000Z',
          ended_at: endedAt,
        },
      ],
    });
    mocks.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes('study_sessions')) return sessions.query(sql, params);
      if (sql.includes('from web_conversations c left join organizations')) {
        return [{ id: CONVERSATION_ID, data_region: null, project_id: null, is_temporary: false }];
      }
      return [];
    });
  }

  beforeEach(() => {
    mocks.stream.mockReset();
    mocks.stream.mockResolvedValue(
      sse(
        JSON.stringify({ choices: [{ index: 0, delta: { content: 'Q1' }, finish_reason: null }] }),
        '[DONE]',
      ),
    );
  });

  it('tells the model how to teach while the study session is open', async () => {
    studying(null);

    await (await send(chatModel, 'study-open')).text();

    const system = systemMessages();
    expect(system[1]).toBe(composeStudyInstruction(STUDY));
  });

  it('stops once the study session has ended', async () => {
    studying('2026-10-01T10:00:00.000Z');

    await (await send(chatModel, 'study-ended')).text();

    expect(systemMessages().join('\n')).not.toContain('The user is studying');
  });
});

describe('limited media admission and uncertain consumption', () => {
  it('stops at the managed compute kill switch before reserving or contacting a provider', async () => {
    vi.mocked(buildManagedComputeGateResponse).mockReturnValueOnce(
      NextResponse.json({ error: 'managed compute disabled' }, { status: 403 }),
    );
    expect((await send(syncImage, 'kill-switch', 'free')).status).toBe(403);
    expect(mocks.media).not.toHaveBeenCalled();
    expect(await meterReads(syncImage)).toBe(0);
    expect(
      await readFreeQuotaDailyUse(mocks.store, { userId: USER_ID, category: 'image', nowMs: NOW }),
    ).toBe(0);
  });

  it('uses authenticated mobile scope for a workspace surface refusal', async () => {
    vi.mocked(buildOrganizationPolicyGateResponse).mockResolvedValueOnce(
      NextResponse.json({ error: 'surface_not_allowed' }, { status: 403 }),
    );
    const response = await send(syncImage, 'mobile-policy', 'free', {
      ...scoped,
      surface: 'mobile',
    });
    expect(response.status).toBe(403);
    expect(buildOrganizationPolicyGateResponse).toHaveBeenLastCalledWith(
      USER_ID,
      expect.any(NextRequest),
      expect.objectContaining({ surface: 'mobile' }),
    );
    expect(mocks.media).not.toHaveBeenCalled();
    expect(await meterReads(syncImage)).toBe(0);
  });

  it.each(['unknown', 'cli', 'vscode'] as const)(
    'does not admit a Free media request from %s',
    async (surface) => {
      expect(
        (await send(syncImage, `surface-${surface}`, 'free', { ...scoped, surface })).status,
      ).toBe(403);
      expect(mocks.media).not.toHaveBeenCalled();
      expect(await meterReads(syncImage)).toBe(0);
    },
  );

  it.each([
    ['policy', 422, { reason: 'policy', refusal: 'Not this person.', categories: ['likeness'] }],
    ['unavailable', 503, { reason: 'unavailable', refusal: 'The check could not run.' }],
  ] as const)(
    'refuses an image request the safety check answers with %s before any provider sees it',
    async (_reason, status, verdict) => {
      mocks.screenRequest.mockResolvedValue({ allowed: false, ...verdict });

      const response = await send(syncImage, `screen-${verdict.reason}`, 'free');

      expect(response.status).toBe(status);
      expect(JSON.stringify(await response.json())).toContain(verdict.refusal);
      expect(mocks.screenRequest).toHaveBeenCalledWith(
        expect.objectContaining({ media: 'image', prompt: expect.stringMatching(/\S/) }),
      );
      expect(mocks.media).not.toHaveBeenCalled();
      expect(await meterReads(syncImage)).toBe(0);
    },
  );

  it.each([
    { status: 'failed', taskId: 'accepted-task', providerCode: 'AllocationQuota.FreeTierOnly' },
    { status: 'failed' },
    { status: 'failed', providerCode: 'provider_http_503', providerStatus: 503 },
  ])('retains provider and daily reservations when consumption is unknown: %j', async (result) => {
    mocks.media.mockResolvedValue(result);
    await send(polledImage, 'uncertain-media', 'free');
    expect(await meterReads(polledImage)).toBe(1);
    expect(
      await readFreeQuotaDailyUse(mocks.store, { userId: USER_ID, category: 'image', nowMs: NOW }),
    ).toBe(1);
  });
});

describe('the finish reason a Free Auto answer is saved with', () => {
  const frame = (delta: Record<string, unknown>, finishReason: string | null = null) =>
    JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finishReason }] });

  function sendAuto(turn: string) {
    return serveFreeQuotaTurn(
      new NextRequest('https://agiworkforce.com/api/models/free-quota/completions', {
        method: 'POST',
        headers: { 'Idempotency-Key': turn },
      }),
      scoped,
      FreeOfferingRequestSchema.parse({
        model: chatModel,
        conversation_id: '52d14f7e-0b3d-40c7-952d-987e841033c5',
        assistant_message_id: '62d14f7e-0b3d-40c7-952d-987e841033c5',
        messages: [{ role: 'user', content: 'Say hello' }],
      }),
      { requestId: `auto-${turn}`, requestedModel: chatModel },
    );
  }

  function savedSnapshot() {
    expect(mocks.persistTurn).toHaveBeenCalledTimes(1);
    return mocks.persistTurn.mock.calls[0]![0].snapshot as Record<string, unknown>;
  }

  beforeEach(() => {
    mocks.persistTurn.mockReset().mockResolvedValue(undefined);
  });

  it('saves the provider reason with a finished answer', async () => {
    mocks.stream.mockResolvedValue(sse(frame({ content: 'Hello' }), frame({}, 'stop'), '[DONE]'));

    await (await sendAuto('finish-stop')).text();

    expect(savedSnapshot()).toMatchObject({ truncated: false, finishReason: 'stop' });
  });

  it('saves no reason for an answer cut off at the provider output limit', async () => {
    mocks.stream.mockResolvedValue(sse(frame({ content: 'Hello' }), frame({}, 'length'), '[DONE]'));

    await (await sendAuto('finish-length')).text();

    expect(savedSnapshot()).toMatchObject({ truncated: true, finishReason: null });
  });

  it('saves no reason for a finished answer whose provider never named one', async () => {
    mocks.stream.mockResolvedValue(sse(frame({ content: 'Hello' }), '[DONE]'));

    await (await sendAuto('finish-unnamed')).text();

    expect(savedSnapshot()).toMatchObject({ truncated: false, finishReason: null });
  });

  it('leaves the reason a client saved alone when the reader stops before one arrives', async () => {
    mocks.stream.mockResolvedValue(sse(frame({ content: 'Hel' }), frame({ content: 'lo' })));

    const response = await sendAuto('finish-stopped');
    const reader = response.body!.getReader();
    await reader.read();
    await reader.cancel();

    const snapshot = savedSnapshot();
    expect(snapshot).toMatchObject({ truncated: true });
    expect(snapshot).not.toHaveProperty('finishReason');
  });
});
