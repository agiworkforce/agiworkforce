// @vitest-environment jsdom

import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getRoutingSlotModel } from '@agiworkforce/types';
import type { Call, Card } from './fixtures/browser-worker';

const worker = await vi.hoisted(async () =>
  (await import('./fixtures/browser-worker')).createBrowserWorker(),
);

vi.mock('../src/features/cloud-bridge/managedChatHandler', async (original) => ({
  ...(await original<object>()),
  executeChromeManagedChat: worker.executeChat,
}));
vi.mock('../src/features/cloud-bridge/freeTrialClient', async (original) => ({
  ...(await original<object>()),
  getManagedModelAccess: worker.modelAccess,
}));

import { BROWSER_TOOL_DEFINITIONS } from '../src/features/computer-use/browserToolDefinitions';
import { OPENED_TAB, PANEL, TAB } from './fixtures/browser-worker';

const WIKI = 'http://wiki.internal';
const OTHER = 'http://other.internal';
const BANK = 'https://www.chase.com';
const SHOP = 'https://shop.example.com';
const CLICK: Call = ['click', { index: 1, commits: 'none' }];

const PAGE =
  '<title>Wiki</title><button>Save</button><input aria-label="Name">' +
  '<select aria-label="Size"><option value="s">Small</option><option value="l">Large</option></select>' +
  '<a href="/after">Next page</a><button>Alpha</button><button>Beta</button>' +
  '<input type="file" aria-label="Resume"><a href="/report.csv" download>Report</a><p>Hello World</p>';

const opens = (site: string): Call => ['open_tab', { url: `${site}/other` }];

/** What the task does with each tool, and what the last result says when it was done. */
const CALLS: Record<string, (site: string) => readonly [calls: Call[], done: string]> = {
  ask_user_to_take_over: () => [[['ask_user_to_take_over', { reason: 'Please look.' }]], 'handed'],
  discover_site_tools: () => [[['discover_site_tools', {}]], '"name":"list_rows"'],
  call_site_tool: () => [
    [
      ['discover_site_tools', {}],
      ['call_site_tool', { name: 'list_rows', arguments: {}, commits: 'none' }],
    ],
    'reported its site tool completed',
  ],
  resize_window: () => [[['resize_window', { width: 900, height: 700 }]], '"width":900'],
  list_tabs: () => [[['list_tabs', {}]], '"tabs":['],
  open_tab: (site) => [[opens(site)], '"action":"open_tab"'],
  switch_tab: (site) => [
    [opens(site), ['switch_tab', { tabId: TAB }]],
    `"action":"switch_tab","affectedTabId":${TAB}`,
  ],
  close_tab: (site) => [
    [opens(site), ['close_tab', { tabId: OPENED_TAB, returnToTabId: TAB }]],
    '"action":"close_tab"',
  ],
  go_back: (site) => [[['go_back', {}]], `Actual URL: ${site}/before`],
  go_forward: (site) => [[['go_forward', {}]], `Actual URL: ${site}/after`],
  reload: (site) => [[['reload', {}]], `Actual URL: ${site}/page`],
  screenshot: () => [[['screenshot', {}]], 'screenshot from step 1 taken'],
  click: () => [[CLICK], 'Clicked element [1]'],
  scroll: () => [[['scroll', { toSelector: 'p' }]], 'Scrolled selector into view'],
  hover: () => [[['hover', { index: 1 }]], 'mouse moved'],
  press_key: () => [[['press_key', { key: 'Tab', commits: 'none' }]], 'Pressed Tab'],
  drag: () => [[['drag', { startIndex: 5, endIndex: 6, commits: 'none' }]], 'Dragged'],
  swipe: () => [
    [['swipe', { startX: 20, startY: 60, endX: 20, endY: 260, commits: 'none' }]],
    'Swiped',
  ],
  type: () => [[['type', { index: 2, text: 'Reo', commits: 'none' }]], 'Sent typing input'],
  read_dom: (site) => [[['read_dom', {}]], `URL: ${site}/page`],
  navigate: (site) => [[['navigate', { url: `${site}/after` }]], `actual URL = ${site}/after`],
  select_option: () => [
    [['select_option', { index: 3, matchBy: 'label', option: 'Large' }]],
    'Selected option "Large"',
  ],
  upload_file: () => [[['upload_file', { index: 7 }]], 'the user declined it'],
  download_file: (site) => [
    [['download_file', { url: `${site}/report.csv` }]],
    'Downloaded report.csv',
  ],
  read_console: () => [[['read_console', {}]], 'No console messages captured'],
  read_network: () => [[['read_network', {}]], 'No network requests captured'],
  wait: () => [[['wait', { text: 'Hello World', seconds: 2 }]], 'it happened'],
  find: () => [[['find', { description: 'Hello' }]], 'Searching for: Hello'],
};

