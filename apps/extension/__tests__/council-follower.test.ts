import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CouncilApi } from '@agiworkforce/client-runtime';
import type { CouncilRunPollReply } from '@agiworkforce/cloud-contracts';
import { ChromeCouncilError } from '../src/features/cloud-bridge/councilClient';
import { CouncilFollower } from '../src/features/side-panel/councilFollower';
import { councilReference } from '../src/lib/councilTurn';
import { installCatalog, RUN_ID, runFixture, settledFixture } from './fixtures/council';

beforeEach(installCatalog);

const changed = (run: ReturnType<typeof runFixture>): CouncilRunPollReply => ({
  changed: true,
  run,
});

function setup(poll: CouncilApi['poll'], act: CouncilApi['act'] = vi.fn()) {
  const api = { poll: vi.fn(poll), act: vi.fn(act) } as unknown as CouncilApi & {
    poll: ReturnType<typeof vi.fn>;
    act: ReturnType<typeof vi.fn>;
  };
  const drawn = vi.fn();
  const waits: Array<() => void> = [];
  const follower = new CouncilFollower({
    api,
    changed: drawn,
    wait: (_ms, signal) =>
      new Promise((resolve) => {
        waits.push(resolve);
        signal?.addEventListener('abort', () => resolve(), { once: true });
      }),
  });
  const tick = async () => {
    await vi.waitFor(() => expect(waits.length).toBeGreaterThan(0));
    waits.shift()!();
  };
  return { api, drawn, follower, tick, waits };
}

const running = councilReference(runFixture());

describe('following a council from the panel', () => {
  it('asks only for what changed and ends with the answer', async () => {
    const replies: CouncilRunPollReply[] = [
      changed(runFixture({ revision: 3 })),
      { changed: false, revision: 3 },
      changed(settledFixture()),
    ];
    const { api, follower, tick } = setup(async () => replies.shift()!);

    follower.show([running]);
    await tick();
    await tick();
    await vi.waitFor(() => expect(follower.view(RUN_ID).run?.outcome).toBe('completed'));

    expect(api.poll.mock.calls.map(([, since]) => since)).toEqual([null, 3, 3]);
    follower.show([councilReference(settledFixture())]);
    expect(api.poll).toHaveBeenCalledTimes(3);
  });

  it('stops asking while the council waits for the person, and goes on after their answer', async () => {
    const held = runFixture({
      revision: 4,
      hold: { reason: 'person', detail: null, message: 'You paused it.' },
    });
    const replies = [changed(held), changed(settledFixture())];
    const { api, follower } = setup(
      async () => replies.shift()!,
      async () => runFixture({ revision: 5 }),
    );

    follower.show([running]);
    await vi.waitFor(() => expect(follower.view(RUN_ID).run?.hold).not.toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 0));
    follower.show([councilReference(held)]);
    expect(api.poll).toHaveBeenCalledTimes(1);

    await follower.act(RUN_ID, { action: 'resume' });
    expect(api.act).toHaveBeenCalledWith(RUN_ID, { action: 'resume' });
    await vi.waitFor(() => expect(follower.view(RUN_ID).run?.outcome).toBe('completed'));
  });

  it('only stops reading when its chat is left, and finds the council again', async () => {
    const { api, follower, waits } = setup(async () => changed(runFixture()));

    follower.show([running]);
    await vi.waitFor(() => expect(waits).toHaveLength(1));
    follower.show([]);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(api.poll).toHaveBeenCalledTimes(1);
    expect(api.act).not.toHaveBeenCalled();
    follower.show([running]);
    await vi.waitFor(() => expect(api.poll).toHaveBeenCalledTimes(2));
  });

  it('says so when the account no longer shows the council, without asking again', async () => {
    const { api, follower, drawn } = setup(async () => {
      throw new ChromeCouncilError('Council not found', 404);
    });

    follower.show([running]);
    await vi.waitFor(() => expect(follower.view(RUN_ID).unreadable).toBe('gone'));
    follower.show([running]);

    expect(api.poll).toHaveBeenCalledTimes(1);
    expect(drawn).toHaveBeenCalledWith(RUN_ID);
  });

  it('gives up on a silent server and reads again when asked to', async () => {
    let silent = true;
    const { follower, tick } = setup(async () => {
      if (silent) throw new TypeError('network');
      return changed(settledFixture());
    });

    follower.show([running]);
    for (let failure = 0; failure < 7; failure += 1) await tick();
    await vi.waitFor(() => expect(follower.view(RUN_ID).unreadable).toBe('unreachable'));

    silent = false;
    await new Promise((resolve) => setTimeout(resolve, 0));
    follower.open(RUN_ID);
    await vi.waitFor(() => expect(follower.view(RUN_ID).run?.outcome).toBe('completed'));
    expect(follower.view(RUN_ID).unreadable).toBeNull();
  });

  it('counts a stop that is still to happen as on its way', async () => {
    const { follower } = setup(async () => changed(runFixture({ asked: 'stop' })));

    follower.show([running]);

    await vi.waitFor(() => expect(follower.view(RUN_ID).busy).toBe('cancel'));
  });

  it('shows the server’s reason when an action is refused', async () => {
    const { follower } = setup(vi.fn(), async () => {
      throw new ChromeCouncilError('Raise the limit first.', 409);
    });

    await follower.act(RUN_ID, { action: 'resume' });

    expect(follower.view(RUN_ID)).toMatchObject({ busy: null, error: 'Raise the limit first.' });
  });
});
