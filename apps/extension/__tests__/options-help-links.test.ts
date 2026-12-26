/**
 * The options page must offer a way out when someone is stuck.
 *
 * Before this test the extension had no help affordance anywhere, not in the
 * side panel, not on the options page, so the only exit from a confusing
 * state was to guess a URL. These assertions render the real options page and
 * check that the Help rows exist and point at web routes that actually exist
 * (`apps/web/app/help`, `/docs`, `/support`). A link to a route that does not
 * exist is worse than no link, so the paths are asserted literally.
 *
 * @vitest-environment jsdom
 */

import { describe, expect, it, vi } from 'vitest';
type FreeTrialClientModule = typeof import('../src/features/cloud-bridge/freeTrialClient');

const clerkOpenSignIn = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const accountRefresh = vi.hoisted(() =>
  vi.fn(
    async (
      _getToken: () => Promise<string | null>,
      render: (state: { signedIn: boolean; unavailable: boolean; loading: boolean }) => void,
    ) => {
      render({ signedIn: false, unavailable: false, loading: false });
    },
  ),
);

const chromeHarness = vi.hoisted(() => {
  class FakeStyleSheet {
    replaceSync(): void {}
  }
  (globalThis as Record<string, unknown>).CSSStyleSheet = FakeStyleSheet;
  Object.defineProperty(globalThis.document, 'adoptedStyleSheets', {
    configurable: true,
    writable: true,
    value: [],
  });

  const storageSet = vi.fn((_items: unknown, cb?: () => void) => {
    if (cb) cb();
    return Promise.resolve();
  });
  (globalThis as Record<string, unknown>).chrome = {
    i18n: { getMessage: (key: string) => key, getUILanguage: () => 'en' },
    runtime: {
      sendMessage: () => Promise.resolve({ success: true, shortcuts: [] }),
      getManifest: () => ({ name: 'agiworkforce', version: '1.2.3' }),
      getURL: (path: string) => `chrome-extension://test/${path}`,
      lastError: undefined,
    },
    storage: {
      local: {
        get: (_keys: unknown, cb?: (result: Record<string, unknown>) => void) => {
          if (cb) cb({});
          return Promise.resolve({});
        },
        set: storageSet,
        remove: () => Promise.resolve(),
      },
      onChanged: { addListener: () => undefined },
      sync: {
        get: () => Promise.resolve({}),
        set: () => Promise.resolve(),
      },
    },
    permissions: {
      contains: () => Promise.resolve(false),
      request: () => Promise.resolve(false),
      remove: () => Promise.resolve(true),
    },
    tabs: {
      query: (_q: unknown, cb?: (tabs: unknown[]) => void) => {
        if (cb) cb([]);
        return Promise.resolve([]);
      },
      create: () => Promise.resolve({}),
    },
    commands: {
      getAll: () =>
        Promise.resolve([
          { name: '_execute_action', description: 'Open side panel', shortcut: 'Alt+Shift+G' },
          { name: 'capture_page', description: 'Capture page' },
        ]),
    },
  };
  return { storageSet };
});

vi.mock('../src/features/cloud-bridge/freeTrialClient', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialClientModule>()),
  FREE_TRIAL_GATEWAY: 'https://agiworkforce.com',
  getAuthToken: vi.fn().mockResolvedValue(null),
  signOutOfAccount: vi.fn().mockResolvedValue({ webSessionEnded: true }),
}));

vi.mock('../src/features/cloud-bridge/clerkAuth', () => ({
  isClerkExtensionAuthConfigured: () => true,
  openClerkSignIn: clerkOpenSignIn,
  watchSyncHostSession: () => () => undefined,
}));

vi.mock('../src/features/options/account-state', () => ({
  beginOptionsAccountRefresh: accountRefresh,
}));

