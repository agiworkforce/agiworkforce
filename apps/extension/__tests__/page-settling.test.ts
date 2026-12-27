// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { createScriptedAgentRun } from './fixtures/scripted-agent-run';

const run = await vi.hoisted(async () =>
  (await import('./fixtures/scripted-agent-run')).createScriptedAgentRun(),
);

import { runAgentLoop } from '../src/features/computer-use/agentLoop';
import {
  forgetPageActivity,
  notePageInput,
  noteRequestEvent,
  requestState,
} from '../src/features/computer-use/pageSettling';

type Scripted = ReturnType<typeof createScriptedAgentRun>;
const TAB = 42;
const click = (index: number) =>
  ['click', { index, commits: 'none' }] as [string, Record<string, unknown>];
const lastResults = () => run.toolResults(run.requests.at(-1)!);

beforeEach(() => {
  (run as Scripted).reset();
  forgetPageActivity(TAB);
});

/** A page with one button and what pressing it does. */
function pageThat(press: (document: Document) => void): void {
  const { document } = run.page('<button>Show rows</button><ul></ul><p>Idle</p>');
  document.querySelector('button')!.addEventListener('click', () => press(document));
}

describe('waiting for a page to take an action', () => {
  it('goes on to the next action soon after a page that is already still', async () => {
    const { document } = run.page('<input type="checkbox" aria-label="Row">'.repeat(6));
    const pressedAt: number[] = [];
    document.addEventListener('click', () => pressedAt.push(performance.now()));
    run.model([{ calls: [1, 2, 3, 4, 5, 6].map(click) }, { text: 'Done.' }]);
    await runAgentLoop('Tick every row', TAB);
    expect(pressedAt).toHaveLength(6);
    const gaps = pressedAt.slice(1).map((at, index) => at - pressedAt[index]!);
    expect(gaps.sort((a, b) => a - b)[2]).toBeLessThan(400);
  });

  it('reads a list only once it has stopped filling', async () => {
    pageThat((document) => {
      for (let row = 1; row <= 5; row += 1)
        setTimeout(() => {
          document.querySelector('ul')!.insertAdjacentHTML('beforeend', `<li>Row ${row} of 5</li>`);
        }, row * 200);
    });
    run.model([{ calls: [click(1)] }, { text: 'Done.' }]);
    await runAgentLoop('Show the rows', TAB);
    expect(lastResults()[0]).toContain('Row 5 of 5');
  });

  it('waits for the answer to a request the action started', async () => {
    pageThat((document) => {
      run.report('Network.requestWillBeSent', {
        requestId: 'rows',
        type: 'Fetch',
        request: { url: 'https://example.com/api/rows' },
      });
      setTimeout(() => {
        document.querySelector('p')!.textContent = 'Twelve rows';
        run.report('Network.loadingFinished', { requestId: 'rows' });
      }, 900);
    });
    run.model([{ calls: [click(1)] }, { text: 'Done.' }]);
    await runAgentLoop('Show the rows', TAB);
    expect(lastResults()[0]).toContain('Twelve rows');
  });

  it.each([
    ['replaced', 'replaceWith'],
    ['switched off', 'disabled'],
    ['given another meaning', 'textContent'],
  ])('never presses a control the press before it got %s a moment later', async (_name, change) => {
    const { document } = run.page('<button>First</button><button>Second</button>');
    const [first, second] = [...document.querySelectorAll('button')];
    const pressed: string[] = [];
    document.addEventListener('click', (event) => {
      pressed.push((event.target as Element).textContent ?? '');
    });
    first!.addEventListener('click', () => {
      setTimeout(() => {
        if (change === 'disabled') second!.disabled = true;
        else if (change === 'textContent') second!.textContent = 'Remove everything';
        else {
          const other = document.createElement('button');
          other.textContent = 'Remove everything';
          second!.replaceWith(other);
        }
      }, 250);
    });
    run.model([{ calls: [click(1), click(2)] }, { text: 'Done.' }]);
    await runAgentLoop('Press both', TAB);
    expect(pressed).toEqual(['First']);
  });

  it('does not wait for a page that keeps ticking', async () => {
    const { document } = run.page('<button>Save</button><time>0</time>');
    let ticks = 0;
    const clock = setInterval(() => {
      document.querySelector('time')!.textContent = String((ticks += 1));
    }, 40);
    run.model([{ calls: [click(1), click(1)] }, { text: 'Done.' }]);
    await runAgentLoop('Save', TAB);
    clearInterval(clock);
    expect(lastResults().join('\n')).not.toContain('still loading or changing');
  });

  it('says so when the page was still changing as it was read', async () => {
    const { document } = run.page('<button>Show rows</button><main></main>');
    const growing = setInterval(() => {
      const row = document.createElement('section');
      const parents = document.querySelectorAll('main, section');
      parents[parents.length - 1]!.append(row);
    }, 30);
    run.model([{ calls: [click(1)] }, { text: 'Done.' }]);
    await runAgentLoop('Show the rows', TAB);
    clearInterval(growing);
    expect(lastResults()[0]).toContain('still loading or changing');
  }, 15_000);
});

