import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import * as https from 'https';
import { EventEmitter } from 'events';
import {
  refreshAgentPlan,
  resolveAccountPresence,
  signChatsInAsEditorAccount,
  signIn,
  useCliAccountEverywhere,
} from '../features/surfaces/accountAccess';
import { CliCapabilityAdapter } from '../features/surfaces/cliCapabilities';
import {
  COPY_SIGN_IN_CODE_COMMAND,
  cancelPendingSignIn,
  resetDeviceCodePromptForTests,
} from '../features/account-auth/deviceCodeActions';
import { revokeDeviceAuthorization, signInToAgiCloud } from '../features/account-auth/deviceAuth';
import { resolveConfiguredCli } from '../platform/config';
import {
  CLI_NOT_FOUND_MARKER,
  LocalRuntimeProtocolError,
} from '../integrations/localRuntimeClient';
import {
  fetchAccountIdentity,
  getCloudWebOrigin,
  setAccountToken,
  shareAccountCredentialFrom,
} from '../utils/api';
import { type LocalRuntimePool } from '../integrations/localRuntimePool';

type DeviceAuthModule = typeof import('../features/account-auth/deviceAuth');
type ConfigModule = typeof import('../platform/config');

vi.mock('../features/account-auth/deviceAuth', async (importOriginal) => ({
  ...(await importOriginal<DeviceAuthModule>()),
  signInToAgiCloud: vi.fn(async () => false),
  revokeDeviceAuthorization: vi.fn(async () => true),
}));

type ApiModule = typeof import('../utils/api');
vi.mock('../utils/api', async (importOriginal) => ({
  ...(await importOriginal<ApiModule>()),
  fetchAccountIdentity: vi.fn(async () => undefined),
}));

vi.mock('https', () => ({ request: vi.fn() }));

vi.mock('../platform/config', async (importOriginal) => ({
  ...(await importOriginal<ConfigModule>()),
  resolveConfiguredCli: vi.fn(() => ({ ok: true, path: '/usr/local/bin/agi' })),
}));

function poolWith(client: Record<string, unknown>): LocalRuntimePool {
  return { forWorkspace: () => client } as unknown as LocalRuntimePool;
}

