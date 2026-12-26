import { describe, expect, it, vi } from 'vitest';
import type { CouncilRun, CouncilRunPollReply } from '@agiworkforce/cloud-contracts';

import {
  councilStageCount,
  councilTextSize,
  createCouncilApi,
  followCouncil,
  isCouncilLimitOutdated,
  isCouncilStartRefusal,
  outgrowsCouncilEstimate,
} from '../council';

const RUN = 'run-1';

function run(over: Partial<CouncilRun> = {}): CouncilRun {
  return {
    revision: 1,
    stage: 'respond',
    outcome: null,
    hold: null,
    tasks: [],
    ...over,
  } as CouncilRun;
}

function follower(replies: Array<CouncilRunPollReply | Error>) {
  const waits: number[] = [];
  const asked: Array<number | null> = [];
  const seen: number[] = [];
  const poll = vi.fn(async (_id: string, since: number | null) => {
    asked.push(since);
    const reply = replies.shift();
    if (!reply) throw new Error('Nothing more was expected');
    if (reply instanceof Error) throw reply;
    return reply;
  });
  const follow = (over: { signal?: AbortSignal; mostFailures?: number } = {}) =>
    followCouncil({ poll }, RUN, {
      onChange: (next) => seen.push(next.revision),
      wait: async (ms) => void waits.push(ms),
      ...over,
    });
  return { follow, waits, asked, seen };
}

const changed = (over: Partial<CouncilRun>): CouncilRunPollReply => ({
  changed: true,
  run: run(over),
});
const same = (revision: number): CouncilRunPollReply => ({ changed: false, revision });

describe('following a council', () => {
  it('asks only for what is new and ends with the council', async () => {
    const { follow, asked, seen } = follower([
      changed({ revision: 3 }),
      same(3),
      changed({ revision: 5, outcome: 'completed' }),
    ]);
    expect((await follow())?.outcome).toBe('completed');
    expect(asked).toEqual([null, 3, 3]);
    expect(seen).toEqual([3, 5]);
  });

  it('gives the council back when it waits for a person', async () => {
    const hold = { reason: 'plan_approval', message: 'Look at the plan.', at: null } as never;
    const { follow, waits } = follower([changed({ hold })]);
    expect((await follow())?.hold).toBe(hold);
    expect(waits).toEqual([]);
  });

  it('survives failures, asks less often while they last, and gives up in the end', async () => {
    const down = () => new Error('offline');
    const back = follower([down(), down(), changed({ outcome: 'completed' })]);
    expect((await back.follow())?.outcome).toBe('completed');
    expect(back.waits[1]).toBeGreaterThan(back.waits[0]!);
    const gone = follower([down(), down(), down()]);
    await expect(gone.follow({ mostFailures: 3 })).rejects.toThrow('offline');
  });

  it('does not ask again after a refusal that will not change', async () => {
    const refused = (status: number) => Object.assign(new Error('no'), { status });
    const gone = follower([refused(404)]);
    await expect(gone.follow()).rejects.toThrow('no');
    expect(gone.asked).toHaveLength(1);
    const busy = follower([refused(429), refused(503), changed({ outcome: 'completed' })]);
    expect((await busy.follow())?.outcome).toBe('completed');
  });

  it('stops when it is told to, without an error', async () => {
    const stop = new AbortController();
    stop.abort();
    expect(await follower([]).follow({ signal: stop.signal })).toBeNull();
  });
});

it('sends what a person asked for to the council they asked about', async () => {
  const request = vi.fn(async () => ({}));
  const api = createCouncilApi(request);
  await expect(api.act('a/b', { action: 'pause' })).rejects.toThrow();
  expect(request).toHaveBeenCalledWith('/api/council/runs/a%2Fb/actions', {
    method: 'POST',
    body: { action: 'pause' },
  });
  await api.deletePreset('one');
  expect(request).toHaveBeenLastCalledWith('/api/council/presets/one', { method: 'DELETE' });
});

it('refuses an answer the contract does not allow instead of showing it', async () => {
  const api = createCouncilApi(async () => ({ available: 'yes' }));
  await expect(api.overview()).rejects.toThrow();
});

describe('a start that was not accepted', () => {
  it('is a refusal only when the server said so', () => {
    for (const status of [null, 500, 503]) {
      expect(isCouncilStartRefusal(status, false)).toBe(false);
      expect(isCouncilStartRefusal(status, true)).toBe(false);
    }
    for (const status of [400, 401, 402, 403, 409, 429]) {
      expect(isCouncilStartRefusal(status, false)).toBe(true);
    }
  });

  it('is still open after a lost try, when the answer was given before the council was looked for', () => {
    for (const status of [401, 403, 429]) expect(isCouncilStartRefusal(status, true)).toBe(false);
    for (const status of [400, 402, 409]) expect(isCouncilStartRefusal(status, true)).toBe(true);
  });

  it('says when it was only the limit that no longer fits', () => {
    const code = 'council_limit_outdated';
    expect(isCouncilLimitOutdated({ error: { code } })).toBe(true);
    expect(isCouncilLimitOutdated({ error: { code: 'BAD_REQUEST', details: { code } } })).toBe(
      true,
    );
    for (const other of [null, undefined, 'x', {}, { error: 'x' }, { error: { details: null } }]) {
      expect(isCouncilLimitOutdated(other)).toBe(false);
    }
  });
});

it('tells when what is sent has outgrown what was estimated', () => {
  expect(councilTextSize('In March? 帳簿')).toEqual({ objectiveChars: 12, denseChars: 2 });
  const nothing = councilTextSize('');
  expect(outgrowsCouncilEstimate(councilTextSize('a'.repeat(8_000)), nothing)).toBe(false);
  expect(outgrowsCouncilEstimate(councilTextSize('a'.repeat(8_004)), nothing)).toBe(true);
  expect(outgrowsCouncilEstimate(councilTextSize('帳'.repeat(2_001)), nothing)).toBe(true);
  expect(outgrowsCouncilEstimate(nothing, councilTextSize('帳'.repeat(9_000)))).toBe(false);
});

it('counts where a council is', () => {
  const tasks = [
    { stage: 'plan', status: 'completed' },
    { stage: 'respond', status: 'completed' },
    { stage: 'respond', status: 'in_progress' },
  ] as CouncilRun['tasks'];
  expect(councilStageCount(run({ tasks }))).toMatchObject({
    stage: 'respond',
    finished: 1,
    total: 2,
  });
  const done = councilStageCount(run({ stage: 'done', tasks }));
  expect(done.step).toBe(done.steps);
});
