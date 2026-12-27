import { afterEach, describe, expect, it, vi } from 'vitest';
import * as sitePolicy from '../src/features/site-policy/store';
import { taskSiteGrants } from '../src/features/computer-use/taskSiteGrants';
import {
  hasBrowserControlConsent,
  type BrowserControlConsentStorage,
  type BrowserControlPermissions,
} from '../src/features/computer-use/browserControlConsent';
import {
  authorizeBrowserToolCapability,
  authorizeUpload,
} from '../src/features/browser-tools/tabAuthority';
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

const OWN = 'reply-own';

function allowForTask(task = OWN): void {
  taskSiteGrants.give({
    grantId: `site_once_${crypto.randomUUID()}`,
    task,
    panelId: 'panel-a',
    origin: ACME,
    tabId: 1,
    use: 'act',
  });
}

afterEach(() => {
  void taskSiteGrants.endAll();
  vi.restoreAllMocks();
});

describe('a site allowed for one task, asked about by the permission checks', () => {
  it('stands in for the stored consent record but never for Chrome host access', async () => {
    expect(await hasBrowserControlConsent(ACME, emptyStorage(), permissions(true), OWN)).toBe(
      false,
    );
    allowForTask();
    expect(await hasBrowserControlConsent(ACME, emptyStorage(), permissions(true), OWN)).toBe(true);
    expect(await hasBrowserControlConsent(ACME, emptyStorage(), permissions(false), OWN)).toBe(
      false,
    );
    await taskSiteGrants.endTask(OWN);
    expect(await hasBrowserControlConsent(ACME, emptyStorage(), permissions(true), OWN)).toBe(
      false,
    );
  });

  it('admits automation on a one-time origin without touching the approved-sites list', async () => {
    const assertSiteAccess = vi.spyOn(sitePolicy, 'assertSiteAccess');
    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue(null);
    allowForTask();
    await expect(
      authorizeBrowserToolCapability(`${ACME}/form`, 'automation', { task: OWN }),
    ).resolves.toMatchObject({ origin: ACME });
    expect(assertSiteAccess).not.toHaveBeenCalled();
  });

  it('counts for the task that holds it, never for another that asks', async () => {
    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue(null);
    vi.spyOn(sitePolicy, 'assertSiteAccess').mockRejectedValue(new Error('not approved'));
    allowForTask();
    for (const capability of ['automation', 'download'] as const) {
      await expect(
        authorizeBrowserToolCapability(`${ACME}/form`, capability, { task: OWN }),
      ).resolves.toMatchObject({ origin: ACME });
      for (const task of ['reply-other', undefined])
        await expect(
          authorizeBrowserToolCapability(`${ACME}/form`, capability, { task }),
        ).rejects.toThrow('not approved');
    }
    const asks = (task?: string) =>
      hasBrowserControlConsent(ACME, emptyStorage(), permissions(true), task);
    expect(await asks(OWN)).toBe(true);
    expect(await asks('reply-other')).toBe(false);
    expect(await asks()).toBe(false);
  });

  it("keeps the organization's block in force over a one-time grant", async () => {
    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue({
      version: 1,
      blocklist: [{ pattern: ACME }],
      allowlist: [],
    });
    allowForTask();
    await expect(
      authorizeBrowserToolCapability(`${ACME}/form`, 'automation', { task: OWN }),
    ).rejects.toThrow(/organization/);
  });

  it('lets the task hand over a file the person chooses for the page, never for a frame in it', async () => {
    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue(null);
    vi.spyOn(sitePolicy, 'assertSiteAccess').mockRejectedValue(new Error('not approved'));
    allowForTask();
    await expect(authorizeUpload(`${ACME}/form`, { task: OWN }, 'page')).resolves.toBeUndefined();
    await expect(authorizeUpload(`${ACME}/form`, { task: OWN }, 'frame')).rejects.toThrow(
      'not approved',
    );
    for (const task of ['reply-other', undefined])
      await expect(authorizeUpload(`${ACME}/form`, { task }, 'page')).rejects.toThrow(
        'not approved',
      );
  });

  it("keeps the organization's upload rule in force over a one-time grant", async () => {
    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue({
      version: 1,
      blocklist: [{ pattern: ACME, capabilities: ['upload'] }],
      allowlist: [],
    });
    allowForTask();
    await expect(authorizeUpload(`${ACME}/form`, { task: OWN }, 'page')).rejects.toThrow(
      /organization/,
    );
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
    expect(taskSiteGrants.sitesHeld()).toEqual([]);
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
