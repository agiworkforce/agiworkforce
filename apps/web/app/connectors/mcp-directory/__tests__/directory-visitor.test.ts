import { beforeEach, describe, expect, it, vi } from 'vitest';

type IdentityModule = typeof import('@/lib/server/identity');

const { getRequestIdentity, reportUnreadableIdentity } = vi.hoisted(() => ({
  getRequestIdentity: vi.fn(),
  reportUnreadableIdentity: vi.fn(),
}));

vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getRequestIdentity,
}));
vi.mock('@/lib/server/unreadable-identity', () => ({ reportUnreadableIdentity }));

import { isDirectoryVisitorSignedIn } from '../directory-visitor';

const BASE = '/connectors/mcp-directory';

beforeEach(() => {
  vi.clearAllMocks();
  getRequestIdentity.mockResolvedValue({ isSignedIn: true });
});

describe('isDirectoryVisitorSignedIn', () => {
  it('reads the session for an ordinary address', async () => {
    await expect(isDirectoryVisitorSignedIn(BASE, `${BASE}/io.github.x/server`)).resolves.toBe(
      true,
    );
    expect(getRequestIdentity).toHaveBeenCalledOnce();
  });

  it.each(['svg', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'PNG'])(
    'reads nothing, and logs nothing, for an address ending .%s, which the proxy gives no session',
    async (extension) => {
      await expect(
        isDirectoryVisitorSignedIn(BASE, `${BASE}/io.github.x/server.${extension}`),
      ).resolves.toBe(false);
      expect(getRequestIdentity).not.toHaveBeenCalled();
      expect(reportUnreadableIdentity).not.toHaveBeenCalled();
    },
  );

  it('still reports a read that fails on an address the proxy does cover', async () => {
    getRequestIdentity.mockRejectedValue(new Error('no session'));
    await expect(isDirectoryVisitorSignedIn(BASE, `${BASE}/x`)).resolves.toBe(false);
    expect(reportUnreadableIdentity).toHaveBeenCalledOnce();
  });
});
