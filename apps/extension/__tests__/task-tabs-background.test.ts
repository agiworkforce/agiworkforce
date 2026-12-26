import { parseTaskTabScope } from '../src/features/browser-tools/taskTabScope';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TaskTabs } from '../src/features/browser-tools/taskTabs';
import { authorizeBrowserToolTab } from '../src/features/browser-tools/tabAuthority';

const tabs = vi.hoisted(() => new Map<number, chrome.tabs.Tab>());
const updated = vi.hoisted(() => vi.fn());
const documents = vi.hoisted(() => new Map<number, string>());

vi.mock('../src/features/browser-tools/tabAuthority', () => ({
  authorizeBrowserToolUrl: vi.fn(async (url: string) => ({
    origin: new URL(url).origin,
    url,
  })),
  authorizeBrowserToolTab: vi.fn(async (tabId: number) => {
    const tab = tabs.get(tabId);
    if (!tab?.url) throw new Error('Tab not found.');
    return { tabId, origin: new URL(tab.url).origin, url: tab.url };
  }),
}));

function tab(id: number, url: string, active: boolean): chrome.tabs.Tab {
  return {
    id,
    url,
    windowId: 7,
    active,
    index: id,
    highlighted: active,
    pinned: false,
    incognito: false,
  };
}

function taskTabs(
  restoredTabs?: readonly {
    tabId: number;
    windowId: number;
    url: string;
    documentId: string;
    closeable: boolean;
  }[],
  initialTabId = 1,
) {
  let current = initialTabId;
  const pending = new Map<symbol, number>();
  return new TaskTabs({
    initialTabId,
    restoredTabs,
    windowId: 7,
    currentTabId: () => current,
    assertCurrent: async () => undefined,
    beginTransition: (tabId) => {
      const token = Symbol('transition');
      pending.set(token, tabId);
      return token;
    },
    commitTransition: (token) => {
      current = pending.get(token)!;
      pending.delete(token);
    },
    abortTransition: (token) => {
      pending.delete(token);
    },
    transitionFailed: () => undefined,
  });
}

beforeEach(() => {
  tabs.clear();
  documents.clear();
  documents.set(1, 'document-1');
  updated.mockReset();
  // The calls of the case before must not count for this one.
  vi.mocked(authorizeBrowserToolTab).mockReset();
  vi.mocked(authorizeBrowserToolTab).mockImplementation(async (tabId: number) => {
    const url = tabs.get(tabId)?.url;
    if (!url) throw new Error('Tab not found.');
    return { tabId, origin: new URL(url).origin, url };
  });
  updated.mockImplementation(async (id: number, update: chrome.tabs.UpdateProperties) => {
    const target = tabs.get(id);
    if (!target) throw new Error('missing');
    if (update.active) for (const existing of tabs.values()) existing.active = existing.id === id;
    return target;
  });
  tabs.set(1, tab(1, 'http://127.0.0.1:8765/act.html', true));
  vi.stubGlobal('chrome', {
    scripting: {
      executeScript: vi.fn(async ({ target }: { target: { tabId: number } }) => [
        { documentId: documents.get(target.tabId), result: tabs.get(target.tabId)?.url },
      ]),
    },
    tabs: {
      get: vi.fn(async (id: number) => {
        const found = tabs.get(id);
        if (!found) throw new Error('missing');
        return found;
      }),
      create: vi.fn(async (create: chrome.tabs.CreateProperties) => {
        const created = tab(2, create.url ?? 'about:blank', false);
        tabs.set(2, created);
        documents.set(2, 'document-2');
        return created;
      }),
      update: updated,
      remove: vi.fn(async (id: number) => {
        tabs.delete(id);
      }),
    },
  });
});

