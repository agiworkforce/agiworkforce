const mockStorage = new Map<string, string>();

jest.mock('@/src/features/auth/store', () => {
  const { create } = jest.requireActual<ImportedModule0>('zustand');
  return {
    useAuthStore: create(() => ({
      isClerkLoaded: true,
      isClerkSignedIn: false,
      clerkUserId: null,
    })),
  };
});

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
  mmkvStorage: {
    getItem: () => null,
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

jest.mock('@/lib/safeOpenURL', () => ({
  openInAppBrowser: jest.fn().mockResolvedValue(true),
  openExternalUrl: jest.fn().mockResolvedValue(true),
  isAllowedExternalUrl: () => true,
}));

import { render, fireEvent } from '@testing-library/react-native';
import {
  CHINESE_HQ_PROVIDER_IDS,
  isProviderRoutingAllowed,
  type ChineseHqProviderId,
} from '@agiworkforce/compliance';
import CloudPrivacyScreen from '@/src/features/settings/cloud-privacy';
import { PROVIDER_CONSENT_TEST_ID_PREFIX } from '@/src/features/settings/cloud-privacy/ChineseHqProviderConsentGroup';
import {
  mmkvDisclosureLedger,
  mmkvConsentLedger,
  mmkvRoutingConsentLedger,
} from '@/services/complianceLedger';
import {
  applyChineseHqProviderConsent,
  recordCloudProviderConsent,
  setChineseHqProviderConsent,
} from '@/services/providerConsent';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '@/src/features/auth/services/cloudAccountSession';
import {
  ProviderConsentBanner,
  PROVIDER_CONSENT_ENABLE_TEST_ID,
} from '@/src/features/chat/components/ProviderConsentBanner';
import {
  PROVIDER_CONSENT_CANCEL_TEST_ID,
  PROVIDER_CONSENT_CONFIRM_TEST_ID,
} from '@/src/features/settings/cloud-privacy/NamedProviderConsentModal';
import { ensureLlmGateOpen } from '@/services/llmGate';
import { providerConsentErrorStateFromError } from '@/src/features/chat/utils/providerConsentRecovery';

const GATED_PROVIDER: ChineseHqProviderId = 'deepseek';

function routingAllowed(providerId: string): boolean {
  return isProviderRoutingAllowed(providerId, mmkvRoutingConsentLedger);
}

beforeEach(() => {
  mockStorage.clear();
  __resetCloudAccountSessionForTests();
  activateCloudAccount('person-a');
});

function acceptDisclosureOnly() {
  mmkvDisclosureLedger.write({
    version: 1,
    acceptedAt: new Date().toISOString(),
    surface: 'mobile',
    disclosureCopyHash: 'test-copy-hash',
    managedCloudAccepted: true,
    chineseHqProvidersAccepted: [],
  });
  recordCloudProviderConsent();
}

describe('first run: China-headquartered providers stay off', () => {
  it('records every China-HQ provider as declined, so routing to each stays blocked', () => {
    acceptDisclosureOnly();
    applyChineseHqProviderConsent([]);

    for (const id of CHINESE_HQ_PROVIDER_IDS) {
      expect(mmkvConsentLedger.getNamedProviderConsent(id)).toMatchObject({ accepted: false });
      expect(routingAllowed(id)).toBe(false);
    }
  });

  it('leaves non-China-HQ routing allowed', () => {
    expect(routingAllowed('openai')).toBe(true);
    expect(routingAllowed('anthropic')).toBe(true);
  });
});

describe('settings privacy screen: China-HQ provider consent', () => {
  it('refuses to enable a provider when disclosure acceptance is missing', () => {
    expect(() => setChineseHqProviderConsent(GATED_PROVIDER, true)).toThrow(
      'Accept the privacy disclosure',
    );
    expect(routingAllowed(GATED_PROVIDER)).toBe(false);
  });

  it('reflects the stored ledger state and flips a declined provider on later', () => {
    acceptDisclosureOnly();
    applyChineseHqProviderConsent([]);
    expect(routingAllowed(GATED_PROVIDER)).toBe(false);

    const { getByTestId } = render(<CloudPrivacyScreen />);
    const toggle = getByTestId(`${PROVIDER_CONSENT_TEST_ID_PREFIX}${GATED_PROVIDER}`);
    expect(toggle.props.value).toBe(false);

    fireEvent(toggle, 'valueChange', true);

    expect(routingAllowed(GATED_PROVIDER)).toBe(false);
    fireEvent.press(getByTestId(PROVIDER_CONSENT_CANCEL_TEST_ID));
    expect(routingAllowed(GATED_PROVIDER)).toBe(false);
    fireEvent(toggle, 'valueChange', true);
    fireEvent.press(getByTestId(PROVIDER_CONSENT_CONFIRM_TEST_ID));

    expect(routingAllowed(GATED_PROVIDER)).toBe(true);
    expect(getByTestId(`${PROVIDER_CONSENT_TEST_ID_PREFIX}${GATED_PROVIDER}`).props.value).toBe(
      true,
    );
  });

  it('revokes a previously accepted provider, re-blocking routing', () => {
    acceptDisclosureOnly();
    applyChineseHqProviderConsent([GATED_PROVIDER]);
    expect(routingAllowed(GATED_PROVIDER)).toBe(true);

    const { getByTestId } = render(<CloudPrivacyScreen />);
    fireEvent(
      getByTestId(`${PROVIDER_CONSENT_TEST_ID_PREFIX}${GATED_PROVIDER}`),
      'valueChange',
      false,
    );

    expect(routingAllowed(GATED_PROVIDER)).toBe(false);
  });

  it('shows a row for every China-HQ provider so the article 50 promise is satisfiable', () => {
    const { getByTestId } = render(<CloudPrivacyScreen />);
    for (const id of CHINESE_HQ_PROVIDER_IDS) {
      expect(getByTestId(`${PROVIDER_CONSENT_TEST_ID_PREFIX}${id}`)).toBeTruthy();
    }
  });
});

describe('the real send-time gate follows the consent the UI wrote', () => {
  it('throws a provider-named gate error when the toggle was left OFF', () => {
    acceptDisclosureOnly();
    applyChineseHqProviderConsent([]);

    let thrown: unknown;
    try {
      ensureLlmGateOpen(GATED_PROVIDER);
    } catch (err) {
      thrown = err;
    }

    expect(providerConsentErrorStateFromError(thrown)).toEqual({
      providerId: GATED_PROVIDER,
      displayName: 'DeepSeek (China)',
      code: 'cn_hq_provider_not_opted_in',
    });
  });

  it('opens once the settings toggle flips the provider on', () => {
    acceptDisclosureOnly();
    applyChineseHqProviderConsent([]);

    const { getByTestId } = render(<CloudPrivacyScreen />);
    fireEvent(
      getByTestId(`${PROVIDER_CONSENT_TEST_ID_PREFIX}${GATED_PROVIDER}`),
      'valueChange',
      true,
    );
    expect(() => ensureLlmGateOpen(GATED_PROVIDER)).toThrow();
    fireEvent.press(getByTestId(PROVIDER_CONSENT_CONFIRM_TEST_ID));

    expect(() => ensureLlmGateOpen(GATED_PROVIDER)).not.toThrow();
  });

  it('never gates a non-China-HQ provider', () => {
    acceptDisclosureOnly();
    applyChineseHqProviderConsent([]);

    expect(() => ensureLlmGateOpen('openai')).not.toThrow();
  });
});

describe('in-chat provider consent', () => {
  it('requires review and explicit confirmation before routing can resume', () => {
    acceptDisclosureOnly();
    const onEnabled = jest.fn();
    const state = {
      providerId: GATED_PROVIDER,
      displayName: 'DeepSeek (China)',
      code: 'cn_hq_provider_not_opted_in' as const,
    };
    const { getByTestId } = render(
      <ProviderConsentBanner state={state} onEnabled={onEnabled} onDismiss={jest.fn()} />,
    );

    fireEvent.press(getByTestId(PROVIDER_CONSENT_ENABLE_TEST_ID));
    expect(routingAllowed(GATED_PROVIDER)).toBe(false);
    fireEvent.press(getByTestId(PROVIDER_CONSENT_CANCEL_TEST_ID));
    expect(onEnabled).not.toHaveBeenCalled();
    fireEvent.press(getByTestId(PROVIDER_CONSENT_ENABLE_TEST_ID));
    fireEvent.press(getByTestId(PROVIDER_CONSENT_CONFIRM_TEST_ID));

    expect(routingAllowed(GATED_PROVIDER)).toBe(true);
    expect(onEnabled).toHaveBeenCalledWith(state);
  });
});

type ImportedModule0 = typeof import('zustand');
