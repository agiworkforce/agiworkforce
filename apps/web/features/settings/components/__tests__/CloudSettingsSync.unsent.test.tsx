import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useSettingsStore } from '@shared/stores/web-settings-store';
import { useCloudSettingsSyncStatusStore } from '@/features/settings/lib/cloud-settings-sync-status';
import { UNSENT_SETTINGS_STORAGE_KEY } from '@/features/settings/lib/unsent-settings';
import { languageRequests } from './i18n-language-requests';

const session = { isLoaded: true, isSignedIn: true, userId: 'user-1' };
const themeState = {
  theme: 'system',
  setTheme: vi.fn((next: string) => {
    themeState.theme = next;
  }),
};
const account: Record<string, Record<string, unknown>> = {};
const preferences = {
  fetch: vi.fn(async (namespace: string) => structuredClone(account[namespace] ?? {})),
  save: vi.fn(async (namespace: string, patch: Record<string, unknown>) => {
    account[namespace] = { ...account[namespace], ...structuredClone(patch) };
    return { version: null };
  }),
};
const notices = vi.fn();

vi.mock('sonner', () => ({ toast: { info: (message: string) => notices(message) } }));
vi.mock('@/lib/identity/client', () => ({ useSession: () => session }));
vi.mock('@shared/hooks/useAppTheme', () => ({ useAppTheme: () => themeState }));

const languageRequested = languageRequests();
const i18nInstance = {
  language: 'en',
  changeLanguage: async (code: string) => {
    languageRequested.announce(code);
    i18nInstance.language = code;
  },
  on: languageRequested.on,
  off: languageRequested.off,
};
vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: i18nInstance }) }));
vi.mock('@/app/i18n/index', () => ({
  SUPPORTED_LANGUAGES: [{ code: 'en' }, { code: 'es' }],
  selectableLanguageOrDefault: (code: string) => (['en', 'es'].includes(code) ? code : 'en'),
  startupLanguageSettled: Promise.resolve(),
}));
vi.mock('@/app/settings/_lib/preferences-client', () => ({
  fetchStoredPreferenceNamespace: (namespace: string) => preferences.fetch(namespace),
  savePreferenceNamespace: (namespace: string, patch: Record<string, unknown>) =>
    preferences.save(namespace, patch),
  invalidatePreferencesSnapshot: vi.fn(),
  forgetPreferencesAccount: vi.fn(),
}));
vi.mock('@/lib/client/csrf', () => ({ getCsrfToken: vi.fn(async () => 'token') }));

const { CloudSettingsSync } = await import('@/features/settings/components/CloudSettingsSync');
const { PreferenceSyncNotice } =
  await import('@/features/settings/components/SettingsPreferenceRow');

async function settle() {
  for (let pass = 0; pass < 3; pass += 1) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
  }
}

async function loadPage() {
  const view = render(<CloudSettingsSync />);
  await settle();
  return view;
}

/** What a reload keeps: the browser's storage. What it loses: everything in memory. */
function reloadWith(view: ReturnType<typeof render>) {
  view.unmount();
  useCloudSettingsSyncStatusStore.getState().setStatus(null, null);
}

const offline = () => Promise.reject(new TypeError('Failed to fetch'));

async function changeWhileOffline(change: () => void) {
  preferences.save.mockImplementation(offline);
  act(change);
  await settle();
  preferences.save.mockImplementation(async (namespace, patch) => {
    account[namespace] = { ...account[namespace], ...structuredClone(patch) };
    return { version: null };
  });
}