describe('a page read while it is still changing', () => {
  function growingPage(): () => void {
    const { document } = run.page('<input name="who"><main></main>');
    const growing = setInterval(() => {
      const parents = document.querySelectorAll('main, section');
      parents[parents.length - 1]!.append(document.createElement('section'));
    }, 30);
    return () => clearInterval(growing);
  }

  it.each([
    ['typing', ['type', { index: 1, text: 'Ada', commits: 'none' }]],
    ['a wait', ['wait', { seconds: 0.1 }]],
    ['a read', ['read_dom', {}]],
    ['a search', ['find', { description: 'who' }]],
  ] as Array<[string, [string, Record<string, unknown>]]>)(
    'is given with a word of warning after %s',
    async (_name, call) => {
      const stop = growingPage();
      run.model([{ calls: [call] }, { text: 'Done.' }]);
      await runAgentLoop('Fill it in', TAB);
      stop();
      const [result] = lastResults();
      expect(result!.match(/still loading or changing/gu)).toHaveLength(1);
      expect(result).toContain('INTERACTABLE ELEMENTS');
    },
    15_000,
  );
});

describe('a page that is still sending what a press started', () => {
  const PAGE =
    '<input name="who"><button type="button" id="save">Save</button><button type="button" id="next">Next</button><input type="checkbox" aria-label="Row">';
  const NEXT = click(3);

  /** A page whose Save (or checkbox) starts one request, answered after `answerAfter` ms or never. */
  function pageThatSends(method: string, answerAfter?: number) {
    const { document } = run.page(PAGE);
    const next = { pressed: 0, answeredAt: 0 };
    const send = () => {
      run.report('Network.requestWillBeSent', {
        requestId: 'save',
        type: 'Fetch',
        request: { url: 'https://example.com/api/save', method },
      });
      if (answerAfter !== undefined)
        setTimeout(() => {
          next.answeredAt = Date.now();
          run.report('Network.responseReceived', { requestId: 'save' });
        }, answerAfter);
    };
    document.querySelector('#save')!.addEventListener('click', send);
    document.querySelector('[type=checkbox]')!.addEventListener('click', send);
    document.querySelector('#next')!.addEventListener('click', () => (next.pressed += 1));
    return next;
  }

  it('does nothing more in that turn while a save has no answer, and says why', async () => {
    const next = pageThatSends('POST');
    run.model([{ calls: [click(2), NEXT, ['read_console', {}]] }, { text: 'Done.' }]);
    await runAgentLoop('Save, then go on', TAB);
    const [saved, skipped, read] = lastResults();
    expect(next.pressed).toBe(0);
    expect(saved).toContain('still loading or changing');
    expect(skipped).toContain('had not yet answered what the page sent after the click call');
    expect(read).not.toContain('Not run');
  });

  it('goes on once the save is answered, and may wait for that in the same turn', async () => {
    const next = pageThatSends('POST', 2_200);
    run.model([{ calls: [click(2), ['wait', { seconds: 1.5 }], NEXT] }, { text: 'Done.' }]);
    await runAgentLoop('Save, then go on', TAB);
    expect(next.pressed).toBe(1);
  });

  it('goes on past a page that is only slow to load something', async () => {
    const next = pageThatSends('GET');
    run.model([{ calls: [click(2), NEXT] }, { text: 'Done.' }]);
    await runAgentLoop('Show, then go on', TAB);
    expect(next.pressed).toBe(1);
  });

  it('goes on ticking while a tick is being saved, but does not leave the page', async () => {
    const next = pageThatSends('POST');
    run.model([
      { calls: [click(4), NEXT, ['navigate', { url: 'https://example.com/other' }]] },
      { text: 'Done.' },
    ]);
    await runAgentLoop('Tick, then leave', TAB);
    expect(next.pressed).toBe(1);
    expect(run.sent('Page.navigate')).toEqual([]);
    expect(lastResults()[2]).toContain('Not run');
  });

  it.each([
    ['answered', 3_500],
    ['never answered', undefined],
  ])(
    'waits in a later turn, before it leaves the page, for a save that is %s',
    async (_, answerAfter) => {
      const save = pageThatSends('POST', answerAfter);
      const leave = ['navigate', { url: 'https://example.com/other' }] as [string, object];
      run.model([{ calls: [click(2)] }, { calls: [leave] }, { text: 'Done.' }]);
      let left = 0;
      const started = Date.now();
      await runAgentLoop('Save, then leave', TAB, {
        resolveDestination: async () => undefined,
        onProgress: () => {
          if (!left && run.sent('Page.navigate').length > 0) left = Date.now();
        },
      });
      expect(run.sent('Page.navigate')).toHaveLength(1);
      if (answerAfter) expect(left).toBeGreaterThanOrEqual(save.answeredAt);
      if (answerAfter) expect(save.answeredAt).toBeGreaterThan(0);
      else expect(left - started).toBeGreaterThan(10_000);
    },
    30_000,
  );

  it('never takes a save that keeps being slow for a step that keeps failing', async () => {
    pageThatSends('POST');
    const saveAndGo = { calls: [click(2), NEXT] };
    run.model([...Array.from({ length: 6 }, () => saveAndGo), { text: 'Saved six.' }]);
    expect((await runAgentLoop('Save six', TAB)).finalMessage).toBe('Saved six.');
  }, 30_000);
});

