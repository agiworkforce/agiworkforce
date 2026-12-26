import { afterEach, describe, expect, it, vi } from 'vitest';
import * as sitePolicy from '../src/features/site-policy/store';
import {
  addOneTimeSiteGrant,
  expiredOneTimeSiteGrants,
  hasOneTimeSiteGrant,
  ONE_TIME_SITE_GRANT_MAX_MS,
  removeOneTimeSiteGrant,
} from '../src/features/computer-use/oneTimeSiteGrants';
import {
  hasBrowserControlConsent,
  type BrowserControlConsentStorage,
  type BrowserControlPermissions,
} from '../src/features/computer-use/browserControlConsent';
import { authorizeBrowserToolCapability } from '../src/features/browser-tools/tabAuthority';
import { packagedManifest } from './fixtures/packaged-manifest';

vi.stubGlobal('chrome', { runtime: { getManifest: packagedManifest } });

const ACME = 'https://acme.example';

function emptyStorage(): BrowserControlConsentStorage {
  return { get: async () => ({}), set: async () => undefined };
}

function permissions(granted: boolean): BrowserControlPermissions {
  return {
    contains: async () => granted,
    request: async () => granted,
    remove: async () => true,
  };
}

afterEach(() => {
  removeOneTimeSiteGrant('site_once_test-grant-a');
  removeOneTimeSiteGrant('site_once_test-grant-b');
  vi.restoreAllMocks();
});

describe('one-time site grants', () => {
  it('accepts only well-formed grant ids and http(s) origins, once each', () => {
    expect(addOneTimeSiteGrant('bad id', ACME, false)).toBeNull();
    expect(addOneTimeSiteGrant('site_once_test-grant-a', 'chrome://settings', false)).toBeNull();
    expect(addOneTimeSiteGrant('site_once_test-grant-a', `${ACME}/path`, true)).toMatchObject({
      origin: ACME,
      hostPermissionAdded: true,
    });
    expect(addOneTimeSiteGrant('site_once_test-grant-a', ACME, false)).toBeNull();
    expect(hasOneTimeSiteGrant(ACME)).toBe(true);
  });

  it('stops granting the moment it is revoked or expires', () => {
    const now = 1_000;
    addOneTimeSiteGrant('site_once_test-grant-a', ACME, false, now);
    expect(hasOneTimeSiteGrant(ACME, now + 1)).toBe(true);
    expect(hasOneTimeSiteGrant(ACME, now + ONE_TIME_SITE_GRANT_MAX_MS)).toBe(false);
    expect(expiredOneTimeSiteGrants(now + ONE_TIME_SITE_GRANT_MAX_MS)).toHaveLength(1);
    removeOneTimeSiteGrant('site_once_test-grant-a');
    expect(hasOneTimeSiteGrant(ACME, now + 1)).toBe(false);
  });

  it('stands in for the stored consent record but never for Chrome host access', async () => {
    expect(await hasBrowserControlConsent(ACME, emptyStorage(), permissions(true))).toBe(false);
    addOneTimeSiteGrant('site_once_test-grant-a', ACME, true);
    expect(await hasBrowserControlConsent(ACME, emptyStorage(), permissions(true))).toBe(true);
    expect(await hasBrowserControlConsent(ACME, emptyStorage(), permissions(false))).toBe(false);
    removeOneTimeSiteGrant('site_once_test-grant-a');
    expect(await hasBrowserControlConsent(ACME, emptyStorage(), permissions(true))).toBe(false);
  });

  it('admits automation on a one-time origin without touching the approved-sites list', async () => {
    const assertSiteAccess = vi.spyOn(sitePolicy, 'assertSiteAccess');
    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue(null);
    addOneTimeSiteGrant('site_once_test-grant-a', ACME, true);
    await expect(
      authorizeBrowserToolCapability(`${ACME}/form`, 'automation'),
    ).resolves.toMatchObject({ origin: ACME });
    expect(assertSiteAccess).not.toHaveBeenCalled();
  });

  it('counts for the task that holds it, never for another that asks', async () => {
    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue(null);
    vi.spyOn(sitePolicy, 'assertSiteAccess').mockRejectedValue(new Error('not approved'));
    addOneTimeSiteGrant('site_once_test-grant-a', ACME, true);
    const other = ['site_once_test-grant-b'];
    const own = ['site_once_test-grant-a'];
    for (const capability of ['automation', 'download'] as const) {
      await expect(
        authorizeBrowserToolCapability(`${ACME}/form`, capability, { heldGrants: own }),
      ).resolves.toMatchObject({ origin: ACME });
      for (const heldGrants of [other, []])
        await expect(
          authorizeBrowserToolCapability(`${ACME}/form`, capability, { heldGrants }),
        ).rejects.toThrow('not approved');
    }
    const asks = (held: string[]) =>
      hasBrowserControlConsent(ACME, emptyStorage(), permissions(true), held);
    expect(await asks(own)).toBe(true);
    expect(await asks(other)).toBe(false);
  });

  it("keeps the organization's block in force over a one-time grant", async () => {
    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue({
      version: 1,
      blocklist: [{ pattern: ACME }],
      allowlist: [],
    });
    addOneTimeSiteGrant('site_once_test-grant-a', ACME, true);
    await expect(authorizeBrowserToolCapability(`${ACME}/form`, 'automation')).rejects.toThrow(
      /organization/,
    );
  });

  it('does not stretch a one-time grant to uploads, and covers a download the task starts there', async () => {
    const assertSiteAccess = vi
      .spyOn(sitePolicy, 'assertSiteAccess')
      .mockRejectedValue(new Error('not approved'));
    addOneTimeSiteGrant('site_once_test-grant-a', ACME, true);
    await expect(authorizeBrowserToolCapability(`${ACME}/form`, 'upload')).rejects.toThrow(
      'not approved',
    );
    expect(assertSiteAccess).toHaveBeenCalledOnce();
    // Acting on the site includes downloading from it: the same grant covers it.
    await expect(authorizeBrowserToolCapability(`${ACME}/form`, 'download')).resolves.toMatchObject(
      { origin: ACME },
    );
    expect(assertSiteAccess).toHaveBeenCalledOnce();
  });
});

