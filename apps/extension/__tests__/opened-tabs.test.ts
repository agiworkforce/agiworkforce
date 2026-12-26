import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  forgetCreatedTabs,
  forgetOpenedTabs,
  forgetPageOpenings,
  notePageOpening,
  noteTabCreated,
  takeOpenedTabs,
} from '../src/features/browser-tools/openedTabs';

const PAGE = 1;
const ADDRESS = 'https://reports.example/march';

// What Chrome answers for a tab, asked right after it was made.
const tabs = new Map<number, Partial<chrome.tabs.Tab>>();
vi.stubGlobal('chrome', {
  tabs: {
    get: async (id: number) => {
      const tab = tabs.get(id);
      if (!tab) throw new Error(`No tab with id: ${id}.`);
      return { ...tab };
    },
  },
});

const asked = (url: string, tabId = PAGE, now?: number) =>
  notePageOpening(tabId, 'Page.windowOpen', { url, userGesture: true }, now);

/** A tab a page opens: reported with no address, on its way to one. The opener is the tab in front. */
function openedByPage(id: number, goingTo: string, now?: number): Promise<void> {
  tabs.set(id, { url: '', ...(goingTo === 'about:blank' ? {} : { pendingUrl: goingTo }) });
  return noteTabCreated({ id, windowId: 7, url: '', openerTabId: 99 } as chrome.tabs.Tab, now);
}

/** A Command-click or a new tab of the person's: reported with its address already. */
function openedByPerson(id: number, goingTo: string): Promise<void> {
  tabs.set(id, { url: '', pendingUrl: goingTo });
  return noteTabCreated({
    id,
    windowId: 7,
    url: '',
    pendingUrl: goingTo,
    openerTabId: PAGE,
  } as chrome.tabs.Tab);
}

beforeEach(() => {
  forgetOpenedTabs(PAGE);
  for (const id of tabs.keys()) forgetOpenedTabs(id);
  tabs.clear();
});

describe('what is kept', () => {
  it('drops the addresses with the page that asked for them and with the last task', async () => {
    const since = Date.now();
    asked(ADDRESS);
    await openedByPage(2, ADDRESS);
    forgetPageOpenings(PAGE);
    expect(await takeOpenedTabs(PAGE, since)).toEqual({ opened: [], missing: [] });
    asked(ADDRESS);
    forgetCreatedTabs();
    expect(await takeOpenedTabs(PAGE, since)).toEqual({ opened: [], missing: [ADDRESS] });
  });
});

describe('which tabs an action opened', () => {
  it('names the tab the page asked for, once', async () => {
    const since = Date.now();
    asked(ADDRESS);
    await openedByPage(2, ADDRESS);
    expect(await takeOpenedTabs(PAGE, since)).toEqual({
      opened: [{ tabId: 2, windowId: 7, url: ADDRESS }],
      missing: [],
    });
    expect(await takeOpenedTabs(PAGE, since)).toEqual({ opened: [], missing: [] });
  });

  it('knows a tab by where it was going when a redirect takes it elsewhere', async () => {
    const since = Date.now();
    asked(ADDRESS);
    await openedByPage(2, ADDRESS);
    tabs.set(2, { url: 'https://files.example/march.html' });
    expect((await takeOpenedTabs(PAGE, since)).opened).toMatchObject([{ tabId: 2, url: ADDRESS }]);
  });

  it('waits for a tab Chrome reports a little later, a blank one included', async () => {
    const since = Date.now();
    asked('');
    setTimeout(() => void openedByPage(3, 'about:blank'), 120);
    expect((await takeOpenedTabs(PAGE, since)).opened).toMatchObject([
      { tabId: 3, url: 'about:blank' },
    ]);
  });

  it('leaves out a tab the person opens, from the same page, at the same moment and address', async () => {
    const since = Date.now();
    await openedByPerson(4, ADDRESS);
    expect(await takeOpenedTabs(PAGE, since)).toEqual({ opened: [], missing: [] });
    asked(ADDRESS);
    await openedByPerson(5, ADDRESS);
    await openedByPage(6, 'https://elsewhere.example/');
    expect(await takeOpenedTabs(PAGE, since)).toEqual({ opened: [], missing: [ADDRESS] });
  });

  it('leaves out what was opened before the action, or asked for by another page', async () => {
    const earlier = Date.now() - 5_000;
    asked(ADDRESS, PAGE, earlier);
    await openedByPage(8, ADDRESS, earlier);
    asked(ADDRESS, 99);
    await openedByPage(9, ADDRESS);
    expect(await takeOpenedTabs(PAGE, Date.now() - 1_000)).toEqual({ opened: [], missing: [] });
  });

  it('passes on no sign-in details an address carries', async () => {
    const since = Date.now();
    asked('https://ana:secret@reports.example/march');
    await openedByPage(10, 'https://ana:secret@reports.example/march');
    expect((await takeOpenedTabs(PAGE, since)).opened).toMatchObject([{ url: ADDRESS }]);
  });
});
