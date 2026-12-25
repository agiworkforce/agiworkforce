import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { createServer } from 'node:http';
import {
  describeDeviceAuthorizationBrowser,
  deviceAuthorizationOpenTimeoutMs,
  MAX_CONSECUTIVE_POLL_FAULTS,
  pollDeviceAuthorization,
  refreshDeviceSession,
  requestDeviceAuthorization,
  revokeDeviceAuthorization,
  signInToAgiCloud,
  signOutOfAgiCloud,
  tryOpenDeviceAuthorizationUrl,
  type DeviceAuthPost,
} from '../features/account-auth/deviceAuth';
import { getAccountRefreshToken, getAccountToken } from '../utils/api';
import { ACCOUNT_REFUSAL_TEXT_MAX_LENGTH } from '../utils/accountRefusal';
import {
  clearAccountStanding,
  currentAccountStanding,
} from '../features/account-notice/accountStanding';

const ACCOUNT_TOKEN_KEY = 'agiWorkforce.accountToken';
const ACCOUNT_TOKEN_EXPIRES_AT_KEY = 'agiWorkforce.accountTokenExpiresAt';
const ACCOUNT_TOKEN_EXPIRED_KEY = 'agiWorkforce.accountTokenExpired';
const ACCOUNT_REFRESH_TOKEN_KEY = 'agiWorkforce.accountRefreshToken';
const SHARED_ACCOUNT_SESSION_KEY = 'agiWorkforce.sharedAccountSession';

/// A SecretStorage double that records every write, so a test can assert both
/// that the credential went here and that nothing else ever saw it.
function createSecretStorage(): vscode.SecretStorage & {
  entries: Map<string, string>;
  stored: Array<[string, string]>;
  deleted: string[];
} {
  const entries = new Map<string, string>();
  const stored: Array<[string, string]> = [];
  const deleted: string[] = [];
  return {
    entries,
    stored,
    deleted,
    get: (key: string) => Promise.resolve(entries.get(key)),
    store: (key: string, value: string) => {
      entries.set(key, value);
      stored.push([key, value]);
      return Promise.resolve();
    },
    delete: (key: string) => {
      entries.delete(key);
      deleted.push(key);
      return Promise.resolve();
    },
    onDidChange: (() => ({
      dispose: () => undefined,
    })) as unknown as vscode.SecretStorage['onDidChange'],
  };
}