const command = { id: 'c1', name: 'brief', description: '', template: 'Brief {{input}}' };

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  for (const key of Object.keys(account)) delete account[key];
  account['appearance'] = { sendWithEnter: true, textSize: 'default' };
  account['language'] = { locale: 'en' };
  account['custom_commands'] = { commands: [command] };
  session.userId = 'user-1';
  themeState.theme = 'system';
  i18nInstance.language = 'en';
  useSettingsStore.setState(useSettingsStore.getInitialState(), true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('a change that did not reach the account', () => {
  it('survives the next load and is sent, while other settings follow the account', async () => {
    const view = await loadPage();
    await changeWhileOffline(() => useSettingsStore.getState().setSendWithEnter(false));
    reloadWith(view);
    account['appearance'] = { ...account['appearance'], textSize: 'large' };

    await loadPage();

    expect(useSettingsStore.getState().sendWithEnter).toBe(false);
    expect(useSettingsStore.getState().chatTextSize).toBe('large');
    expect(account['appearance']).toMatchObject({ sendWithEnter: false, textSize: 'large' });
    expect(window.localStorage.getItem(UNSENT_SETTINGS_STORAGE_KEY)).toBeNull();
    expect(notices).not.toHaveBeenCalled();
  });

  it('is sent when the connection comes back, without a reload', async () => {
    await loadPage();
    await changeWhileOffline(() => useSettingsStore.getState().setChatTextSize('small'));

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await settle();

    expect(account['appearance']).toMatchObject({ textSize: 'small' });
    expect(useCloudSettingsSyncStatusStore.getState().error).toBeNull();
  });

  it('gives way to a later change of the same setting elsewhere, and says so once', async () => {
    const view = await loadPage();
    await changeWhileOffline(() => useSettingsStore.getState().setChatTextSize('small'));
    reloadWith(view);
    account['appearance'] = { ...account['appearance'], textSize: 'large' };

    const second = await loadPage();
    reloadWith(second);
    await loadPage();

    expect(useSettingsStore.getState().chatTextSize).toBe('large');
    expect(account['appearance']).toMatchObject({ textSize: 'large' });
    expect(notices).toHaveBeenCalledTimes(1);
    expect(notices).toHaveBeenCalledWith(expect.stringContaining('Chat text size'));
  });

  it('keeps a removed custom command removed', async () => {
    const view = await loadPage();
    await changeWhileOffline(() => useSettingsStore.getState().deleteCustomCommand('c1'));
    reloadWith(view);

    await loadPage();

    expect(useSettingsStore.getState().customCommands).toEqual([]);
    expect(account['custom_commands']).toEqual({ commands: [] });
  });

  it('keeps a language picked while the settings could not be read', async () => {
    preferences.fetch.mockImplementationOnce(offline);
    const view = await loadPage();
    await act(() => i18nInstance.changeLanguage('es'));
    reloadWith(view);

    await loadPage();

    expect(i18nInstance.language).toBe('es');
    expect(account['language']).toEqual({ locale: 'es' });
  });

  it('is not sent for ever once the server refuses it', async () => {
    await loadPage();
    preferences.save.mockClear();
    preferences.save.mockRejectedValue(
      Object.assign(new Error('Settings are too large.'), { status: 413 }),
    );

    act(() => useSettingsStore.getState().setChatTextSize('small'));
    await settle();

    expect(useSettingsStore.getState().chatTextSize).toBe('default');
    expect(window.localStorage.getItem(UNSENT_SETTINGS_STORAGE_KEY)).toBeNull();
    const status = useCloudSettingsSyncStatusStore.getState();
    expect(status.error).toContain('Settings are too large.');
    expect(status.retry).toBeNull();
    expect(preferences.save).toHaveBeenCalledTimes(1);
  });

  it('is never applied to another account', async () => {
    const view = await loadPage();
    await changeWhileOffline(() => useSettingsStore.getState().setSendWithEnter(false));
    reloadWith(view);
    preferences.save.mockClear();
    session.userId = 'user-2';

    await loadPage();

    expect(account['appearance']).toMatchObject({ sendWithEnter: true });
    expect(useSettingsStore.getState().sendWithEnter).toBe(true);
  });
});

describe('the notice under a setting', () => {
  it('promises to keep a choice only when it can be sent from here', () => {
    const { setStatus } = useCloudSettingsSyncStatusStore.getState();
    setStatus('Your settings did not reach your account.', () => undefined);
    const view = render(<PreferenceSyncNotice />);
    expect(view.getByRole('alert').textContent).toContain('This device keeps your choice.');

    act(() => setStatus('Your session has expired. Sign in again to continue.', () => undefined));

    expect(view.getByRole('alert').textContent).not.toContain('This device keeps your choice.');
    expect(view.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(view.getByRole('link', { name: 'Sign in again' })).toBeTruthy();
  });
});

describe('recorded shortcuts', () => {
  const recorded = { key: 'E', ctrl: true, meta: true, shift: true, alt: false };
  const other = { ...recorded, key: 'P' };

  /** What another browser signed in to the same account saves, through the same merging route. */
  function savedElsewhere(change: Record<string, unknown>) {
    account['appearance'] = { ...account['appearance'], ...structuredClone(change) };
  }

  /** The account after another browser made this change from a clean start. */
  async function changedInAnotherBrowser(change: () => void) {
    const before = structuredClone(account['appearance']);
    const view = await loadPage();
    act(change);
    await settle();
    const after = account['appearance']!;
    account['appearance'] = before!;
    view.unmount();
    window.localStorage.clear();
    useSettingsStore.setState(useSettingsStore.getInitialState(), true);
    return Object.fromEntries(
      Object.entries(after).filter(
        ([key, value]) => JSON.stringify(value) !== JSON.stringify(before![key]),
      ),
    );
  }

  it('come back from the account after a sign-out has cleared this browser', async () => {
    const view = await loadPage();
    act(() => {
      useSettingsStore.getState().setShortcutBinding('copy-last-message', recorded);
      useSettingsStore.getState().setShortcutEnabled('toggle-sidebar', false);
    });
    await settle();
    expect(account['appearance']).toMatchObject({
      'shortcutKeys.copy-last-message': recorded,
      'shortcutOff.toggle-sidebar': true,
    });

    reloadWith(view);
    window.localStorage.clear();
    useSettingsStore.getState().reset();
    expect(useSettingsStore.getState().shortcutBindings).toEqual({});
    await loadPage();

    expect(useSettingsStore.getState()).toMatchObject({
      shortcutBindings: { 'copy-last-message': recorded },
      disabledShortcutIds: ['toggle-sidebar'],
    });
  });

  it('recorded in this browser before the account kept any are sent, not lost', async () => {
    useSettingsStore.setState({
      appearanceOwner: 'user-1',
      shortcutBindings: { 'copy-last-message': recorded },
    });
    await loadPage();

    expect(useSettingsStore.getState().shortcutBindings).toEqual({
      'copy-last-message': recorded,
    });
    expect(account['appearance']).toMatchObject({ 'shortcutKeys.copy-last-message': recorded });
  });

  it('put back to their defaults stay at their defaults', async () => {
    account['appearance'] = {
      ...account['appearance'],
      'shortcutKeys.copy-last-message': recorded,
      'shortcutOff.toggle-sidebar': true,
    };
    const view = await loadPage();
    expect(useSettingsStore.getState()).toMatchObject({
      shortcutBindings: { 'copy-last-message': recorded },
      disabledShortcutIds: ['toggle-sidebar'],
    });
    act(() => useSettingsStore.getState().restoreShortcutDefaults());
    await settle();
    reloadWith(view);
    await loadPage();

    expect(useSettingsStore.getState()).toMatchObject({
      shortcutBindings: {},
      disabledShortcutIds: [],
    });
  });

  it('made without a connection are kept here and sent by the next load', async () => {
    const view = await loadPage();
    await changeWhileOffline(() =>
      useSettingsStore.getState().setShortcutBinding('copy-last-message', recorded),
    );
    reloadWith(view);
    expect(JSON.stringify(account['appearance'])).not.toContain('copy-last-message');
    await loadPage();

    expect(account['appearance']).toMatchObject({ 'shortcutKeys.copy-last-message': recorded });
    expect(notices).not.toHaveBeenCalled();
  });

  it('of a browser that recorded its own before the account kept any join those of another', async () => {
    const elsewhere = await changedInAnotherBrowser(() => {
      useSettingsStore.getState().setShortcutBinding('copy-last-message', recorded);
      useSettingsStore.getState().setShortcutEnabled('toggle-voice', false);
    });
    savedElsewhere(elsewhere);
    useSettingsStore.setState({
      appearanceOwner: 'user-1',
      shortcutBindings: { 'focus-composer': other },
      disabledShortcutIds: ['toggle-sidebar'],
    });

    const view = await loadPage();

    const both = {
      shortcutBindings: { 'copy-last-message': recorded, 'focus-composer': other },
      disabledShortcutIds: expect.arrayContaining(['toggle-voice', 'toggle-sidebar']),
    };
    expect(useSettingsStore.getState()).toMatchObject(both);

    reloadWith(view);
    window.localStorage.clear();
    useSettingsStore.getState().reset();
    await loadPage();
    expect(useSettingsStore.getState()).toMatchObject(both);
    expect(notices).not.toHaveBeenCalled();
  });

  it('of two open pages are both on the account, and both on the next load', async () => {
    const elsewhere = await changedInAnotherBrowser(() => {
      useSettingsStore.getState().setShortcutBinding('copy-last-message', recorded);
      useSettingsStore.getState().setShortcutEnabled('toggle-voice', false);
    });
    const view = await loadPage();
    savedElsewhere(elsewhere);

    act(() => {
      useSettingsStore.getState().setShortcutBinding('focus-composer', other);
      useSettingsStore.getState().setShortcutEnabled('toggle-sidebar', false);
    });
    await settle();
    reloadWith(view);
    await loadPage();

    expect(useSettingsStore.getState()).toMatchObject({
      shortcutBindings: { 'copy-last-message': recorded, 'focus-composer': other },
      disabledShortcutIds: expect.arrayContaining(['toggle-voice', 'toggle-sidebar']),
    });
  });

  it('put back to their defaults elsewhere do not come back from this browser', async () => {
    const view = await loadPage();
    act(() => {
      useSettingsStore.getState().setShortcutBinding('copy-last-message', recorded);
      useSettingsStore.getState().setShortcutBinding('focus-composer', other);
      useSettingsStore.getState().setShortcutEnabled('toggle-voice', false);
    });
    await settle();
    reloadWith(view);
    const kept = useSettingsStore.getState();
    const elsewhere = await changedInAnotherBrowser(() => {
      useSettingsStore.getState().setShortcutBinding('copy-last-message', null);
      useSettingsStore.getState().setShortcutEnabled('toggle-voice', true);
    });
    savedElsewhere(elsewhere);
    useSettingsStore.setState(kept);

    await loadPage();

    expect(useSettingsStore.getState()).toMatchObject({
      shortcutBindings: { 'focus-composer': other },
      disabledShortcutIds: [],
    });
    expect(useSettingsStore.getState().shortcutBindings).not.toHaveProperty('copy-last-message');
  });

  it('chosen while the account is still being read join those it holds', async () => {
    const elsewhere = await changedInAnotherBrowser(() =>
      useSettingsStore.getState().setShortcutBinding('copy-last-message', recorded),
    );
    savedElsewhere(elsewhere);
    let answer: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const read = preferences.fetch.getMockImplementation()!;
    preferences.fetch.mockImplementation(async (namespace) => {
      await held;
      return read(namespace);
    });
    const view = await loadPage();
    act(() => useSettingsStore.getState().setShortcutBinding('focus-composer', other));
    answer();
    await settle();
    preferences.fetch.mockImplementation(read);
    reloadWith(view);
    await loadPage();

    expect(useSettingsStore.getState().shortcutBindings).toEqual({
      'copy-last-message': recorded,
      'focus-composer': other,
    });
  });

  it('never pass from one account to the next', async () => {
    const view = await loadPage();
    act(() => useSettingsStore.getState().setShortcutBinding('copy-last-message', recorded));
    await settle();
    reloadWith(view);
    session.userId = 'user-2';
    account['appearance'] = { sendWithEnter: true };
    await loadPage();

    expect(useSettingsStore.getState().shortcutBindings).toEqual({});
    expect(JSON.stringify(account['appearance'])).not.toContain('copy-last-message');
  });
});
