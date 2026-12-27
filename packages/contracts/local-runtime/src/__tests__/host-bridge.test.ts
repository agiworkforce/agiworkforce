import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOST_ZOOM_FACTOR,
  HOST_ZOOM_CHANNELS,
  isHostZoomFactor,
  DEFAULT_TERMINAL_PREFERENCES,
  TERMINAL_SCROLLBACK_LINES,
  normalizeTerminalPreferences,
  HOST_IN_WINDOW_SIGN_IN_HOSTS,
  HOST_SHORTCUT_CHOICES,
  HOST_SHORTCUT_KEYS,
  HOST_SHORTCUT_PREFERENCE_KEYS,
  NO_HOST_SHORTCUT,
  OFF_BY_DEFAULT_HOST_SHORTCUTS,
  hostShortcutMayBeOff,
  defaultHostShortcut,
  describeAccelerator,
  describeHostPlatform,
  desktopDeepLink,
  hostKeepsSignInInWindow,
  isAutoArchiveIdleDays,
  isWorktreeBranchPrefix,
  parseDesktopDeepLink,
  readHostRunningTurns,
} from '../host-bridge';

describe('host shortcuts', () => {
  it('offers a default and alternatives for every shortcut it names', () => {
    for (const key of HOST_SHORTCUT_KEYS) {
      expect(HOST_SHORTCUT_CHOICES[key].length, key).toBeGreaterThan(1);
      if (OFF_BY_DEFAULT_HOST_SHORTCUTS.includes(key)) continue;
      expect(defaultHostShortcut(key)).toBe(HOST_SHORTCUT_CHOICES[key][0]);
      expect(defaultHostShortcut(key)).not.toBe(NO_HOST_SHORTCUT);
    }
  });

  it('leaves only shortcuts that may be off without a key until the person chooses one', () => {
    expect(OFF_BY_DEFAULT_HOST_SHORTCUTS).toEqual(['voiceNewChat', 'pasteLast']);
    for (const key of OFF_BY_DEFAULT_HOST_SHORTCUTS) {
      expect(defaultHostShortcut(key)).toBe(NO_HOST_SHORTCUT);
      expect(hostShortcutMayBeOff(key)).toBe(true);
    }
  });

  it('names one preference field per shortcut, and no field twice', () => {
    const fields = HOST_SHORTCUT_KEYS.map((key) => HOST_SHORTCUT_PREFERENCE_KEYS[key]);

    expect(new Set(fields).size).toBe(fields.length);
    expect(fields).toEqual([
      'quickAskShortcut',
      'newChatShortcut',
      'screenshotShortcut',
      'windowShotShortcut',
      'voiceShortcut',
      'voiceNewChatShortcut',
      'pasteLastShortcut',
      'stopShortcut',
    ]);
  });

  it('never offers the same chord for two shortcuts', () => {
    const every = HOST_SHORTCUT_KEYS.flatMap((key) => [...HOST_SHORTCUT_CHOICES[key]]);

    expect(new Set(every).size).toBe(every.length);
  });
});

describe('describeAccelerator', () => {
  it('writes a chord the way macOS does, with symbols and no separator', () => {
    expect(describeAccelerator('CommandOrControl+Shift+2', 'electron-darwin')).toBe('⌘⇧2');
    expect(describeAccelerator('Alt+Shift+Space', 'darwin')).toBe('⌥⇧Space');
    expect(describeAccelerator('CommandOrControl+Plus', 'electron-darwin')).toBe('⌘+');
    expect(describeAccelerator('CommandOrControl+-', 'electron-darwin')).toBe('⌘-');
  });

  it('spells the portable modifier as the key the platform actually presses', () => {
    expect(describeAccelerator('CommandOrControl+Shift+2', 'electron-win32')).toBe('Ctrl+Shift+2');
    expect(describeAccelerator('Alt+Shift+V', 'electron-linux')).toBe('Alt+Shift+V');
  });

  it('leaves a switched-off shortcut empty for the caller to label', () => {
    expect(describeAccelerator(NO_HOST_SHORTCUT, 'electron-darwin')).toBe(NO_HOST_SHORTCUT);
  });
});

describe('describeHostPlatform', () => {
  it('answers the name a person would say', () => {
    expect(describeHostPlatform('electron-darwin')).toBe('macOS');
    expect(describeHostPlatform('electron-win32')).toBe('Windows');
    expect(describeHostPlatform('electron-linux')).toBe('Linux');
  });

  // A surface that printed the raw id would be showing the thing the bridge
  // uses to branch, which is not language.
  it('answers null for a platform it does not know, rather than the id', () => {
    expect(describeHostPlatform('electron-freebsd')).toBeNull();
    expect(describeHostPlatform('')).toBeNull();
    expect(describeHostPlatform('tauri')).toBeNull();
  });
});

