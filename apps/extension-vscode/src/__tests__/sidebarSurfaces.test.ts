import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import * as vscode from 'vscode';
import {
  BUILT_IN_SLASH_COMMANDS,
  CLI_CAPABILITY_REQUIREMENT,
  CliCapabilityAdapter,
  CLOUD_TASK_ROW_ACTIONS,
  SCHEDULE_ROW_ACTIONS,
  SURFACE_MENU_ITEMS,
  buildSurfaceRows,
  composeSurfaceSections,
  mergeSessionRows,
  normalizeCapabilityEntries,
  slashMenuEntries,
  surfaceSectionItem,
} from '../features/surfaces';
import {
  REMOTE_CONTROL_COMING_SOON_LABEL,
  REMOTE_CONTROL_RELEASE_STATE,
} from '@agiworkforce/types';
import { remoteControlSlashDescription } from '../features/surfaces/surfaceMenu';
import {
  plainSignInFailure,
  resolveAccountPresence,
  signIn,
} from '../features/surfaces/accountAccess';
import { signInToAgiCloud } from '../features/account-auth/deviceAuth';
import { clearAccountToken, getCloudWebOrigin, setAccountToken } from '../utils/api';
import { type LocalRuntimePool } from '../integrations/localRuntimePool';
import { manageMcpServers } from '../features/surfaces/capabilityManagement';
import type { McpServerDetailsProvider } from '../features/surfaces/mcpServerDetails';
type ScanModule0 = typeof import('../features/account-auth/deviceAuth');

vi.mock('../features/account-auth/deviceAuth', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  signInToAgiCloud: vi.fn(async () => false),
}));

function manifestCommands(): string[] {
  const manifest = JSON.parse(readFileSync(resolve(__dirname, '../../package.json'), 'utf8')) as {
    contributes: { commands: { command: string }[] };
  };
  return manifest.contributes.commands.map((entry) => entry.command);
}

function poolWith(client: Record<string, unknown>): LocalRuntimePool {
  return { forWorkspace: () => client } as unknown as LocalRuntimePool;
}

