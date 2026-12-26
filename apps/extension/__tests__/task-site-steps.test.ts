// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const run = await vi.hoisted(async () =>
  (await import('./fixtures/scripted-agent-run')).createScriptedAgentRun(),
);

import { runAgentLoop } from '../src/features/computer-use/agentLoop';
import { dropDebuggerHolds } from '../src/features/computer-use/debuggerSession';
import { taskSiteGrants } from '../src/features/computer-use/taskSiteGrants';
import {
  forgetPageWatchTab,
  getPageWatch,
  resumePageWatchAfterNavigation,
  startPageWatch,
  stopPageWatch,
  suspendPageWatchForNavigation,
} from '../src/features/browser-tools/pageWatch';

const TAB = 42;
const SITE = 'https://example.com';
const REPLY = 'reply-of-this-chat';
const send = run.chrome.debugger.sendCommand;
const readTab = run.chrome.tabs.get;
const readStore = run.chrome.storage.local.get;

/** The tab's history: a page before and one after the page the task works on, all of one site. */
let entries: Array<{ id: number; url: string }>;
let at: number;

function allow(task: string): void {
  expect(
    taskSiteGrants.give({
      grantId: `site_once_${crypto.randomUUID()}`,
      task,
      panelId: 'panel',
      origin: SITE,
      tabId: TAB,
      use: 'act',
    }),
  ).not.toBeNull();
}

beforeEach(() => {
  run.reset();
  forgetPageWatchTab(TAB);
  dropDebuggerHolds(TAB);
  entries = ['before', 'page', 'after'].map((path, id) => ({ id, url: `${SITE}/${path}` }));
  at = 1;
  // Nothing is approved for good: no site on the list and no browser-control record.
  run.chrome.storage.local.get = async (keys) => {
    const stored = await readStore(keys);
    delete stored['agi_site_allowlist'];
    delete stored['agi_cu_browser_control_consent'];
    return stored;
  };
  run.chrome.tabs.get = async (id) => ({ id, url: entries[at]!.url });
  run.chrome.debugger.sendCommand = (target, method, params, callback) => {
    if (method === 'Page.getNavigationHistory') return callback({ currentIndex: at, entries });
    if (method === 'Page.navigateToHistoryEntry')
      at = entries.findIndex((entry) => entry.id === params['entryId']);
    send(target, method, params, callback);
  };
});
afterEach(async () => {
  await taskSiteGrants.endAll();
  run.chrome.debugger.sendCommand = send;
  run.chrome.tabs.get = readTab;
  run.chrome.storage.local.get = readStore;
});

const PAGE =
  '<title>Wiki</title><button>Save</button><input aria-label="Name">' +
  '<select aria-label="Size"><option value="s">Small</option><option value="l">Large</option></select>';

/** Every step whose end is checked against the site, with what shows that it was done. */
const STEPS: ReadonlyArray<readonly [name: string, args: Record<string, unknown>, done: string]> = [
  ['click', { index: 1, commits: 'none' }, 'Clicked element [1]'],
  ['press_key', { key: 'Tab', commits: 'none' }, 'Tab'],
  ['type', { index: 2, text: 'Reo', commits: 'none' }, 'Reo'],
  ['select_option', { index: 3, matchBy: 'label', option: 'Large' }, 'Selected option "Large"'],
  ['reload', {}, 'Chrome accepted a reload'],
  ['go_back', {}, `Moved back in the current task tab. Actual URL: ${SITE}/before`],
  ['go_forward', {}, `Moved forward in the current task tab. Actual URL: ${SITE}/after`],
  ['navigate', { url: `${SITE}/after` }, `Navigated to: ${SITE}/after`],
  ['read_dom', {}, 'Wiki'],
];

async function take(
  calls: ReadonlyArray<readonly [string, Record<string, unknown>]>,
  options: Parameters<typeof runAgentLoop>[2] = {},
): Promise<string[]> {
  run.model([...calls.map((call) => ({ calls: [call] })), { text: 'Done.' }]);
  await runAgentLoop('Work on the page', TAB, {
    siteTask: REPLY,
    onBeforeAction: async () => true,
    ...options,
  });
  return run.toolResults(run.requests.at(-1)!);
}

describe('a task on a site allowed only for it', () => {
  it.each(STEPS)('takes the step %s and goes on', async (name, args, done) => {
    run.page(PAGE);
    allow(REPLY);
    const results = await take([[name, args]]);
    expect(results).toHaveLength(1);
    expect(results[0]).toContain(done);
    expect(results[0]).not.toMatch(/Tool error|approved-sites/);
  });

  it('is stopped by the check after a click when the permission belongs to another task', async () => {
    run.page(PAGE);
    allow('reply-of-another-chat');
    await expect(take([['click', { index: 1, commits: 'none' }]])).rejects.toThrow(
      /not on the site allowlist/,
    );
  });
});

describe('the console and network capture of such a task', () => {
  const consoleError = (text: string): void =>
    run.report('Runtime.consoleAPICalled', {
      type: 'error',
      args: [{ type: 'string', value: text }],
    });

  it('is on from the start, and stays on when the page moves within the site', async () => {
    run.page(PAGE);
    allow(REPLY);
    let step = 0;
    const results = await take(
      [
        ['read_console', {}],
        ['read_console', {}],
      ],
      {
        assertOwnership: async () => {
          if (run.requests.length === 0 || step >= run.requests.length) return;
          step = run.requests.length;
          if (step === 2) {
            suspendPageWatchForNavigation(TAB);
            await resumePageWatchAfterNavigation(TAB);
          }
          expect(getPageWatch(TAB)).toMatchObject({ origin: SITE, suspended: false });
          consoleError(`broken ${step}`);
        },
      },
    );
    expect(results[0]).toContain('broken 1');
    expect(results[1]).toContain('broken 2');
  });

  it.each(['read_console', 'read_network'])(
    'says that %s recorded nothing when there was no capture, and records from then on',
    async (tool) => {
      run.page(PAGE);
      allow(REPLY);
      let dropped = false;
      const results = await take(
        [
          [tool, {}],
          [tool, {}],
        ],
        {
          assertOwnership: async () => {
            if (dropped || run.requests.length === 0) return;
            dropped = true;
            forgetPageWatchTab(TAB);
          },
        },
      );
      expect(results[0]).toMatch(/was not being recorded/);
      expect(results[0]).not.toMatch(/No (console messages|network requests) captured/);
      expect(results[1]).toMatch(/No (console messages|network requests) captured/);
    },
  );

  it('ends for a task whose permission ended, and goes on for the one that still has its own', async () => {
    allow(REPLY);
    allow('reply-of-another-chat');
    await startPageWatch(TAB, 'run:one', { task: REPLY });
    await startPageWatch(TAB, 'run:two', { task: 'reply-of-another-chat' });
    await expect(startPageWatch(TAB, 'user', { task: undefined })).rejects.toThrow();
    await taskSiteGrants.endTask(REPLY);
    suspendPageWatchForNavigation(TAB);
    await resumePageWatchAfterNavigation(TAB);
    expect(getPageWatch(TAB)).toMatchObject({ owners: ['run:two'], suspended: false });
    await taskSiteGrants.endTask('reply-of-another-chat');
    suspendPageWatchForNavigation(TAB);
    await resumePageWatchAfterNavigation(TAB);
    expect(getPageWatch(TAB)).toBeNull();
    await stopPageWatch(TAB, 'run:two');
  });
});