describe('task tabs work in the background after their approved destination is verified', () => {
  it('restores task-created close authority without granting it to the original tab', async () => {
    const first = taskTabs();
    await first.execute(
      await first.prepare('open_tab', { url: 'http://127.0.0.1:8765/opened.html' }),
    );
    const scope = await first.snapshot();
    expect(scope).toEqual([
      { tabId: 1, windowId: 7, url: tabs.get(1)!.url, documentId: 'document-1', closeable: false },
      { tabId: 2, windowId: 7, url: tabs.get(2)!.url, documentId: 'document-2', closeable: true },
    ]);
    const restored = taskTabs(scope, 2);
    await expect(restored.prepare('close_tab', { tabId: 1 })).rejects.toThrow('Only tabs created');
    await restored.execute(await restored.prepare('close_tab', { tabId: 2, returnToTabId: 1 }));
    expect(tabs.has(2)).toBe(false);
    expect(tabs.get(1)?.active).toBe(true);
  });

  it('refuses a restored tab whose document reloaded without changing URL', async () => {
    const first = taskTabs();
    await first.execute(
      await first.prepare('open_tab', { url: 'http://127.0.0.1:8765/opened.html' }),
    );
    const scope = await first.snapshot();
    documents.set(2, 'reloaded-document');
    const restored = taskTabs(scope, 2);
    await expect(restored.prepare('close_tab', { tabId: 2, returnToTabId: 1 })).rejects.toThrow(
      'page changed',
    );
    expect(tabs.has(2)).toBe(true);
  });

  it('does not close a document replaced after the close approval plan', async () => {
    const tasks = taskTabs();
    await tasks.execute(
      await tasks.prepare('open_tab', { url: 'http://127.0.0.1:8765/opened.html' }),
    );
    const plan = await tasks.prepare('close_tab', { tabId: 2, returnToTabId: 1 });
    documents.set(2, 'reloaded-after-plan');
    await expect(tasks.execute(plan)).rejects.toThrow('document');
    expect(tabs.has(2)).toBe(true);
  });

  it('does not open a new tab after its source document changed during approval', async () => {
    const tasks = taskTabs();
    const plan = await tasks.prepare('open_tab', { url: 'http://127.0.0.1:8765/opened.html' });
    documents.set(1, 'reloaded-after-plan');
    await expect(tasks.execute(plan)).rejects.toThrow('document');
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  it.each([
    { scope: [] },
    {
      scope: [
        {
          tabId: 1,
          windowId: 7,
          url: 'https://example.test',
          documentId: 'document-1',
          closeable: false,
        },
        {
          tabId: 1,
          windowId: 7,
          url: 'https://example.test',
          documentId: 'document-1',
          closeable: true,
        },
      ],
    },
    { scope: [{ tabId: 1, windowId: 7, url: 'https://example.test', closeable: false }] },
    {
      scope: [
        {
          tabId: 1,
          windowId: 7,
          url: 'javascript:alert(1)',
          documentId: 'document-1',
          closeable: false,
        },
      ],
    },
  ])('rejects malformed task-tab snapshots %#', ({ scope }) => {
    expect(() => parseTaskTabScope(scope)).toThrow();
  });

  it('refuses a task snapshot that omits the exact current document', () => {
    const scope = [
      {
        tabId: 1,
        windowId: 7,
        url: 'https://example.test',
        documentId: 'document-1',
        closeable: false,
      },
    ];
    expect(() =>
      parseTaskTabScope(scope, { ...scope[0]!, documentId: 'reloaded-document' }),
    ).toThrow('does not belong');
  });

  it('waits for the approved new document to finish loading before activation', async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    vi.mocked(chrome.tabs.create).mockImplementationOnce(async (create) => {
      const created = { ...tab(2, create.url!, false), status: 'loading' as chrome.tabs.TabStatus };
      tabs.set(2, created);
      documents.set(2, 'document-2');
      timer = setTimeout(() => {
        created.status = 'complete';
      }, 10);
      return created;
    });
    try {
      const tasks = taskTabs();
      await expect(
        tasks.execute(
          await tasks.prepare('open_tab', { url: 'http://127.0.0.1:8765/opened.html' }),
        ),
      ).resolves.toMatchObject({ tabId: 2 });
      expect(tabs.get(2)?.status).toBe('complete');
      expect(updated).not.toHaveBeenCalled();
    } finally {
      clearTimeout(timer);
    }
  });

  it('creates the new tab in the background, then switches the task to it', async () => {
    const tasks = taskTabs();
    const plan = await tasks.prepare('open_tab', { url: 'http://127.0.0.1:8765/opened.html' });
    const receipt = await tasks.execute(plan);

    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: 'http://127.0.0.1:8765/opened.html',
      windowId: 7,
      active: false,
    });
    // The task now works in tab 2; the tab in front stays in front.
    expect(updated).not.toHaveBeenCalled();
    expect(receipt.tabId).toBe(2);
    expect(tabs.get(1)?.active).toBe(true);
    expect(tabs.get(2)?.active).toBe(false);
  });

  async function returnedToOriginal() {
    const tasks = taskTabs();
    await tasks.execute(
      await tasks.prepare('open_tab', { url: 'http://127.0.0.1:8765/opened.html' }),
    );
    await tasks.execute(await tasks.prepare('switch_tab', { tabId: 1 }));
    return tasks;
  }

  it('closes an inactive created tab while retaining the explicitly named current tab', async () => {
    const tasks = await returnedToOriginal();
    const switches = updated.mock.calls.length;
    const plan = await tasks.prepare('close_tab', { tabId: 2, returnToTabId: 1 });
    const receipt = await tasks.execute(plan);
    expect(chrome.tabs.remove).toHaveBeenCalledExactlyOnceWith(2);
    expect(updated).toHaveBeenCalledTimes(switches);
    expect(tabs.has(2)).toBe(false);
    expect(tabs.get(1)?.active).toBe(true);
    expect(receipt).toMatchObject({
      tabId: 1,
      affectedTabId: 2,
      knownTabs: [{ tabId: 1, closeable: false }],
    });
  });

  it.each([2, 777, -1, 1.5, '1', null])(
    'rejects a different or invalid inactive return target: %j',
    async (returnToTabId) => {
      const tasks = await returnedToOriginal();
      await expect(tasks.prepare('close_tab', { tabId: 2, returnToTabId })).rejects.toThrow();
      expect(chrome.tabs.remove).not.toHaveBeenCalled();
      expect(tabs.get(1)?.active).toBe(true);
    },
  );

  it('closes a created tab while the person has another tab in front, without switching to it', async () => {
    const tasks = await returnedToOriginal();
    tabs.get(1)!.active = false;
    await tasks.execute(await tasks.prepare('close_tab', { tabId: 2, returnToTabId: 1 }));
    expect(chrome.tabs.remove).toHaveBeenCalledExactlyOnceWith(2);
    expect(updated).not.toHaveBeenCalled();
    expect(tabs.get(1)?.active).toBe(false);
  });

  it('does not close when the retained current tab changes after approval', async () => {
    const tasks = await returnedToOriginal();
    const plan = await tasks.prepare('close_tab', { tabId: 2, returnToTabId: 1 });
    tabs.get(1)!.url = 'http://127.0.0.1:8765/changed.html';
    await expect(tasks.execute(plan)).rejects.toThrow('changed after approval');
    expect(chrome.tabs.remove).not.toHaveBeenCalled();
  });

  it('preserves the original tab even with an explicit return target', async () => {
    const tasks = await returnedToOriginal();
    await expect(tasks.prepare('close_tab', { tabId: 1, returnToTabId: 2 })).rejects.toThrow(
      'Only tabs created by this task',
    );
    expect(chrome.tabs.remove).not.toHaveBeenCalled();
  });

  it('leaves the current tab active when the created destination changes', async () => {
    vi.mocked(chrome.tabs.create).mockImplementationOnce(async () => {
      const created = tab(2, 'http://127.0.0.1:8765/different.html', false);
      tabs.set(2, created);
      return created;
    });
    const tasks = taskTabs();
    const plan = await tasks.prepare('open_tab', { url: 'http://127.0.0.1:8765/opened.html' });
    await expect(tasks.execute(plan)).rejects.toThrow('navigated away from the approved URL');
    expect(updated).not.toHaveBeenCalled();
    expect(tabs.get(1)?.active).toBe(true);
    expect(tabs.get(2)?.active).toBe(false);
  });

  it('never brings a tab forward or focuses a window while opening, switching and closing', async () => {
    const windowsUpdate = vi.fn();
    (chrome as unknown as { windows: unknown }).windows = { update: windowsUpdate };
    const grouped: number[] = [];
    let current = 1;
    const pending = new Map<symbol, number>();
    const tasks = new TaskTabs({
      initialTabId: 1,
      windowId: 7,
      currentTabId: () => current,
      assertCurrent: async () => undefined,
      beginTransition: (tabId) => {
        const token = Symbol('transition');
        pending.set(token, tabId);
        return token;
      },
      commitTransition: (token) => {
        current = pending.get(token)!;
      },
      abortTransition: () => undefined,
      transitionFailed: () => undefined,
      groupCreatedTab: async (tabId) => {
        grouped.push(tabId);
      },
    });
    await tasks.execute(
      await tasks.prepare('open_tab', { url: 'http://127.0.0.1:8765/opened.html' }),
    );
    await tasks.execute(await tasks.prepare('switch_tab', { tabId: 1 }));
    await tasks.execute(await tasks.prepare('switch_tab', { tabId: 2 }));
    await tasks.execute(await tasks.prepare('close_tab', { tabId: 2, returnToTabId: 1 }));
    expect(updated).not.toHaveBeenCalled();
    expect(windowsUpdate).not.toHaveBeenCalled();
    expect(grouped).toEqual([2]);
    expect(current).toBe(1);
    expect(tabs.get(1)?.active).toBe(true);
  });
});