describe('VS Code AGI Cloud device authorization', () => {
  it('starts the shared RFC 8628 flow and accepts a same-origin prefilled approval URL', async () => {
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        device_code: '8cc8544f-7d36-4ec3-aae2-ce49740fa59c',
        user_code: 'ABCD-2345',
        verification_uri: 'https://agiworkforce.com/auth/device',
        verification_uri_complete: 'https://agiworkforce.com/auth/device?user_code=ABCD-2345',
        interval: 5,
        expires_in: 900,
      }),
    });

    const result = await requestDeviceAuthorization('https://agiworkforce.com', post);

    expect(post).toHaveBeenCalledWith('https://agiworkforce.com/api/auth/device/code', {
      surface: 'vscode',
    });
    expect(result.userCode).toBe('ABCD-2345');
    expect(result.verificationUrl).toBe('https://agiworkforce.com/auth/device?user_code=ABCD-2345');
    expect(result.pollIntervalMs).toBe(5_000);
    expect(result.expiresInMs).toBe(900_000);
  });

  it('rejects an approval URL that leaves the trusted AGI web origin', async () => {
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        device_code: '8cc8544f-7d36-4ec3-aae2-ce49740fa59c',
        user_code: 'ABCD-2345',
        verification_uri: 'https://agiworkforce.com/auth/device',
        verification_uri_complete: 'https://attacker.example/collect?user_code=ABCD-2345',
        interval: 5,
        expires_in: 900,
      }),
    });

    await expect(requestDeviceAuthorization('https://agiworkforce.com', post)).rejects.toThrow(
      'untrusted verification URL',
    );
  });

  it('maps authorization_pending to a retryable poll result', async () => {
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 403,
      body: JSON.stringify({ error: 'authorization_pending' }),
    });

    await expect(
      pollDeviceAuthorization(
        'https://agiworkforce.com',
        '8cc8544f-7d36-4ec3-aae2-ce49740fa59c',
        post,
      ),
    ).resolves.toEqual({ kind: 'pending' });
  });

  it('returns a durable token and absolute expiry after approval', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_750_000_000_000);
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        access_token: 'signed-developer-token',
        token_type: 'Bearer',
        expires_in: 604800,
      }),
    });

    await expect(
      pollDeviceAuthorization(
        'https://agiworkforce.com',
        '8cc8544f-7d36-4ec3-aae2-ce49740fa59c',
        post,
      ),
    ).resolves.toEqual({
      kind: 'approved',
      token: 'signed-developer-token',
      expiresAt: 1_750_604_800_000,
    });
  });

  it('treats expired and denied device codes as terminal outcomes', async () => {
    const expiredPost = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 400,
      body: JSON.stringify({ error: 'expired_token' }),
    });
    const deniedPost = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 400,
      body: JSON.stringify({ error: 'access_denied' }),
    });

    await expect(
      pollDeviceAuthorization(
        'https://agiworkforce.com',
        '8cc8544f-7d36-4ec3-aae2-ce49740fa59c',
        expiredPost,
      ),
    ).resolves.toEqual({ kind: 'expired' });
    await expect(
      pollDeviceAuthorization(
        'https://agiworkforce.com',
        '8cc8544f-7d36-4ec3-aae2-ce49740fa59c',
        deniedPost,
      ),
    ).resolves.toEqual({ kind: 'denied' });
  });

  it('revokes an approved editor credential through the shared gateway logout route', async () => {
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 200,
      body: JSON.stringify({ ok: true, revoked: true }),
    });

    await expect(
      revokeDeviceAuthorization(
        'https://api.agiworkforce.com',
        { token: 'signed-developer-token' },
        post,
      ),
    ).resolves.toBe(true);

    expect(post).toHaveBeenCalledWith(
      'https://api.agiworkforce.com/api/auth/logout',
      {},
      {
        Authorization: 'Bearer signed-developer-token',
        'X-Requested-With': 'XMLHttpRequest',
      },
    );
  });

  it('reports a remote revocation failure without throwing', async () => {
    const post = vi.fn<DeviceAuthPost>().mockRejectedValue(new Error('offline'));

    await expect(
      revokeDeviceAuthorization(
        'https://api.agiworkforce.com',
        { token: 'signed-developer-token' },
        post,
      ),
    ).resolves.toBe(false);
  });

  it('does not block device polling when VS Code cannot confirm the browser launch', async () => {
    const neverResolves = vi.fn(() => new Promise<boolean>(() => undefined));

    await expect(
      tryOpenDeviceAuthorizationUrl(
        'https://agiworkforce.com/auth/device?user_code=ABCD-2345',
        neverResolves,
        1,
      ),
    ).resolves.toBe('unconfirmed');
  });

  it('distinguishes a rejected browser launch from an accepted launch', async () => {
    await expect(
      tryOpenDeviceAuthorizationUrl(
        'https://agiworkforce.com/auth/device?user_code=ABCD-2345',
        vi.fn().mockResolvedValue(false),
        25,
      ),
    ).resolves.toBe('rejected');
    await expect(
      tryOpenDeviceAuthorizationUrl(
        'https://agiworkforce.com/auth/device?user_code=ABCD-2345',
        vi.fn().mockResolvedValue(true),
        25,
      ),
    ).resolves.toBe('opened');
  });
});

