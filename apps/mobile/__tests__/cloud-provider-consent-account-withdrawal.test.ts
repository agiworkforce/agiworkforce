const mockStorage = new Map<string, string>();

jest.mock('@/lib/mmkv', () => ({
  storage: {
    getString: (key: string) => mockStorage.get(key),
    set: (key: string, value: string) => {
      mockStorage.set(key, value);
    },
    delete: (key: string) => {
      mockStorage.delete(key);
    },
  },
  whenMmkvReady: (cb: () => void) => cb(),
  rehydrateWhenMmkvReady: jest.fn(),
  mmkvStorage: { getItem: () => null, setItem: jest.fn(), removeItem: jest.fn() },
}));

const mockPatchPreferenceNamespace = jest.fn();
jest.mock('@/services/preferences', () => ({
  patchPreferenceNamespace: (...args: unknown[]) => mockPatchPreferenceNamespace(...args),
}));

jest.mock('@/lib/constants', () => ({
  API_URL: 'https://api.agi.test',
  WS_URL: 'wss://api.agi.test',
  TIMEOUTS: { STREAMING: 60_000, STREAM_STALL: 30_000 },
}));

const mockGuardedFetch = jest.fn();
jest.mock('@/lib/egressGuard', () => ({
  guardedFetch: (...args: unknown[]) => mockGuardedFetch(...args),
  EgressBlockedError: class EgressBlockedError extends Error {},
}));

jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn().mockResolvedValue('cloud-token'),
}));

jest.mock('../services/llmGate', () => ({
  ensureCloudSendConsent: jest.fn().mockResolvedValue(undefined),
  ensureLlmGateOpen: jest.fn(),
}));

jest.mock('../services/remoteChatGate', () => ({ assertRemoteChatAllowed: jest.fn() }));

jest.mock('@/src/features/waitlist/store', () => ({
  useWaitlistStore: { getState: () => ({ cloudUnlocked: true }) },
}));

import {
  composeFreeModelProviderNotice,
  hasFreeModelProviderNotice,
  CHINESE_HQ_PROVIDER_IDS,
} from '@agiworkforce/compliance';
import { getProviderOfferings } from '@agiworkforce/types';
import { mmkvDisclosureLedger } from '@/services/complianceLedger';
import {
  NamedProviderWithdrawalPendingError,
  flushNamedProviderConsentWithdrawals,
  namedProviderWithdrawalPending,
  setChineseHqProviderConsent,
} from '@/services/providerConsent';
import { streamFreeQuotaChat } from '@/services/streaming';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '@/src/features/auth/services/cloudAccountSession';

const NOTICE_PROVIDER = CHINESE_HQ_PROVIDER_IDS.find((id) => hasFreeModelProviderNotice(id));
const NO_NOTICE_PROVIDER = CHINESE_HQ_PROVIDER_IDS.find((id) => !hasFreeModelProviderNotice(id));
const FREE_MODEL = Object.entries(getProviderOfferings()).find(
  ([, offering]) =>
    offering.category === 'chat' &&
    offering.quotaProbeProtocol === 'chat' &&
    offering.provider === NOTICE_PROVIDER,
)?.[0];

function acceptFirstRunDisclosure(): void {
  mmkvDisclosureLedger.write({
    version: 1,
    acceptedAt: new Date().toISOString(),
    surface: 'mobile',
    disclosureCopyHash: 'test-copy-hash',
    managedCloudAccepted: false,
    chineseHqProvidersAccepted: [],
  });
}

beforeEach(() => {
  mockStorage.clear();
  jest.clearAllMocks();
  mockPatchPreferenceNamespace.mockReset().mockResolvedValue(undefined);
  acceptFirstRunDisclosure();
  __resetCloudAccountSessionForTests();
  activateCloudAccount('consent-account-user');
});