function emptySecrets(): vscode.SecretStorage {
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

let reported: string[] = [];

function copyCodeCommand(): () => Promise<void> {
  const call = vi
    .mocked(vscode.commands.registerCommand)
    .mock.calls.find(([id]) => id === COPY_SIGN_IN_CODE_COMMAND);
  if (!call) throw new Error('copy command not registered');
  return call[1] as () => Promise<void>;
}

beforeEach(() => {
  (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = [
    { uri: vscode.Uri.file('/repo'), name: 'repo', index: 0 },
  ];
});

afterEach(() => {
  (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = undefined;
});

describe('sign-in through the CLI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetDeviceCodePromptForTests();
    reported = [];
    vi.mocked(vscode.window.withProgress).mockImplementation((async (
      _options: unknown,
      task: (progress: unknown, token: unknown) => Promise<unknown>,
    ) =>
      task(
        { report: ({ message }: { message: string }) => reported.push(message) },
        { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) },
      )) as never);
  });

  it('shows the code inside the progress, never as a message that outlives the sign-in', async () => {
    const secrets = emptySecrets();
    const adapter = new CliCapabilityAdapter(
      poolWith({
        startAccountLogin: async () => ({
          loginId: 'login-1',
          verificationUrl: `${getCloudWebOrigin()}/auth/device?user_code=AB12-CD34`,
          userCode: 'AB12-CD34',
        }),
        waitForAccountLogin: async () => {
          await setAccountToken(secrets, 'fixture-confirmed-token');
          return { outcome: 'completed', account: { signedIn: true } };
        },
      }),
    );

    await expect(signIn(secrets, adapter)).resolves.toBe(true);

    expect(reported).toEqual([expect.stringContaining('Approve code AB12-CD34')]);
    const messages = vi.mocked(vscode.window.showInformationMessage).mock.calls.map(([m]) => m);
    expect(messages).toEqual(['Signed in.']);
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
  });

  it('joins a second start to the sign-in that waits instead of making a second code', async () => {
    const secrets = emptySecrets();
    let approve!: () => void;
    const approved = new Promise<void>((resolve) => {
      approve = resolve;
    });
    const startAccountLogin = vi.fn(async () => ({
      loginId: 'login-1',
      verificationUrl: `${getCloudWebOrigin()}/auth/device`,
      userCode: 'AB12-CD34',
    }));
    const adapter = new CliCapabilityAdapter(
      poolWith({
        startAccountLogin,
        waitForAccountLogin: async () => {
          await approved;
          await setAccountToken(secrets, 'fixture-confirmed-token');
          return { outcome: 'completed', account: { signedIn: true } };
        },
      }),
    );

    const first = signIn(secrets, adapter);
    const doubleClick = signIn(secrets, adapter);
    await vi.waitFor(() => expect(reported).toHaveLength(1));
    const later = signIn(secrets, adapter);
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      'A sign-in is already waiting for approval in your browser.',
      'Open sign-in page',
      'Cancel',
    );
    approve();

    await expect(Promise.all([first, doubleClick, later])).resolves.toEqual([true, true, true]);
    expect(startAccountLogin).toHaveBeenCalledOnce();
    expect(reported).toHaveLength(1);
  });

  it('ends the code prompt once the sign-in finished, so copying it says it ended', async () => {
    const secrets = emptySecrets();
    const write = vi.spyOn(vscode.env.clipboard, 'writeText').mockResolvedValue(undefined);
    const adapter = new CliCapabilityAdapter(
      poolWith({
        startAccountLogin: async () => ({
          loginId: 'login-2',
          verificationUrl: `${getCloudWebOrigin()}/auth/device`,
          userCode: 'AB12-CD34',
        }),
        waitForAccountLogin: async () => ({
          outcome: 'expired',
          message: 'Sign-in expired. Start again.',
        }),
      }),
    );

    await expect(signIn(secrets, adapter)).resolves.toBe(false);
    await copyCodeCommand()();

    expect(write).not.toHaveBeenCalled();
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      'That sign-in has ended. Start it again to get a new code.',
    );
  });

  it('says the approval page opens on your own computer in a remote window', async () => {
    const env = vscode.env as { remoteName?: string };
    const before = env.remoteName;
    env.remoteName = 'ssh-remote';
    try {
      const secrets = emptySecrets();
      const adapter = new CliCapabilityAdapter(
        poolWith({
          startAccountLogin: async () => ({
            loginId: 'login-remote',
            verificationUrl: `${getCloudWebOrigin()}/auth/device`,
            userCode: 'AB12-CD34',
          }),
          waitForAccountLogin: async () => ({ outcome: 'expired', message: 'Sign-in expired.' }),
        }),
      );

      await signIn(secrets, adapter);

      expect(reported[0]).toContain('on your own computer');
    } finally {
      env.remoteName = before;
    }
  });

  it('names the page and keeps waiting when the browser did not open', async () => {
    vi.mocked(vscode.env.openExternal).mockResolvedValueOnce(false);
    const secrets = emptySecrets();
    const adapter = new CliCapabilityAdapter(
      poolWith({
        startAccountLogin: async () => ({
          loginId: 'login-3',
          verificationUrl: `${getCloudWebOrigin()}/auth/device`,
          userCode: 'AB12-CD34',
        }),
        waitForAccountLogin: async () => {
          await setAccountToken(secrets, 'fixture-confirmed-token');
          return { outcome: 'completed', account: { signedIn: true } };
        },
      }),
    );

    await expect(signIn(secrets, adapter)).resolves.toBe(true);

    expect(reported[0]).toContain('The sign-in page did not open.');
    expect(reported[0]).toContain('approve code AB12-CD34');
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
  });
});

describe('cancelling from a surface', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetDeviceCodePromptForTests();
  });

  it('ends the CLI login when a surface cancels the waiting sign-in', async () => {
    const cancelAccountLogin = vi.fn(async () => undefined);
    const adapter = new CliCapabilityAdapter(
      poolWith({
        startAccountLogin: async () => ({
          loginId: 'login-surface-cancel',
          verificationUrl: `${getCloudWebOrigin()}/auth/device`,
          userCode: 'AB12-CD34',
        }),
        waitForAccountLogin: () => new Promise(() => undefined),
        cancelAccountLogin,
      }),
    );

    const signedIn = signIn(emptySecrets(), adapter);
    await vi.waitFor(() => expect(cancelPendingSignIn()).toBe(true));

    await expect(signedIn).resolves.toBe(false);
    expect(cancelAccountLogin).toHaveBeenCalledWith('login-surface-cancel');
  });
});

