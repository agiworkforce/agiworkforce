import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settleAutomationAttempt } from '@agiworkforce/types';
import {
  CLICK_DOWNLOAD_WATCH_MS,
  describeDownloadOutcomes,
  watchClickDownloads,
  type ClickDownloadApi,
} from '../src/features/computer-use/clickDownloadWatch';

type TabAuthorityModule = typeof import('../src/features/browser-tools/tabAuthority');
type CdpDriverModule = typeof import('../src/features/computer-use/cdpDriver');
type CloudAgentClientModule = typeof import('../src/features/computer-use/cloudAgentClient');
type PageWatchModule = typeof import('../src/features/browser-tools/pageWatch');
type AutomationAuditModule = typeof import('../src/features/observability/automationAudit');

const harness = vi.hoisted(() => ({
  cloud: vi.fn(),
  kind: 'download' as 'download' | 'navigation' | 'none',
  submitsForm: false,
  pageUrl: 'https://example.com/page',
  clicked: vi.fn(),
}));
vi.mock('../src/features/browser-tools/tabAuthority', async (importOriginal) => ({
  ...(await importOriginal<TabAuthorityModule>()),
  authorizeBrowserToolTab: vi.fn(async (tabId: number) => ({
    tabId,
    url: 'https://example.com/page',
    origin: 'https://example.com',
  })),
}));
vi.mock('../src/features/computer-use/cdpDriver', async (importOriginal) => ({
  ...(await importOriginal<CdpDriverModule>()),
  ensureOnDetachListener: vi.fn(),
  registerActiveTab: vi.fn(),
  unregisterActiveTab: vi.fn(),
  waitForStable: vi.fn(async () => undefined),
  assertDestinationAllowlisted: vi.fn(async () => undefined),
  screenshot: vi.fn(async () => 'test-png'),
  getPageContent: vi.fn(async () => 'URL: https://example.com/page'),
  getTargetSignature: vi.fn(async () => 'a||||Quarterly report'),
  // These tests are about the focused control and the download, not about taking payment.
  pageHasPaymentSignal: vi.fn(async () => false),
  inspectActivation: vi.fn(async () => ({
    url: null,
    kind: harness.kind,
    method: null,
    submitsForm: harness.submitsForm,
  })),
  readInteractionState: vi.fn(async () => ({})),
  getTargetControlState: vi.fn(async () => null),
  click: vi.fn(async () => {
    harness.clicked();
    return { x: 1, y: 1 };
  }),
}));
vi.mock('../src/features/computer-use/cloudAgentClient', async (importOriginal) => ({
  ...(await importOriginal<CloudAgentClientModule>()),
  resolveGatewayBase: vi.fn(async () => 'https://gateway.example.test'),
  callCloud: harness.cloud,
}));
vi.mock('../src/features/browser-tools/pageWatch', async (importOriginal) => ({
  ...(await importOriginal<PageWatchModule>()),
  startPageWatch: vi.fn(async () => undefined),
  stopPageWatch: vi.fn(async () => undefined),
}));
vi.mock('../src/features/observability/automationAudit', async (importOriginal) => ({
  ...(await importOriginal<AutomationAuditModule>()),
  recordAutomationAction: vi.fn(
    async (
      attempt: Parameters<typeof settleAutomationAttempt>[0],
      settlement: Parameters<typeof settleAutomationAttempt>[1],
    ) => settleAutomationAttempt(attempt, settlement),
  ),
}));

const { runAgentLoop } = await import('../src/features/computer-use/agentLoop');

function clickThenFinish(): void {
  harness.cloud
    .mockResolvedValueOnce({
      message: {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'click-call',
            type: 'function',
            function: { name: 'click', arguments: '{"index":1}' },
          },
        ],
      },
      isDone: false,
      tokensUsed: 1,
    })
    .mockResolvedValueOnce({
      message: { role: 'assistant', content: 'Done.' },
      isDone: true,
      tokensUsed: 1,
    });
}

const downloadsApi = {
  onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
  onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
};