describe('the requests a page is waited for', () => {
  const START = 1_000_000;
  const sent = (
    requestId: string,
    type: string,
    at: number,
    url = `https://example.com/${requestId}`,
    method: string | undefined = 'GET',
  ) =>
    noteRequestEvent(
      TAB,
      'Network.requestWillBeSent',
      { requestId, type, request: { url, method } },
      at,
    );

  it('are the ones that can change it, until they are answered', () => {
    notePageInput(TAB, START);
    sent('picture', 'Image', START + 10);
    sent('live', 'WebSocket', START + 10);
    expect(requestState(TAB, START + 20)).not.toBeNull();
    sent('rows', 'XHR', START + 20);
    expect(requestState(TAB, START + 30)).toBeNull();
    const before = requestState(TAB, START + 3_000);
    sent('more', 'Fetch', START + 3_000);
    noteRequestEvent(TAB, 'Network.loadingFailed', { requestId: 'more' }, START + 3_050);
    expect(requestState(TAB, START + 3_060)).not.toBeNull();
    expect(requestState(TAB, START + 3_060)).not.toBe(before);
  });

  it('do not hold the task for one the page keeps open, or asks for over and over', () => {
    notePageInput(TAB, START);
    sent('held', 'Fetch', START, 'https://example.com/poll?after=1');
    expect(requestState(TAB, START + 1_000)).toBeNull();
    expect(requestState(TAB, START + 1_600)).not.toBeNull();
    notePageInput(TAB, START + 2_000);
    sent('again', 'Fetch', START + 2_100, 'https://example.com/poll?after=2');
    expect(requestState(TAB, START + 2_300)).toBeNull();
    expect(requestState(TAB, START + 2_700)).not.toBeNull();
  });

  it.each(['POST', 'PUT', 'DELETE', ''])(
    'hold the task for a save (%s) to an address the page has already used',
    (method) => {
      const contacts = 'https://example.com/api/contacts';
      sent('list', 'Fetch', START, contacts);
      noteRequestEvent(TAB, 'Network.loadingFinished', { requestId: 'list' }, START + 50);
      notePageInput(TAB, START + 1_000);
      sent('save', 'Fetch', START + 1_010, contacts, method);
      expect(requestState(TAB, START + 2_010)).toBeNull();
      noteRequestEvent(TAB, 'Network.loadingFinished', { requestId: 'save' }, START + 2_100);
      expect(requestState(TAB, START + 2_110)).not.toBeNull();
    },
  );
});
