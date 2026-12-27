import { describe, expect, it, vi } from 'vitest';
import { beginOptionsAccountRefresh } from '../src/features/options/account-state';

const OWNER = { accountId: 'account-a', authIncarnation: 'session-a' };

describe('options account state', () => {
  it('renders browser-local settings before a remote account lookup settles', async () => {
    let resolveOwner!: (owner: typeof OWNER) => void;
    const owner = new Promise<typeof OWNER>((resolve) => {
      resolveOwner = resolve;
    });
    const render = vi.fn();

    const refresh = beginOptionsAccountRefresh(() => owner, render);

    expect(render).toHaveBeenCalledOnce();
    expect(render).toHaveBeenLastCalledWith({
      owner: null,
      unavailable: false,
      loading: true,
    });

    resolveOwner(OWNER);
    await refresh;
    expect(render).toHaveBeenLastCalledWith({
      owner: OWNER,
      unavailable: false,
      loading: false,
    });
  });

  it('keeps the page signed out and visible when the account service is unavailable', async () => {
    const render = vi.fn();
    const onUnavailable = vi.fn();

    await beginOptionsAccountRefresh(
      () => Promise.reject(new Error('network unavailable')),
      render,
      onUnavailable,
    );

    expect(onUnavailable).toHaveBeenCalledOnce();
    expect(render).toHaveBeenLastCalledWith({
      owner: null,
      unavailable: true,
      loading: false,
    });
  });

  it('degrades to unavailable when the account lookup never settles', async () => {
    const render = vi.fn();
    const onUnavailable = vi.fn();

    await beginOptionsAccountRefresh(
      () => new Promise<null>(() => {}), // never resolves, never rejects
      render,
      onUnavailable,
      10,
    );

    expect(onUnavailable).toHaveBeenCalledOnce();
    expect(render).toHaveBeenLastCalledWith({
      owner: null,
      unavailable: true,
      loading: false,
    });
  });

  it('a slow-but-successful lookup still wins, and does not double-render', async () => {
    const render = vi.fn();
    const onUnavailable = vi.fn();

    await beginOptionsAccountRefresh(
      () => new Promise<typeof OWNER>((resolve) => setTimeout(() => resolve(OWNER), 5)),
      render,
      onUnavailable,
      200,
    );

    expect(onUnavailable).not.toHaveBeenCalled();
    expect(render).toHaveBeenLastCalledWith({
      owner: OWNER,
      unavailable: false,
      loading: false,
    });
    expect(render).toHaveBeenCalledTimes(2);
  });
});