beforeEach(() => {
  downloadsApi.onCreated.addListener.mockClear();
  harness.cloud.mockReset();
  harness.clicked.mockReset();
  harness.kind = 'download';
  harness.submitsForm = false;
  harness.pageUrl = 'https://example.com/page';
  vi.stubGlobal('chrome', {
    tabs: { get: vi.fn(async () => ({ id: 7, url: harness.pageUrl })) },
    runtime: { lastError: null },
    downloads: downloadsApi,
    storage: {
      session: { get: vi.fn(async () => ({})), set: vi.fn(async () => undefined) },
      local: {
        get: vi.fn(async () => ({ agi_site_allowlist: ['https://example.com'] })),
        set: vi.fn(async () => undefined),
      },
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a click that starts a download asks first (EXT-DOWNLOAD-CLICK-APPROVAL-01)', () => {
  it('asks with the download reason and does not click when the user declines', async () => {
    clickThenFinish();
    const onBeforeAction = vi.fn(async () => false);

    await runAgentLoop('Get the report', 7, {
      runId: 'download-click-run',
      maxSteps: 3,
      onBeforeAction,
      resolveOwnedCredential: async () => 'test-token',
      assertOwnership: async () => undefined,
    });

    expect(onBeforeAction).toHaveBeenCalledWith(
      'click',
      { index: 1 },
      undefined,
      expect.objectContaining({ alwaysAsk: true, reason: 'download' }),
    );
    expect(harness.clicked).not.toHaveBeenCalled();
  });

  it('refuses the click outright when nobody can be asked', async () => {
    clickThenFinish();

    const result = await runAgentLoop('Get the report', 7, {
      runId: 'download-click-unwatched',
      maxSteps: 3,
      resolveOwnedCredential: async () => 'test-token',
      assertOwnership: async () => undefined,
    });

    expect(harness.clicked).not.toHaveBeenCalled();
    expect(result.history.find((message) => message.role === 'tool')?.content).toContain('ownload');
  });

  it('tells the model, in YOLO, that a form submit is left to the person and cannot be approved there', async () => {
    harness.kind = 'none';
    harness.submitsForm = true;
    harness.pageUrl = 'https://example.com/contact';
    clickThenFinish();

    const result = await runAgentLoop('Fill the form, then submit it', 7, {
      runId: 'yolo-submit-run',
      maxSteps: 3,
      unattended: true,
      onBeforeAction: async () => false,
      resolveOwnedCredential: async () => 'test-token',
      assertOwnership: async () => undefined,
    });

    const said = String(result.history.find((message) => message.role === 'tool')?.content);
    expect(harness.clicked).not.toHaveBeenCalled();
    // It must not read as a request awaiting approval: YOLO has no way to show one.
    expect(said).toContain('left to the person');
    expect(said).toContain('Do not offer to try again once it is approved');
    expect(said).toContain('Auto does a step like this after one confirmation');
  });

  it('does not ask for a click that only navigates', async () => {
    harness.kind = 'navigation';
    clickThenFinish();
    const onBeforeAction = vi.fn(async () => true);

    await runAgentLoop('Open the report page', 7, {
      runId: 'plain-click-run',
      maxSteps: 3,
      onBeforeAction,
      resolveOwnedCredential: async () => 'test-token',
      assertOwnership: async () => undefined,
    });

    expect(onBeforeAction).toHaveBeenCalledWith('click', { index: 1 }, undefined, {
      alwaysAsk: false,
    });
    expect(harness.clicked).toHaveBeenCalled();
  });

  it('hands over a plain button that submits a checkout form, even when nothing names it a purchase', async () => {
    harness.kind = 'none';
    harness.submitsForm = true;
    harness.pageUrl = 'https://example.com/checkout/review';
    clickThenFinish();
    const onBeforeAction = vi.fn(async () => false);

    await runAgentLoop('Continue the order', 7, {
      runId: 'checkout-submit-run',
      maxSteps: 3,
      onBeforeAction,
      resolveOwnedCredential: async () => 'test-token',
      assertOwnership: async () => undefined,
    });

    // On a checkout page a submit that no routine word names is the purchase: it is handed to the
    // person, never put to a card whose Allow would press it.
    expect(onBeforeAction).not.toHaveBeenCalled();
    expect(harness.clicked).not.toHaveBeenCalled();
  });

  it('holds a click that was allowed to the download rule while it runs', async () => {
    harness.kind = 'none';
    clickThenFinish();

    await runAgentLoop('Open the report page', 7, {
      runId: 'watched-click-run',
      maxSteps: 3,
      onBeforeAction: async () => true,
      resolveOwnedCredential: async () => 'test-token',
      assertOwnership: async () => undefined,
    });

    expect(downloadsApi.onCreated.addListener).toHaveBeenCalledTimes(1);
  });
});

function fakeDownloads(items: Record<number, Partial<chrome.downloads.DownloadItem>> = {}) {
  type Created = (item: chrome.downloads.DownloadItem) => void;
  type Changed = (delta: chrome.downloads.DownloadDelta) => void;
  const created = new Set<Created>();
  const changed = new Set<Changed>();
  const api: ClickDownloadApi & { cancel: ReturnType<typeof vi.fn> } = {
    onCreated: {
      addListener: (listener) => created.add(listener),
      removeListener: (listener) => created.delete(listener),
    },
    onChanged: {
      addListener: (listener) => changed.add(listener),
      removeListener: (listener) => changed.delete(listener),
    },
    search: vi.fn(async ({ id }) => [{ id, state: 'in_progress', ...items[id] }] as never),
    cancel: vi.fn(async () => undefined),
    removeFile: vi.fn(async () => undefined),
    erase: vi.fn(async () => []),
  };
  return {
    api,
    created,
    changed,
    start(item: Partial<chrome.downloads.DownloadItem> & { id: number }) {
      items[item.id] = { state: 'in_progress', ...item };
      for (const listener of [...created])
        listener(items[item.id] as chrome.downloads.DownloadItem);
    },
    redirect(id: number, finalUrl: string) {
      for (const listener of [...changed])
        listener({ id, finalUrl: { current: finalUrl } } as never);
    },
  };
}

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 20; turn++) await Promise.resolve();
};

describe('watchClickDownloads holds a click download to the download rule', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const allowOnly = (host: string) => async (url: string) => new URL(url).hostname === host;
  const owner = () => Promise.resolve(['https://example.com/page']);

  it('cancels, and never deletes, a download whose address the rule refuses', async () => {
    const downloads = fakeDownloads();
    watchClickDownloads({
      ownerPageUrls: owner,
      allowed: allowOnly('example.com'),
      downloads: downloads.api,
    });

    downloads.start({
      id: 5,
      url: 'https://files.evil.test/a.zip',
      referrer: 'https://example.com/page',
    });
    await settle();

    expect(downloads.api.cancel).toHaveBeenCalledWith(5);
    expect(downloads.api.removeFile).not.toHaveBeenCalled();
    // The entry stays in Chrome's list as interrupted, so nothing is dropped silently.
    expect(downloads.api.erase).not.toHaveBeenCalled();
  });

  it('cancels a download that redirects to a refused address after it started', async () => {
    const downloads = fakeDownloads();
    watchClickDownloads({
      ownerPageUrls: owner,
      allowed: allowOnly('example.com'),
      downloads: downloads.api,
    });

    downloads.start({
      id: 6,
      url: 'https://example.com/a.zip',
      referrer: 'https://example.com/page',
    });
    await settle();
    expect(downloads.api.cancel).not.toHaveBeenCalled();

    downloads.redirect(6, 'https://files.evil.test/a.zip');
    await settle();

    expect(downloads.api.cancel).toHaveBeenCalledWith(6);
  });

  it('leaves an allowed download alone', async () => {
    const downloads = fakeDownloads();
    watchClickDownloads({
      ownerPageUrls: owner,
      allowed: allowOnly('example.com'),
      downloads: downloads.api,
    });

    downloads.start({
      id: 7,
      url: 'https://example.com/a.zip',
      referrer: 'https://example.com/page',
    });
    await settle();

    expect(downloads.api.cancel).not.toHaveBeenCalled();
  });

  it('judges a download no page referred (rel=noreferrer, no-referrer policy) by its own address', async () => {
    const downloads = fakeDownloads();
    watchClickDownloads({
      ownerPageUrls: owner,
      allowed: allowOnly('example.com'),
      onForeignStopped: () => undefined,
      downloads: downloads.api,
    });

    downloads.start({ id: 8, url: 'https://files.evil.test/a.zip', referrer: '' });
    downloads.start({ id: 9, url: 'https://example.com/b.zip', referrer: '' });
    downloads.start({
      id: 10,
      url: 'https://files.evil.test/c.zip',
      referrer: 'https://other.example/page',
    });
    await settle();

    expect(downloads.api.cancel).toHaveBeenCalledWith(8);
    expect(downloads.api.cancel).toHaveBeenCalledWith(10);
    expect(downloads.api.cancel).not.toHaveBeenCalledWith(9);
  });

  it('judges a download by the page that referred it, whichever page that is', async () => {
    const downloads = fakeDownloads();
    // The referrer is not one of the task pages and is the only address the rule would refuse: every
    // download in the window is the task's, so the referrer is one of the addresses it touches.
    watchClickDownloads({
      ownerPageUrls: owner,
      allowed: async (url) => new URL(url).origin !== 'https://other.example',
      downloads: downloads.api,
    });

    downloads.start({
      id: 11,
      url: 'https://example.com/d.zip',
      referrer: 'https://other.example/page',
    });
    await settle();

    expect(downloads.api.cancel).toHaveBeenCalledWith(11);
  });

  it('stops watching once the window closes', async () => {
    const downloads = fakeDownloads();
    watchClickDownloads({
      ownerPageUrls: owner,
      allowed: async () => false,
      downloads: downloads.api,
    });
    expect(downloads.created.size).toBe(1);

    await vi.advanceTimersByTimeAsync(CLICK_DOWNLOAD_WATCH_MS);

    expect(downloads.created.size).toBe(0);
  });
});

