// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildFirstRunPopup } from '../src/features/onboarding/firstRunPopup';
import {
  FIRST_RUN_OFFER_SHOWN_KEY,
  FIRST_RUN_POPUP_PATH,
  offerSidePanelOnInstall,
} from '../src/features/onboarding/installOffer';

const flush = async (): Promise<void> => {
  await new Promise((resolveTimer) => setTimeout(resolveTimer, 0));
};

beforeEach(() => {
  vi.stubGlobal('chrome', {
    i18n: {
      getMessage: (key: string, substitutions: string[] = []) =>
        substitutions.length ? `${key}:${substitutions.join(',')}` : key,
      getUILanguage: () => 'en',
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('offerSidePanelOnInstall', () => {
  function actionApi(openPopup: () => Promise<void>) {
    const popups: string[] = [];
    return {
      popups,
      api: {
        setPopup: vi.fn(async ({ popup }: { popup: string }) => {
          popups.push(popup);
        }),
        openPopup: vi.fn(openPopup),
      },
    };
  }

  function memoryStore(initial: Record<string, unknown> = {}) {
    const items = { ...initial };
    return {
      items,
      get: vi.fn(async (key: string) => (key in items ? { [key]: items[key] } : {})),
      set: vi.fn(async (next: Record<string, unknown>) => {
        Object.assign(items, next);
      }),
    };
  }

  it('opens the first-run pop-up once and clears it so the toolbar opens the panel again', async () => {
    const { api, popups } = actionApi(async () => undefined);
    const store = memoryStore();
    await expect(offerSidePanelOnInstall(api, store)).resolves.toBe(true);
    expect(api.openPopup).toHaveBeenCalledTimes(1);
    expect(popups).toEqual([FIRST_RUN_POPUP_PATH, '']);
    expect(store.items[FIRST_RUN_OFFER_SHOWN_KEY]).toBe(true);
  });

  it('never offers twice in one profile, even when Chrome reports another install', async () => {
    const { api } = actionApi(async () => undefined);
    const store = memoryStore();
    await offerSidePanelOnInstall(api, store);
    await expect(offerSidePanelOnInstall(api, store)).resolves.toBe(false);
    expect(api.openPopup).toHaveBeenCalledTimes(1);
  });

  it('skips the offer when Chrome refuses the pop-up, and still clears it', async () => {
    const { api, popups } = actionApi(async () => {
      throw new Error('Failed to open popup.');
    });
    await expect(offerSidePanelOnInstall(api, memoryStore())).resolves.toBe(false);
    expect(popups).toEqual([FIRST_RUN_POPUP_PATH, '']);
  });
});

describe('first-run pop-up', () => {
  function mount(over: { open?: () => Promise<void>; shortcut?: string } = {}) {
    const close = vi.fn();
    const openSidePanel = vi.fn(over.open ?? (async () => undefined));
    const popup = buildFirstRunPopup({
      openSidePanel,
      openShortcut: async () => over.shortcut ?? '',
      close,
    });
    document.body.appendChild(popup.element);
    const button = popup.element.querySelector<HTMLButtonElement>('#fr-open');
    if (!button) throw new Error('no open button');
    return { popup, button, close, openSidePanel };
  }

  it('offers one primary action that opens the side panel and closes the pop-up', async () => {
    const { button, close, openSidePanel } = mount();
    expect(button.textContent).toBe('firstRunOpenPanel');
    expect(document.querySelectorAll('button')).toHaveLength(1);
    button.click();
    expect(openSidePanel).toHaveBeenCalledTimes(1);
    await flush();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('opens the panel straight from the click, before anything else is awaited', () => {
    const { button, openSidePanel } = mount();
    button.click();
    expect(openSidePanel).toHaveBeenCalledTimes(1);
  });

  it('stays open and says how to reach AGI when the panel cannot open', async () => {
    const { button, close } = mount({
      open: async () => {
        throw new Error('No active side panel');
      },
    });
    button.click();
    await flush();
    expect(close).not.toHaveBeenCalled();
    expect(button.disabled).toBe(false);
    expect(document.querySelector('[role="status"]')?.textContent).toBe('firstRunOpenFailed');
  });

  it('names the bound shortcut, or where to set one', async () => {
    const bound = mount({ shortcut: '⇧⌘K' });
    await bound.popup.ready;
    expect(bound.popup.element.textContent).toContain('obTourOpenShortcut:⇧⌘K');
    document.body.replaceChildren();
    const unbound = mount();
    await unbound.popup.ready;
    expect(unbound.popup.element.textContent).toContain('obTourShortcutsUnset');
  });

  it('carries the pin hint and no sign-in form', () => {
    const { popup } = mount();
    expect(popup.element.textContent).toContain('obPinHint');
    expect(popup.element.querySelector('input, form, a')).toBeNull();
  });
});
