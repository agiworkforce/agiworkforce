import { beforeEach, describe, expect, it } from 'vitest';
import {
  forgetOpenedTabs,
  notePageOpening,
  noteTabCreated,
  takeOpenedTabs,
} from '../src/features/browser-tools/openedTabs';

const PAGE = 1;
const URL_OPENED = 'https://reports.example/march';

function created(id: number, url: string, openerTabId?: number): chrome.tabs.Tab {
  return { id, windowId: 7, pendingUrl: url, openerTabId } as chrome.tabs.Tab;
}
const asked = (url: string, tabId = PAGE, now?: number) =>
  notePageOpening(tabId, 'Page.windowOpen', { url, userGesture: true }, now);

beforeEach(() => forgetOpenedTabs(PAGE));

describe('which tabs an action opened', () => {
  it('names the tab the page asked for, once', async () => {
    const since = Date.now();
    asked(URL_OPENED);
    noteTabCreated(created(2, URL_OPENED, PAGE));
    expect(await takeOpenedTabs(PAGE, since)).toEqual([{ tabId: 2, windowId: 7, url: URL_OPENED }]);
    expect(await takeOpenedTabs(PAGE, since)).toEqual([]);
  });

  it('waits for a tab Chrome reports a little later', async () => {
    const since = Date.now();
    asked('');
    setTimeout(() => noteTabCreated(created(3, 'about:blank', PAGE)), 120);
    expect(await takeOpenedTabs(PAGE, since)).toMatchObject([{ tabId: 3, url: 'about:blank' }]);
  });

  it('leaves out a tab the person opens, from the same page and at the same moment', async () => {
    const since = Date.now();
    // A Command-click names the page as its opener, but the page asked for nothing.
    noteTabCreated(created(4, URL_OPENED, PAGE));
    expect(await takeOpenedTabs(PAGE, since)).toEqual([]);
    asked(URL_OPENED);
    noteTabCreated(created(5, 'https://reports.example/other', PAGE));
    noteTabCreated(created(6, URL_OPENED));
    noteTabCreated(created(7, URL_OPENED, 99));
    expect(await takeOpenedTabs(PAGE, since)).toEqual([]);
  });

  it('leaves out what was opened before the action, or by another page', async () => {
    asked(URL_OPENED, PAGE, Date.now() - 5_000);
    noteTabCreated(created(8, URL_OPENED, PAGE), Date.now() - 5_000);
    asked(URL_OPENED, 99);
    expect(await takeOpenedTabs(PAGE, Date.now() - 1_000)).toEqual([]);
  });

  it('passes on no sign-in details an address carries', async () => {
    const since = Date.now();
    asked('https://ana:secret@reports.example/march');
    noteTabCreated(created(9, 'https://ana:secret@reports.example/march', PAGE));
    expect(await takeOpenedTabs(PAGE, since)).toMatchObject([{ url: URL_OPENED }]);
  });
});