// The model used to be told only that it clicked, so a finished download was reported as
// "couldn't confirm the saved file name".
describe('the outcome of a download a click started is part of the click result', () => {
  it('names the file Chrome saved, with its size, once Chrome says it is complete', async () => {
    harness.kind = 'download';
    clickThenFinish();
    const item = {
      id: 41,
      referrer: 'https://example.com/page',
      url: 'http://files.example.com/files/quarterly-sales.csv',
      finalUrl: 'http://files.example.com/files/quarterly-sales.csv',
      filename: '/Users/someone/Downloads/quarterly-sales.csv',
      state: 'complete',
      paused: false,
      fileSize: 182,
      bytesReceived: 182,
      totalBytes: 182,
      exists: true,
    };
    const search = vi.fn(async () => [item]);
    Object.assign(downloadsApi, { search });
    harness.clicked.mockImplementation(() => {
      const listener = downloadsApi.onCreated.addListener.mock.calls.at(-1)?.[0] as
        ((created: typeof item) => void) | undefined;
      listener?.({ ...item, state: 'in_progress', filename: '' });
    });

    const result = await runAgentLoop('Download the quarterly sales CSV', 7, {
      runId: 'download-outcome-run',
      maxSteps: 3,
      onBeforeAction: async () => true,
      resolveOwnedCredential: async () => 'test-token',
      assertOwnership: async () => undefined,
    });

    const said = String(result.history.find((message) => message.role === 'tool')?.content);
    expect(said).toContain('saved as quarterly-sales.csv (182 bytes)');
    // Only the file name: the person's folder is not handed to the model.
    expect(said).not.toContain('/Users/someone');
    Reflect.deleteProperty(downloadsApi, 'search');
  });
});