describe('VS Code device session renewal', () => {
  const REFRESH_URL = 'https://agiworkforce.com/api/auth/device/refresh';

  it('rotates the session and hands back the next renewal credential', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_750_000_000_000);
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        access_token: 'rotated-token',
        refresh_token: 'next-renewal-credential',
        token_type: 'Bearer',
        expires_in: 3600,
      }),
    });

    await expect(
      refreshDeviceSession('https://agiworkforce.com', 'renewal-credential', post),
    ).resolves.toEqual({
      kind: 'renewed',
      token: 'rotated-token',
      expiresAt: 1_750_003_600_000,
      refreshToken: 'next-renewal-credential',
    });
    expect(post).toHaveBeenCalledWith(REFRESH_URL, { refresh_token: 'renewal-credential' });
  });

  it('treats a transport failure as unavailable, never as a revocation', async () => {
    const post = vi.fn<DeviceAuthPost>().mockRejectedValue(new Error('offline'));

    await expect(
      refreshDeviceSession('https://agiworkforce.com', 'renewal-credential', post),
    ).resolves.toEqual({ kind: 'unavailable' });
  });

  it('reports a rejected or replayed credential as revoked', async () => {
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 400,
      body: JSON.stringify({ error: 'invalid_grant' }),
    });

    await expect(
      refreshDeviceSession('https://agiworkforce.com', 'renewal-credential', post),
    ).resolves.toEqual({ kind: 'revoked' });
  });

  it('carries the acceptance page through when terms moved on', async () => {
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 403,
      body: JSON.stringify({
        error: 'terms_acceptance_required',
        acceptance_url: 'https://agiworkforce.com/login/complete?redirectTo=%2F',
      }),
    });

    await expect(
      refreshDeviceSession('https://agiworkforce.com', 'renewal-credential', post),
    ).resolves.toEqual({
      kind: 'terms-required',
      acceptanceUrl: 'https://agiworkforce.com/login/complete?redirectTo=%2F',
    });
  });

  it('refuses a rotation that came back without a replacement credential', async () => {
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 200,
      body: JSON.stringify({ access_token: 'rotated', token_type: 'Bearer', expires_in: 3600 }),
    });

    await expect(
      refreshDeviceSession('https://agiworkforce.com', 'renewal-credential', post),
    ).resolves.toEqual({ kind: 'unavailable' });
  });

  it('bounds the reason an unavailable account is given to one short line without links', async () => {
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 403,
      body: JSON.stringify({
        error: 'account_unavailable',
        error_description: `Suspended [details](command:workbench.action.terminal.new).\n${'x'.repeat(5_000)}`,
      }),
    });

    const result = await refreshDeviceSession(
      'https://agiworkforce.com',
      'renewal-credential',
      post,
    );

    expect(result.kind).toBe('account-unavailable');
    const message = result.kind === 'account-unavailable' ? result.message : '';
    expect(message.startsWith('Suspended [details] (command:')).toBe(true);
    expect(message).not.toContain('\n');
    expect(message).not.toContain('](');
    expect(Array.from(message)).toHaveLength(ACCOUNT_REFUSAL_TEXT_MAX_LENGTH);
  });

  it('bounds the reason a refused sign-in is given to one short line', async () => {
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 403,
      body: JSON.stringify({
        error: 'account_unavailable',
        error_description: `Refused.\n${'x'.repeat(5_000)}`,
      }),
    });

    const result = await pollDeviceAuthorization(
      'https://agiworkforce.com',
      '8cc8544f-7d36-4ec3-aae2-ce49740fa59c',
      post,
    );

    expect(result.kind).toBe('account-unavailable');
    const message = result.kind === 'account-unavailable' ? result.message : '';
    expect(message.startsWith('Refused. x')).toBe(true);
    expect(message).not.toContain('\n');
    expect(Array.from(message)).toHaveLength(ACCOUNT_REFUSAL_TEXT_MAX_LENGTH);
  });

  it('keeps the reason and the page the server named for a refused sign-in and a refused renewal', async () => {
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 403,
      body: JSON.stringify({
        error: 'account_unavailable',
        error_description: 'Your account has been suspended.',
        reason: 'suspended',
        recovery_url: 'https://agiworkforce.com/appeal',
      }),
    });
    const refused = {
      kind: 'account-unavailable',
      message: 'Your account has been suspended.',
      reason: 'suspended',
      recoveryUrl: 'https://agiworkforce.com/appeal',
    };

    await expect(
      pollDeviceAuthorization('https://agiworkforce.com', 'device-code', post),
    ).resolves.toEqual(refused);
    await expect(
      refreshDeviceSession('https://agiworkforce.com', 'renewal-credential', post),
    ).resolves.toEqual(refused);
  });

  it('leaves the reason out when the server sends none', async () => {
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 403,
      body: JSON.stringify({ error: 'account_unavailable', error_description: 'Held.' }),
    });

    await expect(
      refreshDeviceSession('https://agiworkforce.com', 'renewal-credential', post),
    ).resolves.toEqual({ kind: 'account-unavailable', message: 'Held.' });
  });

  it('leaves a refusal that is not an account refusal as a rejection', async () => {
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 400,
      body: JSON.stringify({ error: 'invalid_request', error_description: 'Bad request.' }),
    });

    const result = await pollDeviceAuthorization('https://agiworkforce.com', 'device-code', post);

    expect(result.kind).toBe('rejected');
  });
});

