import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionAuthority } from '@/lib/identity/request-authority';
import {
  admitWorkspace,
  beginWorkspaceSwitch,
  failWorkspaceRead,
  finishWorkspaceSwitch,
  observeWorkspaceOwner,
  retryWorkspaceRead,
  shownWorkspace,
  workspaceOwnerIsCurrent,
  workspaceQueryKey,
  workspaceScopeKey,
} from './workspace-admission';

function session(userId = 'account', sessionId = 'session') {
  let current = true;
  const identity: SessionAuthority = {
    userId,
    sessionId,
    isCurrent: () => current,
    getToken: async () => 'fixture-token',
  };
  return {
    identity,
    retire: () => {
      current = false;
    },
  };
}

describe('canonical workspace admission', () => {
  it('retires the epoch when a validated refresh reveals another workspace', () => {
    const identity = session('externally-changed');
    const owner = observeWorkspaceOwner(identity.identity)!;
    const epoch = owner.epoch;
    admitWorkspace(owner, epoch, 'personal');
    admitWorkspace(owner, epoch, 'organization');
    expect(workspaceOwnerIsCurrent(owner, epoch)).toBe(false);
    expect(owner.phase).toBe('uncertain');
    identity.retire();
    const replacement = session('externally-changed', 'next-session');
    expect(observeWorkspaceOwner(replacement.identity)?.phase).toBe('uncertain');
    replacement.retire();
  });

  it('retires admission before a switch and does not admit a background read during it', () => {
    const identity = session();
    const owner = observeWorkspaceOwner(identity.identity)!;
    const oldEpoch = owner.epoch;
    admitWorkspace(owner, oldEpoch, 'personal');
    const epoch = beginWorkspaceSwitch(owner, owner.epoch);
    expect(workspaceOwnerIsCurrent(owner, oldEpoch)).toBe(false);
    expect(owner.phase).toBe('switching');
    admitWorkspace(owner, epoch, 'personal');
    expect(owner.phase).toBe('switching');
    expect(() => beginWorkspaceSwitch(owner, owner.epoch)).toThrow();
    finishWorkspaceSwitch(owner, epoch, true);
    admitWorkspace(owner, epoch, 'personal');
    expect(owner.phase).toBe('uncertain');
    expect(() => beginWorkspaceSwitch(owner, owner.epoch)).toThrow();
    identity.retire();
  });

  it('names the workspace the page was built for, also once another tab has switched', () => {
    const personal = workspaceScopeKey({
      scope: 'personal',
      activeWorkspaceId: 'personal',
      activeOrganizationId: null,
    });
    const organizationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const organization = workspaceScopeKey({
      scope: 'organization',
      activeWorkspaceId: organizationId,
      activeOrganizationId: organizationId,
    });

    const identity = session('shown-personal');
    const owner = observeWorkspaceOwner(identity.identity)!;
    expect(shownWorkspace()).toBeUndefined();
    admitWorkspace(owner, owner.epoch, personal);
    expect(shownWorkspace()).toBe('personal');
    admitWorkspace(owner, owner.epoch, organization);
    expect(owner.phase).toBe('uncertain');
    expect(shownWorkspace()).toBe('personal');
    identity.retire();
    expect(shownWorkspace()).toBeUndefined();

    const next = session('shown-organization');
    const nextOwner = observeWorkspaceOwner(next.identity)!;
    admitWorkspace(nextOwner, nextOwner.epoch, organization);
    expect(shownWorkspace()).toBe(organizationId);
    next.retire();
  });

  it('never reuses a query key for a replacement session with the same IDs', () => {
    const first = session('replacement-account');
    const owner = observeWorkspaceOwner(first.identity)!;
    const epoch = owner.epoch;
    const key = workspaceQueryKey(owner);
    first.retire();
    const second = session('replacement-account');
    const replacement = observeWorkspaceOwner(second.identity)!;
    expect(workspaceOwnerIsCurrent(owner, epoch)).toBe(false);
    expect(workspaceQueryKey(replacement)).not.toEqual(key);
    admitWorkspace(owner, epoch, 'personal');
    expect(replacement.phase).toBe('resolving');
    second.retire();
  });

  it('serializes switching across account owners and cannot retire the replacement', () => {
    const first = session('first');
    const owner = observeWorkspaceOwner(first.identity)!;
    admitWorkspace(owner, owner.epoch, 'personal');
    const epoch = beginWorkspaceSwitch(owner, owner.epoch);
    first.retire();
    const second = session('second');
    const replacement = observeWorkspaceOwner(second.identity)!;
    admitWorkspace(replacement, replacement.epoch, 'personal');
    expect(() => beginWorkspaceSwitch(replacement, replacement.epoch)).toThrow();
    finishWorkspaceSwitch(owner, epoch, true);
    expect(replacement.phase).toBe('admitted');
    const nextEpoch = beginWorkspaceSwitch(replacement, replacement.epoch);
    finishWorkspaceSwitch(replacement, nextEpoch, true);
    second.retire();
  });
});

describe('a workspace read that failed', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const A_MINUTE = 60_000;
  const serverError = Object.assign(new Error('down'), { status: 500 });

  it('is asked for again without a press, and again after another failure', () => {
    const identity = session('recovers');
    const owner = observeWorkspaceOwner(identity.identity)!;
    failWorkspaceRead(owner, owner.epoch, serverError);
    expect(owner.phase).toBe('unavailable');

    vi.advanceTimersByTime(A_MINUTE);
    expect(owner.phase).toBe('resolving');

    failWorkspaceRead(owner, owner.epoch, serverError);
    vi.advanceTimersByTime(A_MINUTE);
    expect(owner.phase).toBe('resolving');
    identity.retire();
  });

  it('is left to a press once the server has stayed away for several minutes', () => {
    const identity = session('long-outage');
    const owner = observeWorkspaceOwner(identity.identity)!;
    let unasked = 0;
    do {
      failWorkspaceRead(owner, owner.epoch, serverError);
      vi.advanceTimersByTime(A_MINUTE);
      unasked += 1;
    } while (owner.phase === 'resolving' && unasked < 50);

    expect(unasked).toBeGreaterThan(5);
    expect(owner.phase).toBe('unavailable');
    retryWorkspaceRead(owner);
    expect(owner.phase).toBe('resolving');
    identity.retire();
  });

  it('is not repeated when the server refused it, or when the account has gone', () => {
    const refused = session('refused');
    const owner = observeWorkspaceOwner(refused.identity)!;
    failWorkspaceRead(owner, owner.epoch, Object.assign(new Error('no'), { status: 403 }));
    vi.advanceTimersByTime(A_MINUTE);
    expect(owner.phase).toBe('unavailable');
    refused.retire();

    const gone = session('gone');
    const left = observeWorkspaceOwner(gone.identity)!;
    failWorkspaceRead(left, left.epoch, serverError);
    gone.retire();
    vi.advanceTimersByTime(A_MINUTE);
    expect(left.phase).toBe('unavailable');
    expect(vi.getTimerCount()).toBe(0);
  });
});
