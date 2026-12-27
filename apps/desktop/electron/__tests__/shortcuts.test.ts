import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import {
  DEFAULT_SHORTCUTS,
  SHORTCUT_CHOICES,
  describeAccelerator,
  shortcutChoices,
  type GarnishShortcuts,
} from '../garnishCore';

const registered = new Map<string, () => void>();
const rejected = new Set<string>();
const notifications: { title: string; body: string }[] = [];

vi.mock('electron', () => ({
  globalShortcut: {
    register: (accelerator: string, handler: () => void) => {
      if (rejected.has(accelerator)) return false;
      if (registered.has(accelerator)) return false;
      registered.set(accelerator, handler);
      return true;
    },
    unregister: (accelerator: string) => registered.delete(accelerator),
    unregisterAll: () => registered.clear(),
  },
  Notification: Object.assign(
    function NotificationMock(this: unknown, options: { title: string; body: string }) {
      return {
        show: () => {
          notifications.push(options);
        },
      };
    },
    { isSupported: () => true },
  ),
}));

let stored: GarnishShortcuts = { ...DEFAULT_SHORTCUTS };
let diskRefusesWrites = false;
vi.mock('../settingsStore', () => ({
  getShortcuts: () => stored,
  saveSettings: (patch: Partial<GarnishShortcuts>) => {
    stored = { ...stored, ...patch };
    return stored;
  },
  saveSettingsDurably: (patch: Partial<GarnishShortcuts>) => {
    if (diskRefusesWrites) {
      throw new Error('The setting could not be saved on this computer, so it was not changed.');
    }
    stored = { ...stored, ...patch };
    return stored;
  },
}));

const {
  changeGarnishShortcuts,
  registerGarnishShortcuts,
  retryTakenShortcuts,
  shortcutRegistrations,
  shortcutsInForce,
  unregisterGarnishShortcuts,
} = await import('../shortcuts');

function handlers() {
  return {
    onQuickAsk: vi.fn(),
    onNewChat: vi.fn(),
    onScreenshot: vi.fn(),
    onWindowShot: vi.fn(),
    onVoice: vi.fn(),
    onVoiceNewChat: vi.fn(),
    onPasteLast: vi.fn(),
    onStop: vi.fn(),
  };
}

function statusOf(key: keyof GarnishShortcuts): string | undefined {
  return shortcutRegistrations().find((entry) => entry.key === key)?.status;
}

