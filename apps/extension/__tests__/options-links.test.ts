import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OPTIONS_DESTINATION,
  openOptionsDestination,
} from '../src/features/side-panel/optionsLinks';

const PAGE = 'chrome-extension://ext-id/src/options.html';

function installChrome(tabs: chrome.tabs.Tab[]) {
  const api = {
    runtime: { getURL: (path: string) => `chrome-extension://ext-id/${path}` },
    tabs: {
      query: vi.fn(async () => tabs),
      update: vi.fn(async () => ({})),
      create: vi.fn(async () => ({})),
    },
    windows: { update: vi.fn(async () => ({})) },
  };
  vi.stubGlobal('chrome', api);
  return api;
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe('openOptionsDestination', () => {
  it('switches an open settings tab to the section instead of adding a tab', async () => {
    const api = installChrome([
      { id: 3, windowId: 7, url: 'http://localhost:3000/chat' } as chrome.tabs.Tab,
      { id: 9, windowId: 7, url: `${PAGE}#opt-help` } as chrome.tabs.Tab,
    ]);

    await openOptionsDestination(OPTIONS_DESTINATION.shortcuts);

    expect(api.tabs.update).toHaveBeenCalledWith(9, {
      url: `${PAGE}#opt-shortcuts`,
      active: true,
    });
    expect(api.windows.update).toHaveBeenCalledWith(7, { focused: true });
    expect(api.tabs.create).not.toHaveBeenCalled();
  });

  it('opens a new settings tab when none is open', async () => {
    const api = installChrome([
      { id: 3, windowId: 7, url: 'http://localhost:3000/chat' } as chrome.tabs.Tab,
    ]);

    await openOptionsDestination(OPTIONS_DESTINATION.help);

    expect(api.tabs.create).toHaveBeenCalledWith({ url: `${PAGE}#opt-help` });
    expect(api.tabs.update).not.toHaveBeenCalled();
  });

  it('opens a new tab when the open one closes before it can be switched', async () => {
    const api = installChrome([{ id: 9, windowId: 7, url: PAGE } as chrome.tabs.Tab]);
    api.tabs.update.mockRejectedValueOnce(new Error('No tab with id: 9.'));

    await openOptionsDestination(OPTIONS_DESTINATION.permissions);

    expect(api.tabs.create).toHaveBeenCalledWith({ url: `${PAGE}#opt-permissions` });
  });
});