/** Presses whose link leaves the page, which the checks before a press look at. */
const PRESSES: Record<string, readonly [call: Call, done: string]> = {
  'a click on a link': [['click', { index: 4, commits: 'none' }], 'Clicked element [4]'],
  'Enter on a link': [['press_key', { key: 'Enter', index: 4, commits: 'none' }], 'Pressed Enter'],
  'a click on a download link': [['click', { index: 8, commits: 'none' }], 'Clicked element [8]'],
};

beforeAll(async () => {
  worker.modelAccess.mockResolvedValue({
    subscriptionTier: 'max',
    modelIds: [getRoutingSlotModel('browser_dom'), getRoutingSlotModel('computer_use')],
    allowedAutoModes: [],
  });
  await import('../src/background');
  await worker.sleep(20);
});

const tools = BROWSER_TOOL_DEFINITIONS.map((tool) => tool.function.name);
const cardsOf = (cards: readonly Card[]): string[] => cards.map((card) => card.tool);

describe('every browser tool, in the real worker', () => {
  it('has a step written out for each tool, and for nothing else', () => {
    expect(Object.keys(CALLS).sort()).toEqual([...tools].sort());
  });

  it.each(tools)('%s on a local site allowed only for this task', async (name) => {
    const [calls, done] = CALLS[name]!(WIKI);
    const { cards, end, results } = await worker.runTask({
      site: WIKI,
      allowed: 'task',
      calls,
      page: PAGE,
    });
    expect(results.at(-1)).toContain(done);
    expect(end).toBe('completed');
    expect(cardsOf(cards)).toEqual(name === 'upload_file' ? ['upload_file'] : []);
  });

  it.each(Object.entries(PRESSES))(
    '%s on a local site allowed only for this task',
    async (_name, [call, done]) => {
      const { cards, results } = await worker.runTask({
        site: WIKI,
        allowed: 'task',
        calls: [call],
        page: PAGE,
      });
      expect(results.at(-1)).toContain(done);
      expect(cards).toEqual([]);
    },
  );

  // The steps that move the task, and the ones that keep a rule of their own on an approved bank.
  const MOVES = tools.filter((name) => /tab$|^go_|^reload$|^navigate$/u.test(name));
  const ASKS_ON_A_BANK = ['close_tab', 'read_console', 'read_network', 'download_file'];
  it.each([...new Set([...MOVES, ...ASKS_ON_A_BANK])])('%s on an approved bank', async (name) => {
    const [calls, done] = CALLS[name]!(BANK);
    const { cards, results } = await worker.runTask({
      site: BANK,
      allowed: 'good',
      calls,
      page: PAGE,
      address: '93.184.216.34',
    });
    expect(results.at(-1)).toContain(done);
    expect(cardsOf(cards)).toEqual(ASKS_ON_A_BANK.includes(name) ? [name] : []);
    expect(JSON.stringify(cards)).not.toContain('once for this site');
  });

  it('works on two sites that were each allowed for the task', async () => {
    const { cards, end, results } = await worker.runTask({
      site: WIKI,
      allowed: 'task',
      calls: [
        ['navigate', { url: `${OTHER}/x` }],
        ['navigate', { url: `${WIKI}/after` }],
      ],
      beforeTurn: (turn, reply) => (turn === 0 ? worker.allowForTask(reply, OTHER) : undefined),
    });
    expect(results[0]).toContain(`actual URL = ${OTHER}/x`);
    expect(results[1]).toContain(`actual URL = ${WIKI}/after`);
    expect(cards).toEqual([]);
    expect(end).toBe('completed');
  });

  it('goes on when the person allows another site for good on the way', async () => {
    const { cards, end, results } = await worker.runTask({
      site: WIKI,
      allowed: 'task',
      calls: [
        ['navigate', { url: `${OTHER}/x` }],
        ['go_back', {}],
      ],
    });
    expect(cardsOf(cards)).toEqual(['site_access']);
    expect(results[0]).toContain(`actual URL = ${OTHER}/x`);
    expect(results[1]).toContain(`Actual URL: ${WIKI}/before`);
    expect(end).toBe('completed');
  });
});