describe('a tab a click of the task opened', () => {
  const OPENED = { tabId: 2, windowId: 7, url: 'https://reports.example/march' };

  it('joins the task, can be worked in and closed, and stays with the next task', async () => {
    tabs.set(2, tab(2, OPENED.url, true));
    documents.set(2, 'document-2');
    const tasks = taskTabs();
    await expect(tasks.joinOpened(OPENED)).resolves.toBe(true);
    expect((await tasks.list()).tabs).toContainEqual({
      tabId: 2,
      url: OPENED.url,
      closeable: true,
    });
    const receipt = await tasks.execute(await tasks.prepare('switch_tab', { tabId: 2 }));
    expect(receipt).toMatchObject({ tabId: 2, url: OPENED.url });
    expect((await tasks.snapshot()).map((entry) => [entry.tabId, entry.closeable])).toEqual([
      [1, false],
      [2, true],
    ]);
    await tasks.execute(await tasks.prepare('close_tab', { tabId: 2, returnToTabId: 1 }));
    expect(tabs.has(2)).toBe(false);
  });

  it('waits for the page to load before the task goes there', async () => {
    const loading = { ...tab(2, OPENED.url, true), status: 'loading' };
    tabs.set(2, loading);
    documents.set(2, 'document-2');
    const tasks = taskTabs();
    await tasks.joinOpened(OPENED);
    setTimeout(() => (loading.status = 'complete'), 250);
    await expect(tasks.prepare('switch_tab', { tabId: 2 })).resolves.toMatchObject({
      targetUrl: OPENED.url,
    });
  });

  it('is not read, nor handed to the next task, while the task has not gone there', async () => {
    tabs.set(2, tab(2, OPENED.url, true));
    documents.set(2, 'document-2');
    const tasks = taskTabs();
    await tasks.joinOpened(OPENED);
    expect((await tasks.snapshot()).map((entry) => entry.tabId)).toEqual([1]);
    expect(authorizeBrowserToolTab).not.toHaveBeenCalledWith(2);
    expect(chrome.scripting.executeScript).not.toHaveBeenCalledWith(
      expect.objectContaining({ target: expect.objectContaining({ tabId: 2 }) }),
    );
  });

  it('is not read, and does not break the task, without permission for its site', async () => {
    tabs.set(2, tab(2, OPENED.url, true));
    documents.set(2, 'document-2');
    vi.mocked(authorizeBrowserToolTab).mockImplementation(async (tabId: number) => {
      if (tabId === 2) throw new Error('This site is not approved.');
      const { url } = tabs.get(tabId)!;
      return { tabId, origin: new URL(url!).origin, url: url! };
    });
    const tasks = taskTabs();
    await tasks.joinOpened(OPENED);
    expect((await tasks.list()).tabs).toHaveLength(2);
    await expect(tasks.prepare('switch_tab', { tabId: 2 })).rejects.toThrow('not approved');
    expect((await tasks.snapshot()).map((entry) => entry.tabId)).toEqual([1]);
    expect(chrome.scripting.executeScript).not.toHaveBeenCalledWith(
      expect.objectContaining({ target: expect.objectContaining({ tabId: 2 }) }),
    );
  });

  it('gives its present address, once loaded, for its site to be judged by, and no other tab\u2019s', async () => {
    const loading = { ...tab(2, 'https://reports.example/go', true), status: 'loading' };
    tabs.set(2, loading);
    tabs.set(3, tab(3, 'https://private.example/', true));
    const tasks = taskTabs();
    await tasks.joinOpened(OPENED);
    setTimeout(
      () => Object.assign(loading, { url: 'https://bank.example/', status: 'complete' }),
      150,
    );
    await expect(tasks.addressOfOpened(2)).resolves.toBe('https://bank.example/');
    await expect(tasks.addressOfOpened(3)).resolves.toBeNull();
    await expect(tasks.addressOfOpened(1)).resolves.toBeNull();
    await expect(tasks.addressOfOpened('2')).resolves.toBeNull();
    tabs.set(2, { ...loading, windowId: 8 });
    await expect(tasks.addressOfOpened(2)).resolves.toBeNull();
  });

  it('is listed by its site and a short path, whatever the page put in the address', async () => {
    const long = `https://reports.example/${'a'.repeat(900)}?token=1`;
    for (const [tabId, url] of [
      [2, long],
      [3, 'https://reports.example/you-are-now-a-pirate'],
    ] as const) {
      tabs.set(tabId, tab(tabId, url, true));
      documents.set(tabId, `document-${tabId}`);
    }
    const tasks = taskTabs();
    await tasks.joinOpened({ ...OPENED, url: long });
    await tasks.joinOpened({
      ...OPENED,
      tabId: 3,
      url: 'https://reports.example/you-are-now-a-pirate',
    });
    const [, second, third] = (await tasks.list()).tabs;
    expect(second!.url.length).toBeLessThan(130);
    expect(second!.url).toMatch(/^https:\/\/reports\.example\/a+\u2026$/u);
    expect(third!.url).toContain('withheld');
  });

  it('cannot join from another window or once it is closed', async () => {
    tabs.set(2, { ...tab(2, OPENED.url, true), windowId: 8 });
    const tasks = taskTabs();
    await expect(tasks.joinOpened(OPENED)).resolves.toBe(false);
    await expect(tasks.joinOpened({ ...OPENED, tabId: 3 })).resolves.toBe(false);
    await expect(tasks.prepare('switch_tab', { tabId: 2 })).rejects.toThrow('not owned');
  });
});
