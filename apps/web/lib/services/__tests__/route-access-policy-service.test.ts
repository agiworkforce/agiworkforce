import { beforeEach, describe, expect, it, vi } from 'vitest';
type OriginalModule3 = typeof import('@/lib/server/neon-db');
type OriginalModule2 = typeof import('@/lib/services/model-policy-service');
type OriginalModule1 = typeof import('@/lib/services/organization-policy-gate');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  serviceDb: { service: true },
  readModelPolicy: vi.fn(),
  readMemberInferenceRestrictions: vi.fn(),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule3>()),
  getNeonDb: () => mocks.serviceDb,
}));
vi.mock('@/lib/services/model-policy-service', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule2>()),
  readModelPolicy: mocks.readModelPolicy,
}));
vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  readMemberInferenceRestrictions: mocks.readMemberInferenceRestrictions,
}));

const { readRouteAccessPolicy } = await import('../route-access-policy-service');

const SCOPED = { scoped: true } as never;
const ORG = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readModelPolicy.mockResolvedValue(null);
  mocks.readMemberInferenceRestrictions.mockResolvedValue(null);
});

describe('readRouteAccessPolicy', () => {
  it('is ungoverned with no model policy row and no inference block', async () => {
    expect(await readRouteAccessPolicy(SCOPED, ORG, 'user-1')).toBeNull();
  });

  it('governs on an inference block alone, with empty model lists', async () => {
    mocks.readMemberInferenceRestrictions.mockResolvedValue({ allowedGateways: [] });
    expect(await readRouteAccessPolicy(SCOPED, ORG, 'user-1')).toEqual({
      allowedProviders: [],
      blockedProviders: [],
      allowedModels: [],
      blockedModels: [],
      inference: { allowedGateways: [] },
    });
  });

  it('reads the member layers on the service connection, not the scoped handle', async () => {
    await readRouteAccessPolicy(SCOPED, ORG, 'user-1');
    expect(mocks.readMemberInferenceRestrictions).toHaveBeenCalledWith(
      mocks.serviceDb,
      ORG,
      'user-1',
    );
    expect(mocks.readModelPolicy).toHaveBeenCalledWith(SCOPED, ORG);
  });

  it('keeps the model lists beside the block', async () => {
    mocks.readModelPolicy.mockResolvedValue({
      allowedProviders: [],
      blockedProviders: ['open_router'],
      allowedModels: [],
      blockedModels: [],
    });
    mocks.readMemberInferenceRestrictions.mockResolvedValue({ blockedOperators: ['op'] });
    expect(await readRouteAccessPolicy(SCOPED, ORG, 'user-1')).toMatchObject({
      blockedProviders: ['open_router'],
      inference: { blockedOperators: ['op'] },
    });
  });

  it('throws when the member layers cannot be read, so admission refuses', async () => {
    mocks.readMemberInferenceRestrictions.mockRejectedValue(new Error('unreadable'));
    await expect(readRouteAccessPolicy(SCOPED, ORG, 'user-1')).rejects.toThrow('unreadable');
  });
});