describe('sign-in in the editor alone', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(signInToAgiCloud).mockResolvedValue(true);
  });

  it('shows what the CLI says when the account service is down, and does not ask it again', async () => {
    const reason =
      'Sign-in is not available right now. Try again later, or use a model on this computer with Ollama or LM Studio. For support: 500, req-7';
    const adapter = new CliCapabilityAdapter(
      poolWith({
        startAccountLogin: async () => {
          throw new LocalRuntimeProtocolError(reason, -32010, { reason: 'sign_in_unavailable' });
        },
      }),
    );

    await expect(signIn(emptySecrets(), adapter)).resolves.toBe(false);

    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(reason);
    expect(signInToAgiCloud).not.toHaveBeenCalled();
  });

  it('says the CLI is not installed and offers the install, instead of "could not be reached"', async () => {
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Install AGI CLI' as never);
    const adapter = new CliCapabilityAdapter(
      poolWith({
        accountStatus: async () => {
          throw new Error(`${CLI_NOT_FOUND_MARKER}: The AGI CLI could not be started.`);
        },
      }),
    );

    await expect(signIn(emptySecrets(), adapter)).resolves.toBe(true);

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      'Signed in to AGI Cloud. Install the AGI CLI so the agent can read files and run commands in this workspace.',
      'Install AGI CLI',
    );
    await vi.waitFor(() =>
      expect(vscode.commands.executeCommand).toHaveBeenCalledWith('agi-workforce.installCli'),
    );
  });

  it('treats a configured CLI that resolves nowhere as not installed', async () => {
    vi.mocked(resolveConfiguredCli).mockReturnValueOnce({
      ok: false,
      configured: 'agi',
      reason: 'not-found',
    });
    const adapter = new CliCapabilityAdapter(
      poolWith({
        accountStatus: async () => {
          throw new Error('spawn failed');
        },
      }),
    );

    await signIn(emptySecrets(), adapter);

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining('Install the AGI CLI'),
      'Install AGI CLI',
    );
  });

  it('keeps "could not be reached" for an installed CLI that did not answer', async () => {
    const adapter = new CliCapabilityAdapter(
      poolWith({
        accountStatus: async () => {
          throw new Error('The AGI CLI did not answer in time.');
        },
      }),
    );

    await signIn(emptySecrets(), adapter);

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      'Signed in to AGI Cloud, but the AGI CLI could not be reached, so the agent cannot run yet.',
    );
  });
});

describe('confirming the CLI session after its sign-in', () => {
  function meAnswers(...answers: Array<{ status: number; body: string }>) {
    vi.mocked(https.request).mockImplementation(((
      _options: https.RequestOptions,
      callback: (response: EventEmitter) => void,
    ) => {
      const answer = answers.shift() ?? { status: 503, body: '{}' };
      const response = Object.assign(new EventEmitter(), {
        statusCode: answer.status,
        headers: {},
      });
      queueMicrotask(() => {
        callback(response);
        response.emit('data', Buffer.from(answer.body));
        response.emit('end');
      });
      return Object.assign(new EventEmitter(), { end: vi.fn(), setTimeout: vi.fn() });
    }) as never);
  }

  function cliThatSignsIn(): CliCapabilityAdapter {
    return new CliCapabilityAdapter(
      poolWith({
        startAccountLogin: async () => ({
          loginId: 'login-503',
          verificationUrl: `${getCloudWebOrigin()}/auth/device`,
          userCode: 'AB12-CD34',
        }),
        waitForAccountLogin: async () => ({ outcome: 'completed', account: { signedIn: true } }),
      }),
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    resetDeviceCodePromptForTests();
    shareAccountCredentialFrom(async () => ({ token: 'cli-token' }));
  });

  afterEach(() => {
    shareAccountCredentialFrom(undefined);
    vi.mocked(https.request).mockReset();
  });

  it('offers a retry, not a second sign-in, when the account check meets an outage', async () => {
    meAnswers(
      { status: 503, body: '{"error":"unavailable"}' },
      { status: 200, body: '{"id":"user-1"}' },
    );
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Try again' as never);

    await expect(signIn(emptySecrets(), cliThatSignsIn())).resolves.toBe(true);

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      'The CLI signed in, but AGI Cloud did not answer when the editor checked the account. Try again in a moment.',
      'Try again',
    );
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalledWith(
      expect.anything(),
      'Sign in to the editor',
    );
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith('Signed in.');
  });

  it('still offers the editor sign-in when the server answered and refused the session', async () => {
    meAnswers({ status: 200, body: '{}' });

    await expect(signIn(emptySecrets(), cliThatSignsIn())).resolves.toBe(false);

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      'The CLI signed in, but the editor could not confirm that session.',
      'Sign in to the editor',
    );
  });
});

