import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HOST_MENU_SHORTCUTS,
  NO_HOST_SHORTCUT,
  type HostBridge,
  type HostPreferencesState,
} from '@agiworkforce/local-runtime-contract';
import { CHAT_SHORTCUTS, findShortcutConflicts } from '@agiworkforce/unified-chat';
import { useHostShortcuts } from '../hooks/use-host-shortcuts';
import { CODE_AGENT_MODE_CYCLE_ROW, CODE_AGENT_MODE_CYCLE_SHORTCUT } from '../lib/code-shortcuts';

function preferences(overrides: Partial<HostPreferencesState['preferences']> = {}) {
  return {
    preferences: {
      launchAtLogin: false,
      showInMenuBar: true,
      cliPath: '',
      quickAskShortcut: 'Alt+Space',
      screenshotShortcut: 'CommandOrControl+Shift+2',
      windowShotShortcut: NO_HOST_SHORTCUT,
      voiceShortcut: NO_HOST_SHORTCUT,
      ...overrides,
    },
    shortcutStatus: {
      quickAsk: 'registered',
      screenshot: 'registered',
      windowShot: 'off',
      voice: 'off',
    },
  } as HostPreferencesState;
}

function installHost(bridge: Partial<HostBridge> | null) {
  if (bridge === null) {
    Reflect.deleteProperty(window as unknown as Record<string, unknown>, 'agiHost');
    return;
  }
  Object.defineProperty(window, 'agiHost', {
    value: {
      platform: 'electron-darwin',
      appVersion: '1.2.0',
      readPreferences: () => Promise.resolve(preferences()),
      ...bridge,
    },
    configurable: true,
    writable: true,
  });
}

function Harness() {
  const rows = useHostShortcuts();
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.id} data-testid={row.id}>
          {row.description} {row.chord}
        </li>
      ))}
    </ul>
  );
}

afterEach(() => {
  installHost(null);
  vi.restoreAllMocks();
});

describe('useHostShortcuts', () => {
  it('says nothing in a browser, so the web sheet is unchanged', () => {
    installHost(null);
    render(<Harness />);

    expect(screen.queryByTestId('host-new-chat')).toBeNull();
  });

  it('renders every chord the shell menu claims, in macOS symbols', async () => {
    installHost({});
    render(<Harness />);

    for (const shortcut of HOST_MENU_SHORTCUTS) {
      expect(await screen.findByTestId(shortcut.id)).toBeTruthy();
    }
    expect(screen.getByTestId('host-new-chat').textContent).toBe('New chat ⌘N');
    expect(screen.getByTestId('host-close-window').textContent).toBe('Close window ⌘W');
  });

  it('lists the coding-session permissions chord with the shell, where coding sessions exist', async () => {
    installHost({});
    render(<Harness />);

    expect((await screen.findByTestId(CODE_AGENT_MODE_CYCLE_ROW.id)).textContent).toBe(
      'In a coding session, switch permissions between Ask, Auto and Plan ⌘⇧M',
    );
  });

  it('keeps that chord out of a browser and clear of every chat shortcut', () => {
    installHost(null);
    render(<Harness />);

    expect(screen.queryByTestId(CODE_AGENT_MODE_CYCLE_ROW.id)).toBeNull();
    expect(CHAT_SHORTCUTS.map((shortcut) => shortcut.id)).not.toContain(
      CODE_AGENT_MODE_CYCLE_ROW.id,
    );
    expect(
      findShortcutConflicts(CHAT_SHORTCUTS, [
        { id: CODE_AGENT_MODE_CYCLE_ROW.id, ...CODE_AGENT_MODE_CYCLE_SHORTCUT },
      ]),
    ).toEqual([]);
  });

  it('adds the configurable global chords the user actually set', async () => {
    installHost({});
    render(<Harness />);

    expect((await screen.findByTestId('host-quickAsk')).textContent).toBe('Quick Ask ⌥Space');
    expect(screen.getByTestId('host-screenshot').textContent).toBe('Screenshot to chat ⌘⇧2');
  });

  it('names the key that pastes the last Quick Write text', async () => {
    const state = preferences({ pasteLastShortcut: 'Control+Command+V' });
    installHost({ readPreferences: () => Promise.resolve(state) });
    render(<Harness />);

    expect(await screen.findByTestId('host-pasteLast')).toHaveTextContent(
      /^Paste the last Quick Write text \S+$/u,
    );
  });

  // Regression: the sheet promised keys that did nothing, for it never read what the shell registered.
  it('leaves out a chord that did not register, and keeps one an older shell says nothing about', async () => {
    const state = preferences({ stopShortcut: 'CommandOrControl+Alt+.' });
    installHost({
      readPreferences: () =>
        Promise.resolve({
          ...state,
          shortcutStatus: { quickAsk: 'taken', screenshot: 'registered' },
        }),
    });
    render(<Harness />);

    expect(await screen.findByTestId('host-screenshot')).toBeTruthy();
    expect(screen.queryByTestId('host-quickAsk')).toBeNull();
    expect(screen.getByTestId('host-stop').textContent).toBe('Stop agents ⌘⌥.');
  });

  it('follows a key that changed once the window is focused again', async () => {
    let state = preferences();
    installHost({ readPreferences: () => Promise.resolve(state) });
    render(<Harness />);
    await screen.findByTestId('host-quickAsk');

    state = { ...state, shortcutStatus: { ...state.shortcutStatus, quickAsk: 'taken' } };
    window.dispatchEvent(new Event('focus'));

    await waitFor(() => expect(screen.queryByTestId('host-quickAsk')).toBeNull());
    expect(screen.getByTestId('host-screenshot')).toBeTruthy();
  });

  it('leaves out a global chord the user switched off rather than showing an empty key', async () => {
    installHost({});
    render(<Harness />);

    await screen.findByTestId('host-quickAsk');
    expect(screen.queryByTestId('host-voice')).toBeNull();
  });

  it('still lists the menu chords when the preferences read fails', async () => {
    installHost({ readPreferences: () => Promise.reject(new Error('bridge down')) });
    render(<Harness />);

    expect(await screen.findByTestId('host-settings')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('host-quickAsk')).toBeNull());
  });

  it('spells the chords for the platform the bridge reports', async () => {
    installHost({ platform: 'electron-win32' });
    render(<Harness />);

    expect((await screen.findByTestId('host-new-chat')).textContent).toBe('New chat Ctrl+N');
  });
});
