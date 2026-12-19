/**
 * VSCODE-FALLBACK-AUTH-REFRESH-RACE-01. Two editor windows share one
 * SecretStorage, so both see the same expired session and the same single-use
 * renewal credential. The server rotates the credential on first use and
 * revokes the whole family when a used one comes back, so a second window that
 * renews at the same time signs both windows out.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as vscode from 'vscode';
import {
  getAccountAuthState,
  getAccountRefreshToken,
  getAccountToken,
  setAccountToken,
} from '../utils/api';

type RefreshResult =
  { kind: 'renewed'; token: string; expiresAt: number; refreshToken: string } | { kind: 'revoked' };

const server = vi.hoisted(() => {
  const state = {
    valid: new Set<string>(),
    used: new Set<string>(),
    compromised: false,
    calls: 0,
    rotations: 0,
    latencyMs: 20,
  };
  const refreshDeviceSession = async (
    _origin: string,
    refreshToken: string,
  ): Promise<RefreshResult> => {
    state.calls += 1;
    await new Promise((resolve) => setTimeout(resolve, state.latencyMs));
    if (state.compromised || !state.valid.has(refreshToken)) return { kind: 'revoked' };
    if (state.used.has(refreshToken)) {
      state.compromised = true;
      state.valid.clear();
      return { kind: 'revoked' };
    }
    state.used.add(refreshToken);
    state.rotations += 1;
    const next = `renewal-${state.rotations + 1}`;
    state.valid.add(next);
    return {
      kind: 'renewed',
      token: `token-${state.rotations + 1}`,
      expiresAt: Date.now() + 600_000,
      refreshToken: next,
    };
  };
  return { state, refreshDeviceSession };
});
type DeviceauthOriginalModule = typeof import('../features/account-auth/deviceAuth');
vi.mock('../features/account-auth/deviceAuth', async (importOriginal) => ({
  ...(await importOriginal<DeviceauthOriginalModule>()),
  refreshDeviceSession: server.refreshDeviceSession,
}));

/** One editor window's view of the secrets every window shares. */
function windowOver(backing: Map<string, string>): vscode.SecretStorage {
  return {
    get: async (key: string) => backing.get(key),
    store: async (key: string, value: string) => {
      backing.set(key, value);
    },
    delete: async (key: string) => {
      backing.delete(key);
    },
    onDidChange: () => ({ dispose: () => undefined }),
  } as unknown as vscode.SecretStorage;
}

describe('account renewal across editor windows', () => {
  let backing: Map<string, string>;

  beforeEach(async () => {
    // Load the renewal module once so two windows do not trip over its first import.
    await import('../features/account-auth/deviceAuth');
    backing = new Map();
    Object.assign(server.state, {
      valid: new Set(['renewal-1']),
      used: new Set<string>(),
      compromised: false,
      calls: 0,
      rotations: 0,
      latencyMs: 20,
    });
    await setAccountToken(windowOver(backing), 'token-1', Date.now() - 1, 'renewal-1');
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renews once when two windows find the session expired at the same moment', async () => {
    const first = windowOver(backing);
    const second = windowOver(backing);

    const [firstToken, secondToken] = await Promise.all([
      getAccountToken(first),
      getAccountToken(second),
    ]);

    expect(server.state.compromised).toBe(false);
    expect(server.state.calls).toBe(1);
    expect(firstToken).toBe('token-2');
    expect(secondToken).toBe('token-2');
    await expect(getAccountAuthState(first)).resolves.toMatchObject({ status: 'signed-in' });
    await expect(getAccountAuthState(second)).resolves.toMatchObject({ status: 'signed-in' });
    await expect(getAccountRefreshToken(second)).resolves.toBe('renewal-2');
  });

  it('lets a window that arrives mid-renewal adopt the renewed session instead of renewing again', async () => {
    server.state.latencyMs = 300;
    const first = windowOver(backing);
    const second = windowOver(backing);

    const firstToken = getAccountToken(first);
    await new Promise((resolve) => setTimeout(resolve, 80));
    const secondToken = getAccountToken(second);

    await expect(Promise.all([firstToken, secondToken])).resolves.toEqual(['token-2', 'token-2']);
    expect(server.state.calls).toBe(1);
    expect(server.state.compromised).toBe(false);
  });

  it('still renews on its own when the other window died holding the lease', async () => {
    backing.set(
      'agiWorkforce.accountRenewalLease',
      JSON.stringify({ owner: 'dead-window', expiresAt: Date.now() - 1 }),
    );

    await expect(getAccountToken(windowOver(backing))).resolves.toBe('token-2');
    expect(server.state.calls).toBe(1);
  });

  it('leaves no lease behind after a renewal', async () => {
    await getAccountToken(windowOver(backing));

    expect(backing.get('agiWorkforce.accountRenewalLease')).toBeUndefined();
  });
});

/**
 * VS Code runs each window's extensions in their own process, and every
 * SecretStorage call is a round trip to a process the windows share. The tests
 * above give two windows one synchronous Map inside one module instance, which
 * cannot show a write that lands after the other window already looked. Here
 * each window loads its own copy of the module (its own custody, its own
 * globals) over storage whose reads and writes take time on the way in and on
 * the way out. The model is a simulation; the latency of a real keychain is
 * measured in the packaged two-window run that stays owed.
 */
type ApiModule = typeof import('../utils/api');

interface Window {
  api: ApiModule;
  secrets: vscode.SecretStorage;
}

