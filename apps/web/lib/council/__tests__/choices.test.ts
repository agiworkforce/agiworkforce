import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isChineseHqProvider } from '@agiworkforce/compliance';
import {
  getModelMetadataById,
  isFlagshipModel,
  listChatModels,
  requireProviderDefaultModel,
} from '@agiworkforce/types';

type CatalogueModule = typeof import('@/lib/server/model-catalogue');
type UsageModule = typeof import('@/lib/services/managed-usage-request-service');
type AdmissionModule = typeof import('@/lib/server/managed-cloud-routing/admission');

const mocks = vi.hoisted(() => ({ entries: vi.fn(), shareSpent: vi.fn() }));

vi.mock('@/lib/server/model-catalogue', async (importOriginal) => ({
  ...(await importOriginal<CatalogueModule>()),
  buildCatalogueEntries: mocks.entries,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<UsageModule>()),
  isProprietaryShareSpent: mocks.shareSpent,
}));
vi.mock('@/lib/server/managed-cloud-routing/admission', async (importOriginal) => ({
  ...(await importOriginal<AdmissionModule>()),
  managedCloudRoutingRequest: vi.fn(async () => ({
    status: 'ready',
    request: { taskType: 'reasoning', trustMode: 'managed_cloud', subscriptionTier: 'premium' },
  })),
}));

import { readCouncilModels } from '../resources';

const NAMED_ONLY_MODEL = requireProviderDefaultModel('qwen');

function read() {
  return readCouncilModels({
    db: {} as never,
    userId: 'user-1',
    organizationId: null,
    conversationId: null,
    planTier: 'premium',
  });
}

beforeEach(() => {
  mocks.shareSpent.mockResolvedValue(false);
  mocks.entries.mockResolvedValue(
    listChatModels().map((model) => ({
      id: model.id,
      displayName: model.name,
      developer: model.provider,
      developerLabel: model.provider,
      contextTokens: 200_000,
      admitted: true,
      temporarilyUnavailable: false,
      availability: 'live',
      requiresEnvironment: null,
      isRouter: false,
    })),
  );
});

describe('the models a council chooses from by itself', () => {
  it.each([false, true])(
    'has none from a provider a person turns on by name (share used up: %s)',
    async (shareSpent) => {
      mocks.shareSpent.mockResolvedValue(shareSpent);
      const { models, choices } = await read();

      expect(models.map((model) => model.id)).toContain(NAMED_ONLY_MODEL);
      expect(choices.length).toBeGreaterThan(0);
      expect(
        choices.filter((model) =>
          isChineseHqProvider(getModelMetadataById(model.id)?.provider ?? ''),
        ),
      ).toEqual([]);
      if (shareSpent) expect(choices.filter((model) => isFlagshipModel(model.id))).toEqual([]);
    },
  );
});
