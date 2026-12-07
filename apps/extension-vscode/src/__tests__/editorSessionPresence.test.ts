/**
 * VSCODE-CLI-TOKEN-REPLACES-SESSION-01. When the editor's own session can no
 * longer be renewed, the sidebar must offer the editor's sign-in. It must not
 * report the AGI CLI's account, which may be another person's, as the editor's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { CliCapabilityAdapter } from '../features/surfaces';
import { resolveAccountPresence } from '../features/surfaces/accountAccess';
import type { LocalRuntimePool } from '../integrations/localRuntimePool';
import { getAccountRefreshToken, setAccountToken } from '../utils/api';

type RenewalResult = { kind: 'unavailable' } | { kind: 'revoked' };
const renewal = vi.hoisted(() => ({
  refreshDeviceSession: vi.fn<() => Promise<RenewalResult>>(),
}));
type DeviceAuthModule = typeof import('../features/account-auth/deviceAuth');
vi.mock('../features/account-auth/deviceAuth', async (importOriginal) => ({
  ...(await importOriginal<DeviceAuthModule>()),
  refreshDeviceSession: renewal.refreshDeviceSession,
}));

function memorySecrets(): vscode.SecretStorage {
  const store = new Map<string, string>();
  return {
    get: async (key: string) => store.get(key),
    store: async (key: string, value: string) => {
      store.set(key, value);
    },
    delete: async (key: string) => {
      store.delete(key);
    },
    onDidChange: () => ({ dispose: () => undefined }),
  } as unknown as vscode.SecretStorage;
}

function cliSignedInAs(email: string) {
  const accountStatus = vi.fn(async () => ({ signedIn: true, email }));
  const adapter = new CliCapabilityAdapter({
    forWorkspace: () => ({ accountStatus }),
  } as unknown as LocalRuntimePool);
  return { adapter, accountStatus };
}

describe('the sidebar after the editor session can no longer be renewed', () => {
  beforeEach(() => {
    renewal.refreshDeviceSession.mockReset();
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = [
      { uri: vscode.Uri.file('/repo'), name: 'repo', index: 0 },
    ];
  });
  afterEach(() => {
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = undefined;
  });

  it.each(['unavailable', 'revoked'] as const)(
    'offers editor sign-in instead of the CLI account when renewal is %s',
    async (kind) => {
      renewal.refreshDeviceSession.mockResolvedValue({ kind });
      const secrets = memorySecrets();
      await setAccountToken(secrets, 'expired-editor-token', Date.now() - 1, 'editor-renewal');
      const { adapter, accountStatus } = cliSignedInAs('someone-else@example.com');

      await expect(resolveAccountPresence(secrets, adapter)).resolves.toEqual({
        signedIn: false,
        source: 'none',
      });

      expect(accountStatus).not.toHaveBeenCalled();
      // A transient refusal keeps the grant for the next attempt; only a revocation drops it.
      await expect(getAccountRefreshToken(secrets)).resolves.toBe(
        kind === 'revoked' ? undefined : 'editor-renewal',
      );
    },
  );

  it('still shows the CLI account to an editor that never signed in', async () => {
    const { adapter } = cliSignedInAs('cli-user@example.com');

    await expect(resolveAccountPresence(memorySecrets(), adapter)).resolves.toMatchObject({
      signedIn: true,
      source: 'cli',
    });
  });
});
