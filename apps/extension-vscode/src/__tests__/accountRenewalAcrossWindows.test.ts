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
