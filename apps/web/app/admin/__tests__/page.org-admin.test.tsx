import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({ subject: vi.fn(), user: vi.fn() }));

class NotFoundSignal extends Error {}

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new NotFoundSignal('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/lib/server/identity', () => ({
  getIdentityAuthorizedParties: vi.fn(),
  getIdentityProvider: vi.fn(),
  verifyIdentitySessionToken: vi.fn(),
  getRequestIdentity: async () => ({ subject: mocks.subject() }),
  getIdentityUser: async (id: string) => mocks.user(id),
}));
vi.mock('@/features/admin/pages/DirectorySyncAdminPage', () => ({ default: () => null }));
vi.mock('@/features/admin/pages/WorkspaceDeletionPage', () => ({ default: () => null }));

import AdminDirectorySyncPage from '../directory-sync/page';
import AdminWorkspaceDeletionPage from '../workspace-deletion/page';

const PAGES = [
  ['directory sync', AdminDirectorySyncPage],
  ['workspace deletion', AdminWorkspaceDeletionPage],
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AGI_PLATFORM_ADMIN_USER_IDS', 'user_ceo');
  mocks.subject.mockReturnValue('user_1');
});

describe.each(PAGES)('the %s page', (_name, Page) => {
  it('opens for an organisation admin and owner', async () => {
    for (const role of ['admin', 'owner']) {
      mocks.user.mockResolvedValue({ publicMetadata: { role } });
      await expect(Page()).resolves.toBeTruthy();
    }
  });

  it('opens for the platform operator, who holds no organisation role', async () => {
    mocks.subject.mockReturnValue('user_ceo');
    await expect(Page()).resolves.toBeTruthy();
    expect(mocks.user).not.toHaveBeenCalled();
  });

  it('is not found for a staff member whose only standing is a console role', async () => {
    mocks.user.mockResolvedValue({ publicMetadata: {} });
    await expect(Page()).rejects.toBeInstanceOf(NotFoundSignal);
  });

  it('is not found for a member, an unknown account and a request with no identity', async () => {
    mocks.user.mockResolvedValue({ publicMetadata: { role: 'member' } });
    await expect(Page()).rejects.toBeInstanceOf(NotFoundSignal);
    mocks.user.mockResolvedValue(null);
    await expect(Page()).rejects.toBeInstanceOf(NotFoundSignal);
    mocks.subject.mockReturnValue(null);
    await expect(Page()).rejects.toBeInstanceOf(NotFoundSignal);
  });
});