describe('a download the person started elsewhere is not reported to the model', () => {
  it('leaves out a file neither referred by nor served from the task page', async () => {
    harness.kind = 'download';
    clickThenFinish();
    const item = {
      id: 42,
      referrer: 'https://bank.example.org/statements',
      url: 'https://bank.example.org/statement-2026-11.pdf',
      finalUrl: 'https://bank.example.org/statement-2026-11.pdf',
      filename: '/Users/someone/Downloads/statement-2026-11.pdf',
      state: 'complete',
      paused: false,
      fileSize: 9000,
      bytesReceived: 9000,
      totalBytes: 9000,
      exists: true,
    };
    Object.assign(downloadsApi, { search: vi.fn(async () => [item]) });
    harness.clicked.mockImplementation(() => {
      const listener = downloadsApi.onCreated.addListener.mock.calls.at(-1)?.[0] as
        ((created: typeof item) => void) | undefined;
      listener?.(item);
    });

    const result = await runAgentLoop('Download the quarterly sales CSV', 7, {
      runId: 'download-foreign-run',
      maxSteps: 3,
      onBeforeAction: async () => true,
      resolveOwnedCredential: async () => 'test-token',
      assertOwnership: async () => undefined,
    });

    const said = String(result.history.find((message) => message.role === 'tool')?.content);
    expect(said).not.toContain('statement-2026-11.pdf');
    Reflect.deleteProperty(downloadsApi, 'search');
  });
});

describe('describeDownloadOutcomes', () => {
  const api = (items: Array<Partial<chrome.downloads.DownloadItem>>) =>
    ({
      search: vi.fn(async ({ id }: { id: number }) => items.filter((i) => i.id === id)),
    }) as unknown as ClickDownloadApi;

  it('reports a failure, a pause for the person, an unfinished file and a lost record honestly', async () => {
    const lines = await describeDownloadOutcomes([1, 2, 3, 4], {
      downloads: api([
        { id: 1, state: 'interrupted', error: 'NETWORK_FAILED', filename: '/d/a.csv' },
        { id: 2, state: 'in_progress', paused: true, filename: '/d/b.exe' },
        {
          id: 3,
          state: 'in_progress',
          paused: false,
          filename: '/d/c.zip',
          bytesReceived: 10,
          totalBytes: 99,
        },
      ]),
      timeoutMs: 0,
    });
    expect(lines[0]).toBe('Chrome did not finish the download of a.csv: NETWORK_FAILED.');
    // Nothing asks about this one any more, so no card is promised.
    expect(lines[1]).toBe(
      "The download of b.exe is paused in the person's downloads and is not finished.",
    );
    expect(lines[2]).toContain('still in progress (10 of 99 bytes');
    expect(lines[2]).toContain('not confirmed finished');
    expect(lines[3]).toContain('no longer has a record');
  });
});