describe('options page, Help', () => {
  it('renders the responsive AGI settings shell and section navigation', async () => {
    vi.stubEnv('DEV', false);
    await import('../src/options');
    vi.unstubAllEnvs();

    expect(document.querySelector('.opt-shell')).not.toBeNull();
    expect(document.querySelector('.opt-sidebar')).not.toBeNull();
    expect(document.querySelector('h1.opt-header-title')?.textContent).toBe(
      'agiworkforce settings',
    );
    expect(document.querySelectorAll('h2.opt-section-title').length).toBeGreaterThanOrEqual(5);
    const targets = Array.from(document.querySelectorAll<HTMLButtonElement>('.opt-nav-item')).map(
      (button) => button.dataset.target,
    );
    expect(targets).toEqual([
      'opt-permissions',
      'opt-shortcuts',
      'opt-options',
      'opt-account',
      'opt-help',
    ]);
    for (const section of [
      'opt-privacy',
      'opt-preferences',
      'opt-help',
      'opt-keyboard',
      'opt-appearance',
      'opt-desktop',
    ]) {
      expect(document.getElementById(section)).not.toBeNull();
    }
    for (const target of targets) expect(document.getElementById(target!)).not.toBeNull();
    expect(
      [...document.querySelectorAll<HTMLElement>('.opt-section')]
        .filter((section) => !section.hidden)
        .map((section) => section.id),
    ).toEqual(['opt-permissions']);
    expect(document.querySelector<HTMLDetailsElement>('.opt-access-details')?.open).toBe(false);
    expect(document.querySelector('#opt-cloud-auth')).toBeNull();
  });

  it('keeps Add disabled and never stores a label when no web site is open', async () => {
    await import('../src/options');
    await new Promise((resolve) => setTimeout(resolve, 0));

    const addButton = document.querySelector<HTMLButtonElement>('#opt-add-btn');
    expect(document.querySelector('#opt-current-origin')?.textContent).toBe('No site open');
    expect(addButton?.disabled).toBe(true);

    chromeHarness.storageSet.mockClear();
    addButton?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(chromeHarness.storageSet).not.toHaveBeenCalled();
  });

  it('keeps keyboard navigation state synchronized with the visible destination', () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(globalThis.HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    });
    const shortcutsButton = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.opt-nav-item'),
    ).find((button) => button.dataset.target === 'opt-shortcuts');
    expect(shortcutsButton).toBeDefined();

    shortcutsButton!.click();

    expect(shortcutsButton!.classList.contains('active')).toBe(true);
    expect(shortcutsButton!.getAttribute('aria-current')).toBe('location');
    expect(document.querySelectorAll('.opt-nav-item.active')).toHaveLength(1);
    expect(scrollIntoView).toHaveBeenCalled();
    expect(document.getElementById('opt-shortcuts')?.hidden).toBe(false);
    expect(document.getElementById('opt-permissions')?.hidden).toBe(true);
    expect(document.activeElement).toBe(document.querySelector('#opt-shortcuts h2'));
  });

  it('opens account from the header without leaving a stale section selection', () => {
    document.querySelector<HTMLButtonElement>('.opt-header-account')!.click();
    expect(document.getElementById('opt-account')?.hidden).toBe(false);
    expect(document.getElementById('opt-shortcuts')?.hidden).toBe(true);
    expect(document.getElementById('opt-privacy')?.hidden).toBe(false);
    expect(document.getElementById('opt-preferences')?.hidden).toBe(false);
    expect(document.getElementById('opt-desktop')?.hidden).toBe(false);
    expect(document.getElementById('opt-help')?.hidden).toBe(true);
    expect(document.querySelector<HTMLDetailsElement>('#opt-preferences')?.open).toBe(false);
    expect(document.querySelector('.opt-nav-item.active')?.getAttribute('data-target')).toBe(
      'opt-account',
    );
  });

  it('renders Chrome’s current command bindings instead of stale manifest defaults', async () => {
    await vi.waitFor(() =>
      expect(document.querySelectorAll('#opt-keyboard [role=listitem]').length).toBe(4),
    );
    const shortcutRows = Array.from(document.querySelectorAll('#opt-keyboard [role=listitem]')).map(
      (row) => row.textContent?.replace(/[\s+]/g, ''),
    );
    expect(shortcutRows).toEqual(
      expect.arrayContaining([
        expect.stringContaining('AltShiftG'),
        expect.stringContaining('optShortcutNotAssigned'),
      ]),
    );
  });

  it('advances one sign-in handler to account refresh without reopening auth', async () => {
    const signInButton = document.querySelector<HTMLButtonElement>('#opt-signin-btn');
    expect(signInButton?.textContent).toBe('Sign in');

    signInButton!.click();
    await vi.waitFor(() => expect(signInButton?.textContent).toBe('Check sign-in'));
    expect(clerkOpenSignIn).toHaveBeenCalledTimes(1);

    signInButton!.click();
    await vi.waitFor(() => expect(accountRefresh.mock.calls.length).toBeGreaterThanOrEqual(2));
    expect(clerkOpenSignIn).toHaveBeenCalledTimes(1);
  });

  it('renders a Help section linking to real web routes', async () => {
    await import('../src/options');

    const titles = Array.from(document.querySelectorAll('.opt-section-title')).map(
      (node) => node.textContent,
    );
    expect(titles).toContain('Help');

    const paths = Array.from(document.querySelectorAll<HTMLAnchorElement>('a.opt-link')).map(
      (anchor) => new URL(anchor.href).pathname,
    );
    expect(paths).toEqual(expect.arrayContaining(['/help', '/docs', '/support']));
  });

  it('offers a report form inside Help, where the side panel menu leads', () => {
    const help = document.getElementById('opt-help')!;
    const open = help.querySelector<HTMLButtonElement>('[aria-controls=opt-report-form]');
    expect(open?.textContent).toBe('Write a report');
    expect(help.querySelector('#opt-report-form')).not.toBeNull();
  });

  it('opens help destinations in a new tab without leaking the opener', () => {
    const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>('a.opt-link'));
    expect(anchors.length).toBeGreaterThan(0);
    for (const anchor of anchors) {
      expect(new URL(anchor.href).origin).toBe('https://agiworkforce.com');
      expect(anchor.target).toBe('_blank');
      expect(anchor.rel).toContain('noopener');
    }
  });
});