describe('global shortcut registration', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stored = { ...DEFAULT_SHORTCUTS };
    diskRefusesWrites = false;
    registered.clear();
    rejected.clear();
    notifications.length = 0;
    unregisterGarnishShortcuts();
  });

  it('claims a dictation accelerator alongside quick ask and screenshot', () => {
    const spies = handlers();
    registerGarnishShortcuts(spies);

    expect(statusOf('voiceShortcut')).toBe('registered');
    registered.get(DEFAULT_SHORTCUTS.voiceShortcut)?.();
    expect(spies.onVoice).toHaveBeenCalledTimes(1);
    expect(spies.onQuickAsk).not.toHaveBeenCalled();
  });

  it('ships defaults that collide with no sibling shortcut', () => {
    registerGarnishShortcuts(handlers());
    expect(shortcutRegistrations().map((entry) => entry.status)).toEqual([
      'registered',
      'registered',
      'registered',
      'registered',
      'registered',
      'off',
      'off',
      'registered',
    ]);
  });

  it('pastes the last text on its own chord once one is chosen', () => {
    const spies = handlers();
    const chord = SHORTCUT_CHOICES.pasteLastShortcut[0] as string;
    registerGarnishShortcuts(spies);
    expect(registered.has(chord)).toBe(false);

    unregisterGarnishShortcuts();
    stored = { ...DEFAULT_SHORTCUTS, pasteLastShortcut: chord };
    registerGarnishShortcuts(spies);
    registered.get(chord)?.();
    expect(spies.onPasteLast).toHaveBeenCalledTimes(1);
    expect(spies.onVoice).not.toHaveBeenCalled();
  });

  it('dictates a new chat on its own chord once one is chosen', () => {
    const spies = handlers();
    const chord = SHORTCUT_CHOICES.voiceNewChatShortcut[0] as string;
    stored = { ...DEFAULT_SHORTCUTS, voiceNewChatShortcut: chord };
    registerGarnishShortcuts(spies);

    registered.get(chord)?.();
    expect(spies.onVoiceNewChat).toHaveBeenCalledTimes(1);
    expect(spies.onVoice).not.toHaveBeenCalled();
  });

  it('opens a new chat window on its own chord, not Quick Ask', () => {
    const spies = handlers();
    registerGarnishShortcuts(spies);

    expect(statusOf('newChatShortcut')).toBe('registered');
    registered.get(DEFAULT_SHORTCUTS.newChatShortcut)?.();
    expect(spies.onNewChat).toHaveBeenCalledTimes(1);
    expect(spies.onQuickAsk).not.toHaveBeenCalled();
  });

  it('claims the stop chord and runs the stop handler on it', () => {
    const spies = handlers();
    registerGarnishShortcuts(spies);

    expect(statusOf('stopShortcut')).toBe('registered');
    registered.get(DEFAULT_SHORTCUTS.stopShortcut)?.();
    expect(spies.onStop).toHaveBeenCalledTimes(1);
    expect(spies.onVoice).not.toHaveBeenCalled();
  });

  it('reports a chord another app already holds without dropping the others', () => {
    rejected.add(DEFAULT_SHORTCUTS.voiceShortcut);
    registerGarnishShortcuts(handlers());

    expect(statusOf('voiceShortcut')).toBe('taken');
    expect(statusOf('quickAskShortcut')).toBe('registered');
    expect(notifications).toHaveLength(1);
    expect(notifications[0]?.body).toContain(DEFAULT_SHORTCUTS.voiceShortcut);
  });

  it.each([
    ['darwin', 'menu bar'],
    ['win32', 'tray menu'],
    ['linux', 'tray menu'],
  ] as const)('points a %s user at the %s', (platform, place) => {
    const original = process.platform;
    Object.defineProperty(process, 'platform', { value: platform });
    try {
      rejected.add(DEFAULT_SHORTCUTS.voiceShortcut);
      registerGarnishShortcuts(handlers());
    } finally {
      Object.defineProperty(process, 'platform', { value: original });
    }

    expect(notifications[0]?.body).toContain(`${PRODUCT_NAMES.desktop} ${place} instead`);
  });

  it('announces a conflict again after shortcuts are reconfigured', () => {
    rejected.add(DEFAULT_SHORTCUTS.voiceShortcut);
    registerGarnishShortcuts(handlers());
    expect(notifications).toHaveLength(1);

    unregisterGarnishShortcuts();
    registerGarnishShortcuts(handlers());

    expect(notifications).toHaveLength(2);
  });

  it('reports a chord already assigned to another AGI shortcut as a duplicate', () => {
    stored = { ...DEFAULT_SHORTCUTS, voiceShortcut: DEFAULT_SHORTCUTS.quickAskShortcut };
    registerGarnishShortcuts(handlers());

    expect(statusOf('quickAskShortcut')).toBe('registered');
    expect(statusOf('voiceShortcut')).toBe('duplicate');
  });

  it('sees through modifier spelling and order when detecting a duplicate', () => {
    stored = {
      ...DEFAULT_SHORTCUTS,
      quickAskShortcut: 'CommandOrControl+Alt+V',
      voiceShortcut: 'Alt+CmdOrCtrl+v',
    };
    registerGarnishShortcuts(handlers());

    expect(statusOf('voiceShortcut')).toBe('duplicate');
  });

  it('reports a malformed accelerator instead of asking the OS for it', () => {
    stored = { ...DEFAULT_SHORTCUTS, voiceShortcut: 'Alt Shift V' };
    registerGarnishShortcuts(handlers());

    expect(statusOf('voiceShortcut')).toBe('malformed');
    expect(registered.has('Alt Shift V')).toBe(false);
  });

  describe('when another app holds a key', () => {
    const [chosen, second, third] = SHORTCUT_CHOICES.stopShortcut as [string, string, string];
    const shown = (chord: string) => describeAccelerator(chord, process.platform);

    it('puts Stop Agents on its next free chord at launch, and says which', () => {
      const spies = handlers();
      rejected.add(chosen);
      registerGarnishShortcuts(spies);

      expect(statusOf('stopShortcut')).toBe('registered');
      registered.get(second)?.();
      expect(spies.onStop).toHaveBeenCalledTimes(1);
      expect(shortcutsInForce().stopShortcut).toBe(second);
      expect(stored.stopShortcut).toBe(chosen);
      expect(notifications).toHaveLength(1);
      expect(notifications[0]?.title).toContain('Stop Agents');
      expect(notifications[0]?.body).toContain(shown(chosen));
      expect(notifications[0]?.body).toContain(shown(second));
    });

    it('names Stop Agents when none of its chords is free, whatever was announced before it', () => {
      rejected.add(DEFAULT_SHORTCUTS.quickAskShortcut);
      for (const chord of [chosen, second, third]) rejected.add(chord);
      registerGarnishShortcuts(handlers());

      expect(statusOf('stopShortcut')).toBe('taken');
      expect(notifications.map((entry) => entry.title)).toContain('Stop Agents has no shortcut');
    });

    it('does not take a chord another shortcut of this app is set to', () => {
      stored = { ...DEFAULT_SHORTCUTS, quickAskShortcut: second };
      rejected.add(chosen);
      registerGarnishShortcuts(handlers());

      expect(statusOf('quickAskShortcut')).toBe('registered');
      expect(shortcutsInForce().stopShortcut).toBe(third);
    });

    it('takes a key back once the other app lets go of it, and stays quiet until then', () => {
      const spies = handlers();
      rejected.add(DEFAULT_SHORTCUTS.voiceShortcut);
      registerGarnishShortcuts(spies);
      expect(notifications).toHaveLength(1);

      expect(retryTakenShortcuts()).toBe(false);
      expect(notifications).toHaveLength(1);

      rejected.clear();
      expect(retryTakenShortcuts()).toBe(true);
      expect(statusOf('voiceShortcut')).toBe('registered');
      registered.get(DEFAULT_SHORTCUTS.voiceShortcut)?.();
      expect(spies.onVoice).toHaveBeenCalledTimes(1);
      expect(retryTakenShortcuts()).toBe(false);
    });

    it('moves Stop Agents back to the chosen chord, frees the other one and says so', () => {
      rejected.add(chosen);
      registerGarnishShortcuts(handlers());
      rejected.clear();

      expect(retryTakenShortcuts()).toBe(true);

      expect(shortcutsInForce().stopShortcut).toBe(chosen);
      expect(registered.has(chosen)).toBe(true);
      expect(registered.has(second)).toBe(false);
      expect(notifications).toHaveLength(2);
      expect(notifications[1]?.body).toContain(shown(chosen));
    });

    it('announces the chord Stop Agents finds later when it had none at launch', () => {
      for (const chord of [chosen, second, third]) rejected.add(chord);
      registerGarnishShortcuts(handlers());
      rejected.delete(third);

      expect(retryTakenShortcuts()).toBe(true);

      expect(shortcutsInForce().stopShortcut).toBe(third);
      expect(notifications.at(-1)?.body).toContain(shown(third));
    });

    it('still changes another shortcut while Stop Agents has no chord at all', () => {
      const spies = handlers();
      for (const chord of [chosen, second, third]) rejected.add(chord);
      registerGarnishShortcuts(spies);
      const voice = SHORTCUT_CHOICES.voiceShortcut[1] as string;

      expect(changeGarnishShortcuts({ voiceShortcut: voice }, spies)).toBeNull();

      expect(stored.voiceShortcut).toBe(voice);
      expect(notifications).toHaveLength(1);
    });

    it('does not retry after the shortcuts were let go', () => {
      rejected.add(chosen);
      registerGarnishShortcuts(handlers());
      unregisterGarnishShortcuts();
      rejected.clear();

      expect(retryTakenShortcuts()).toBe(false);
      expect(registered.size).toBe(0);
    });
  });

  describe('changing shortcuts', () => {
    const stopChoices = shortcutChoices('stopShortcut', DEFAULT_SHORTCUTS.stopShortcut);
    const replacement = stopChoices.find((value) => value !== DEFAULT_SHORTCUTS.stopShortcut) ?? '';

    it('keeps the working Stop Agents chord registered when the new one is refused', () => {
      const spies = handlers();
      registerGarnishShortcuts(spies);
      rejected.add(replacement);

      const refusal = changeGarnishShortcuts({ stopShortcut: replacement }, spies);

      expect(refusal).toMatch(
        /Stop Agents could not take that shortcut: it is already in use by another app\. The shortcut it had is kept/u,
      );
      expect(stored.stopShortcut).toBe(DEFAULT_SHORTCUTS.stopShortcut);
      expect(statusOf('stopShortcut')).toBe('registered');
      registered.get(DEFAULT_SHORTCUTS.stopShortcut)?.();
      expect(spies.onStop).toHaveBeenCalledTimes(1);
    });

    it('does not claim the old chord is kept when it cannot be taken back either', () => {
      const spies = handlers();
      registerGarnishShortcuts(spies);
      rejected.add(replacement);
      rejected.add(DEFAULT_SHORTCUTS.stopShortcut);

      const refusal = changeGarnishShortcuts({ stopShortcut: replacement }, spies);

      expect(refusal).toContain('could not be restored either');
      expect(refusal).not.toContain('is kept');
    });

    it('applies a change to a shortcut that may be off even when another app holds it', () => {
      const spies = handlers();
      registerGarnishShortcuts(spies);
      const held = shortcutChoices('voiceShortcut', DEFAULT_SHORTCUTS.voiceShortcut).find(
        (value) => value !== DEFAULT_SHORTCUTS.voiceShortcut,
      ) as string;
      rejected.add(held);

      const refusal = changeGarnishShortcuts({ voiceShortcut: held }, spies);

      expect(refusal).toBeNull();
      expect(stored.voiceShortcut).toBe(held);
      expect(statusOf('voiceShortcut')).toBe('taken');
      expect(statusOf('stopShortcut')).toBe('registered');
    });

    it('refuses a change the settings file could not keep and leaves every chord as registered', () => {
      const spies = handlers();
      registerGarnishShortcuts(spies);
      diskRefusesWrites = true;

      const refusal = changeGarnishShortcuts({ stopShortcut: replacement }, spies);

      expect(refusal).toMatch(/could not be saved/u);
      expect(stored.stopShortcut).toBe(DEFAULT_SHORTCUTS.stopShortcut);
      expect(registered.has(DEFAULT_SHORTCUTS.stopShortcut)).toBe(true);
      expect(registered.has(replacement)).toBe(false);
    });

    it('returns null and registers the new chord when it is free', () => {
      const spies = handlers();
      registerGarnishShortcuts(spies);

      const refusal = changeGarnishShortcuts({ stopShortcut: replacement }, spies);

      expect(refusal).toBeNull();
      expect(stored.stopShortcut).toBe(replacement);
      expect(registered.has(DEFAULT_SHORTCUTS.stopShortcut)).toBe(false);
      expect(registered.has(replacement)).toBe(true);
    });
  });
});