function sharedStore(backing: Map<string, string>, legMs: number): vscode.SecretStorage {
  const leg = (): Promise<void> =>
    legMs > 0 ? new Promise((resolve) => setTimeout(resolve, legMs)) : Promise.resolve();
  return {
    get: async (key: string) => {
      await leg();
      const seen = backing.get(key);
      await leg();
      return seen;
    },
    store: async (key: string, value: string) => {
      await leg();
      backing.set(key, value);
      await leg();
    },
    delete: async (key: string) => {
      await leg();
      backing.delete(key);
      await leg();
    },
    onDidChange: () => ({ dispose: () => undefined }),
  } as unknown as vscode.SecretStorage;
}

async function openWindow(backing: Map<string, string>, legMs: number): Promise<Window> {
  vi.resetModules();
  const api = await import('../utils/api');
  // Load the renewal module now: its first import takes real time, which a fake clock cannot wait for.
  await import('../features/account-auth/deviceAuth');
  return { api, secrets: sharedStore(backing, legMs) };
}

describe('account renewal across two editor processes with slow shared storage', () => {
  beforeEach(() => {
    Object.assign(server.state, {
      valid: new Set(['renewal-1']),
      used: new Set<string>(),
      compromised: false,
      calls: 0,
      rotations: 0,
      latencyMs: 600,
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // One window's store takes `leg` ms in each direction and the other's takes
  // 10 ms. Either can look first, and the second starts `startsAfter` ms later,
  // so every order of "looked, wrote, saw the other's write" is covered, in
  // particular a write that lands after the other window already read the lease.
  const cases = [5, 25, 75, 150, 250, 400].flatMap((leg) =>
    [0, 0.4, 1, 1.6, 2.5].flatMap((factor) =>
      [true, false].map((slowFirst) => ({
        leg,
        startsAfter: Math.round(leg * factor),
        slowFirst,
      })),
    ),
  );

  it.each(cases)(
    'renews once when a $leg ms store window meets a fast one $startsAfter ms apart (slow first: $slowFirst)',
    async ({ leg, startsAfter, slowFirst }) => {
      const backing = new Map<string, string>();
      const slow = await openWindow(backing, leg);
      const fast = await openWindow(backing, 10);
      const seeding = sharedStore(backing, 0);
      await slow.api.setAccountToken(seeding, 'token-1', Date.now() - 1, 'renewal-1');
      vi.useFakeTimers();
      const [first, second] = slowFirst ? [slow, fast] : [fast, slow];

      const firstToken = first.api.getAccountToken(first.secrets);
      const secondToken = new Promise<string | undefined>((resolve) => {
        setTimeout(
          () => void second.api.getAccountToken(second.secrets).then(resolve),
          startsAfter,
        );
      });
      await vi.advanceTimersByTimeAsync(120_000);
      const tokens = await Promise.all([firstToken, secondToken]);

      expect(server.state.compromised).toBe(false);
      expect(server.state.calls).toBe(1);
      expect(tokens).toEqual(['token-2', 'token-2']);
    },
  );
});

/**
 * Real storage calls do not each take the same time. A constant latency per
 * window orders every read and write the same way each run; an independent
 * latency per call reaches orders the constant sweep never does, such as one
 * window reading the session between another window's two writes.
 */
function jitteredStore(
  backing: Map<string, string>,
  maxMs: number,
  random: () => number,
): vscode.SecretStorage {
  const leg = (): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, Math.floor(random() * (maxMs + 1))));
  return {
    get: async (key: string) => {
      await leg();
      const seen = backing.get(key);
      await leg();
      return seen;
    },
    store: async (key: string, value: string) => {
      await leg();
      backing.set(key, value);
      await leg();
    },
    delete: async (key: string) => {
      await leg();
      backing.delete(key);
      await leg();
    },
    onDidChange: () => ({ dispose: () => undefined }),
  } as unknown as vscode.SecretStorage;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

describe('account renewal across two editor processes with jittered storage latency', () => {
  beforeEach(() => {
    Object.assign(server.state, {
      valid: new Set(['renewal-1']),
      used: new Set<string>(),
      compromised: false,
      calls: 0,
      rotations: 0,
      latencyMs: 600,
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const jitterCases = [4, 20, 50].flatMap((maxMs) =>
    Array.from({ length: 60 }, (_, seed) => ({ maxMs, seed })),
  );

  it.each(jitterCases)(
    'renews once and never signs a window out at up to $maxMs ms a storage call (seed $seed)',
    async ({ maxMs, seed }) => {
      const backing = new Map<string, string>();
      const random = seededRandom(seed * 7919 + maxMs);
      const a = await openWindow(backing, 0);
      const b = await openWindow(backing, 0);
      a.secrets = jitteredStore(backing, maxMs, random);
      b.secrets = jitteredStore(backing, maxMs, random);
      await a.api.setAccountToken(sharedStore(backing, 0), 'token-1', Date.now() - 1, 'renewal-1');
      vi.useFakeTimers();

      const first = a.api.getAccountToken(a.secrets);
      const second = new Promise<string | undefined>((resolve) => {
        setTimeout(
          () => void b.api.getAccountToken(b.secrets).then(resolve),
          Math.floor(random() * (maxMs * 2 + 1)),
        );
      });
      await vi.advanceTimersByTimeAsync(120_000);
      const tokens = await Promise.all([first, second]);

      expect(server.state.compromised).toBe(false);
      expect(server.state.calls).toBe(1);
      expect(tokens).toEqual(['token-2', 'token-2']);
    },
  );
});