describe('a session borrowed from the CLI follows the CLI', () => {
  const SHARED_KEY = 'agiWorkforce.sharedAccountSession';

  function secretsHolding(entries: Record<string, string>): vscode.SecretStorage & {
    peek: (key: string) => string | undefined;
  } {
    const store = new Map(Object.entries(entries));
    return {
      get: async (key: string) => store.get(key),
      store: async (key: string, value: string) => {
        store.set(key, value);
      },
      delete: async (key: string) => {
        store.delete(key);
      },
      onDidChange: () => ({ dispose: () => undefined }),
      peek: (key: string) => store.get(key),
    } as unknown as vscode.SecretStorage & { peek: (key: string) => string | undefined };
  }

  const borrowed = JSON.stringify({ ownerId: 'user-1', token: 'cli-token' });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('drops the borrowed session and offers sign-in once the CLI is signed out', async () => {
    const secrets = secretsHolding({ [SHARED_KEY]: borrowed });
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Sign in' as never);
    const adapter = new CliCapabilityAdapter(
      poolWith({ accountStatus: async () => ({ signedIn: false }) }),
    );

    const presence = await resolveAccountPresence(secrets, adapter);

    expect(presence.signedIn).toBe(false);
    expect(secrets.peek(SHARED_KEY)).toBeUndefined();
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining("The agent's sign-in on this computer is no longer valid"),
      'Sign in',
    );
    await vi.waitFor(() =>
      expect(vscode.commands.executeCommand).toHaveBeenCalledWith('agi-workforce.signIn'),
    );
  });

  it('signs in through the CLI when the borrowed session is one the CLI no longer holds', async () => {
    const secrets = secretsHolding({ [SHARED_KEY]: borrowed });
    vi.mocked(signInToAgiCloud).mockClear();
    const startAccountLogin = vi.fn(async () => ({
      loginId: 'login-after-cli-sign-out',
      verificationUrl: `${getCloudWebOrigin()}/auth/device`,
      userCode: 'AB12-CD34',
    }));
    const adapter = new CliCapabilityAdapter(
      poolWith({
        accountStatus: async () => ({ signedIn: false }),
        startAccountLogin,
        waitForAccountLogin: async () => ({
          outcome: 'expired',
          message: 'Sign-in expired. Start again.',
        }),
      }),
    );

    await signIn(secrets, adapter);

    expect(startAccountLogin).toHaveBeenCalledTimes(1);
    expect(signInToAgiCloud).not.toHaveBeenCalled();
    expect(secrets.peek(SHARED_KEY)).toBeUndefined();
  });

  it('keeps the borrowed session while the CLI is still signed in', async () => {
    const secrets = secretsHolding({ [SHARED_KEY]: borrowed });
    const adapter = new CliCapabilityAdapter(
      poolWith({ accountStatus: async () => ({ signedIn: true, email: 'a@example.com' }) }),
    );

    await expect(resolveAccountPresence(secrets, adapter)).resolves.toMatchObject({
      signedIn: true,
    });
    expect(secrets.peek(SHARED_KEY)).toBe(borrowed);
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
  });

  it('shows the account the CLI signed in as, not the one its session was borrowed from', async () => {
    const secrets = secretsHolding({
      [SHARED_KEY]: JSON.stringify({ ownerId: 'user-1', email: 'a@example.com', token: 'a-token' }),
    });
    const adapter = new CliCapabilityAdapter(
      poolWith({
        accountStatus: async () => ({ signedIn: true, email: 'b@example.com', tier: 'premium' }),
      }),
    );

    await expect(resolveAccountPresence(secrets, adapter)).resolves.toMatchObject({
      signedIn: true,
      source: 'cli',
      cli: { email: 'b@example.com', tier: 'premium' },
    });
    expect(secrets.peek(SHARED_KEY)).toBeUndefined();
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
  });

  it('keeps the editor its own session whatever the CLI says', async () => {
    const secrets = secretsHolding({ 'agiWorkforce.accountToken': 'editor-token' });
    const accountStatus = vi.fn(async () => ({ signedIn: false }));
    const adapter = new CliCapabilityAdapter(poolWith({ accountStatus }));

    await expect(resolveAccountPresence(secrets, adapter)).resolves.toMatchObject({
      signedIn: true,
      source: 'extension',
    });
    expect(secrets.peek('agiWorkforce.accountToken')).toBe('editor-token');
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
  });

  it('keeps the borrowed session when the CLI cannot answer', async () => {
    const secrets = secretsHolding({ [SHARED_KEY]: borrowed });
    const adapter = new CliCapabilityAdapter(
      poolWith({
        accountStatus: async () => {
          throw new Error('The AGI CLI did not answer in time.');
        },
      }),
    );

    await expect(resolveAccountPresence(secrets, adapter)).resolves.toMatchObject({
      signedIn: true,
    });
    expect(secrets.peek(SHARED_KEY)).toBe(borrowed);
  });
});

