import { isChineseHqProvider } from '@agiworkforce/compliance';
import { getModelMetadataById } from '@agiworkforce/types';
import { requireMobileCloudModel } from '../test-utils/modelFixtures';

const mockAccepted = new Set<string>();
const mockShowToast = jest.fn();
const mockSetModel = jest.fn();
let mockSelectedModel = '';

jest.mock('@/services/complianceLedger', () => ({
  mmkvRoutingConsentLedger: {
    getNamedProviderConsent: (providerId: string) =>
      mockAccepted.has(providerId)
        ? {
            providerId,
            accepted: true,
            acceptedAt: '2026-12-12T00:00:00.000Z',
            disclosureVersion: 'fixture',
            surface: 'mobile',
          }
        : null,
  },
}));

jest.mock('@/src/shared/components/Toast', () => ({
  showToast: (...args: unknown[]) => mockShowToast(...args),
}));

jest.mock('@/src/features/model-picker/store', () => ({
  useModelStore: {
    getState: () => ({ selectedModel: mockSelectedModel, setModel: mockSetModel }),
  },
}));

import { useTierStore } from '@/src/features/billing/store';
import {
  DEFAULT_AUTO_MODE_ID,
  getDefaultCloudModelIdForTier,
} from '@/src/features/model-picker/service';
import {
  TURNED_OFF_MODEL_FALLBACK_NOTICE,
  fallBackFromTurnedOffProvider,
  withoutTurnedOffProviders,
} from '@/src/features/model-picker/providerConsentVisibility';

const consentModel = requireMobileCloudModel(
  (model) => isChineseHqProvider(getModelMetadataById(model.id)?.provider ?? ''),
  'Mobile Cloud model from a provider that needs its own consent',
);
const otherModel = requireMobileCloudModel(
  (model) => !isChineseHqProvider(getModelMetadataById(model.id)?.provider ?? ''),
  'Mobile Cloud model that needs no provider consent',
);
const consentProvider = getModelMetadataById(consentModel.id)!.provider;

const rows = [
  { id: consentModel.id, surface: 'cloud_managed' },
  { id: otherModel.id, surface: 'cloud_managed' },
  { id: 'on-device-model', surface: 'local' },
];

describe('models whose provider is turned off', () => {
  beforeEach(() => {
    mockAccepted.clear();
    mockShowToast.mockClear();
    mockSetModel.mockClear();
  });

  it('are left out of the picker list until the provider is turned on', () => {
    expect(withoutTurnedOffProviders(rows).map((row) => row.id)).toEqual([
      otherModel.id,
      'on-device-model',
    ]);

    mockAccepted.add(consentProvider);
    expect(withoutTurnedOffProviders(rows).map((row) => row.id)).toEqual([
      consentModel.id,
      otherModel.id,
      'on-device-model',
    ]);
  });

  it("move a selection of theirs to the plan's default, with a short notice", () => {
    mockSelectedModel = consentModel.id;
    useTierStore.setState({ tier: 'premium' });
    expect(fallBackFromTurnedOffProvider()).toBe(true);
    expect(mockSetModel).toHaveBeenLastCalledWith(getDefaultCloudModelIdForTier('premium'));

    useTierStore.setState({ tier: 'free' });
    expect(fallBackFromTurnedOffProvider()).toBe(true);
    expect(mockSetModel).toHaveBeenLastCalledWith(DEFAULT_AUTO_MODE_ID);
    expect(mockShowToast).toHaveBeenCalledWith(TURNED_OFF_MODEL_FALLBACK_NOTICE);
  });

  it('leave any other selection alone', () => {
    mockSelectedModel = otherModel.id;
    expect(fallBackFromTurnedOffProvider()).toBe(false);
    expect(mockSetModel).not.toHaveBeenCalled();
    expect(mockShowToast).not.toHaveBeenCalled();
  });
});
