import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type CsrfModule = typeof import('@/lib/client/csrf');
type NavigationModule = typeof import('next/navigation');

const navigation = vi.hoisted(() => ({ search: '', replace: vi.fn() }));

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  useRouter: () => ({ replace: navigation.replace }),
  usePathname: () => '/admin/improvement',
  useSearchParams: () => new URLSearchParams(navigation.search),
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  getCsrfToken: async () => 'token',
  addCsrfHeaders: async (headers: Record<string, string>) => ({ ...headers, 'x-csrf-token': 't' }),
}));

import ImprovementConsole from '../components/ImprovementConsole';
import {
  AGENT,
  APPROVAL,
  CEO,
  FIX,
  HEAD,
  ISSUE,
  ISSUE_ID,
  ISSUE_ROW,
  OVERVIEW,
  READER,
  REPORT,
  SUPPORT,
  TASK,
  consoleServer,
  json,
  renderConsole,
} from './ConsoleFixtures';

const EMPTY_APPROVALS = { pending: [], decided: [], deployments: [] };

function open(
  search: string,
  answers: Record<string, () => Response> = {},
  viewer: typeof CEO = CEO,
) {
  navigation.search = search;
  const server = consoleServer({
    'GET ': () => json(OVERVIEW),
    'GET /approvals': () => json(EMPTY_APPROVALS),
    ...answers,
  });
  vi.stubGlobal('fetch', vi.fn(server.fetchMock));
  renderConsole(<ImprovementConsole viewer={viewer} />);
  return server;
}

