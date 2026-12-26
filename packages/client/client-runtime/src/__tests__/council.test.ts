import { describe, expect, it, vi } from 'vitest';
import type { CouncilRun, CouncilRunPollReply } from '@agiworkforce/cloud-contracts';

import { councilStageCount, createCouncilApi, followCouncil } from '../council';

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
