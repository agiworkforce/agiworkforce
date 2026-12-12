import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as sitePolicy from '../src/features/site-policy/store';
import {
  authorizeBrowserReadTab,
  authorizeBrowserToolTab,
} from '../src/features/browser-tools/tabAuthority';
import { USER_SITE_BLOCKLIST_STORAGE_KEY } from '../src/features/site-policy/userBlocklist';
import { BROWSER_CONTROL_CONSENT_STORAGE_KEY } from '../src/features/computer-use/browserControlConsent';
import { packagedManifest } from './fixtures/packaged-manifest';

const SITE = 'https://careers.example.com';

interface World {
  url: string;
  hostPermission: boolean;
  blocked: string[];
  consent: string[];
  allowlist: string[];
  allSites: boolean;
}

function install(world: World): void {
  vi.stubGlobal('chrome', {
    runtime: { getManifest: packagedManifest },
    i18n: {
      getMessage: (key: string, substitutions: string[] = []) =>
        `${key}:${substitutions.join(',')}`,
    },
    tabs: { get: vi.fn(async (tabId: number) => ({ id: tabId, url: world.url })) },
    permissions: { contains: vi.fn(async () => world.hostPermission) },
    storage: {
      local: {
        get: vi.fn(async (key: string) => {
          const values: Record<string, unknown> = {
            [USER_SITE_BLOCKLIST_STORAGE_KEY]: world.blocked,
            [BROWSER_CONTROL_CONSENT_STORAGE_KEY]: world.consent,
            agi_cu_all_sites_approval: world.allSites,
          };
          return key in values ? { [key]: values[key] } : {};
        }),
      },
    },
  });
}

let world: World;

beforeEach(() => {
  world = {
    url: `${SITE}/en/sites/CX_1?mode=location`,
    hostPermission: true,
    blocked: [],
    consent: [],
    allowlist: [],
    allSites: true,
  };
  install(world);
  vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue(null);
  vi.spyOn(sitePolicy, 'readUserSiteAllowlist').mockImplementation(async () => world.allowlist);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('reading a tab needs less than acting on it', () => {
  it('does not read a page on Chrome’s grant alone, which is held from install', async () => {
    world.allSites = false;
    await expect(authorizeBrowserReadTab(5)).rejects.toBeInstanceOf(
      sitePolicy.BrowserSitePermissionRequired,
    );
  });

  it('reads a page under the one approval, and asks nothing more for an ordinary site', async () => {
    await expect(authorizeBrowserReadTab(5)).resolves.toMatchObject({ origin: SITE, tabId: 5 });
  });

  it('asks for Chrome site access when it is missing, and for nothing else', async () => {
    world.hostPermission = false;
    await expect(authorizeBrowserReadTab(5)).rejects.toBeInstanceOf(
      sitePolicy.BrowserSitePermissionRequired,
    );
  });

  it('never reads the account site, a blocked site or a site the organization denies', async () => {
    world.url = 'https://agiworkforce.com/chat';
    await expect(authorizeBrowserReadTab(5)).rejects.toThrow(/account/i);

    world.url = `${SITE}/jobs`;
    world.blocked = [SITE];
    await expect(authorizeBrowserReadTab(5)).rejects.toThrow(/spSiteBlockedByYou/);
    world.blocked = [];

    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue({
      version: 1,
      blocklist: [{ pattern: 'https://careers.example.com' }],
      allowlist: [],
    });
    const denial = await authorizeBrowserReadTab(5).catch((error: unknown) => error);
    expect(denial).toBeInstanceOf(Error);
    expect(denial).not.toBeInstanceOf(sitePolicy.BrowserSitePermissionRequired);
    expect((denial as Error).message).toMatch(/blocked by your organization/);
  });

  it('reads a local page only after the user approved it', async () => {
    world.url = 'http://localhost:3000/app';
    await expect(authorizeBrowserReadTab(5)).rejects.toThrow(
      /spSiteAccessLocalPageNext:localhost:3000/,
    );
    world.consent = ['http://localhost:3000'];
    world.allowlist = ['http://localhost:3000'];
    await expect(authorizeBrowserReadTab(5)).resolves.toMatchObject({
      origin: 'http://localhost:3000',
    });
  });

  it('refuses a policy that cannot be read, and anything that is not an ordinary web page', async () => {
    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue('unavailable');
    await expect(authorizeBrowserReadTab(5)).rejects.toThrow(/could not be read/);
    vi.spyOn(sitePolicy, 'readAdminSitePolicy').mockResolvedValue(null);
    world.url = 'chrome://settings';
    await expect(authorizeBrowserReadTab(5)).rejects.toThrow();
    world.url = 'https://user:secret@careers.example.com/';
    await expect(authorizeBrowserReadTab(5)).rejects.toThrow(/credentials/);
  });
});