beforeEach(() => {
  navigation.replace.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the improvement console', () => {
  it('opens on what needs the person, with the engine’s state and the way to pause it', async () => {
    open('');
    const item = await screen.findByRole('link', { name: /past the reply deadline/ });
    expect(item.getAttribute('href')).toBe('/admin/support?view=overdue');
    expect(screen.getByRole('link', { name: 'Pause everything' }).getAttribute('href')).toBe(
      '/admin#features',
    );
    expect(screen.getByText(/Every merge waits for a person/)).toBeTruthy();
    // Less than a cent is said, and no data is not a zero.
    expect(screen.getByText('Under $0.01')).toBeTruthy();
    expect(screen.getByText('No data yet')).toBeTruthy();
  });

  it('says that nothing happens while it is off, and offers no switch to who may not use it', async () => {
    open(
      '',
      {
        'GET ': () =>
          json({ ...OVERVIEW, attention: [], engine: { ...OVERVIEW.engine, enabled: false } }),
      },
      {
        ...READER,
        switchHref: null,
      },
    );
    expect(await screen.findByText(/Reports are still stored/)).toBeTruthy();
    expect(screen.getByText('Nothing needs you right now.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Switch it on' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Reports' })).toBeNull();
  });

  it('offers the switch-off to who may stop agents, and the switch-on to the CEO alone', async () => {
    const off = () =>
      json({ ...OVERVIEW, attention: [], engine: { ...OVERVIEW.engine, enabled: false } });
    const engineer = { ...CEO, userId: 'user_engineer', mayConfigure: false };
    open('', { 'GET ': off }, engineer);
    expect(await screen.findByText(/Only the CEO can switch it on/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Switch it on' })).toBeNull();
    cleanup();
    open('', {}, engineer);
    expect(await screen.findByRole('link', { name: 'Pause everything' })).toBeTruthy();
    cleanup();
    open('', { 'GET ': off });
    expect(await screen.findByRole('link', { name: 'Switch it on' })).toBeTruthy();
  });

  it('moves between its parts with the arrow keys', async () => {
    open('');
    const first = await screen.findByRole('tab', { name: /Needs you/ });
    expect(first.getAttribute('aria-selected')).toBe('true');
    expect(first.getAttribute('tabindex')).toBe('0');
    expect(screen.getByRole('tab', { name: 'Problems' }).getAttribute('tabindex')).toBe('-1');
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(navigation.replace).toHaveBeenCalledWith('/admin/improvement?section=problems', {
      scroll: false,
    });
    fireEvent.keyDown(first, { key: 'End' });
    expect(navigation.replace).toHaveBeenLastCalledWith('/admin/improvement?section=agents', {
      scroll: false,
    });
  });

  it('shows why a part could not be loaded and loads it again', async () => {
    let failing = true;
    open('section=approvals', {
      'GET /approvals': () =>
        failing
          ? json({ error: { message: 'The database is away.' } }, 503)
          : json(EMPTY_APPROVALS),
    });
    const alert = await screen.findByRole('alert', {}, { timeout: 4_000 });
    failing = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Nothing waits for approval')).toBeTruthy();
  });
});

describe('deciding', () => {
  const waiting = () => json({ ...EMPTY_APPROVALS, pending: [APPROVAL] });

  it('shows the files, the tests, the reasons and the pull request beside the two answers', async () => {
    const server = open('section=approvals', { 'GET /approvals': waiting });
    const card = within(await screen.findByRole('article', { name: /Merge this change/ }));
    expect(card.getByText('packages/ai/routing/src/choose.ts')).toBeTruthy();
    expect(card.getByText(/seen to fail without the change/)).toBeTruthy();
    expect(card.getByText('A high-risk change always needs the CEO')).toBeTruthy();
    expect(card.getByRole('link', { name: /pull request 812/ }).getAttribute('href')).toBe(
      'https://github.com/o/r/pull/812',
    );
    expect(card.getByText('High risk')).toBeTruthy();

    fireEvent.click(card.getByRole('button', { name: 'Merge' }));
    const question = await screen.findByRole('alertdialog');
    expect(server.writes()).toEqual([]);
    expect(question.textContent).toMatch(/Exactly this commit goes into/);
    fireEvent.click(within(question).getByRole('button', { name: 'Merge' }));
    await waitFor(() =>
      expect(server.writes()).toEqual([
        {
          method: 'POST',
          path: `/approvals/${APPROVAL.id}`,
          body: { decision: 'approved', headSha: HEAD, note: '' },
        },
      ]),
    );
  });

  it('keeps the outcome on screen when the decided card has left the list', async () => {
    let decided = false;
    const server = open('section=approvals', {
      'GET /approvals': () => (decided ? json(EMPTY_APPROVALS) : waiting()),
      [`POST /approvals/${APPROVAL.id}`]: () => {
        decided = true;
        return json(EMPTY_APPROVALS);
      },
    });
    fireEvent.change(await screen.findByLabelText(/Note, kept with the decision/), {
      target: { value: 'Not this way.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Turn down' }));
    const question = await screen.findByRole('alertdialog');
    fireEvent.click(within(question).getByRole('button', { name: 'Turn down' }));
    expect(await screen.findByText('Nothing waits for approval')).toBeTruthy();
    expect(screen.getByText('Turned down. The problem is back in line.')).toBeTruthy();
    expect(server.writes()[0]?.body).toEqual({
      decision: 'rejected',
      headSha: HEAD,
      note: 'Not this way.',
    });
  });

  it('does not let a question about an older commit be answered with yes', async () => {
    const newer = { ...APPROVAL.fix!, headSha: 'f'.repeat(40) };
    open('section=approvals', {
      'GET /approvals': () => json({ ...EMPTY_APPROVALS, pending: [{ ...APPROVAL, fix: newer }] }),
    });
    expect(await screen.findByText(/has a newer commit/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Merge' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('says who decides instead of offering the buttons to somebody who may not', async () => {
    open('section=approvals', { 'GET /approvals': waiting }, { ...CEO, mayApproveHigh: false });
    expect(await screen.findByText('Only the CEO can decide this one.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Merge' })).toBeNull();
  });
});

describe('problems', () => {
  const COUNTS = { open: 1, looking: 1, fixing: 0, releasing: 0, finished: 4, all: 5 };
  const list = () => json({ issues: [ISSUE_ROW], nextCursor: null, counts: COUNTS });

  it('lists them in plain words and asks the server with the filters in the address', async () => {
    const server = open('section=problems&severity=high&q=model', { 'GET /issues': list });
    const link = await screen.findByRole('link', { name: /AGI-42 Choosing a model/ });
    expect(link.getAttribute('href')).toBe(`/admin/improvement?section=problems&issue=${ISSUE_ID}`);
    expect(screen.getByText('Confirmed')).toBeTruthy();
    expect(screen.getByText(/7 reports from 5 accounts/)).toBeTruthy();
    expect(server.sent.map((request) => request.path)).toContain(
      '/issues?group=open&q=model&severity=high',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Finished 4' }));
    expect(navigation.replace).toHaveBeenCalledWith(
      '/admin/improvement?section=problems&severity=high&q=model&group=finished',
      { scroll: false },
    );
  });

  it('tells an empty search from an empty list', async () => {
    open('section=problems&q=nothing', {
      'GET /issues': () => json({ issues: [], nextCursor: null, counts: COUNTS }),
    });
    expect(await screen.findByText('No problem matches')).toBeTruthy();
  });

  it('tells one problem’s story: cause, reports, history and work with each step', async () => {
    open(`section=problems&issue=${ISSUE_ID}`, {
      [`GET /issues/${ISSUE_ID}`]: () => json({ ...ISSUE, tasks: [TASK] }),
    });
    expect(await screen.findByText('The route is read once when the chat opens.')).toBeTruthy();
    expect(screen.getByText('From “Being looked into” to “Confirmed”')).toBeTruthy();
    expect(screen.getByText(/^Issue investigator,/)).toBeTruthy();
    expect(screen.getByText('The reply comes from the earlier model.')).toBeTruthy();
    const work = within(screen.getByRole('article', { name: /Write the fix for AGI-42/ }));
    expect(work.getByText('pnpm test packages/ai/routing (exit code 1)')).toBeTruthy();
    expect(work.getByText('expected 2, got 3')).toBeTruthy();
    // Work is under way, so nothing offers to start more.
    expect(screen.queryByRole('button', { name: 'Find the cause' })).toBeNull();
  });

  it('says why the engine leaves a pull request alone, and that one was merged past it', async () => {
    open(`section=problems&issue=${ISSUE_ID}`, {
      [`GET /issues/${ISSUE_ID}`]: () =>
        json({
          ...ISSUE,
          fixes: [
            { ...FIX, notAsRecorded: 'it touches files no agent may edit' },
            { ...FIX, id: 'other', pullRequestNumber: 7, state: 'merged', mergedOutside: true },
          ],
        }),
    });
    const left = await screen.findByRole('article', {
      name: `Pull request ${FIX.pullRequestNumber}`,
    });
    expect(left.textContent).toContain('it touches files no agent may edit');
    expect(screen.getByRole('article', { name: 'Pull request 7' }).textContent).toContain(
      'without an approval given here',
    );
  });

  it('asks before it closes a problem and sends the version that was read', async () => {
    const server = open(`section=problems&issue=${ISSUE_ID}`, {
      [`GET /issues/${ISSUE_ID}`]: () => json(ISSUE),
      [`PATCH /issues/${ISSUE_ID}`]: () =>
        json({ error: { message: 'This problem changed while you were looking at it.' } }, 409),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Change status' }));
    fireEvent.change(screen.getByLabelText('New status'), { target: { value: 'not_planned' } });
    fireEvent.change(screen.getByLabelText('Why, for the history'), {
      target: { value: 'We remove this screen.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save status' }));
    const question = await screen.findByRole('alertdialog');
    expect(question.textContent).toMatch(/Agents stop working on it/);
    expect(question.textContent).toMatch(/read that it is not planned/);
    expect(server.writes()).toEqual([]);
    fireEvent.click(within(question).getByRole('button', { name: 'Close it' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/changed while you were/);
    expect(server.writes()[0]?.body).toEqual({
      action: 'set_status',
      expectedVersion: 4,
      status: 'not_planned',
      note: 'We remove this screen.',
    });
    // What was typed is still there for the next try.
    expect((screen.getByLabelText('Why, for the history') as HTMLTextAreaElement).value).toBe(
      'We remove this screen.',
    );
  });

  const SECURITY = {
    ...ISSUE,
    kind: 'security' as const,
    allowedStatuses: ['awaiting_reproduction' as const],
    reports: [{ ...REPORT, kind: 'security' as const, issueKind: 'security' as const }],
  };

  it('offers Support no way to end a security problem, and says who can', async () => {
    const server = open(
      `section=problems&issue=${ISSUE_ID}`,
      {
        [`GET /issues/${ISSUE_ID}`]: () => json(SECURITY),
        'GET /issues': () =>
          json({
            issues: [{ ...ISSUE_ROW, id: '44444444-6f3b-4c0a-9f36-6b3e1f2a7c57', ref: 'AGI-7' }],
            nextCursor: null,
            counts: {},
          }),
      },
      SUPPORT,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Change status' }));
    expect(screen.getByText('Only the CEO can close a security or billing problem.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit details' }));
    const kinds = within(screen.getByLabelText('Kind')).getAllByRole('option');
    expect(kinds.map((option) => option.textContent)).toEqual(['Account or billing', 'Security']);
    expect(screen.getByText(/Only the CEO can take a problem out of security/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Join with another' }));
    fireEvent.change(screen.getByLabelText('The problem it is the same as'), {
      target: { value: 'AGI-7' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Only the CEO can join/);

    // Its report cannot be set aside or taken away either.
    expect(screen.queryByRole('button', { name: 'Set aside' })).toBeNull();
    expect(screen.getByText(/Only the CEO can take a report off/)).toBeTruthy();
    expect(server.writes()).toEqual([]);
  });

  it('keeps a part where agents are stopped on the problem, except for the CEO', async () => {
    const paused = { ...ISSUE, components: ['composer', 'router'], pausedComponents: ['composer'] };
    const answers = { [`GET /issues/${ISSUE_ID}`]: () => json(paused) };
    const takeOff = async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Edit details' }));
      fireEvent.change(screen.getByLabelText('Parts of the product'), {
        target: { value: 'router' },
      });
      return screen.getByRole('button', { name: 'Save details' }) as HTMLButtonElement;
    };
    open(`section=problems&issue=${ISSUE_ID}`, answers, SUPPORT);
    expect((await takeOff()).disabled).toBe(true);
    expect(screen.getByText(/Agents are stopped in composer\. Only the CEO/)).toBeTruthy();
    cleanup();
    open(`section=problems&issue=${ISSUE_ID}`, answers);
    expect((await takeOff()).disabled).toBe(false);
  });

  it('starts no agent on a text nobody has read, and lets a person who read it say so', async () => {
    const server = open(`section=problems&issue=${ISSUE_ID}`, {
      [`GET /issues/${ISSUE_ID}`]: () => json({ ...ISSUE, agentsWaitForPerson: true }),
      [`PATCH /issues/${ISSUE_ID}`]: () => json({ ...ISSUE, version: 5 }),
    });
    expect(await screen.findByText(/Agents wait until a person has read this/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Find the cause' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Let agents work on it' }));
    const question = await screen.findByRole('alertdialog');
    expect(question.textContent).toMatch(/Read all three first/);
    fireEvent.click(within(question).getByRole('button', { name: 'I have read it' }));
    await waitFor(() =>
      expect(server.writes()[0]?.body).toEqual({ action: 'let_agents_work', expectedVersion: 4 }),
    );
    expect(await screen.findByText('Agents may work on it now.')).toBeTruthy();
  });

  it('asks what a report from nobody signed in may not decide', async () => {
    const asking = { ...REPORT, questions: ['reopen' as const] };
    const server = open(`section=problems&issue=${ISSUE_ID}`, {
      [`GET /issues/${ISSUE_ID}`]: () => json({ ...ISSUE, reports: [asking] }),
      [`PATCH /reports/${REPORT.id}`]: () => json({}),
    });
    expect(await screen.findByText(/It may have come back/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Leave it as it is' }));
    expect(await screen.findByText('Left as it is.')).toBeTruthy();
    expect(server.writes()[0]?.body).toEqual({ action: 'leave_as_is' });
  });

  it('offers no change to somebody who only reads', async () => {
    open(
      `section=problems&issue=${ISSUE_ID}`,
      { [`GET /issues/${ISSUE_ID}`]: () => json(ISSUE) },
      READER,
    );
    await screen.findByText(ISSUE.problem);
    for (const name of ['Find the cause', 'Change status', 'Take it', 'Move to a problem']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.queryByRole('link', { name: 'Read what people wrote' })).toBeNull();
  });
});

describe('reports', () => {
  const COUNTS = { all: 1, needs_person: 0, waiting: 0, sorted: 1, skipped: 0 };

  it('shows the person’s own words, what the analyst made of them, and what it has not taken', async () => {
    open('section=reports', {
      'GET /reports': () =>
        json({
          reports: [
            {
              ...REPORT,
              suspicious: true,
              source: { subject: 'Wrong model', message: 'It <b>ignores</b> me.', writtenAt: '' },
            },
          ],
          nextCursor: null,
          counts: COUNTS,
          notTaken: 3,
        }),
    });
    // The words are shown as they were written, never as markup.
    expect(await screen.findByText('It <b>ignores</b> me.')).toBeTruthy();
    // Once as this report's result and once in the list of results to filter by.
    expect(screen.getAllByText('Known, still open')).toHaveLength(2);
    expect(screen.getByText('Tries to instruct the analyst')).toBeTruthy();
    expect(screen.getByText(/3 more reports are stored/)).toBeTruthy();
  });

  it('moves a report to the problem a person names by number', async () => {
    const target = { ...ISSUE_ROW, id: '44444444-6f3b-4c0a-9f36-6b3e1f2a7c57', ref: 'AGI-7' };
    const server = open('section=reports', {
      'GET /reports': () =>
        json({
          reports: [{ ...REPORT, source: null }],
          nextCursor: null,
          counts: COUNTS,
          notTaken: 0,
        }),
      'GET /issues': () => json({ issues: [target], nextCursor: null, counts: {} }),
      [`PATCH /reports/${REPORT.id}`]: () => json({}),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Move to a problem' }));
    fireEvent.change(screen.getByLabelText('The problem it belongs to'), {
      target: { value: 'AGI-7' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Move the report' }));
    expect(await screen.findByText('The report is part of AGI-7 now.')).toBeTruthy();
    expect(server.writes()).toEqual([
      {
        method: 'PATCH',
        path: `/reports/${REPORT.id}`,
        body: { action: 'move', issueId: target.id },
      },
    ]);
  });
});

describe('engineering and AI employees', () => {
  const COUNTS = { active: 1, stopped: 0, finished: 0, all: 1 };
  const PAUSE = {
    area: 'composer',
    reason: 'A fix came back.',
    openedAt: '2026-12-26T09:00:00.000Z',
    issueId: ISSUE_ID,
    issueRef: 'AGI-42',
    issueTitle: 'Choosing a model does not change the route',
  };
  const engineering = {
    'GET /tasks': () => json({ tasks: [TASK], nextCursor: null, counts: COUNTS }),
    'GET /areas': () => json({ paused: [PAUSE] }),
  };

  it('stops a running task after saying what is lost', async () => {
    const server = open('section=engineering', {
      ...engineering,
      [`POST /tasks/${TASK.id}`]: () => json({}),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }));
    const question = await screen.findByRole('alertdialog');
    expect(question.textContent).toMatch(/thrown away/);
    fireEvent.click(within(question).getByRole('button', { name: 'Stop it' }));
    await waitFor(() => expect(server.writes()[0]?.body).toEqual({ action: 'cancel' }));
    expect(await screen.findByText('Stopped.')).toBeTruthy();
  });

  it('lets agents back into an area only for the CEO, naming the risk', async () => {
    const server = open('section=engineering', {
      ...engineering,
      'POST /areas/composer': () => json({ paused: [] }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Let agents back in' }));
    const question = await screen.findByRole('alertdialog');
    expect(question.textContent).toMatch(/can fail the same way/);
    fireEvent.click(within(question).getByRole('button', { name: 'Let them back in' }));
    await waitFor(() => expect(server.writes()[0]?.body).toEqual({ action: 'resume' }));
  });

  it('sends only what the CEO changed about an AI employee', async () => {
    const server = open('section=agents', {
      'GET /agents': () => json({ agents: [AGENT] }),
      'PATCH /agents/software_engineer': () => json({ ...AGENT, version: 1 }),
    });
    const card = within(await screen.findByRole('article', { name: 'Software engineer' }));
    expect(card.getByText('Never merges or deploys')).toBeTruthy();
    const save = card.getByRole('button', { name: 'Save' });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    const budget = card.getByLabelText('Most it may spend a day, in dollars');
    fireEvent.change(budget, { target: { value: 'a lot' } });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(budget, { target: { value: '12.5' } });
    fireEvent.click(save);
    const question = await screen.findByRole('alertdialog');
    fireEvent.click(within(question).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(server.writes()[0]?.body).toEqual({
        expectedVersion: 0,
        dailyBudgetMicrousd: 12_500_000,
      }),
    );
  });
});