describe('what a page says it has working', () => {
  it('keeps the ids it can use, once each, and only running ones as on this computer', () => {
    expect(
      readHostRunningTurns({
        running: ['a', 'a', 'b', '', 7, 'x'.repeat(201)],
        onThisComputer: ['b', 'never-reported'],
      }),
    ).toEqual({ running: ['a', 'b'], onThisComputer: ['b'] });
    expect(
      readHostRunningTurns({
        running: Array.from({ length: 500 }, (_, index) => `chat-${index}`),
        onThisComputer: [],
      })?.running,
    ).toHaveLength(200);
  });

  it('reads nothing working as a report, and anything else as none', () => {
    const idle = { running: [], onThisComputer: [] };
    expect(readHostRunningTurns(idle)).toEqual(idle);
    for (const value of [null, 'a', [], { running: ['a'] }, { running: 'a', onThisComputer: [] }])
      expect(readHostRunningTurns(value)).toBeNull();
  });
});

describe('parseDesktopDeepLink', () => {
  it('reads back the target and id a link was built from', () => {
    expect(parseDesktopDeepLink(desktopDeepLink('chat', 'a b/c'))).toEqual({
      target: 'chat',
      id: 'a b/c',
    });
  });

  it('answers null for an id that is not valid percent-encoding instead of throwing', () => {
    expect(parseDesktopDeepLink('agiworkforce-cloud://chat/%')).toBeNull();
    expect(parseDesktopDeepLink('agiworkforce-cloud://chat/%E0%A4%A')).toBeNull();
  });

  it('answers null for another scheme, an unknown target and an empty id', () => {
    expect(parseDesktopDeepLink('https://chat/abc')).toBeNull();
    expect(parseDesktopDeepLink('agiworkforce-cloud://sso-callback/abc')).toBeNull();
    expect(parseDesktopDeepLink('agiworkforce-cloud://chat/')).toBeNull();
    expect(parseDesktopDeepLink('not a url')).toBeNull();
  });
});

describe('hostKeepsSignInInWindow', () => {
  it('holds each listed provider over https', () => {
    expect(HOST_IN_WINDOW_SIGN_IN_HOSTS.length).toBeGreaterThan(0);
    for (const host of HOST_IN_WINDOW_SIGN_IN_HOSTS) {
      expect(
        hostKeepsSignInInWindow(new URL(`https://${host}/o/oauth2/v2/auth?state=abc`)),
        host,
      ).toBe(true);
    }
  });

  it('sends every other provider, a lookalike host and plain http to the browser', () => {
    for (const url of [
      'https://slack.com/oauth/v2/authorize?state=abc',
      'https://github.com/login/oauth/authorize?state=abc',
      'https://accounts.google.com.evil.example/o/oauth2/v2/auth',
      'https://evil-accounts.google.com/o/oauth2/v2/auth',
      'http://accounts.google.com/o/oauth2/v2/auth',
    ]) {
      expect(hostKeepsSignInInWindow(new URL(url)), url).toBe(false);
    }
  });
});

describe('worktree branch prefixes', () => {
  it('accepts an empty prefix and the usual shapes', () => {
    for (const prefix of ['', 'agi/', 'team/feature-', 'me.work/', 'a']) {
      expect(isWorktreeBranchPrefix(prefix)).toBe(true);
    }
  });

  it('refuses what git or a path would misread', () => {
    for (const prefix of [
      '/agi',
      '-x',
      'a..b',
      'a//b',
      'a/.hidden',
      'ends.',
      'has space',
      'x'.repeat(41),
    ]) {
      expect(isWorktreeBranchPrefix(prefix)).toBe(false);
    }
  });
});

describe('auto-archive day counts', () => {
  it('accepts only the listed counts', () => {
    expect([0, 7, 14, 30].every(isAutoArchiveIdleDays)).toBe(true);
    expect(isAutoArchiveIdleDays(5)).toBe(false);
    expect(isAutoArchiveIdleDays('7')).toBe(false);
  });
});

describe('terminal preferences', () => {
  it('merges a partial change onto what was saved, dropping anything unlisted', () => {
    const saved = { ...DEFAULT_TERMINAL_PREFERENCES, cursorStyle: 'underline' as const };
    expect(normalizeTerminalPreferences({ copyOnSelect: true, scrollback: 7 }, saved)).toEqual({
      ...saved,
      copyOnSelect: true,
    });
    expect(normalizeTerminalPreferences(null)).toEqual(DEFAULT_TERMINAL_PREFERENCES);
  });

  it('offers only scrollback sizes a shell can hold', () => {
    expect(TERMINAL_SCROLLBACK_LINES).toContain(DEFAULT_TERMINAL_PREFERENCES.scrollback);
    expect(Math.max(...TERMINAL_SCROLLBACK_LINES)).toBeLessThanOrEqual(50_000);
  });
});

describe('the window zoom factor', () => {
  it('accepts only a positive finite number a layout can divide by', () => {
    expect(isHostZoomFactor(1)).toBe(true);
    expect(isHostZoomFactor(1.44)).toBe(true);
    expect(isHostZoomFactor(0.5787)).toBe(true);
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, '1', null, undefined]) {
      expect(isHostZoomFactor(bad), String(bad)).toBe(false);
    }
    expect(isHostZoomFactor(DEFAULT_HOST_ZOOM_FACTOR)).toBe(true);
  });

  it('names a read channel and a changed channel that differ', () => {
    expect(HOST_ZOOM_CHANNELS.read).not.toBe(HOST_ZOOM_CHANNELS.changed);
  });
});
