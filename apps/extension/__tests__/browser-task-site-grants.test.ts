import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  siteTaskOf,
  TASK_SITE_GRANT_MAX_MS,
  TASK_SITE_GRANT_RENEWAL_MS,
  TaskSiteGrants,
} from '../src/features/computer-use/taskSiteGrants';
import {
  ComputerUseRunCoordinator,
  ComputerUseSlotQueue,
} from '../src/features/computer-use/runOwnership';

const SITE = 'http://intranet.test:4180';
const ELSEWHERE = 'https://elsewhere.example/page';
type Chat = 'A' | 'B' | 'C';
const TAB: Record<Chat, number> = { A: 1, B: 2, C: 3 };
const replyOf = (chat: Chat): string => `reply-${chat}`;
const runOf = (chat: Chat): string => `cu_run_${chat}`;

/** Chats that were each allowed the same site, with the real run records and line for a free slot. */
class World {
  readonly grants = new TaskSiteGrants();
  readonly runs = new ComputerUseRunCoordinator();
  readonly slots: ComputerUseSlotQueue;
  readonly ended: string[] = [];

  constructor(
    readonly chats: readonly Chat[],
    slots = 3,
  ) {
    this.slots = new ComputerUseSlotQueue(() => slots);
    this.grants.connect({
      goesOn: (task) =>
        this.chats.some(
          (chat) =>
            replyOf(chat) === task &&
            (this.runs.isAtWork(runOf(chat)) || this.slots.position(runOf(chat)) > 0),
        ),
      ended: (grant) => void this.ended.push(grant.task),
    });
  }

  allow(chat: Chat): void {
    const granted = this.grants.give({
      grantId: `site_once_grant-of-${chat}`,
      task: replyOf(chat),
      panelId: chat === 'C' ? 'panel-2' : 'panel-1',
      origin: SITE,
      tabId: TAB[chat],
      use: 'act',
    });
    expect(granted, chat).not.toBeNull();
  }

  start(chat: Chat): void {
    void this.slots.acquire(runOf(chat)).then(
      () => {
        this.runs.begin({
          runId: runOf(chat),
          generation: 1,
          tabId: TAB[chat],
          tabIntentUrl: `${SITE}/${chat}`,
          authOwner: { accountId: 'account', authIncarnation: 'session' },
          credential: 'token',
          siteTask: siteTaskOf({
            runId: runOf(chat),
            callerHandoff: { streamId: replyOf(chat) },
          }),
        });
      },
      () => undefined,
    );
  }

  finish(chat: Chat): void {
    this.runs.finish(this.runs.get(runOf(chat))!);
    this.slots.release(runOf(chat));
  }

  report(...chats: Chat[]): void {
    for (const chat of chats) this.runs.noteReport(this.runs.get(runOf(chat))!);
  }

  allowed(): string {
    return this.chats.filter((chat) => this.grants.covers(replyOf(chat), SITE)).join('');
  }
}