describe('FREE-QUOTA-FIRST-MOBILE-CONSENT-01, turning a provider off on the phone reaches the account', () => {
  it('has a provider with a notice and one without, so both cases below are real', () => {
    expect(NOTICE_PROVIDER).toBeDefined();
    expect(NO_NOTICE_PROVIDER).toBeDefined();
    expect(FREE_MODEL).toBeDefined();
  });

  it('records the withdrawal on the account record the Free route reads, at the notice version', async () => {
    const provider = NOTICE_PROVIDER!;
    setChineseHqProviderConsent(provider, true);

    setChineseHqProviderConsent(provider, false, () => new Date('2026-12-07T10:00:00.000Z'));
    await flushNamedProviderConsentWithdrawals(() => new Date('2026-12-07T10:00:00.000Z'));

    expect(mockPatchPreferenceNamespace).toHaveBeenCalledWith(
      'provider_consent',
      {
        [provider]: {
          providerId: provider,
          accepted: false,
          acceptedAt: '2026-12-07T10:00:00.000Z',
          disclosureVersion: composeFreeModelProviderNotice(provider as 'qwen').version,
          surface: 'mobile',
        },
      },
      expect.objectContaining({
        accountEpoch: expect.objectContaining({ ownerId: expect.any(String) }),
      }),
    );
    expect(namedProviderWithdrawalPending(provider)).toBe(false);
  });

  it('writes nothing to the account for a provider that was never turned on here', async () => {
    setChineseHqProviderConsent(NOTICE_PROVIDER!, false);
    await flushNamedProviderConsentWithdrawals();

    expect(mockPatchPreferenceNamespace).not.toHaveBeenCalled();
    expect(namedProviderWithdrawalPending(NOTICE_PROVIDER!)).toBe(false);
  });

  it('writes nothing for a provider the account record has no notice for', async () => {
    setChineseHqProviderConsent(NO_NOTICE_PROVIDER!, true);
    setChineseHqProviderConsent(NO_NOTICE_PROVIDER!, false);
    await flushNamedProviderConsentWithdrawals();

    expect(mockPatchPreferenceNamespace).not.toHaveBeenCalled();
  });

  it('keeps the withdrawal waiting when the account cannot be reached', async () => {
    const provider = NOTICE_PROVIDER!;
    setChineseHqProviderConsent(provider, true);
    mockPatchPreferenceNamespace.mockRejectedValue(new Error('offline'));

    setChineseHqProviderConsent(provider, false);
    await expect(flushNamedProviderConsentWithdrawals()).resolves.toBe(false);

    expect(namedProviderWithdrawalPending(provider)).toBe(true);
  });

  it('cancels a withdrawal that is still waiting when the provider is turned back on', async () => {
    const provider = NOTICE_PROVIDER!;
    setChineseHqProviderConsent(provider, true);
    mockPatchPreferenceNamespace.mockRejectedValue(new Error('offline'));
    setChineseHqProviderConsent(provider, false);
    await expect(flushNamedProviderConsentWithdrawals()).resolves.toBe(false);
    expect(namedProviderWithdrawalPending(provider)).toBe(true);

    setChineseHqProviderConsent(provider, true);

    expect(namedProviderWithdrawalPending(provider)).toBe(false);
    mockPatchPreferenceNamespace.mockReset().mockResolvedValue(undefined);
    await expect(flushNamedProviderConsentWithdrawals()).resolves.toBe(true);
    expect(mockPatchPreferenceNamespace).not.toHaveBeenCalled();
  });
});

describe('FREE-QUOTA-FIRST-MOBILE-CONSENT-01, the Free sender will not send past a withdrawal the account has not recorded', () => {
  const callbacks = () => ({ onDelta: jest.fn(), onDone: jest.fn(), onError: jest.fn() });
  const request = () => ({
    model: FREE_MODEL!,
    conversation_id: '0190a000-0000-7000-8000-000000000b01',
    assistant_message_id: '0190a000-0000-7000-8000-000000000b02',
    operationId: '0190a000-0000-7000-8000-000000000b02',
    messages: [{ role: 'user' as const, content: 'hi' }],
  });

  it('stops before any request while the withdrawal cannot reach the account', async () => {
    const provider = NOTICE_PROVIDER!;
    setChineseHqProviderConsent(provider, true);
    mockPatchPreferenceNamespace.mockRejectedValue(new Error('offline'));
    setChineseHqProviderConsent(provider, false);
    const handlers = callbacks();

    await streamFreeQuotaChat(request(), handlers);

    expect(mockGuardedFetch).not.toHaveBeenCalled();
    expect(handlers.onError).toHaveBeenCalledWith(expect.any(NamedProviderWithdrawalPendingError));
    expect(handlers.onDone).not.toHaveBeenCalled();
  });

  it('records the withdrawal itself and then sends, once the account can be reached', async () => {
    const provider = NOTICE_PROVIDER!;
    setChineseHqProviderConsent(provider, true);
    mockPatchPreferenceNamespace.mockRejectedValue(new Error('offline'));
    setChineseHqProviderConsent(provider, false);
    await expect(flushNamedProviderConsentWithdrawals()).resolves.toBe(false);
    mockPatchPreferenceNamespace.mockReset().mockResolvedValue(undefined);
    mockGuardedFetch.mockResolvedValue({
      ok: true,
      status: 200,
      body: null,
      text: async () => 'data: [DONE]\n',
    } as unknown as Response);
    const handlers = callbacks();

    await streamFreeQuotaChat(request(), handlers);

    expect(mockPatchPreferenceNamespace).toHaveBeenCalledTimes(1);
    expect(mockPatchPreferenceNamespace.mock.calls[0]?.[1]).toMatchObject({
      [provider]: { accepted: false },
    });
    expect(mockGuardedFetch).toHaveBeenCalledTimes(1);
    expect(handlers.onError).not.toHaveBeenCalled();
  });

  it('does not record a withdrawal on send for a provider turned back on while offline', async () => {
    const provider = NOTICE_PROVIDER!;
    setChineseHqProviderConsent(provider, true);
    mockPatchPreferenceNamespace.mockRejectedValue(new Error('offline'));
    setChineseHqProviderConsent(provider, false);
    setChineseHqProviderConsent(provider, true);
    mockPatchPreferenceNamespace.mockReset().mockResolvedValue(undefined);
    mockGuardedFetch.mockResolvedValue({
      ok: true,
      status: 200,
      body: null,
      text: async () => 'data: [DONE]\n',
    } as unknown as Response);
    const handlers = callbacks();

    await streamFreeQuotaChat(request(), handlers);

    expect(mockPatchPreferenceNamespace).not.toHaveBeenCalled();
    expect(mockGuardedFetch).toHaveBeenCalledTimes(1);
  });
});