describe('the editor and the agent on different accounts', () => {
  function secretsWithEditorSession(): vscode.SecretStorage & {
    peek: (key: string) => string | undefined;
  } {
    const store = new Map<string, string>([
      ['agiWorkforce.accountToken', 'editor-token'],
      ['agiWorkforce.accountRefreshToken', 'editor-refresh'],
    ]);
    return {
      get: async (key: string) => store.get(key),
      store: async (key: string, value: string) => {
        store.set(key, value);
      },
      delete: async (key: string) => {
        store.delete(key);
      },
      onDidChange: () => ({ dispose: () => undefined }),
      peek: (key: string) => store.get(key),
    } as unknown as vscode.SecretStorage & { peek: (key: string) => string | undefined };
  }

  function cliAs(email: string, extra: Record<string, unknown> = {}): CliCapabilityAdapter {
    return new CliCapabilityAdapter(
      poolWith({
        accountStatus: async () => ({ signedIn: true, email, tier: 'premium' }),
        ...extra,
      }),
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchAccountIdentity).mockResolvedValue({
      displayName: 'A',
      email: 'a@example.com',
      accountType: 'Personal account',
      planName: 'Premium',
      tier: 'premium',
    });
  });

  it('shows the account chats run on and says once that the editor holds another', async () => {
    const secrets = secretsWithEditorSession();
    const adapter = cliAs('b@example.com');

    const presence = await resolveAccountPresence(secrets, adapter);
    await resolveAccountPresence(secrets, adapter);

    expect(presence).toMatchObject({
      signedIn: true,
      source: 'cli',
      cli: { email: 'b@example.com' },
      mismatch: { editor: 'a@example.com', cli: 'b@example.com' },
    });
    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1);
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      'The editor is signed in as a@example.com, but chats run as b@example.com.',
      'Use b@example.com everywhere',
      'Sign chats in as a@example.com',
    );
  });

  it('reports no mismatch when both hold the same account', async () => {
    const presence = await resolveAccountPresence(
      secretsWithEditorSession(),
      cliAs('A@Example.com'),
    );

    expect(presence).toEqual({ signedIn: true, source: 'extension' });
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
  });

  it('"Use B everywhere" revokes and drops the editor session so the CLI account is adopted', async () => {
    const secrets = secretsWithEditorSession();

    await useCliAccountEverywhere(secrets, { editor: 'a@example.com', cli: 'b@example.com' });

    expect(revokeDeviceAuthorization).toHaveBeenCalledWith(getCloudWebOrigin(), {
      token: 'editor-token',
      refreshToken: 'editor-refresh',
    });
    expect(secrets.peek('agiWorkforce.accountToken')).toBeUndefined();
    expect(secrets.peek('agiWorkforce.accountRefreshToken')).toBeUndefined();
    // No sign-out marker: the CLI's session may be adopted.
    expect(secrets.peek('agiWorkforce.sharedAccountSession')).toBeUndefined();
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      'The editor and chats now use b@example.com.',
    );
  });

  it('"Sign chats in as A" signs the CLI in while the editor keeps its session', async () => {
    const secrets = secretsWithEditorSession();
    const startAccountLogin = vi.fn(async () => ({
      loginId: 'login-as-editor-account',
      verificationUrl: `${getCloudWebOrigin()}/auth/device`,
      userCode: 'AB12-CD34',
    }));
    const adapter = cliAs('b@example.com', {
      startAccountLogin,
      waitForAccountLogin: async () => ({ outcome: 'completed', account: { signedIn: true } }),
    });

    await expect(signChatsInAsEditorAccount(secrets, adapter)).resolves.toBe(true);

    expect(startAccountLogin).toHaveBeenCalledTimes(1);
    expect(secrets.peek('agiWorkforce.accountToken')).toBe('editor-token');
  });
});

describe('after a plan change', () => {
  it('asks the agent to drop and re-read its plan caches', async () => {
    const accountStatus = vi.fn(async () => ({ signedIn: true, email: 'b@example.com' }));
    await refreshAgentPlan(new CliCapabilityAdapter(poolWith({ accountStatus })));
    expect(accountStatus).toHaveBeenCalledWith(true);
  });

  it('does nothing harmful when the agent cannot answer', async () => {
    const adapter = new CliCapabilityAdapter(
      poolWith({
        accountStatus: async () => {
          throw new Error('not running');
        },
      }),
    );
    await expect(refreshAgentPlan(adapter)).resolves.toBeUndefined();
  });
});
