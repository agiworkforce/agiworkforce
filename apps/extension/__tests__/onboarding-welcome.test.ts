// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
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
import {
  buildWelcomePage,
  shortcutKeys,
  type WelcomeDependencies,
} from '../src/features/onboarding/welcome-page';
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
      openWelcome: vi.fn(),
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
        openWelcome: vi.fn(),
        dismissPin: vi.fn(),
        finishTour,
      });
      await prompt.shown;
      const [action, skip] = prompt.element.querySelectorAll('button');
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
      openWelcome: vi.fn(),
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
      openWelcome: vi.fn(),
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

  it('shows nothing when there is nothing to ask', async () => {
    const parent = document.createElement('div');
    const prompt = mountOnboardingPrompt(parent, {
      kind: async () => null,
      openWelcome: vi.fn(),
      dismissPin: vi.fn(),
    });
    await prompt.shown;
    expect(prompt.element.classList.contains('visible')).toBe(false);
  });

  it('sends a first-run or changed-disclosure user to the welcome page', async () => {
    const parent = document.createElement('div');
    const openWelcome = vi.fn();
    const prompt = mountOnboardingPrompt(parent, {
      kind: async () => 'review',
      openWelcome,
      dismissPin: vi.fn(),
    });
    await prompt.shown;
    expect(prompt.element.classList.contains('visible')).toBe(true);
    const [action, dismiss] = prompt.element.querySelectorAll('button');
    expect(dismiss!.hidden).toBe(true);
    action!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(prompt.element.classList.contains('visible')).toBe(true);
    action!.click();
    expect(openWelcome).toHaveBeenCalledOnce();
    expect(prompt.element.classList.contains('visible')).toBe(false);
  });

  it('remembers Not now for the pin prompt and gives a visible name equal to the accessible one', async () => {
    const parent = document.createElement('div');
    const dismissPin = vi.fn();
    const prompt = mountOnboardingPrompt(parent, {
      kind: async () => 'pin',
      openWelcome: vi.fn(),
      dismissPin,
    });
    await prompt.shown;
    for (const button of prompt.element.querySelectorAll('button')) {
      expect(button.hasAttribute('aria-label')).toBe(false);
    }
    prompt.element.querySelectorAll('button')[1]!.click();
    expect(dismissPin).toHaveBeenCalledOnce();
  });

  it('is a slim notice, not a modal', async () => {
    const parent = document.createElement('div');
    const prompt = mountOnboardingPrompt(parent, {
      kind: async () => 'pin',
      openWelcome: vi.fn(),
      dismissPin: vi.fn(),
    });
    await prompt.shown;
    expect(prompt.element.getAttribute('role')).toBe('note');
    expect(prompt.element.getAttribute('aria-modal')).toBeNull();
    expect(parent.firstElementChild).toBe(prompt.element);
  });
});