describe('a move to a bank nobody allowed yet', () => {
  const LINK = `<title>Shop</title><a href="${BANK}/x">Your statements</a>`;
  const MOVES: Record<string, Call> = {
    navigate: ['navigate', { url: `${BANK}/x` }],
    open_tab: ['open_tab', { url: `${BANK}/x` }],
    'a click on a link': CLICK,
  };
  const go = (call: Call, answer: (card: Card) => boolean, mode: 'auto' | 'yolo' = 'auto') =>
    worker.runTask({
      site: SHOP,
      allowed: 'all',
      calls: [call, call],
      page: LINK,
      answer,
      mode,
    });
  const approved = (): unknown => worker.stores['local']!['agi_site_allowlist'];
  const wentToBank = (): boolean =>
    [...worker.tabs.values()].some((tab) => tab.url.startsWith(BANK)) || worker.clicks() > 0;

  it.each(Object.entries(MOVES))('%s shows one card, which names the bank', async (_name, call) => {
    const { cards } = await go(call, () => true);
    expect(cards).toEqual([
      {
        tool: 'site_access',
        title: 'Work on www.chase.com?',
        description: expect.stringContaining('AGI will not ask again for this site'),
        allowLabel: 'Always allow on this site',
      },
    ]);
    expect(approved()).toEqual([BANK]);
    expect(wentToBank()).toBe(true);
  });

  it.each(Object.entries(MOVES))('%s goes nowhere after a no', async (_name, call) => {
    const { cards, end, results } = await go(call, () => false);
    // The model tried twice; the person is asked once.
    expect(cards).toHaveLength(1);
    expect(results).toHaveLength(2);
    for (const result of results) expect(result).toContain('did not allow AGI to work on');
    expect(end).toBe('completed');
    expect(approved()).toEqual([]);
    expect(wentToBank()).toBe(false);
  });

  it.each(['navigate', 'a click on a link'])('%s asks nobody in YOLO', async (name) => {
    const { cards } = await go(MOVES[name]!, () => true, 'yolo');
    expect(cards).toEqual([]);
    expect(approved()).toEqual([]);
    expect(wentToBank()).toBe(false);
  });

  it('is not a question in YOLO once the person allowed the bank for good', async () => {
    const { cards, results } = await worker.runTask({
      site: BANK,
      allowed: 'good',
      mode: 'yolo',
      calls: [['navigate', { url: `${BANK}/x` }]],
    });
    expect(results.at(-1)).toContain(`actual URL = ${BANK}/x`);
    expect(cards).toEqual([]);
  });

  it('names the page it opens when every step is confirmed', async () => {
    const { cards } = await worker.runTask({
      site: SHOP,
      allowed: 'all',
      mode: 'ask',
      calls: [MOVES['navigate']!],
    });
    expect(cards.map((card) => card.title)).toEqual([
      'Work on www.chase.com?',
      'Open www.chase.com?',
    ]);
    expect(JSON.stringify(cards)).not.toContain('once for this site');
  });

  it('still asks before a page that gives another app access, on an approved site', async () => {
    const url = `${WIKI}/oauth/authorize?client_id=abc&redirect_uri=https://x.test&response_type=code`;
    const { cards } = await worker.runTask({
      site: WIKI,
      allowed: 'good',
      calls: [['navigate', { url }]],
    });
    expect(cards.map((card) => card.description)).toEqual([
      'This page grants another app access to an account.',
    ]);
  });
});

