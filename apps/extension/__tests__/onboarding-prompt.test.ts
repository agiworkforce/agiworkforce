// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ONBOARDING_COMPLETE_KEY,
  ONBOARDING_DISCLOSURES_KEY,
  PIN_PROMPT_DISMISSED_KEY,
  SIDE_PANEL_TOUR_DONE_KEY,
  disclosureVersion,
  isOnboardingCurrent,
  markOnboardingComplete,
  boundShortcuts,
  onboardingPromptKind,
} from '../src/features/side-panel/onboarding';
import { mountOnboardingPrompt } from '../src/features/side-panel/onboardingPrompt';
import { DATA_HANDLING_DISCLOSURES } from '../src/features/privacy/dataHandling';
import { createTaskNotifier } from '../src/background/task-notifications';

function chromeWith(store: Record<string, unknown>, pinned: boolean | Error = true) {
  vi.stubGlobal('chrome', {
    i18n: { getMessage: (key: string) => key, getUILanguage: () => 'en' },
    runtime: { lastError: null },
    storage: {
      local: {
        get: (defaults: Record<string, unknown>, cb: (items: Record<string, unknown>) => void) =>
          cb(
            Object.fromEntries(
              Object.keys(defaults).map((k) => [k, k in store ? store[k] : defaults[k]]),
            ),
          ),
        set: (items: Record<string, unknown>) => {
          Object.assign(store, items);
          return Promise.resolve();
        },
      },
    },
    action: {
      getUserSettings: () =>
        pinned instanceof Error ? Promise.reject(pinned) : Promise.resolve({ isOnToolbar: pinned }),
    },
  });
}

const flush = async (): Promise<void> => {
  await new Promise((resolveTimer) => setTimeout(resolveTimer, 0));
};

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('onboarding state', () => {
  it('records the disclosure version with the completion flag', () => {
    const store: Record<string, unknown> = {};
    chromeWith(store);
    markOnboardingComplete();
    expect(store[ONBOARDING_COMPLETE_KEY]).toBe(true);
    expect(store[ONBOARDING_DISCLOSURES_KEY]).toBe(disclosureVersion());
  });

  it('changes the version when the data handling text changes', () => {
    const changed = DATA_HANDLING_DISCLOSURES.map((entry, index) =>
      index === 0 ? { ...entry, body: `${entry.body} More.` } : entry,
    );
    expect(disclosureVersion(changed)).not.toBe(disclosureVersion());
  });

  it('asks for a review again after a disclosure change, and not before', async () => {
    const store: Record<string, unknown> = {};
    chromeWith(store);
    expect(await isOnboardingCurrent()).toBe(false);
    markOnboardingComplete('old');
    expect(await isOnboardingCurrent('old')).toBe(true);
    expect(await onboardingPromptKind('new')).toBe('review');
  });

  it('prompts to pin only when reviewed, not on the toolbar and not dismissed', async () => {
    const reviewed = {
      [ONBOARDING_COMPLETE_KEY]: true,
      [ONBOARDING_DISCLOSURES_KEY]: disclosureVersion(),
      [SIDE_PANEL_TOUR_DONE_KEY]: true,
    };
    chromeWith({ ...reviewed }, false);
    expect(await onboardingPromptKind()).toBe('pin');
    chromeWith({ ...reviewed, [PIN_PROMPT_DISMISSED_KEY]: true }, false);
    expect(await onboardingPromptKind()).toBeNull();
    chromeWith({ ...reviewed }, true);
    expect(await onboardingPromptKind()).toBeNull();
    chromeWith({ ...reviewed }, new Error('unsupported'));
    expect(await onboardingPromptKind()).toBeNull();
  });
});