describe('welcome page', () => {
  const TAB = { id: 9, windowId: 1, title: 'The dialog element', host: 'developer.mozilla.org' };

  function deps(overrides: Partial<WelcomeDependencies> = {}): WelcomeDependencies {
    return {
      isSignedIn: async () => false,
      accountEmail: async () => null,
      signIn: vi.fn(async () => undefined),
      isPinned: async () => false,
      isSidePanelOpen: async () => false,
      isAcknowledged: async () => false,
      hasTried: async () => false,
      recentWebTab: async () => TAB,
      summarizeTab: vi.fn(async () => undefined),
      openSidePanel: vi.fn(async () => undefined),
      openShortcut: async () => '',
      copyText: vi.fn(async () => undefined),
      acknowledge: vi.fn(),
      markTried: vi.fn(),
      watch: vi.fn(),
      ...overrides,
    };
  }

  const step = (page: { element: HTMLElement }, id: string) =>
    page.element.querySelector<HTMLElement>(`#wl-step-${id}`)!;
  const head = (page: { element: HTMLElement }, id: string) =>
    page.element.querySelector<HTMLButtonElement>(`#wl-step-${id}-head`)!;
  const body = (page: { element: HTMLElement }, id: string) =>
    page.element.querySelector<HTMLElement>(`#wl-step-${id}-body`)!;

  beforeEach(() => chromeWith({}));

  it('lists every data handling disclosure the panel used to show', async () => {
    const page = buildWelcomePage(deps());
    await page.loaded;
    const labels = [...page.element.querySelectorAll('.wl-details summary')].map(
      (n) => n.textContent,
    );
    expect(labels).toEqual(DATA_HANDLING_DISCLOSURES.map((entry) => entry.label));
  });

  it('lists the steps sign in, pin, then try, each a heading button that opens its own region', async () => {
    const page = buildWelcomePage(deps());
    await page.loaded;
    const items = [...page.element.querySelectorAll('ol.wl-steps > li')];
    expect(items.map((item) => item.id)).toEqual(['wl-step-sign-in', 'wl-step-pin', 'wl-step-try']);
    for (const id of ['sign-in', 'pin', 'try']) {
      expect(head(page, id).closest('h3')).not.toBeNull();
      expect(head(page, id).getAttribute('aria-controls')).toBe(body(page, id).id);
      expect(body(page, id).getAttribute('role')).toBe('region');
    }
  });

  it('opens on sign-in while signed out, with what an account brings and one primary action', async () => {
    const page = buildWelcomePage(deps());
    await page.loaded;
    expect(step(page, 'sign-in').dataset['state']).toBe('current');
    expect(step(page, 'sign-in').getAttribute('aria-current')).toBe('step');
    expect(head(page, 'sign-in').getAttribute('aria-expanded')).toBe('true');
    expect(body(page, 'pin').hidden).toBe(true);
    expect(body(page, 'sign-in').querySelectorAll('.wl-benefits li')).toHaveLength(3);
    expect(
      [
        ...page.element.querySelectorAll(
          '.wl-step-body:not([hidden]) .wl-action-primary:not([hidden])',
        ),
      ].map((node) => node.id),
    ).toEqual(['wl-login']);
  });

  it('marks sign-in done with the account and opens the pin step', async () => {
    const page = buildWelcomePage(
      deps({ isSignedIn: async () => true, accountEmail: async () => 'you@example.com' }),
    );
    await page.loaded;
    await flush();
    expect(step(page, 'sign-in').dataset['state']).toBe('done');
    expect(head(page, 'sign-in').textContent).toContain('welcomeSignedInAs');
    expect(head(page, 'pin').getAttribute('aria-expanded')).toBe('true');
    expect(body(page, 'pin').querySelector('.wl-toolbar')).not.toBeNull();
    expect(page.element.querySelector('#wl-open')!.classList.contains('wl-action-primary')).toBe(
      true,
    );
  });

  it('counts the pin step done when the icon is pinned or the panel is already open', async () => {
    const pinned = buildWelcomePage(
      deps({ isSignedIn: async () => true, isPinned: async () => true }),
    );
    await pinned.loaded;
    expect(step(pinned, 'pin').dataset['state']).toBe('done');
    expect(head(pinned, 'try').getAttribute('aria-expanded')).toBe('true');
    const open = buildWelcomePage(
      deps({ isSignedIn: async () => true, isSidePanelOpen: async () => true }),
    );
    await open.loaded;
    expect(step(open, 'pin').dataset['state']).toBe('done');
  });

  it('opens one step at a time, and a person can reopen a finished one', async () => {
    const page = buildWelcomePage(
      deps({ isSignedIn: async () => true, isPinned: async () => true }),
    );
    await page.loaded;
    head(page, 'sign-in').click();
    expect(head(page, 'sign-in').getAttribute('aria-expanded')).toBe('true');
    expect(body(page, 'try').hidden).toBe(true);
    head(page, 'sign-in').click();
    expect(body(page, 'sign-in').hidden).toBe(true);
  });

  it('sets the real open tab beside the panel, and summarizes it in one click', async () => {
    const summarizeTab = vi.fn(async () => undefined);
    const acknowledge = vi.fn();
    const markTried = vi.fn();
    const page = buildWelcomePage(
      deps({
        isSignedIn: async () => true,
        isPinned: async () => true,
        summarizeTab,
        acknowledge,
        markTried,
      }),
    );
    await page.loaded;
    const moment = page.element.querySelector<HTMLElement>('.wl-moment')!;
    expect(moment.querySelector('.wl-page-title')?.textContent).toBe(TAB.title);
    expect(moment.querySelector('.wl-page-host')?.textContent).toBe(TAB.host);
    expect(moment.querySelector('.wl-chip-title')?.textContent).toBe(TAB.title);
    expect(moment.querySelector('figcaption')?.textContent).toBe('welcomeMomentCaption');
    page.element.querySelector<HTMLButtonElement>('#wl-summarize')!.click();
    await flush();
    expect(acknowledge).toHaveBeenCalled();
    expect(summarizeTab).toHaveBeenCalledWith(TAB);
    expect(markTried).toHaveBeenCalled();
    expect(step(page, 'try').dataset['state']).toBe('done');
    expect(body(page, 'try').querySelector('[role="status"]')?.textContent).toBe(
      'welcomeSummarizeStarted',
    );
  });

  it('says what went wrong when the summary cannot start, and keeps the step open', async () => {
    const page = buildWelcomePage(
      deps({
        isSignedIn: async () => true,
        isPinned: async () => true,
        summarizeTab: vi.fn(async () => {
          throw new Error('refused');
        }),
      }),
    );
    await page.loaded;
    page.element.querySelector<HTMLButtonElement>('#wl-summarize')!.click();
    await flush();
    expect(body(page, 'try').querySelector('[role="status"]')?.textContent).toBe(
      'welcomeSummarizeFailed',
    );
    expect(step(page, 'try').dataset['state']).not.toBe('done');
  });

  it('asks for a website when no ordinary tab is open, and needs sign-in before summarizing', async () => {
    const empty = buildWelcomePage(deps({ recentWebTab: async () => null }));
    await empty.loaded;
    expect(body(empty, 'try').querySelector<HTMLElement>('.wl-no-tab')!.hidden).toBe(false);
    expect(empty.element.querySelector<HTMLButtonElement>('#wl-summarize')!.hidden).toBe(true);
    expect(empty.element.querySelector('.wl-page-title')?.textContent).toBe(
      'welcomeMomentAnyTitle',
    );
    const signedOut = buildWelcomePage(deps());
    await signedOut.loaded;
    expect(signedOut.element.querySelector<HTMLButtonElement>('#wl-summarize')!.disabled).toBe(
      true,
    );
  });

  it('copies each "More to try" prompt and says whether it worked', async () => {
    const copyText = vi.fn(async () => undefined);
    const page = buildWelcomePage(deps({ copyText }));
    await page.loaded;
    const rows = body(page, 'try').querySelectorAll('.wl-more-row');
    expect(rows).toHaveLength(4);
    rows[1]!.querySelector<HTMLButtonElement>('.wl-copy')!.click();
    await flush();
    expect(copyText).toHaveBeenCalledWith('welcomeMore2');
    const statuses = [...body(page, 'try').querySelectorAll('[role="status"]')];
    expect(statuses.at(-1)?.textContent).toBe('welcomePromptCopied');
    copyText.mockRejectedValueOnce(new Error('denied'));
    rows[0]!.querySelector<HTMLButtonElement>('.wl-copy')!.click();
    await flush();
    expect(statuses.at(-1)?.textContent).toBe('welcomeCopyFailed');
  });

  it('shows every step done for a returning person who already tried AGI', async () => {
    const page = buildWelcomePage(
      deps({
        isSignedIn: async () => true,
        isPinned: async () => true,
        hasTried: async () => true,
      }),
    );
    await page.loaded;
    for (const id of ['sign-in', 'pin', 'try'])
      expect(step(page, id).dataset['state']).toBe('done');
    expect(page.element.querySelector('.wl-progress')!.textContent).toBe('welcomeAllDone');
  });

  it('keeps the injection warning with a link to the security page', async () => {
    const page = buildWelcomePage(deps());
    await page.loaded;
    expect(page.element.querySelector<HTMLAnchorElement>('.wl-warning a')!.href).toMatch(
      /\/security$/,
    );
  });

  it('shows the bound side panel shortcut as keycaps, and nothing when none is bound', async () => {
    const bound = buildWelcomePage(deps({ openShortcut: async () => 'Alt+Shift+K' }));
    await bound.loaded;
    await flush();
    const shortcut = bound.element.querySelector<HTMLElement>('.wl-shortcut')!;
    expect(shortcut.hidden).toBe(false);
    expect([...shortcut.querySelectorAll('kbd')].map((key) => key.textContent)).toEqual([
      'Alt',
      'Shift',
      'K',
    ]);
    expect(
      [...bound.element.querySelectorAll('.wl-open-with kbd')].map((key) => key.textContent),
    ).toEqual(['Alt', 'Shift', 'K']);
    const unbound = buildWelcomePage(deps());
    await unbound.loaded;
    await flush();
    expect(unbound.element.querySelector<HTMLElement>('.wl-shortcut')!.hidden).toBe(true);
    expect(unbound.element.querySelector<HTMLElement>('.wl-open-with')!.hidden).toBe(true);
  });

  it('splits Chrome shortcut strings on every platform', () => {
    expect(shortcutKeys('Command+Shift+K')).toEqual(['Command', 'Shift', 'K']);
    expect(shortcutKeys('⇧⌘K')).toEqual(['⇧', '⌘', 'K']);
    expect(shortcutKeys('⌥F5')).toEqual(['⌥', 'F5']);
    expect(shortcutKeys('')).toEqual([]);
  });

  it('has no settings link, a decorative mark beside the wordmark and no fake browser chrome', async () => {
    const page = buildWelcomePage(deps());
    await page.loaded;
    expect(page.element.querySelector('.wl-settings')).toBeNull();
    expect(page.element.querySelector('.wl-wordmark')?.textContent).toBe('AGI Extension');
    for (const image of page.element.querySelectorAll('img')) expect(image.alt).toBe('');
    expect(page.element.textContent).not.toMatch(/\d{1,2}:\d{2}\s?(AM|PM)/);
  });
});

describe('install lifecycle', () => {
  const background = readFileSync(resolve(__dirname, '../src/background.ts'), 'utf8');

  it('opens the welcome page on install and not on update', () => {
    const listener = background.slice(background.indexOf('chrome.runtime.onInstalled.addListener'));
    expect(listener).toMatch(/details\.reason === 'install'[\s\S]{0,200}WELCOME_PAGE_PATH/);
  });

  it('builds the welcome page as a bundle input and copies its html', () => {
    const vite = readFileSync(resolve(__dirname, '../vite.config.ts'), 'utf8');
    expect(vite).toContain("welcome: resolve(__dirname, 'src/welcome.ts')");
    expect(vite).toContain("{ src: 'src/welcome.html', dest: 'src' }");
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