describe('choosing a file', () => {
  const upload: Call = ['upload_file', { index: 1 }];
  const FORM = '<title>Apply</title><input type="file" aria-label="Resume">';

  it.each([
    ['this task', WIKI, 'task'],
    ['good', WIKI, 'good'],
    ['all websites', SHOP, 'all'],
  ] as const)('puts the card to the person on a site allowed for %s', async (_n, site, allowed) => {
    const { cards } = await worker.runTask({ site, allowed, calls: [upload], page: FORM });
    expect(cardsOf(cards)).toEqual(['upload_file']);
  });

  it.each(['task', 'good'] as const)(
    "is refused without a card by the organization's upload rule (%s)",
    async (allowed) => {
      const { cards, results } = await worker.runTask({
        site: WIKI,
        allowed,
        calls: [upload],
        page: FORM,
        beforeTurn: () =>
          worker.put({
            agi_admin_site_policy: {
              version: 1,
              blocklist: [{ pattern: WIKI, capabilities: ['upload'] }],
              allowlist: [],
            },
          }),
      });
      expect(cards).toEqual([]);
      expect(results.at(-1)).toMatch(/organization/);
    },
  );
});

describe('a task whose panel closes while a panel in another window stays open', () => {
  const during = async (then: () => unknown) => {
    const result = await worker.runTask({
      site: WIKI,
      allowed: 'task',
      calls: [CLICK, CLICK, CLICK],
      beforeTurn: async (turn) => {
        if (turn !== 1) return;
        then();
        await worker.sleep(50);
      },
    });
    return { ...result, mayAct: await worker.mayAct(result.reply, WIKI) };
  };

  it('stops, and its permission ends, though the worker only hears that the port dropped', async () => {
    let mine!: ReturnType<typeof worker.openPanel>;
    let other!: ReturnType<typeof worker.openPanel>;
    const { end, mayAct } = await during(() => {
      mine = worker.openPanel(PANEL, 7);
      other = worker.openPanel('panel-two', 8);
      mine.close();
    });
    other.close();
    expect(mayAct).toBe(false);
    expect(end).toBe('stopped: site_task_approval_ended');
    expect(worker.clicks()).toBe(1);
  });

  it('goes on when it is the other panel that closes', async () => {
    let mine!: ReturnType<typeof worker.openPanel>;
    const { end, mayAct } = await during(() => {
      mine = worker.openPanel(PANEL, 7);
      worker.openPanel('panel-two', 8).close();
    });
    mine.close();
    expect(mayAct).toBe(true);
    expect(end).toBe('completed');
  });

  it.each(['reconnect', 'drop'] as const)(
    'goes on when the port of its open panel is lost (%s)',
    async (how) => {
      let mine!: ReturnType<typeof worker.openPanel>;
      let other!: ReturnType<typeof worker.openPanel>;
      const { end, mayAct } = await during(() => {
        mine = worker.openPanel(PANEL, 7);
        other = worker.openPanel('panel-two', 8);
        mine[how]();
      });
      mine.close();
      other.close();
      expect(mayAct).toBe(true);
      expect(end).toBe('completed');
    },
  );
});

it('writes each receipt of a task for the account that runs it', async () => {
  const { owner } = await worker.dispatch({ type: 'GET_CLOUD_AUTH_TOKEN', refresh: false });
  let receipts: Array<{ runId: string }> = [];
  const { runId } = await worker.runTask({
    site: WIKI,
    allowed: 'task',
    calls: [CLICK],
    page: PAGE,
    beforeTurn: (turn) => {
      if (turn === 1)
        receipts = worker.stores['local']!['agi_automation_audit_outbox'] as typeof receipts;
    },
  });
  expect(receipts.filter((receipt) => receipt.runId === runId)).toMatchObject([
    { action: 'click', ownerAccountId: (owner as { accountId: string }).accountId },
  ]);
});

it('says that the account changed when a task on a site allowed for it stops for that', async () => {
  const { end } = await worker.runTask({
    site: WIKI,
    allowed: 'task',
    calls: [CLICK, CLICK],
    beforeTurn: async (turn) => {
      if (turn !== 1) return;
      const { owner } = await worker.dispatch({ type: 'GET_CLOUD_AUTH_TOKEN', refresh: false });
      void worker.dispatch({ type: 'MANAGED_CLOUD_AUTH_CHANGED', previousOwner: owner });
      await worker.sleep(30);
    },
  });
  expect(end).toBe('stopped: account_changed');
});