describe('VS Code device authorization in a remote window', () => {
  it('says where the approval page opens for SSH, WSL and dev containers', () => {
    expect(describeDeviceAuthorizationBrowser(undefined)).toContain('this computer');
    for (const remoteName of ['ssh-remote', 'wsl', 'dev-container', 'attached-container']) {
      expect(describeDeviceAuthorizationBrowser(remoteName)).toContain('your own computer');
    }
    expect(describeDeviceAuthorizationBrowser('wsl')).toContain('WSL');
    expect(describeDeviceAuthorizationBrowser('ssh-remote')).toContain('the SSH host');
  });

  it('waits longer for a launch the remote has to forward to the local client', () => {
    const local = deviceAuthorizationOpenTimeoutMs(undefined);
    for (const remoteName of ['ssh-remote', 'wsl', 'dev-container', 'codespaces', 'tunnel']) {
      expect(deviceAuthorizationOpenTimeoutMs(remoteName)).toBeGreaterThan(local);
    }
  });
});

describe('VS Code AGI Cloud credential storage', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const startBody = JSON.stringify({
    device_code: '8cc8544f-7d36-4ec3-aae2-ce49740fa59c',
    user_code: 'ABCD-2345',
    verification_uri: 'https://agiworkforce.com/auth/device',
    verification_uri_complete: 'https://agiworkforce.com/auth/device?user_code=ABCD-2345',
    interval: 5,
    expires_in: 900,
  });

  it('puts an approved token in SecretStorage and nowhere else', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_750_000_000_000);
    const secrets = createSecretStorage();
    const post = vi.fn<DeviceAuthPost>(async (url) =>
      url.endsWith('/api/auth/device/code')
        ? { status: 200, body: startBody }
        : {
            status: 200,
            body: JSON.stringify({
              access_token: 'signed-developer-token',
              token_type: 'Bearer',
              expires_in: 604800,
            }),
          },
    );

    const signedIn = signInToAgiCloud(secrets, post, vi.fn().mockResolvedValue(true));
    await vi.advanceTimersByTimeAsync(5_000);

    await expect(signedIn).resolves.toBe(true);
    expect(secrets.stored).toEqual([
      [ACCOUNT_TOKEN_KEY, 'signed-developer-token'],
      // Approval lands one poll interval after the clock was pinned.
      [ACCOUNT_TOKEN_EXPIRES_AT_KEY, String(1_750_000_000_000 + 5_000 + 604_800_000)],
    ]);
    // The token is readable only back through SecretStorage.
    await expect(getAccountToken(secrets)).resolves.toBe('signed-developer-token');
    expect(secrets.entries.get(ACCOUNT_TOKEN_KEY)).toBe('signed-developer-token');
  });

  it('stores the renewal credential the approval returned, in SecretStorage only', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_750_000_000_000);
    const secrets = createSecretStorage();
    const post = vi.fn<DeviceAuthPost>(async (url) =>
      url.endsWith('/api/auth/device/code')
        ? { status: 200, body: startBody }
        : {
            status: 200,
            body: JSON.stringify({
              access_token: 'signed-developer-token',
              refresh_token: 'renewal-credential',
              token_type: 'Bearer',
              expires_in: 604800,
            }),
          },
    );

    const signedIn = signInToAgiCloud(secrets, post, vi.fn().mockResolvedValue(true));
    await vi.advanceTimersByTimeAsync(5_000);

    await expect(signedIn).resolves.toBe(true);
    expect(secrets.entries.get(ACCOUNT_REFRESH_TOKEN_KEY)).toBe('renewal-credential');
    await expect(getAccountRefreshToken(secrets)).resolves.toBe('renewal-credential');
  });

  it('adds five seconds to the poll interval each time the server says slow_down', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_750_000_000_000);
    const secrets = createSecretStorage();
    const polledAt: number[] = [];
    let polls = 0;
    const post = vi.fn<DeviceAuthPost>(async (url) => {
      if (url.endsWith('/api/auth/device/code')) return { status: 200, body: startBody };
      polledAt.push(Date.now());
      polls += 1;
      return polls < 3
        ? { status: 429, body: JSON.stringify({ error: 'slow_down' }) }
        : {
            status: 200,
            body: JSON.stringify({
              access_token: 'signed-developer-token',
              token_type: 'Bearer',
              expires_in: 604800,
            }),
          };
    });

    const signedIn = signInToAgiCloud(secrets, post, vi.fn().mockResolvedValue(true));
    await vi.advanceTimersByTimeAsync(5_000 + 10_000 + 15_000);

    await expect(signedIn).resolves.toBe(true);
    expect(polledAt.map((at) => at - 1_750_000_000_000)).toEqual([5_000, 15_000, 30_000]);
  });

  it('keeps polling when the browser did not open, so the link opened by hand still signs in', async () => {
    vi.mocked(vscode.window.showErrorMessage).mockClear();
    vi.mocked(vscode.window.showInformationMessage).mockClear();
    vi.useFakeTimers();
    const secrets = createSecretStorage();
    const reported: string[] = [];
    vi.mocked(vscode.window.withProgress).mockImplementationOnce((async (
      _options: unknown,
      task: (progress: unknown, token: unknown) => Promise<unknown>,
    ) =>
      task(
        { report: ({ message }: { message: string }) => reported.push(message) },
        { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) },
      )) as never);
    const post = vi.fn<DeviceAuthPost>(async (url) =>
      url.endsWith('/api/auth/device/code')
        ? { status: 200, body: startBody }
        : {
            status: 200,
            body: JSON.stringify({
              access_token: 'signed-developer-token',
              token_type: 'Bearer',
              expires_in: 604800,
            }),
          },
    );

    const signedIn = signInToAgiCloud(secrets, post, vi.fn().mockResolvedValue(false));
    await vi.advanceTimersByTimeAsync(5_000);

    await expect(signedIn).resolves.toBe(true);
    expect(reported[0]).toContain('The sign-in page did not open.');
    expect(reported[0]).toContain(
      '[Open the sign-in page](https://agiworkforce.com/auth/device?user_code=ABCD-2345)',
    );
    expect(reported[0]).toContain('approve code ABCD-2345');
    expect(vscode.window.showErrorMessage).not.toHaveBeenCalled();
    expect(vscode.window.showInformationMessage).not.toHaveBeenCalledWith(
      expect.stringContaining('ABCD-2345'),
      expect.anything(),
      expect.anything(),
    );
  });

  it('says in plain words that the sign-in could not start without a connection', async () => {
    vi.mocked(vscode.window.showErrorMessage).mockClear();
    const post = vi.fn<DeviceAuthPost>().mockRejectedValue(new Error('socket hang up'));

    await expect(signInToAgiCloud(createSecretStorage(), post)).resolves.toBe(false);

    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      'Could not start AGI Cloud sign-in: AGI Cloud could not be reached, check your connection.',
    );
  });

  it('waits through a short server fault while polling and still signs in', async () => {
    vi.mocked(vscode.window.showErrorMessage).mockClear();
    vi.mocked(vscode.window.showInformationMessage).mockClear();
    vi.useFakeTimers();
    const secrets = createSecretStorage();
    let polls = 0;
    const post = vi.fn<DeviceAuthPost>(async (url) => {
      if (url.endsWith('/api/auth/device/code')) return { status: 200, body: startBody };
      polls += 1;
      return polls <= MAX_CONSECUTIVE_POLL_FAULTS - 1
        ? { status: 503, body: 'upstream unavailable' }
        : {
            status: 200,
            body: JSON.stringify({
              access_token: 'signed-developer-token',
              token_type: 'Bearer',
              expires_in: 604800,
            }),
          };
    });

    const signedIn = signInToAgiCloud(secrets, post, vi.fn().mockResolvedValue(true));
    await vi.advanceTimersByTimeAsync(5_000 * MAX_CONSECUTIVE_POLL_FAULTS);

    await expect(signedIn).resolves.toBe(true);
    expect(vscode.window.showErrorMessage).not.toHaveBeenCalled();
  });

  it('gives up with the service-fault message after repeated server faults', async () => {
    vi.mocked(vscode.window.showErrorMessage).mockClear();
    vi.mocked(vscode.window.showInformationMessage).mockClear();
    vi.useFakeTimers();
    const secrets = createSecretStorage();
    const post = vi.fn<DeviceAuthPost>(async (url) =>
      url.endsWith('/api/auth/device/code')
        ? { status: 200, body: startBody }
        : { status: 502, body: 'bad gateway' },
    );

    const signedIn = signInToAgiCloud(secrets, post, vi.fn().mockResolvedValue(true));
    await vi.advanceTimersByTimeAsync(5_000 * MAX_CONSECUTIVE_POLL_FAULTS);

    await expect(signedIn).resolves.toBe(false);
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining('This is a service fault, not a rejection of your account.'),
    );
    expect(secrets.entries.size).toBe(0);
  });

  it('reads an account refusal sent with a server status as a refusal, not a service fault', async () => {
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({
      status: 503,
      body: JSON.stringify({
        error: 'account_unavailable',
        error_description: 'Your account is on hold.',
        reason: 'suspended',
      }),
    });

    await expect(
      pollDeviceAuthorization('https://agiworkforce.com', 'device-code', post),
    ).resolves.toEqual({
      kind: 'account-unavailable',
      message: 'Your account is on hold.',
      reason: 'suspended',
    });
  });

  it('ends with a message, not an exception, when the approval answer is unreadable', async () => {
    vi.mocked(vscode.window.showErrorMessage).mockClear();
    vi.mocked(vscode.window.showInformationMessage).mockClear();
    vi.useFakeTimers();
    const secrets = createSecretStorage();
    const post = vi.fn<DeviceAuthPost>(async (url) =>
      url.endsWith('/api/auth/device/code')
        ? { status: 200, body: startBody }
        : { status: 200, body: JSON.stringify({ unexpected: true }) },
    );

    const signedIn = signInToAgiCloud(secrets, post, vi.fn().mockResolvedValue(true));
    await vi.advanceTimersByTimeAsync(5_000);

    await expect(signedIn).resolves.toBe(false);
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      'AGI Cloud sent a sign-in answer the editor could not read. Start the sign-in again.',
    );
    expect(secrets.entries.size).toBe(0);
  });

  it('keeps a denied sign-in out of storage entirely', async () => {
    vi.useFakeTimers();
    const secrets = createSecretStorage();
    const post = vi.fn<DeviceAuthPost>(async (url) =>
      url.endsWith('/api/auth/device/code')
        ? { status: 200, body: startBody }
        : { status: 400, body: JSON.stringify({ error: 'access_denied' }) },
    );

    const signedIn = signInToAgiCloud(secrets, post, vi.fn().mockResolvedValue(true));
    await vi.advanceTimersByTimeAsync(5_000);

    await expect(signedIn).resolves.toBe(false);
    expect(secrets.stored).toEqual([]);
    expect(secrets.entries.size).toBe(0);
  });

  it('raises the account notice for a refused sign-in instead of an error toast', async () => {
    vi.useFakeTimers();
    clearAccountStanding();
    const secrets = createSecretStorage();
    const post = vi.fn<DeviceAuthPost>(async (url) =>
      url.endsWith('/api/auth/device/code')
        ? { status: 200, body: startBody }
        : {
            status: 403,
            body: JSON.stringify({
              error: 'account_unavailable',
              error_description: 'Your account has been suspended.',
              reason: 'suspended',
              recovery_url: 'https://agiworkforce.com/appeal',
            }),
          },
    );
    vi.mocked(vscode.window.showErrorMessage).mockClear();

    const signedIn = signInToAgiCloud(secrets, post, vi.fn().mockResolvedValue(true));
    await vi.advanceTimersByTimeAsync(5_000);

    await expect(signedIn).resolves.toBe(false);
    expect(currentAccountStanding()).toEqual({
      reason: 'suspended',
      message: 'Your account has been suspended.',
      recovery: { kind: 'url', url: 'https://agiworkforce.com/appeal' },
    });
    expect(vscode.window.showErrorMessage).not.toHaveBeenCalled();
    expect(secrets.entries.size).toBe(0);
    clearAccountStanding();
  });

  it('clears every stored credential key on sign-out', async () => {
    const secrets = createSecretStorage();
    await secrets.store(ACCOUNT_TOKEN_KEY, 'signed-developer-token');
    await secrets.store(ACCOUNT_TOKEN_EXPIRES_AT_KEY, String(Date.now() + 60_000));
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({ status: 200, body: '{}' });

    await expect(signOutOfAgiCloud(secrets, post)).resolves.toBe(true);

    expect(secrets.deleted).toEqual(
      expect.arrayContaining([
        ACCOUNT_TOKEN_KEY,
        ACCOUNT_TOKEN_EXPIRES_AT_KEY,
        ACCOUNT_TOKEN_EXPIRED_KEY,
        ACCOUNT_REFRESH_TOKEN_KEY,
      ]),
    );
    expect([...secrets.entries]).toEqual([[SHARED_ACCOUNT_SESSION_KEY, 'disabled']]);
    await expect(getAccountToken(secrets)).resolves.toBeUndefined();
  });

  it('revokes remotely before clearing, and still clears when revocation fails', async () => {
    const secrets = createSecretStorage();
    await secrets.store(ACCOUNT_TOKEN_KEY, 'signed-developer-token');
    const post = vi.fn<DeviceAuthPost>().mockRejectedValue(new Error('offline'));

    await expect(signOutOfAgiCloud(secrets, post)).resolves.toBe(false);

    expect(post).toHaveBeenCalledWith(
      'https://agiworkforce.com/api/auth/logout',
      {},
      expect.objectContaining({ Authorization: 'Bearer signed-developer-token' }),
    );
    expect([...secrets.entries]).toEqual([[SHARED_ACCOUNT_SESSION_KEY, 'disabled']]);
  });

  it('keeps localhost device-account revocation on the configured web API at port 3000', async () => {
    const original = vscode.workspace.getConfiguration('agiWorkforce');
    vi.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue({
      ...original,
      inspect: <T>(key: string) =>
        key === 'apiEndpoint'
          ? { key, globalValue: 'http://localhost:3000/api/llm/v1' as T }
          : original.inspect<T>(key),
    });
    const secrets = createSecretStorage();
    await secrets.store(ACCOUNT_TOKEN_KEY, 'synthetic-local-device-token');
    const post = vi.fn<DeviceAuthPost>().mockResolvedValue({ status: 200, body: '{"ok":true}' });
    await expect(signOutOfAgiCloud(secrets, post)).resolves.toBe(true);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(
      'http://localhost:3000/api/auth/logout',
      {},
      expect.objectContaining({ Authorization: 'Bearer synthetic-local-device-token' }),
    );
    expect([...secrets.entries]).toEqual([[SHARED_ACCOUNT_SESSION_KEY, 'disabled']]);
  });

  it('sends the production revocation transport only to the configured private loopback server', async () => {
    const received: Array<{ path: string; authorization: string | undefined }> = [];
    const server = createServer((request, response) => {
      received.push({ path: request.url!, authorization: request.headers.authorization });
      response.setHeader('content-type', 'application/json');
      response.end('{"ok":true}');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const address = server.address();
      if (!address || typeof address === 'string')
        throw new Error('The private test server did not bind');
      const original = vscode.workspace.getConfiguration('agiWorkforce');
      vi.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue({
        ...original,
        inspect: <T>(key: string) =>
          key === 'apiEndpoint'
            ? { key, globalValue: `http://127.0.0.1:${address.port}/api/llm/v1` as T }
            : original.inspect<T>(key),
      });
      const secrets = createSecretStorage();
      await secrets.store(ACCOUNT_TOKEN_KEY, 'synthetic-local-device-token');
      await expect(signOutOfAgiCloud(secrets)).resolves.toBe(true);
      expect(received).toEqual([
        { path: '/api/auth/logout', authorization: 'Bearer synthetic-local-device-token' },
      ]);
      expect([...secrets.entries]).toEqual([[SHARED_ACCOUNT_SESSION_KEY, 'disabled']]);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  it('signs out locally without revoking the CLI session when its credential was borrowed', async () => {
    const secrets = createSecretStorage();
    await secrets.store(
      SHARED_ACCOUNT_SESSION_KEY,
      JSON.stringify({ ownerId: 'cli-user', token: 'borrowed-cli-token' }),
    );
    const post = vi.fn<DeviceAuthPost>();

    await expect(signOutOfAgiCloud(secrets, post)).resolves.toBe(true);
    expect(post).not.toHaveBeenCalled();
    expect([...secrets.entries]).toEqual([[SHARED_ACCOUNT_SESSION_KEY, 'disabled']]);
  });
});
