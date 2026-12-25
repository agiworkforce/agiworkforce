/**
 * Authority and freshness are two checks: which tab and site a task may act on is decided per
 * action from where the browser says the tab is, and whether the model's view of the page is
 * still the page is decided by the document. These tests drive the shared decision module, the
 * caller gate and the caller execution loop; the lease path and the element-number path are
 * covered in background-security-guards and computer-use-agent-loop.
 *
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AGENT_NAVIGATION_WINDOW_MS,
  StaleResultCounter,
  classifyNavigation,
  navigationCause,
  pageChangedResult,
  pageKeepsChangingMessage,
  sameSite,
  siteOfUrl,
} from '../src/features/computer-use/taskNavigation';
import type { SiteAccessPlan } from '../src/features/computer-use/siteAccess';
import { noteMainFrame } from '../src/features/computer-use/remoteAddress';
import {
  agentCausedNavigation,
  forgetNavigationEvidence,
  noteAgentNavigation,
  noteNavigationEvent,
} from '../src/features/computer-use/navigationEvidence';
import {
  CallerPageChangedError,
  CallerStaleStreak,
  assertCallerActionPage,
  callerGateFailure,
} from '../src/features/cloud-bridge/callerGate';
import { executeOwnedCallerToolCalls } from '../src/features/cloud-bridge/callerToolExecution';
import { CallerToolCustodyError } from '../src/features/cloud-bridge/callerToolCustody';
import { generateUuid, UUID_PATTERN } from '../src/lib/uuid';
import {
  otherTabCandidates,
  otherTabReference,
  preselectedOtherTab,
  quotesTabTitle,
  shouldOfferOtherTabs,
  buildOtherTabsRow,
  type OtherTabChecks,
} from '../src/features/side-panel/otherTabs';
import { PAGE_CHANGED_REASON } from '../src/features/computer-use/siteAccess';
import { sidePanelPageGuidance } from '../src/features/side-panel/pageGuidance';

const grant: SiteAccessPlan = { action: 'grant' };

describe('what a task does when its tab moves', () => {
  const from = 'https://jobs.example/list';

  it('continues, with no question, when the agent lands on another page of an ordinary site', () => {
    expect(
      classifyNavigation({ from, to: 'https://jobs.example/apply', cause: 'agent', plan: grant }),
    ).toEqual({ kind: 'continue' });
  });

  it('continues when the agent moves to a different ordinary site the one approval covers', () => {
    expect(
      classifyNavigation({ from, to: 'https://other.example/', cause: 'agent', plan: grant }),
    ).toEqual({ kind: 'continue' });
  });

  it('asks the one per-site question for a sensitive or local site', () => {
    expect(
      classifyNavigation({
        from,
        to: 'https://www.chase.com/',
        cause: 'agent',
        plan: { action: 'ask' },
      }),
    ).toEqual({ kind: 'ask-site' });
  });

  it.each([
    ['blocked-by-user', 'blocked-by-user'],
    ['policy', 'policy'],
    ['local-page', 'local-page'],
  ] as const)('stops and names the rule when the site is refused: %s', (denial, rule) => {
    expect(
      classifyNavigation({
        from,
        to: 'https://x.example/',
        cause: 'agent',
        plan: { action: 'deny', denial },
      }),
    ).toMatchObject({ kind: 'stop', rule });
  });

  it('stops when an ordinary site has no approval yet, rather than asking per site', () => {
    expect(
      classifyNavigation({
        from,
        to: 'https://x.example/',
        cause: 'agent',
        plan: { action: 'needs-approval', gap: 'not-approved' },
      }),
    ).toMatchObject({ kind: 'stop', rule: 'not-approved' });
  });

  it('hands our own account pages to the user, whoever moved the tab', () => {
    for (const cause of ['agent', 'user'] as const)
      expect(
        classifyNavigation({
          from,
          to: 'https://app.example/signin',
          cause,
          plan: { action: 'deny', denial: 'account' },
        }),
      ).toEqual({ kind: 'hand-to-user' });
  });

  it('keeps going when the user stays on the same site, and waits when they leave it', () => {
    expect(
      classifyNavigation({ from, to: 'https://www.jobs.example/x', cause: 'user', plan: grant }),
    ).toEqual({ kind: 'continue' });
    expect(
      classifyNavigation({ from, to: 'https://elsewhere.example/', cause: 'user', plan: grant }),
    ).toEqual({ kind: 'pause' });
  });

  it('never treats two hosts of one company as one site', () => {
    expect(sameSite('https://careers.example.com/a', 'https://login.example.com/b')).toBe(false);
    expect(siteOfUrl('https://WWW.Example.com./')).toBe('example.com');
    expect(siteOfUrl('chrome://settings')).toBeNull();
  });

  it('reads a move as the agent’s only when something it did explains it, inside the window', () => {
    const lease = { actionInFlight: false, lastActionEndedAt: 10_000, actionStartedAt: 9_000 };
    // Explained by the agent (its navigate call, or a request its click made): in flight, or late.
    expect(navigationCause({ ...lease, actionInFlight: true }, 99_000, true)).toBe('agent');
    expect(navigationCause(lease, 10_000 + AGENT_NAVIGATION_WINDOW_MS - 1, true)).toBe('agent');
    expect(navigationCause(lease, 10_000 + AGENT_NAVIGATION_WINDOW_MS + 1, true)).toBe('user');
    expect(
      navigationCause({ actionInFlight: false, lastActionEndedAt: 0, actionStartedAt: 0 }, 1, true),
    ).toBe('user');
    // Timing alone is not enough: the person's move inside the window is the person's.
    expect(navigationCause({ ...lease, actionInFlight: true }, 12_000, false)).toBe('user');
    expect(navigationCause(lease, 10_500, false)).toBe('user');
  });

  it('keeps what the agent did apart from what a person did, by frame, tab and address', () => {
    forgetNavigationEvidence(5);
    noteMainFrame(5, 'MAIN');
    expect(agentCausedNavigation(5, 1_000, 'https://x.example/')).toBe(false);
    // A person's move in the address bar is made by the browser: no page request, no agent call.
    noteNavigationEvent(
      5,
      'Page.frameNavigated',
      { frame: { url: 'https://other.example/' } },
      2_000,
    );
    expect(agentCausedNavigation(5, 1_000, 'https://other.example/')).toBe(false);
    // A subframe, a new tab and a download do not move the tab.
    noteNavigationEvent(
      5,
      'Page.frameRequestedNavigation',
      { frameId: 'AD', url: 'https://ads.example/', disposition: 'currentTab' },
      2_100,
    );
    noteNavigationEvent(
      5,
      'Page.frameRequestedNavigation',
      { frameId: 'MAIN', url: 'https://tab.example/', disposition: 'newTab' },
      2_200,
    );
    noteNavigationEvent(
      5,
      'Page.frameRequestedNavigation',
      { frameId: 'MAIN', url: 'https://dl.example/f', disposition: 'download' },
      2_300,
    );
    expect(agentCausedNavigation(5, 2_000, 'https://ads.example/')).toBe(false);
    expect(agentCausedNavigation(5, 2_000, 'https://tab.example/')).toBe(false);
    // A link the agent clicked: the main frame asked for that address during the action.
    noteNavigationEvent(
      5,
      'Page.frameRequestedNavigation',
      { frameId: 'MAIN', url: 'https://x.example/a#top', disposition: 'currentTab' },
      2_500,
    );
    expect(agentCausedNavigation(5, 2_000, 'https://x.example/a')).toBe(true);
    // The tab committed to another address than the one asked for: not explained.
    expect(agentCausedNavigation(5, 2_000, 'https://y.example/')).toBe(false);
    // Unless the asked-for address redirects there.
    noteNavigationEvent(
      5,
      'Network.requestWillBeSent',
      {
        frameId: 'MAIN',
        type: 'Document',
        redirectResponse: { url: 'https://x.example/a' },
        request: { url: 'https://y.example/' },
      },
      2_600,
    );
    expect(agentCausedNavigation(5, 2_000, 'https://y.example/')).toBe(true);
    expect(agentCausedNavigation(5, 3_000, 'https://x.example/a')).toBe(false);
    noteAgentNavigation(5, 'https://z.example/', 4_000);
    expect(agentCausedNavigation(5, 3_000, 'https://z.example/')).toBe(true);
    forgetNavigationEvidence(5);
  });
});

describe('three page-changed results in a row', () => {
  it('stops only after three with no success between, counting a batch once', () => {
    const counter = new StaleResultCounter();
    counter.recordStale(1, 'https://a.example/');
    counter.recordStale(1, 'https://a.example/');
    counter.recordStale(2, 'https://b.example/');
    expect(counter.exhausted).toBe(false);
    counter.recordSuccess();
    counter.recordStale(3, 'https://c.example/');
    counter.recordStale(4, 'https://d.example/');
    expect(counter.exhausted).toBe(false);
    counter.recordStale(5, 'https://e.example/');
    expect(counter.exhausted).toBe(true);
    expect(pageKeepsChangingMessage(counter.lastAddress)).toContain('e.example');
  });
});

describe('the words that reach the model and the user', () => {
  it('say where the tab is now and how to look again, and never ask to keep a tab in focus', () => {
    const result = pageChangedResult('https://jobs.example/apply', { readBelow: false });
    expect(result).toContain('https://jobs.example/apply');
    expect(result).toContain('browser read tool');
    expect(result).toMatch(/Do not fetch the page address/);
    for (const text of [
      result,
      PAGE_CHANGED_REASON,
      pageKeepsChangingMessage('https://jobs.example/apply'),
      pageChangedResult(null),
    ])
      expect(text).not.toMatch(/focus|in front|foreground|keep (?:it|the tab) open/i);
  });

  it('tells the model to read the open page with the browser tool, not by fetching its address', () => {
    expect(sidePanelPageGuidance({ pageAttached: false, readTool: true })).toMatch(
      /never by fetching its address/,
    );
    expect(sidePanelPageGuidance({ pageAttached: true, readTool: false })).toMatch(
      /never by fetching its address/,
    );
  });
});

describe('the caller gate: authority and freshness per action', () => {
  const TAB = { tabId: 7, windowId: 3 };

  function stubBrowser(options: {
    tabs: Record<number, { url: string; windowId: number }>;
    documentIds: Record<number, string>;
  }): void {
    vi.stubGlobal('chrome', {
      i18n: { getMessage: (key: string) => key },
      tabs: {
        get: vi.fn(async (tabId: number) => {
          const tab = options.tabs[tabId];
          if (!tab) throw new Error('No tab');
          return { id: tabId, ...tab };
        }),
      },
      scripting: {
        executeScript: vi.fn(async ({ target }: { target: { tabId: number } }) => [
          {
            documentId: options.documentIds[target.tabId],
            result: options.tabs[target.tabId]?.url,
          },
        ]),
      },
    });
  }

  afterEach(() => vi.unstubAllGlobals());

  it('accepts an action on the task tab after it moved, when the document is the one that was read', async () => {
    stubBrowser({
      tabs: { 7: { url: 'https://jobs.example/apply?step=2', windowId: 3 } },
      documentIds: { 7: 'doc-1' },
    });
    // The address the task began on is not an input; the single-page site moved it within one document.
    await expect(
      assertCallerActionPage({ ...TAB, documentId: 'doc-1' }, [7], () => undefined),
    ).resolves.toEqual({ url: 'https://jobs.example/apply?step=2' });
  });

  it('reports a replaced document as a page change with the new address, not as a failure', async () => {
    stubBrowser({
      tabs: { 7: { url: 'https://jobs.example/apply', windowId: 3 } },
      documentIds: { 7: 'doc-2' },
    });
    const error = await assertCallerActionPage(
      { ...TAB, documentId: 'doc-1' },
      [7],
      () => undefined,
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(CallerPageChangedError);
    expect((error as CallerPageChangedError).address).toBe('https://jobs.example/apply');
    expect(callerGateFailure(error)).toBe(error);
  });

  it('refuses a tab that is not one of the task’s', async () => {
    stubBrowser({
      tabs: { 9: { url: 'https://jobs.example/', windowId: 3 } },
      documentIds: { 9: 'doc-9' },
    });
    await expect(
      assertCallerActionPage({ tabId: 9, windowId: 3, documentId: 'doc-9' }, [7], () => undefined),
    ).rejects.toThrow(/not part of this task|spTaskTabNotOwned/);
  });

  it('refuses a tab in another window', async () => {
    stubBrowser({
      tabs: { 7: { url: 'https://jobs.example/', windowId: 4 } },
      documentIds: { 7: 'doc-1' },
    });
    await expect(
      assertCallerActionPage({ ...TAB, documentId: 'doc-1' }, [7], () => undefined),
    ).rejects.toThrow();
  });

  it('survives a worker restart: the gate needs only what is saved, not anything held in memory', async () => {
    const saved = JSON.parse(
      JSON.stringify({ tabId: 7, windowId: 3, documentId: 'doc-1', tabs: [7, 12] }),
    ) as { tabId: number; windowId: number; documentId: string; tabs: number[] };
    stubBrowser({
      tabs: { 12: { url: 'https://other.example/x', windowId: 3 } },
      documentIds: { 12: 'doc-12' },
    });
    // An attached tab, saved with the task, is a task tab; its address is read now.
    await expect(
      assertCallerActionPage(
        { tabId: 12, windowId: saved.windowId, documentId: 'doc-12' },
        saved.tabs,
        () => undefined,
      ),
    ).resolves.toEqual({ url: 'https://other.example/x' });
  });
});

describe('a stale action in the caller loop', () => {
  const call = (id: string, name = 'browser_fill_form') =>
    ({
      id,
      type: 'function' as const,
      function: { name, arguments: '{}' },
    }) as const;
  const checkpoint = (calls: ReturnType<typeof call>[]) =>
    ({
      schema_version: 1,
      run_id: '11111111-1111-4111-8111-111111111111',
      turn_id: 'turn',
      next_event_sequence: 5,
      calls,
    }) as never;

  function fakeCustody() {
    const receipts: Array<{ tool_call_id: string; content: string }> = [];
    return {
      receipts,
      custody: {
        claimAction: vi.fn(async () => null),
        completeAction: vi.fn(
          async (_c: unknown, receipt: { tool_call_id: string; content: string }) => {
            receipts.push(receipt);
            return receipt;
          },
        ),
      } as never,
    };
  }

  it('does not run the action, and answers with the page change', async () => {
    const { custody, receipts } = fakeCustody();
    const dispatch = vi.fn();
    const outcome = await executeOwnedCallerToolCalls({
      checkpoint: checkpoint([call('c1')]),
      custody,
      dispatch,
      staleStreak: new CallerStaleStreak(),
      beforeAction: async () => {
        throw new CallerPageChangedError('https://jobs.example/apply');
      },
    });
    expect(dispatch).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ status: 'resolved' });
    expect(receipts[0]?.content).toContain('The page changed since it was last read');
    expect(receipts[0]?.content).toContain('https://jobs.example/apply');
  });

  it('ends the turn after three in a row and names the page', async () => {
    const { custody } = fakeCustody();
    const streak = new CallerStaleStreak();
    const run = (id: string) =>
      executeOwnedCallerToolCalls({
        checkpoint: checkpoint([call(id)]),
        custody,
        dispatch: vi.fn(),
        staleStreak: streak,
        beforeAction: async () => {
          throw new CallerPageChangedError('https://jobs.example/apply');
        },
      });
    await run('c1');
    await run('c2');
    const error = await run('c3').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(CallerToolCustodyError);
    expect((error as Error).message).toContain('jobs.example');
  });

  it('starts the count again once an action completes', async () => {
    const { custody } = fakeCustody();
    const streak = new CallerStaleStreak();
    streak.hit('https://a.example/');
    streak.hit('https://a.example/');
    const dispatch = vi.fn(async (calls: Array<{ id: string }>) => ({
      status: 'resolved' as const,
      results: [{ toolCallId: calls[0]!.id, content: 'filled' }],
    }));
    await executeOwnedCallerToolCalls({
      checkpoint: checkpoint([call('c1')]),
      custody,
      dispatch: dispatch as never,
      staleStreak: streak,
      beforeAction: async () => undefined,
    });
    expect(streak.hit('https://a.example/')).toBe(1);
  });
});

describe('an id that works in a page', () => {
  it('is a version 4 UUID built without crypto.randomUUID, which an http page does not have', () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    try {
      expect((globalThis.crypto as { randomUUID?: unknown }).randomUUID).toBeUndefined();
      const id = generateUuid();
      expect(id).toMatch(UUID_PATTERN);
      expect(id[14]).toBe('4');
      expect(generateUuid()).not.toBe(id);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reads the page and the selection with crypto.randomUUID missing', async () => {
    const { capturePageObservation } = await import('../src/features/content/pageObservation');
    document.body.innerHTML = '<main><p>Open roles</p><input name="q"></main>';
    // jsdom has no layout, so it does not provide the rendered text a browser would.
    Object.defineProperty(HTMLElement.prototype, 'innerText', {
      configurable: true,
      get(this: HTMLElement) {
        return this.textContent ?? '';
      },
    });
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    try {
      const observed = capturePageObservation(location.href);
      expect(observed).toMatchObject({ success: true });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('the other tabs the user can point at', () => {
  const checks: OtherTabChecks = {
    isAccountOrigin: (origin) => origin === 'https://app.agi.example',
    isBlocked: async (url) => new URL(url).origin === 'https://blocked.example',
    policyAllows: async (url) => new URL(url).origin !== 'https://denied.example',
  };
  const tab = (id: number, url: string, extra: Partial<chrome.tabs.Tab> = {}): chrome.tabs.Tab =>
    ({ id, windowId: 3, url, title: `Tab ${id}`, incognito: false, ...extra }) as chrome.tabs.Tab;

  it.each([
    ['my other tab', 'other'],
    ['the form in the second tab', 'other'],
    ['compare these tabs', 'several'],
    ['summarize both pages', 'several'],
    ['what is on the other tab', 'other'],
  ] as const)('recognises "%s"', (text, kind) => {
    expect(otherTabReference(text)).toBe(kind);
    expect(shouldOfferOtherTabs(text, { attachedCount: 0 })).toBe(true);
  });

  it.each([
    'What jobs are listed on this page?',
    'Go to the second page of results',
    'Fill the form',
    'List all the pages on this site',
  ])('does not offer tabs for "%s"', (text) => {
    expect(shouldOfferOtherTabs(text, { attachedCount: 0 })).toBe(false);
  });

  it('does not offer tabs once one is attached, and recognises a quoted tab title', () => {
    expect(shouldOfferOtherTabs('my other tab', { attachedCount: 1 })).toBe(false);
    expect(quotesTabTitle('use the "Pricing plans" tab', ['Pricing plans | Acme'])).toBe(true);
    expect(quotesTabTitle('use the "Careers" tab', ['Pricing plans | Acme'])).toBe(false);
  });

  it('lists ordinary tabs and leaves out the kinds that never appear', async () => {
    const candidates = await otherTabCandidates(
      [
        tab(1, 'https://active.example/'),
        tab(2, 'https://ordinary.example/page'),
        tab(3, 'https://private.example/', { incognito: true }),
        tab(4, 'https://blocked.example/'),
        tab(5, 'https://denied.example/'),
        tab(6, 'https://app.agi.example/chat'),
        tab(7, 'chrome://settings'),
        tab(8, 'https://www.chase.com/accounts'),
        tab(9, 'http://localhost:8765/jobs.html'),
        tab(10, 'https://attached.example/'),
        tab(11, 'https://elsewhere.example/', { windowId: 9 }),
      ],
      { activeTabId: 1, windowId: 3, attachedTabIds: [10] },
      checks,
    );
    expect(candidates.map((candidate) => candidate.tabId)).toEqual([2, 8, 9]);
    expect(candidates.find((candidate) => candidate.tabId === 8)?.keepsCard).toBe('sensitive');
    expect(candidates.find((candidate) => candidate.tabId === 9)?.keepsCard).toBe('local');
    expect(candidates.find((candidate) => candidate.tabId === 2)?.keepsCard).toBeNull();
  });

  it('preselects the one other tab only when the message plainly means it', async () => {
    const [only] = await otherTabCandidates(
      [tab(1, 'https://active.example/'), tab(2, 'https://ordinary.example/')],
      { activeTabId: 1, windowId: 3, attachedTabIds: [] },
      checks,
    );
    expect(preselectedOtherTab('what is on my other tab?', [only!])?.tabId).toBe(2);
    expect(preselectedOtherTab('compare these tabs', [only!])).toBeNull();
    expect(
      preselectedOtherTab('what is on my other tab?', [only!, { ...only!, tabId: 3 }]),
    ).toBeNull();
  });

  it('renders titles as text, picks on one click, and lets the message go without a tab', () => {
    const onPick = vi.fn();
    const onSkip = vi.fn();
    const row = buildOtherTabsRow(
      [
        {
          tabId: 2,
          windowId: 3,
          url: 'https://ordinary.example/',
          title: '<img src=x onerror=alert(1)>',
          host: 'ordinary.example',
          keepsCard: null,
        },
      ],
      null,
      { group: 'Which tab?', skip: 'Send without a tab', sensitive: 'asks once', local: 'local' },
      { onPick, onSkip },
    );
    document.body.append(row);
    expect(row.querySelector('.sp-other-tabs__question')?.textContent).toBe('Which tab?');
    expect(row.querySelector('img')).toBeNull();
    expect(row.textContent).toContain('<img src=x onerror=alert(1)>');
    (row.querySelector('.sp-other-tab') as HTMLButtonElement).click();
    expect(onPick).toHaveBeenCalledWith([expect.objectContaining({ tabId: 2 })]);
    (row.querySelector('.sp-other-tabs__skip') as HTMLButtonElement).click();
    expect(onSkip).toHaveBeenCalled();
  });
});