describe('side panel tour', () => {
  const reviewed = {
    [ONBOARDING_COMPLETE_KEY]: true,
    [ONBOARDING_DISCLOSURES_KEY]: disclosureVersion(),
  };

  it('is offered once after the review and before the pin prompt', async () => {
    const store: Record<string, unknown> = { ...reviewed };
    chromeWith(store, false);
    expect(await onboardingPromptKind()).toBe('tour');
    store[SIDE_PANEL_TOUR_DONE_KEY] = true;
    expect(await onboardingPromptKind()).toBe('pin');
  });

  it('moves from tab access to the bound shortcuts and finishes once', async () => {
    chromeWith({});
    const finishTour = vi.fn();
    const prompt = mountOnboardingPrompt(document.createElement('div'), {
      kind: async () => 'tour',
      acknowledge: vi.fn(),
      openDataHandling: vi.fn(),
      dismissPin: vi.fn(),
      finishTour,
      shortcuts: async () => ({ open: 'Command+Shift+K', capture: 'Command+Shift+Y' }),
    });
    await prompt.shown;
    const [action] = prompt.element.querySelectorAll('button');
    expect(action!.textContent).toBe('obTourNext');
    action!.click();
    await flush();
    expect(action!.textContent).toBe('obTourFinish');
    expect(prompt.element.classList.contains('visible')).toBe(true);
    expect(finishTour).not.toHaveBeenCalled();
    action!.click();
    expect(finishTour).toHaveBeenCalledOnce();
    expect(prompt.element.classList.contains('visible')).toBe(false);
  });

  it('lets users skip the optional tour with its visible control or Escape', async () => {
    for (const withEscape of [false, true]) {
      chromeWith({});
      const finishTour = vi.fn();
      const prompt = mountOnboardingPrompt(document.createElement('div'), {
        kind: async () => 'tour',
        acknowledge: vi.fn(),
        openDataHandling: vi.fn(),
        dismissPin: vi.fn(),
        finishTour,
      });
      await prompt.shown;
      const [action, skip] = [...prompt.element.querySelectorAll('button')].filter(
        (button) => !button.hidden,
      );
      expect(skip!.hidden).toBe(false);
      expect(skip!.textContent).toBe('obTourSkip');
      if (withEscape) {
        action!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      } else {
        skip!.click();
      }
      expect(finishTour).toHaveBeenCalledOnce();
      expect(prompt.element.classList.contains('visible')).toBe(false);
    }
  });

  it.each([
    [{ open: 'Alt+K', capture: '' }, 'obTourOpenShortcut'],
    [{ open: '', capture: 'Alt+Y' }, 'obTourCaptureShortcut'],
    [{ open: '', capture: '' }, 'obTourShortcutsUnset'],
  ])('accurately shows the available shortcuts %#', async (keys, expectedCopy) => {
    chromeWith({});
    const prompt = mountOnboardingPrompt(document.createElement('div'), {
      kind: async () => 'tour',
      acknowledge: vi.fn(),
      openDataHandling: vi.fn(),
      dismissPin: vi.fn(),
      shortcuts: async () => keys,
    });
    await prompt.shown;
    prompt.element.querySelector('button')!.click();
    await flush();
    expect(prompt.element.querySelector('span')!.textContent).toBe(expectedCopy);
  });

  it('keeps the next action from finishing until the keyboard instructions arrive', async () => {
    chromeWith({});
    const finishTour = vi.fn();
    let answerShortcuts!: (shortcuts: { open: string; capture: string }) => void;
    const prompt = mountOnboardingPrompt(document.createElement('div'), {
      kind: async () => 'tour',
      acknowledge: vi.fn(),
      openDataHandling: vi.fn(),
      dismissPin: vi.fn(),
      finishTour,
      shortcuts: () =>
        new Promise((resolve) => {
          answerShortcuts = resolve;
        }),
    });
    await prompt.shown;
    const action = prompt.element.querySelector('button')!;
    action.click();
    expect(action.getAttribute('aria-disabled')).toBe('true');
    action.click();
    expect(finishTour).not.toHaveBeenCalled();
    answerShortcuts({ open: 'Alt+K', capture: '' });
    await flush();
    expect(action.getAttribute('aria-disabled')).toBeNull();
    expect(action.textContent).toBe('obTourFinish');
  });

  it('reads the real shortcuts from Chrome and tolerates their absence', async () => {
    vi.stubGlobal('chrome', {
      commands: {
        getAll: async () => [
          { name: '_execute_action', shortcut: 'Alt+Shift+K' },
          { name: 'capture_page', shortcut: '' },
        ],
      },
    });
    expect(await boundShortcuts()).toEqual({ open: 'Alt+Shift+K', capture: '' });
    vi.stubGlobal('chrome', {});
    expect(await boundShortcuts()).toEqual({ open: '', capture: '' });
  });
});