const worlds: World[] = [];
function world(chats: readonly Chat[], slots?: number): World {
  const made = new World(chats, slots);
  worlds.push(made);
  return made;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(async () => {
  await Promise.all(worlds.splice(0).map((made) => made.grants.endAll()));
  vi.useRealTimers();
});

const minutes = (count: number): Promise<unknown> => vi.advanceTimersByTimeAsync(count * 60_000);

/** What happens to one chat, and which chats are still allowed the site after it (C only with three). */
const EVENTS: ReadonlyArray<
  readonly [event: string, act: (w: World) => unknown, two: string, three: string]
> = [
  ['nothing happens', () => undefined, 'AB', 'ABC'],
  ['the reply of B ends', (w) => w.grants.endTask(replyOf('B')), 'A', 'AC'],
  ['the reply of A ends', (w) => w.grants.endTask(replyOf('A')), 'B', 'BC'],
  ['the task of B ends and its reply goes on', (w) => w.finish('B'), 'AB', 'ABC'],
  ['B starts a second task in its reply', (w) => (w.finish('B'), w.start('B')), 'AB', 'ABC'],
  [
    'A is paused for the person and goes on',
    async (w) => {
      const lease = w.runs.get(runOf('A'))!;
      w.runs.beginTakeover(lease, 'code');
      await minutes(14);
      w.runs.endTakeover(lease);
    },
    'AB',
    'ABC',
  ],
  [
    'the tab of A shows another site while A works',
    (w) => w.grants.tabMoved(TAB.A, ELSEWHERE),
    'AB',
    'ABC',
  ],
  [
    'the tab of A shows another site after its task ended',
    (w) => (w.finish('A'), w.grants.tabMoved(TAB.A, ELSEWHERE)),
    'B',
    'BC',
  ],
  [
    'the tab of A closes after its task ended',
    (w) => (w.finish('A'), w.grants.tabMoved(TAB.A)),
    'B',
    'BC',
  ],
  [
    'the tab of A opens another page of the site after its task ended',
    (w) => (w.finish('A'), w.grants.tabMoved(TAB.A, `${SITE}/next`)),
    'AB',
    'ABC',
  ],
  ['the person blocks the site', (w) => w.grants.endSites((origin) => origin === SITE), '', ''],
  ['the person blocks another site', (w) => w.grants.endSites((o) => o === ELSEWHERE), 'AB', 'ABC'],
  ['the panel of A and B closes', (w) => w.grants.endPanel('panel-1'), '', 'C'],
  ['the last panel closes, or the account changes', (w) => w.grants.endAll(), '', ''],
  [
    'an hour passes and only A reports steps',
    async (w) => {
      for (let ten = 0; ten < 6; ten += 1) {
        w.report('A');
        await minutes(10);
      }
    },
    'A',
    'A',
  ],
  [
    'an hour passes with A paused and B silent',
    async (w) => {
      w.runs.beginTakeover(w.runs.get(runOf('A'))!, 'code');
      await minutes(60);
    },
    'A',
    'A',
  ],
];

const ORDERS: ReadonlyArray<readonly Chat[]> = [
  ['A', 'B'],
  ['B', 'A'],
  ['A', 'B', 'C'],
  ['C', 'B', 'A'],
  ['B', 'C', 'A'],
];

describe('a site allowed for one task belongs to that task', () => {
  describe.each(ORDERS.map((order) => [order.join(', then '), order] as const))(
    'allowed and started in the order %s',
    (_name, order) => {
      it.each(EVENTS)('%s', async (_event, act, two, three) => {
        const w = world([...order].sort() as Chat[]);
        for (const chat of order) w.allow(chat);
        // Started the other way round: the first to start must not get what another chat was given.
        for (const chat of [...order].reverse()) w.start(chat);
        await minutes(0);
        await act(w);
        await minutes(0);
        const expected = order.length === 2 ? two : three;
        expect(w.allowed()).toBe(expected);
        expect(w.ended.sort().join()).toBe(
          w.chats
            .filter((chat) => !expected.includes(chat))
            .map(replyOf)
            .join(),
        );
      });
    },
  );

  it('waits in line without losing what it was allowed', async () => {
    const w = world(['A', 'B', 'C'], 1);
    for (const chat of w.chats) w.allow(chat);
    for (const chat of w.chats) w.start(chat);
    await minutes(0);
    for (let ten = 0; ten < 6; ten += 1) {
      w.report('A');
      await minutes(10);
    }
    expect(w.allowed()).toBe('ABC');
    w.finish('A');
    await minutes(0);
    expect(w.runs.get(runOf('B'))).not.toBeNull();
    expect(w.slots.position(runOf('C'))).toBe(1);
    await minutes(20);
    // A has no task left and B said nothing for a quarter of an hour; C still waits for its turn.
    expect(w.allowed()).toBe('C');
  });

  it('is not renewed by a task of another chat, however long that one works', async () => {
    const w = world(['A', 'B']);
    w.allow('B');
    w.start('A');
    await minutes(0);
    w.report('A');
    await vi.advanceTimersByTimeAsync(TASK_SITE_GRANT_MAX_MS - 1);
    expect(w.allowed()).toBe('B');
    await vi.advanceTimersByTimeAsync(1);
    expect(w.allowed()).toBe('');
  });

  it('ends within about a minute of its own task, once past the half hour', async () => {
    const w = world(['A']);
    w.allow('A');
    w.start('A');
    await minutes(0);
    for (let ten = 0; ten < 4; ten += 1) {
      w.report('A');
      await minutes(10);
    }
    expect(w.allowed()).toBe('A');
    w.finish('A');
    await vi.advanceTimersByTimeAsync(TASK_SITE_GRANT_RENEWAL_MS + 6_000);
    expect(w.allowed()).toBe('');
  });

  it('counts for a caller that names the owner, and for no one else', async () => {
    const { grants } = world([]);
    grants.give({ ...ASKED, task: 'reply-A' });
    expect(grants.covers('reply-A', `${SITE}/any/page`)).toBe(true);
    expect(grants.covers('reply-B', SITE)).toBe(false);
    expect(grants.covers(undefined, SITE)).toBe(false);
    expect(grants.covers('reply-A', 'https://intranet.test:4180')).toBe(false);
    expect(grants.sitesOf('reply-A')).toEqual([SITE]);
    expect(grants.sitesOf(undefined)).toEqual([]);
    // A restarted worker starts with an empty book.
    expect(new TaskSiteGrants().covers('reply-A', SITE)).toBe(false);
  });

  it('never turns reading into acting', () => {
    const { grants } = world([]);
    grants.give({ ...ASKED, task: 'reply-A', use: 'read' });
    expect(grants.covers('reply-A', SITE, 'read')).toBe(true);
    expect(grants.covers('reply-A', SITE, 'act')).toBe(false);
    expect(grants.sitesOf('reply-A')).toEqual([]);
  });

  it('names a run by the reply that started it, or by itself', () => {
    expect(siteTaskOf({ runId: 'cu_run_1', callerHandoff: { streamId: 'reply-A' } })).toBe(
      'reply-A',
    );
    expect(siteTaskOf({ runId: 'cu_run_1' })).toBe('cu_run_1');
  });

  it.each([
    ['no task', { task: undefined }],
    ['an empty task', { task: '' }],
    ['no panel', { panelId: undefined }],
    ['no tab', { tabId: undefined }],
    ['a page that is no website', { origin: 'chrome://settings' }],
    ['a made-up id', { grantId: 'bad id' }],
    ['no use', { use: undefined }],
  ])('refuses an answer with %s', (_name, wrong) => {
    const { grants } = world([]);
    expect(grants.give({ ...ASKED, task: 'reply-A', ...wrong })).toBeNull();
    expect(grants.sitesHeld()).toEqual([]);
  });

  it('refuses an id that is already in use', () => {
    const { grants } = world([]);
    expect(grants.give({ ...ASKED, task: 'reply-A' })).not.toBeNull();
    expect(grants.give({ ...ASKED, task: 'reply-B' })).toBeNull();
    expect(grants.covers('reply-B', SITE)).toBe(false);
  });

  it("hands Chrome's access on to the last task that needs the site", async () => {
    const grants = new TaskSiteGrants();
    const ended = vi.fn();
    grants.connect({ goesOn: () => false, ended });
    grants.give({ ...ASKED, task: 'reply-A', hostPermissionAdded: true });
    grants.give({ ...ASKED, grantId: 'site_once_grant-two', task: 'reply-B' });
    await grants.endTask('reply-A');
    expect(ended.mock.calls[0]![1]).toMatchObject({ task: 'reply-B' });
    await grants.endTask('reply-B');
    expect(ended.mock.calls[1]).toEqual([
      expect.objectContaining({ task: 'reply-B', hostPermissionAdded: true }),
      null,
    ]);
  });

  it('waits for the cleanup of what ended, even when it fails', async () => {
    const grants = new TaskSiteGrants();
    let finish: () => void = () => undefined;
    grants.connect({
      goesOn: () => false,
      ended: ({ task }) =>
        task === 'reply-A'
          ? Promise.reject(new Error('no storage'))
          : new Promise<void>((resolve) => (finish = resolve)),
    });
    grants.give({ ...ASKED, task: 'reply-A' });
    grants.give({ ...ASKED, grantId: 'site_once_grant-two', task: 'reply-B' });
    void grants.endAll();
    expect(grants.sitesHeld()).toEqual([]);
    const settled = vi.fn();
    void grants.settled().then(settled);
    await minutes(0);
    expect(settled).not.toHaveBeenCalled();
    finish();
    await minutes(0);
    expect(settled).toHaveBeenCalled();
  });
});

const ASKED = {
  grantId: 'site_once_grant-one',
  panelId: 'panel-1',
  origin: SITE,
  tabId: 1,
  use: 'act',
} as const;