function secretsWith(token: string | undefined): vscode.SecretStorage {
  const store = new Map<string, string>();
  if (token !== undefined) store.set('agiWorkforce.accountToken', token);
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

describe('the overflow menu', () => {
  it('maps every item to a declared command', () => {
    const declared = new Set(manifestCommands());
    for (const item of SURFACE_MENU_ITEMS) {
      expect(declared.has(item.command)).toBe(true);
    }
  });

  it('lists the surfaces the sidebar no longer contributes as trees', () => {
    expect(SURFACE_MENU_ITEMS.map((item) => item.id)).toEqual([
      'sessions',
      'projects',
      'artifacts',
      'work',
      'connectors',
      'memory',
      'personalization',
      'skills',
      'plugins',
      'mcp',
      'agents',
      'hooks',
      'instructions',
      'settings',
      'account',
      'help',
    ]);
  });
});

describe('surface rows', () => {
  it('carries the tree item label, description and inline actions into the pick', () => {
    const item = new vscode.TreeItem('Migrate the ledger');
    item.description = 'Running, updated 2m ago';
    item.tooltip = 'Waiting for approval\nrun_command';
    item.iconPath = new vscode.ThemeIcon('cloud');
    item.contextValue = 'cloudRunPendingApproval';

    const [row] = buildSurfaceRows([item], CLOUD_TASK_ROW_ACTIONS);

    expect(row?.label).toBe('$(cloud) Migrate the ledger');
    expect(row?.description).toBe('Running, updated 2m ago');
    expect(row?.detail).toBe('Waiting for approval, run_command');
    expect(row?.buttons).toHaveLength(2);
  });

  it('offers approve and reject only while a run waits for a decision', () => {
    const settled = new vscode.TreeItem('Done');
    settled.contextValue = 'cloudRun';

    expect(buildSurfaceRows([settled], CLOUD_TASK_ROW_ACTIONS)[0]?.buttons).toBeUndefined();
  });

  it('offers pause only on an active schedule and resume only on a paused one', () => {
    const pause = SCHEDULE_ROW_ACTIONS.find(
      (action) => action.command === 'agi-workforce.pauseSchedule',
    );
    const resume = SCHEDULE_ROW_ACTIONS.find(
      (action) => action.command === 'agi-workforce.resumeSchedule',
    );

    expect(pause?.matches('scheduleActive')).toBe(true);
    expect(pause?.matches('schedulePaused')).toBe(false);
    expect(resume?.matches('schedulePaused')).toBe(true);
    expect(resume?.matches('scheduleActive')).toBe(false);
  });

  it('renders a composed section as a separator rather than a selectable row', async () => {
    const composed = composeSurfaceSections([
      { label: 'Cloud tasks', provider: { getChildren: async () => [] } },
    ]);

    const rows = buildSurfaceRows(await composed.getChildren(), []);

    expect(rows[0]?.kind).toBe(vscode.QuickPickItemKind.Separator);
    expect(surfaceSectionItem('Schedules').contextValue).toBe('surfaceSection');
  });

  it('expands a group through the provider that produced it', async () => {
    const run = new vscode.TreeItem('Run R');
    run.contextValue = 'cloudRun';
    const group = new vscode.TreeItem('Working', vscode.TreeItemCollapsibleState.Expanded);
    group.contextValue = 'cloudTasksGroup';
    const schedule = new vscode.TreeItem('Schedule S');
    schedule.contextValue = 'scheduleActive';
    const cloudGetChildren = vi.fn(async (element?: vscode.TreeItem) =>
      element === group ? [run] : [group],
    );
    const scheduleGetChildren = vi.fn(async () => [schedule]);
    const composed = composeSurfaceSections([
      { label: 'Cloud tasks', provider: { getChildren: cloudGetChildren } },
      { label: 'Schedules', provider: { getChildren: scheduleGetChildren } },
    ]);

    const roots = await composed.getChildren();
    const rootGroup = roots.find((item) => item === group);
    const expanded = await composed.getChildren(rootGroup);

    expect(expanded).toEqual([run]);
    expect(cloudGetChildren).toHaveBeenLastCalledWith(group);
    expect(scheduleGetChildren).toHaveBeenCalledTimes(1);
  });

  it('returns nothing for an element the composition did not produce', async () => {
    const composed = composeSurfaceSections([
      { label: 'Cloud tasks', provider: { getChildren: async () => [] } },
    ]);

    expect(await composed.getChildren(new vscode.TreeItem('Stranger'))).toEqual([]);
  });
});

describe('the sessions sheet', () => {
  it('merges local and cloud rows newest first and labels each source', () => {
    const rows = mergeSessionRows(
      [
        {
          id: 'cloud_1',
          title: 'Ledger migration',
          updatedAt: '2026-09-14T11:00:00.000Z',
          source: 'cloud',
        },
        {
          id: 'local_1',
          title: 'Fix the composer',
          updatedAt: '2026-09-14T11:30:00.000Z',
          source: 'local',
        },
      ],
      Date.parse('2026-09-14T12:00:00.000Z'),
    );

    expect(rows.map((row) => row.id)).toEqual(['local_1', 'cloud_1']);
    expect(rows.map((row) => row.sourceLabel)).toEqual(['Local', 'Cloud']);
    expect(rows[0]?.age).toBe('30m ago');
  });

  it('names an untitled session rather than rendering an empty row', () => {
    const [row] = mergeSessionRows([
      { id: 'local_2', title: '   ', updatedAt: '2026-09-14T11:30:00.000Z', source: 'local' },
    ]);

    expect(row?.title).toBe('Untitled session');
  });
});

describe('the CLI capability adapter', () => {
  beforeEach(() => {
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = [
      { uri: vscode.Uri.file('/repo'), name: 'repo', index: 0 },
    ];
  });

  afterEach(() => {
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = undefined;
    vi.restoreAllMocks();
  });

  it('does not call a family the handshake says this CLI does not offer', async () => {
    const listSkills = vi.fn(async () => ({ skills: [{ name: 'deploy' }] }));
    const listHooks = vi.fn(async () => ({ hooks: [{ name: 'pre-commit' }] }));
    const adapter = new CliCapabilityAdapter(
      poolWith({
        initialize: async () => ({ capabilities: { skills: false, hooks: true } }),
        listSkills,
        listHooks,
      }),
    );

    await expect(adapter.listEntries('skills')).resolves.toEqual({
      status: 'unavailable',
      reason: 'The AGI CLI for this workspace does not offer skills.',
    });
    expect(listSkills).not.toHaveBeenCalled();
    await expect(adapter.listEntries('hooks')).resolves.toEqual({
      status: 'ok',
      value: [{ label: 'pre-commit' }],
    });
    expect(listHooks).toHaveBeenCalledOnce();
  });

  it('reports a failed handshake instead of calling the family', async () => {
    const listPlugins = vi.fn(async () => ({ plugins: [] }));
    const adapter = new CliCapabilityAdapter(
      poolWith({
        initialize: async () => {
          throw new Error('AGI CLI exited');
        },
        listPlugins,
      }),
    );

    await expect(adapter.listEntries('plugins')).resolves.toEqual({
      status: 'failed',
      reason: 'AGI CLI exited',
    });
    expect(listPlugins).not.toHaveBeenCalled();
  });

  it('reports the CLI requirement instead of an empty list on protocol 7', async () => {
    const adapter = new CliCapabilityAdapter(poolWith({}));

    const result = await adapter.listEntries('skills');

    expect(result).toEqual({ status: 'unavailable', reason: CLI_CAPABILITY_REQUIREMENT });
  });

  it('normalizes the skill and instruction shapes the app server returns', () => {
    expect(
      normalizeCapabilityEntries({
        skills: [
          { name: 'deploy', description: 'Ship it', scope: 'project', path: '.agents/deploy' },
        ],
      }),
    ).toEqual([{ label: 'deploy', description: 'Ship it', detail: '.agents/deploy' }]);

    expect(
      normalizeCapabilityEntries({
        files: [{ path: 'AGENTS.md', kind: 'agents', bytes: 12, root: '/repo' }],
      }),
    ).toEqual([{ label: 'AGENTS.md', description: 'agents', detail: 'AGENTS.md' }]);
  });

  it('maps every slash command the extension serves to a declared command', () => {
    const declared = new Set(manifestCommands());
    for (const item of BUILT_IN_SLASH_COMMANDS) {
      expect(declared.has(item.command)).toBe(true);
    }
  });

  it('lists /remote-control as coming soon while its release state is coming soon', () => {
    expect(REMOTE_CONTROL_RELEASE_STATE).toBe('coming_soon');
    const served = BUILT_IN_SLASH_COMMANDS.find((item) => item.name === '/remote-control');
    expect(served?.description).toBe(REMOTE_CONTROL_COMING_SOON_LABEL);
    expect(remoteControlSlashDescription('coming_soon')).toBe(REMOTE_CONTROL_COMING_SOON_LABEL);
    expect(remoteControlSlashDescription('released')).toBe(
      "Continue this window's sessions from your phone",
    );
  });

  it('puts the commands people reach for first and the rest by name', () => {
    const names = slashMenuEntries([]).map((entry) => entry.name);
    expect(names.slice(0, 6)).toEqual([
      '/model',
      '/plan',
      '/compact',
      '/rewind',
      '/clear',
      '/resume',
    ]);
    const rest = names.slice(6);
    expect(rest).toEqual([...rest].sort((left, right) => left.localeCompare(right)));
  });

  it('keeps a skill or command file that shares only another name of an editor command', () => {
    const listed = (name: string, prompt: boolean, aliases: string[] = []) => ({
      name,
      description: `About ${name}`,
      source: prompt ? ('skill' as const) : ('builtin' as const),
      aliases,
      runnable: false,
      prompt,
    });
    const entries = slashMenuEntries([
      listed('pricing', true),
      listed('extra-usage', false, ['pricing']),
      listed('usage', true),
      listed('history', true),
      listed('context', false, ['ctx']),
    ]);
    const byName = new Map(entries.map((entry) => [entry.name, entry]));

    for (const name of ['/pricing', '/history']) {
      expect(byName.get(name)).toMatchObject({ words: 'message', action: { kind: 'prompt' } });
    }
    expect(byName.get('/usage')).toMatchObject({ words: 'none', action: { kind: 'command' } });
    expect(byName.has('/resume')).toBe(true);
    expect(byName.has('/context')).toBe(false);
  });

  it('keeps a listed command only when VS Code can run it, and serves aliases once', () => {
    const entries = slashMenuEntries([
      {
        name: 'init',
        description: 'Create AGENTS.md',
        source: 'builtin',
        aliases: [],
        runnable: false,
        prompt: true,
      },
      {
        name: 'vim',
        description: 'Toggle Vim keybindings',
        source: 'builtin',
        aliases: [],
        runnable: false,
      },
      {
        name: 'btw',
        description: 'Side question',
        source: 'builtin',
        aliases: [],
        runnable: false,
      },
      {
        name: 'perms',
        description: 'Permissions',
        source: 'builtin',
        aliases: [],
        runnable: false,
      },
      {
        name: 'permissions',
        description: 'Manage tool permissions',
        source: 'builtin',
        aliases: ['perms', 'approvals'],
        runnable: false,
      },
      {
        name: 'deploy',
        description: 'Ship it',
        source: 'skill',
        aliases: [],
        runnable: false,
        prompt: true,
      },
      { name: 'lint', description: 'Not runnable', source: 'skill', aliases: [], runnable: false },
      { name: 'doctor-x', description: 'Runs here', source: 'plugin', aliases: [], runnable: true },
    ]);
    const byName = new Map(entries.map((entry) => [entry.name, entry.action]));

    expect(byName.get('/init')).toEqual({ kind: 'prompt' });
    expect(byName.has('/vim')).toBe(false);
    expect(byName.has('/lint')).toBe(false);
    expect(byName.get('/btw')).toEqual({ kind: 'prompt' });
    expect(entries.filter((entry) => entry.name === '/btw')).toHaveLength(1);
    expect(byName.has('/perms')).toBe(false);
    expect(byName.get('/permissions')).toEqual({
      kind: 'command',
      command: 'agi-workforce.showSavedApprovals',
    });
    expect(byName.get('/deploy')).toEqual({ kind: 'prompt' });
    expect(byName.get('/doctor-x')).toEqual({ kind: 'cli' });
    expect(byName.get('/compact')).toEqual({
      kind: 'command',
      command: 'agi-workforce.compactConversation',
    });
  });

  it('falls back to the built-in slash list when commands/list is unavailable', async () => {
    const adapter = new CliCapabilityAdapter(poolWith({}));

    const listed = await adapter.listEntries('commands');
    const names =
      listed.status === 'ok' && listed.value.length > 0
        ? listed.value.map((entry) => entry.label)
        : BUILT_IN_SLASH_COMMANDS.map((entry) => entry.name);

    expect(listed.status).toBe('unavailable');
    expect(names).toContain('/model');
    expect(names).toContain('/clear');
  });
});

describe('single sign-in', () => {
  beforeEach(() => {
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = [
      { uri: vscode.Uri.file('/repo'), name: 'repo', index: 0 },
    ];
  });

  afterEach(() => {
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = undefined;
  });

  it('shows the CLI account when the editor has no existing session', async () => {
    const adapter = new CliCapabilityAdapter(
      poolWith({
        accountStatus: async () => ({ signedIn: true, email: 'dev@example.com', tier: 'max' }),
      }),
    );

    await expect(resolveAccountPresence(secretsWith(undefined), adapter)).resolves.toMatchObject({
      signedIn: true,
      source: 'cli',
    });
  });

  it('keeps the stored device-flow token when the CLI cannot answer', async () => {
    const adapter = new CliCapabilityAdapter(poolWith({}));

    await expect(resolveAccountPresence(secretsWith('extension-token'), adapter)).resolves.toEqual({
      signedIn: true,
      source: 'extension',
    });
  });

  it('keeps the account signed out after an explicit editor sign-out even when the CLI is signed in', async () => {
    const accountStatus = vi.fn(async () => ({ signedIn: true, email: 'different@example.com' }));
    const adapter = new CliCapabilityAdapter(poolWith({ accountStatus }));
    const secrets = secretsWith('previous-editor-token');
    await clearAccountToken(secrets);
    await expect(resolveAccountPresence(secrets, adapter)).resolves.toEqual({
      signedIn: false,
      source: 'none',
    });
    expect(accountStatus).not.toHaveBeenCalled();
  });

  it('uses the editor sign-in flow when reauthentication is needed', async () => {
    const startAccountLogin = vi.fn();
    const adapter = new CliCapabilityAdapter(poolWith({ startAccountLogin }));
    const secrets = secretsWith(undefined);
    await setAccountToken(secrets, 'expired-editor-token', Date.now() - 1);
    await signIn(secrets, adapter);
    expect(signInToAgiCloud).toHaveBeenCalledWith(secrets);
    expect(startAccountLogin).not.toHaveBeenCalled();
  });

  it('opens the browser and waits for the CLI device grant before reporting a sign-in', async () => {
    const waited: string[] = [];
    const secrets = secretsWith(undefined);
    const adapter = new CliCapabilityAdapter(
      poolWith({
        startAccountLogin: async () => ({
          loginId: 'login-1',
          verificationUrl: `${getCloudWebOrigin()}/auth/device`,
          userCode: 'AB12-CD34',
        }),
        waitForAccountLogin: async (loginId: string) => {
          waited.push(loginId);
          await setAccountToken(secrets, 'fixture-confirmed-token');
          return { outcome: 'completed', account: { signedIn: true } };
        },
      }),
    );

    await expect(signIn(secrets, adapter)).resolves.toBe(true);

    expect(waited).toEqual(['login-1']);
    expect(vscode.env.openExternal).toHaveBeenCalled();
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith('Signed in.');
  });

  it('signs in through the CLI again after an explicit sign-out, so the agent is signed in too', async () => {
    const secrets = secretsWith('previous-editor-token');
    await clearAccountToken(secrets);
    expect(await secrets.get('agiWorkforce.sharedAccountSession')).toBe('disabled');
    vi.mocked(signInToAgiCloud).mockClear();
    const startAccountLogin = vi.fn(async () => ({
      loginId: 'login-after-sign-out',
      verificationUrl: `${getCloudWebOrigin()}/auth/device`,
      userCode: 'AB12-CD34',
    }));
    const adapter = new CliCapabilityAdapter(
      poolWith({
        startAccountLogin,
        waitForAccountLogin: async () => ({
          outcome: 'completed',
          account: { signedIn: true },
        }),
      }),
    );

    await signIn(secrets, adapter);

    expect(startAccountLogin).toHaveBeenCalledTimes(1);
    expect(signInToAgiCloud).not.toHaveBeenCalled();
    expect(await secrets.get('agiWorkforce.sharedAccountSession')).toBeUndefined();
  });

  it('does not claim a sign-in while the agent is still signed out', async () => {
    vi.mocked(signInToAgiCloud).mockResolvedValueOnce(true);
    vi.mocked(vscode.window.showInformationMessage).mockClear();
    vi.mocked(vscode.window.showWarningMessage).mockClear();
    const adapter = new CliCapabilityAdapter(
      poolWith({ accountStatus: async () => ({ signedIn: false }) }),
    );

    await expect(signIn(secretsWith(undefined), adapter)).resolves.toBe(true);

    expect(vscode.window.showInformationMessage).not.toHaveBeenCalledWith('Signed in.');
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining(
        "Signed in, but the AGI CLI on this computer isn't. Sign it in to run the agent.",
      ),
      'Sign in the agent',
    );
  });

  it('says Signed in once the editor session and the agent agree', async () => {
    vi.mocked(signInToAgiCloud).mockResolvedValueOnce(true);
    vi.mocked(vscode.window.showInformationMessage).mockClear();
    const adapter = new CliCapabilityAdapter(
      poolWith({ accountStatus: async () => ({ signedIn: true, email: 'dev@example.com' }) }),
    );

    await expect(signIn(secretsWith(undefined), adapter)).resolves.toBe(true);

    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith('Signed in.');
  });

  it('ends the CLI login when the person cancels the sign-in', async () => {
    const cancelAccountLogin = vi.fn(async () => undefined);
    vi.mocked(vscode.window.withProgress).mockImplementationOnce((async (
      _options: unknown,
      task: (progress: unknown, token: unknown) => Promise<unknown>,
    ) =>
      task(
        { report: vi.fn() },
        {
          isCancellationRequested: false,
          onCancellationRequested: (listener: () => void) => {
            queueMicrotask(listener);
            return { dispose: () => undefined };
          },
        },
      )) as never);
    const adapter = new CliCapabilityAdapter(
      poolWith({
        startAccountLogin: async () => ({
          loginId: 'login-cancelled',
          verificationUrl: `${getCloudWebOrigin()}/auth/device`,
          userCode: 'AB12-CD34',
        }),
        waitForAccountLogin: () => new Promise(() => undefined),
        cancelAccountLogin,
      }),
    );

    await expect(signIn(secretsWith(undefined), adapter)).resolves.toBe(false);

    expect(cancelAccountLogin).toHaveBeenCalledWith('login-cancelled');
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      'Sign-in cancelled. The code no longer signs you in.',
    );
  });

  it('turns the CLI keyring failure into a next step instead of an environment variable', () => {
    expect(
      plainSignInFailure(
        "Couldn't save credentials in the OS keyring. On a trusted machine without a keyring, set AGIWORKFORCE_NO_KEYRING=1 to use an owner-only file",
      ),
    ).toBe(
      "AGI could not save your sign-in to this computer's secure storage. Unlock your keychain or password manager, then sign in again.",
    );
    expect(plainSignInFailure('The device code expired')).toBe('The device code expired');
  });

  it('never opens a sign-in page the CLI names outside the configured cloud origin', async () => {
    vi.mocked(vscode.env.openExternal).mockClear();
    vi.mocked(vscode.window.showInformationMessage).mockClear();
    const waitForAccountLogin = vi.fn();
    const adapter = new CliCapabilityAdapter(
      poolWith({
        startAccountLogin: async () => ({
          loginId: 'login-hostile',
          verificationUrl: 'https://evil.example.test/auth/device',
          userCode: 'AB12-CD34',
        }),
        waitForAccountLogin,
      }),
    );
    const secrets = secretsWith(undefined);

    await signIn(secrets, adapter);

    expect(vscode.env.openExternal).not.toHaveBeenCalled();
    expect(vscode.window.showInformationMessage).not.toHaveBeenCalledWith(
      expect.stringContaining('AB12-CD34'),
      expect.anything(),
      expect.anything(),
    );
    expect(waitForAccountLogin).not.toHaveBeenCalled();
    expect(signInToAgiCloud).toHaveBeenCalledWith(secrets);
  });

  it('reports an expired grant instead of pretending the sign-in happened', async () => {
    const adapter = new CliCapabilityAdapter(
      poolWith({
        startAccountLogin: async () => ({
          loginId: 'login-2',
          verificationUrl: `${getCloudWebOrigin()}/auth/device`,
        }),
        waitForAccountLogin: async () => ({
          outcome: 'expired',
          message: 'The device code expired before it was approved',
          account: { signedIn: false },
        }),
      }),
    );

    await expect(signIn(secretsWith(undefined), adapter)).resolves.toBe(false);

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      'The device code expired before it was approved',
    );
  });

  it('falls back to the extension device flow when the CLI cannot start a login', async () => {
    const adapter = new CliCapabilityAdapter(poolWith({}));

    await expect(signIn(secretsWith(undefined), adapter)).resolves.toBe(false);

    expect(signInToAgiCloud).toHaveBeenCalled();
  });
});