describe('slim onboarding prompt', () => {
  beforeEach(() => chromeWith({}));

  it('does not show the pin hint over a chat that started before it was ready', async () => {
    const dismissPin = vi.fn();
    const prompt = mountOnboardingPrompt(document.createElement('div'), {
      kind: async () => 'pin',
      acknowledge: vi.fn(),
      openDataHandling: vi.fn(),
      dismissPin,
    });
    prompt.closePin();
    await prompt.shown;
    expect(prompt.element.classList.contains('visible')).toBe(false);
    expect(dismissPin).not.toHaveBeenCalled();
  });

  it('shows nothing when there is nothing to ask', async () => {
    const parent = document.createElement('div');
    const prompt = mountOnboardingPrompt(parent, {
      kind: async () => null,
      acknowledge: vi.fn(),
      openDataHandling: vi.fn(),
      dismissPin: vi.fn(),
    });
    await prompt.shown;
    expect(prompt.element.classList.contains('visible')).toBe(false);
  });

  it('lists the data handling notes in the panel and records Got it there', async () => {
    const parent = document.createElement('div');
    const acknowledge = vi.fn();
    const openDataHandling = vi.fn();
    const prompt = mountOnboardingPrompt(parent, {
      kind: async () => 'review',
      acknowledge,
      openDataHandling,
      dismissPin: vi.fn(),
    });
    await prompt.shown;
    expect(prompt.element.classList.contains('visible')).toBe(true);
    expect(prompt.element.getAttribute('aria-label')).toBe('obReviewLabel');
    const notes = [...prompt.element.querySelectorAll('.sp-onboarding-disclosures li')];
    expect(notes.map((note) => note.textContent)).toEqual(
      DATA_HANDLING_DISCLOSURES.map(({ label }) => label),
    );
    const visible = [...prompt.element.querySelectorAll('button')].filter((b) => !b.hidden);
    expect(visible.map((b) => b.textContent)).toEqual(['obReviewAction', 'obReviewDetails']);
    visible[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(prompt.element.classList.contains('visible')).toBe(true);
    visible[1]!.click();
    expect(openDataHandling).toHaveBeenCalledOnce();
    expect(prompt.element.classList.contains('visible')).toBe(true);
    visible[0]!.click();
    expect(acknowledge).toHaveBeenCalledOnce();
    expect(prompt.element.classList.contains('visible')).toBe(false);
  });

  it('keeps the data handling list out of the tour and pin prompts', async () => {
    const prompt = mountOnboardingPrompt(document.createElement('div'), {
      kind: async () => 'pin',
      acknowledge: vi.fn(),
      openDataHandling: vi.fn(),
      dismissPin: vi.fn(),
    });
    await prompt.shown;
    expect((prompt.element.querySelector('.sp-onboarding-disclosures') as HTMLElement).hidden).toBe(
      true,
    );
  });

  it('remembers Not now for the pin prompt and gives a visible name equal to the accessible one', async () => {
    const parent = document.createElement('div');
    const dismissPin = vi.fn();
    const prompt = mountOnboardingPrompt(parent, {
      kind: async () => 'pin',
      acknowledge: vi.fn(),
      openDataHandling: vi.fn(),
      dismissPin,
    });
    await prompt.shown;
    for (const button of prompt.element.querySelectorAll('button')) {
      expect(button.hasAttribute('aria-label')).toBe(false);
    }
    [...prompt.element.querySelectorAll('button')].filter((button) => !button.hidden)[1]!.click();
    expect(dismissPin).toHaveBeenCalledOnce();
  });

  it('is a slim notice, not a modal', async () => {
    const parent = document.createElement('div');
    const prompt = mountOnboardingPrompt(parent, {
      kind: async () => 'pin',
      acknowledge: vi.fn(),
      openDataHandling: vi.fn(),
      dismissPin: vi.fn(),
    });
    await prompt.shown;
    expect(prompt.element.getAttribute('role')).toBe('note');
    expect(prompt.element.getAttribute('aria-modal')).toBeNull();
    expect(parent.firstElementChild).toBe(prompt.element);
  });
});

describe('install lifecycle', () => {
  const extensionRoot = resolve(__dirname, '..');

  it('opens no tab on install or update', () => {
    const background = readFileSync(resolve(extensionRoot, 'src/background.ts'), 'utf8');
    const listener = background.slice(
      background.indexOf('chrome.runtime.onInstalled.addListener'),
      background.indexOf('function sendNativeMessage'),
    );
    expect(listener).not.toContain('chrome.tabs.create');
  });

  it('ships no welcome page', () => {
    const vite = readFileSync(resolve(extensionRoot, 'vite.config.ts'), 'utf8');
    expect(vite).not.toContain('welcome');
    expect(existsSync(resolve(extensionRoot, 'src/welcome.html'))).toBe(false);
  });
});

describe('task notifier', () => {
  beforeEach(() => chromeWith({}));

  function setup(over: { enabled?: boolean; looking?: boolean } = {}) {
    const show = vi.fn();
    const notify = createTaskNotifier<string>({
      isEnabled: async () => over.enabled ?? true,
      isUserLooking: async () => over.looking ?? false,
      show,
    });
    return { show, notify };
  }

  it('notifies with fixed copy and links the conversation', async () => {
    const { show, notify } = setup();
    await expect(notify('finished', { conversationId: 'c1', owner: 'o' })).resolves.toBe(true);
    expect(show).toHaveBeenCalledWith(
      'notifyTaskFinishedTitle',
      'notifyTaskFinishedBody',
      'c1',
      'o',
    );
  });

  it('uses distinct copy for failure and for waiting on approval', async () => {
    const { show, notify } = setup();
    await notify('failed');
    await notify('needs-input');
    expect(show.mock.calls.map((call) => call[0])).toEqual([
      'notifyTaskFailedTitle',
      'notifyTaskInputTitle',
    ]);
  });

  it('stays silent when the toggle is off', async () => {
    const { show, notify } = setup({ enabled: false });
    await expect(notify('finished')).resolves.toBe(false);
    expect(show).not.toHaveBeenCalled();
  });

  it('stays silent while the person is looking at the panel', async () => {
    const { show, notify } = setup({ looking: true });
    await expect(notify('needs-input')).resolves.toBe(false);
    expect(show).not.toHaveBeenCalled();
  });
});