describe('a site the running task approved for itself (a frame card)', () => {
  it('admits acting and its downloads for that task, never uploads', async () => {
    const assertSiteAccess = vi
      .spyOn(sitePolicy, 'assertSiteAccess')
      .mockRejectedValue(new Error('not approved'));
    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue(null);
    const run = { runApproved: (origin: string) => origin === ACME };
    await expect(
      authorizeBrowserToolCapability(`${ACME}/form`, 'automation', run),
    ).resolves.toMatchObject({ origin: ACME });
    await expect(
      authorizeBrowserToolCapability(`${ACME}/form`, 'download', run),
    ).resolves.toMatchObject({ origin: ACME });
    expect(assertSiteAccess).not.toHaveBeenCalled();
    await expect(authorizeBrowserToolCapability(`${ACME}/form`, 'upload', run)).rejects.toThrow(
      'not approved',
    );
  });

  it('adds nothing when absent, throwing or not a plain yes, and never makes a shared grant', async () => {
    vi.spyOn(sitePolicy, 'assertSiteAccess').mockRejectedValue(new Error('not approved'));
    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue(null);
    for (const run of [
      {},
      {
        runApproved: () => {
          throw new Error('unknown run');
        },
      },
      { runApproved: () => 'yes' as unknown as boolean },
      { runApproved: (origin: string) => origin === 'https://other.example' },
    ])
      await expect(
        authorizeBrowserToolCapability(`${ACME}/form`, 'automation', run),
      ).rejects.toThrow('not approved');
    await authorizeBrowserToolCapability(`${ACME}/form`, 'automation', {
      runApproved: () => true,
    }).catch(() => undefined);
    expect(hasOneTimeSiteGrant(ACME)).toBe(false);
  });

  it('keeps the organization’s block in force over the task’s own approval', async () => {
    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue({
      version: 1,
      blocklist: [{ pattern: ACME }],
      allowlist: [],
    });
    await expect(
      authorizeBrowserToolCapability(`${ACME}/form`, 'automation', { runApproved: () => true }),
    ).rejects.toThrow(/organization/);
  });
});