describe('workspace MCP refusals', () => {
  it('shows the reason and omits connection actions for a blocked server', async () => {
    const policyRefusal =
      "MCP server 'blocked' was not started: your workspace administrator has turned MCP servers off";
    const offers = vi.fn(async () => true);
    const call = vi.fn(async () => ({
      status: 'ok',
      value: {
        servers: [
          {
            name: 'blocked',
            status: 'blocked',
            transport: 'http',
            scope: 'user',
            policyRefusal,
            url: 'https://mcp.example.test/mcp',
          },
        ],
      },
    }));
    const adapter = { offers, call } as unknown as CliCapabilityAdapter;
    const details = {} as McpServerDetailsProvider;
    const managed = manageMcpServers(adapter, details);
    await vi.waitFor(() => {
      const pick = vi.mocked(vscode.window.createQuickPick).mock.results.at(-1)?.value;
      expect(pick?.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            label: '$(lock) blocked',
            detail: expect.stringContaining(policyRefusal),
          }),
        ]),
      );
    });
    const pick = vi.mocked(vscode.window.createQuickPick).mock.results.at(-1)?.value;
    const blocked = pick?.items.find(
      (item: vscode.QuickPickItem) => item.label === '$(lock) blocked',
    );
    expect(blocked?.description).toContain('Blocked by your workspace');
    expect(blocked?.buttons?.map((button: vscode.QuickInputButton) => button.tooltip)).toEqual([
      'Remove',
    ]);
    expect(blocked).not.toHaveProperty('run');
    pick?.hide();
    await managed;
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith('mcpServers');
  });
});
