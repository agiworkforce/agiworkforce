import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { idleRuntimePool } from './idleRuntimePool';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ManagedCloudProject } from '@agiworkforce/cloud-contracts';
import type { LocalRuntimePool } from '../integrations/localRuntimePool';
import {
  accountStandingForTurns,
  keepAccountComparisonsIn,
  resolveAccountPresence,
  TURN_COMPARISON_BUDGET_MS,
  useCliAccountEverywhere,
} from '../features/surfaces/accountAccess';
import { CliCapabilityAdapter } from '../features/surfaces/cliCapabilities';
import {
  resolveTurnAccountContext,
  turnMemoryFacts,
} from '../features/surfaces/turnAccountContext';
import {
  applyProjectToChat,
  buildProjectDetailItems,
  showProjectDetail,
} from '../features/projects/projectActions';
import * as projectsClient from '../features/projects/projectsClient';
import type { ProjectsWorkspace } from '../features/projects/projectsClient';
import {
  ACTIVE_CLOUD_PROJECT_KEY,
  clearActiveCloudProject,
  getActiveCloudProject,
  PROJECT_READ_FRESH_MS,
  setActiveCloudProject,
} from '../features/projects/activeProject';
import { declineTurnMemoryCommand } from '../memory/memoryCommands';
import { fetchAccountIdentity } from '../utils/api';
import { ExtensionContext } from './__mocks__/vscode';

type ApiModule = typeof import('../utils/api');
type DeviceAuthModule = typeof import('../features/account-auth/deviceAuth');

vi.mock('../utils/api', async (importOriginal) => ({
  ...(await importOriginal<ApiModule>()),
  fetchAccountIdentity: vi.fn(async () => undefined),
}));
vi.mock('https', () => ({ request: vi.fn() }));
vi.mock('../features/account-auth/deviceAuth', async (importOriginal) => ({
  ...(await importOriginal<DeviceAuthModule>()),
  revokeDeviceAuthorization: vi.fn(async () => undefined),
}));

type CliStatus = { signedIn: boolean; email?: string; tier?: string } | Error | 'never answers';

/** A CLI whose account can be changed between calls, as `agi login` in a terminal changes it. */
function cli(initial: CliStatus) {
  const state = { status: initial, asked: 0 };
  const adapter = new CliCapabilityAdapter({
    ...idleRuntimePool(),
    forWorkspace: () => ({
      accountStatus: async () => {
        state.asked += 1;
        if (state.status instanceof Error) throw state.status;
        if (state.status === 'never answers') return new Promise(() => undefined);
        return state.status;
      },
    }),
  } as unknown as LocalRuntimePool);
  return { adapter, state };
}

function secretsHolding(entries: Record<string, string>): vscode.SecretStorage {
  const store = new Map<string, string>(Object.entries(entries));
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

/** The editor signed in on its own, not through the CLI. */
function editorSession(): vscode.SecretStorage {
  return secretsHolding({
    'agiWorkforce.accountToken': 'editor-token',
    'agiWorkforce.accountRefreshToken': 'editor-refresh',
  });
}

function editorIs(email: string | undefined): void {
  vi.mocked(fetchAccountIdentity).mockResolvedValue(
    email === undefined
      ? undefined
      : {
          displayName: email,
          email,
          accountType: 'Personal account',
          planName: 'Premium',
          tier: 'premium',
        },
  );
}

const PROJECT = { id: 'project-a', name: 'Roadmap', instructions: 'Confidential roadmap.' };
const ACCOUNTS = { editor: 'a@example.com', cli: 'b@example.com' };

/** The two accounts while they differ, 'unconfirmed' until that is ruled out, otherwise nothing. */
async function standingAccountMismatch(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<typeof ACCOUNTS | 'unconfirmed' | undefined> {
  const standing = await accountStandingForTurns(secrets, adapter);
  if (standing.kind === 'mismatch') return standing.accounts;
  return standing.kind === 'unconfirmed' ? 'unconfirmed' : undefined;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  keepAccountComparisonsIn(new ExtensionContext().globalState);
  vscode.workspace.workspaceFolders = [
    { name: 'workspace', index: 0, uri: vscode.Uri.file('/workspace') },
  ];
  editorIs('a@example.com');
});

describe('the account mismatch a turn has to respect', () => {
  it('stands while the editor and the agent are signed in as different accounts', async () => {
    const { adapter } = cli({ signedIn: true, email: 'b@example.com' });

    expect(await standingAccountMismatch(editorSession(), adapter)).toEqual(ACCOUNTS);
  });

  it('does not stand when both are the same account, whatever the letter case', async () => {
    const { adapter } = cli({ signedIn: true, email: 'A@Example.com' });

    expect(await standingAccountMismatch(editorSession(), adapter)).toBeUndefined();
  });

  it('does not stand while nobody is signed in to the editor', async () => {
    const { adapter, state } = cli({ signedIn: true, email: 'b@example.com' });

    expect(await standingAccountMismatch(secretsHolding({}), adapter)).toBeUndefined();
    expect(state.asked).toBe(0);
    expect(fetchAccountIdentity).not.toHaveBeenCalled();
  });

  const borrowedFrom = (email: string) =>
    secretsHolding({
      'agiWorkforce.sharedAccountSession': JSON.stringify({
        ownerId: `id of ${email}`,
        email,
        token: 'cli-token',
      }),
    });

  it('does not stand while the agent still runs the account its session was borrowed from', async () => {
    const { adapter } = cli({ signedIn: true, email: 'B@example.com' });

    expect(await standingAccountMismatch(borrowedFrom('b@example.com'), adapter)).toBeUndefined();
    expect(fetchAccountIdentity).not.toHaveBeenCalled();
  });

  it('gives a turn nothing of a borrowed account once the agent signed in as another', async () => {
    const secrets = borrowedFrom('a@example.com');
    const { adapter } = cli({ signedIn: true, email: 'b@example.com' });

    expect(await standingAccountMismatch(secrets, adapter)).toBe('unconfirmed');
    expect(await secrets.get('agiWorkforce.sharedAccountSession')).toBeUndefined();
  });

  it('does not stand when the agent is signed out, since no other account can run a turn', async () => {
    const secrets = editorSession();
    const { adapter, state } = cli({ signedIn: true, email: 'b@example.com' });
    expect(await standingAccountMismatch(secrets, adapter)).toEqual(ACCOUNTS);

    state.status = { signedIn: false };

    expect(await standingAccountMismatch(secrets, adapter)).toBeUndefined();
  });

  it('reads the editor identity from the server once per session, not once per turn', async () => {
    const secrets = editorSession();
    const { adapter } = cli({ signedIn: true, email: 'b@example.com' });

    await standingAccountMismatch(secrets, adapter);
    await standingAccountMismatch(secrets, adapter);
    await standingAccountMismatch(secrets, adapter);

    expect(fetchAccountIdentity).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the agent cannot be asked', new Error('app-server closed')],
    ['the agent reports no email', { signedIn: true }],
  ] as Array<[string, CliStatus]>)(
    'keeps the last comparison when %s',
    async (_case, unreadable) => {
      const secrets = editorSession();
      const { adapter, state } = cli({ signedIn: true, email: 'b@example.com' });
      expect(await standingAccountMismatch(secrets, adapter)).toEqual(ACCOUNTS);

      state.status = unreadable;

      expect(await standingAccountMismatch(secrets, adapter)).toEqual(ACCOUNTS);
    },
  );

  it('keeps a mismatch the header found when the editor identity cannot be read afterwards', async () => {
    const secrets = editorSession();
    const { adapter } = cli({ signedIn: true, email: 'b@example.com' });
    expect((await resolveAccountPresence(secrets, adapter)).mismatch).toEqual(ACCOUNTS);

    editorIs(undefined);
    await resolveAccountPresence(secrets, adapter);

    expect(await standingAccountMismatch(secrets, adapter)).toEqual(ACCOUNTS);
  });

  it('keeps the last comparison, and does not fail, while the session cannot be read', async () => {
    const secrets = editorSession();
    const { adapter } = cli({ signedIn: true, email: 'b@example.com' });
    expect(await standingAccountMismatch(secrets, adapter)).toEqual(ACCOUNTS);
    const locked = {
      ...secrets,
      get: async () => {
        throw new Error('keychain unavailable');
      },
    } as unknown as vscode.SecretStorage;

    expect(await standingAccountMismatch(locked, adapter)).toEqual(ACCOUNTS);
  });

  it('is unconfirmed until the first comparison for a session can be made', async () => {
    const secrets = editorSession();
    editorIs(undefined);
    const { adapter, state } = cli({ signedIn: true, email: 'b@example.com' });
    expect(await standingAccountMismatch(secrets, adapter)).toBe('unconfirmed');

    state.status = new Error('app-server closed');
    expect(await standingAccountMismatch(secrets, adapter)).toBe('unconfirmed');

    editorIs('a@example.com');
    state.status = { signedIn: true, email: 'a@example.com' };
    expect(await standingAccountMismatch(secrets, adapter)).toBeUndefined();
  });

  it('keeps a session that was found to match when a later comparison fails', async () => {
    const secrets = editorSession();
    const { adapter, state } = cli({ signedIn: true, email: 'a@example.com' });
    expect(await standingAccountMismatch(secrets, adapter)).toBeUndefined();

    state.status = new Error('app-server closed');

    expect(await standingAccountMismatch(secrets, adapter)).toBeUndefined();
  });

  it('does not wait for an agent that is signed in with its cloud off and names no account', async () => {
    const { adapter } = cli({ signedIn: true });

    expect(await standingAccountMismatch(editorSession(), adapter)).toBeUndefined();
  });

  it('does not wait for an agent too old to report its account', async () => {
    const adapter = new CliCapabilityAdapter({
      ...idleRuntimePool(),
      forWorkspace: () => ({}),
    } as unknown as LocalRuntimePool);

    expect(await standingAccountMismatch(editorSession(), adapter)).toBeUndefined();
  });

  it('is unconfirmed while there is no agent to ask', async () => {
    vscode.workspace.workspaceFolders = undefined;
    const { adapter } = cli({ signedIn: true, email: 'a@example.com' });

    expect(await standingAccountMismatch(editorSession(), adapter)).toBe('unconfirmed');
  });

  it('ends when chats sign in as the editor account', async () => {
    const secrets = editorSession();
    const { adapter, state } = cli({ signedIn: true, email: 'b@example.com' });
    expect(await standingAccountMismatch(secrets, adapter)).toEqual(ACCOUNTS);

    state.status = { signedIn: true, email: 'a@example.com' };

    expect(await standingAccountMismatch(secrets, adapter)).toBeUndefined();
  });

  it('ends when the editor gives up its session for the agent account', async () => {
    const secrets = editorSession();
    const { adapter } = cli({ signedIn: true, email: 'b@example.com' });
    expect(await standingAccountMismatch(secrets, adapter)).toEqual(ACCOUNTS);

    await useCliAccountEverywhere(secrets, ACCOUNTS);

    expect(await standingAccountMismatch(secrets, adapter)).toBeUndefined();
  });

  it('is not inherited by another editor session', async () => {
    const { adapter, state } = cli({ signedIn: true, email: 'b@example.com' });
    expect(await standingAccountMismatch(editorSession(), adapter)).toEqual(ACCOUNTS);

    state.status = new Error('app-server closed');

    expect(await standingAccountMismatch(editorSession(), adapter)).toBe('unconfirmed');
  });
});

describe('a comparison the agent does not answer in time', () => {
  it('does not hold a turn, and the last comparison stands', async () => {
    const secrets = editorSession();
    const { adapter, state } = cli({ signedIn: true, email: 'b@example.com' });
    expect(await standingAccountMismatch(secrets, adapter)).toEqual(ACCOUNTS);
    state.status = 'never answers';
    vi.useFakeTimers();

    const turn = standingAccountMismatch(secrets, adapter);
    let settled = false;
    void turn.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(TURN_COMPARISON_BUDGET_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(await turn).toEqual(ACCOUNTS);
  });

  it('leaves a session never compared unconfirmed, so its turn carries nothing', async () => {
    const context = new ExtensionContext();
    await setActiveCloudProject(context.workspaceState, PROJECT);
    const { adapter } = cli('never answers');
    const store = { turnFacts: vi.fn(async () => [{ id: 'memory-1', text: 'Prefers tabs' }]) };
    vi.useFakeTimers();

    const pending = resolveTurnAccountContext(context.workspaceState, editorSession(), adapter);
    await vi.advanceTimersByTimeAsync(TURN_COMPARISON_BUDGET_MS);
    const turn = await pending;

    expect(turn).toEqual({ appliedProject: PROJECT, project: undefined, withheldFor: {} });
    expect(await turnMemoryFacts(turn, store as never)).toEqual([]);
    expect(store.turnFacts).not.toHaveBeenCalled();
  });

  it('asks a slow agent once, however many turns are waiting on it', async () => {
    const secrets = editorSession();
    const { adapter, state } = cli('never answers');
    vi.useFakeTimers();

    const turns = [
      standingAccountMismatch(secrets, adapter),
      standingAccountMismatch(secrets, adapter),
      standingAccountMismatch(secrets, adapter),
    ];
    await vi.advanceTimersByTimeAsync(TURN_COMPARISON_BUDGET_MS);
    await Promise.all(turns);

    expect(state.asked).toBe(1);
  });
});

describe('a comparison made before the window was reloaded', () => {
  type AccessModule = typeof import('../features/surfaces/accountAccess');

  /** The module as a newly opened window loads it: nothing in memory, the same stored state. */
  async function reloadedWindow(store: vscode.Memento): Promise<AccessModule> {
    vi.resetModules();
    const access = await import('../features/surfaces/accountAccess');
    access.keepAccountComparisonsIn(store);
    return access;
  }

  it('still withholds for a known mismatch while the agent cannot be asked yet', async () => {
    const store = new ExtensionContext().globalState as unknown as vscode.Memento;
    keepAccountComparisonsIn(store);
    const secrets = editorSession();
    expect(
      await standingAccountMismatch(
        secrets,
        cli({ signedIn: true, email: 'b@example.com' }).adapter,
      ),
    ).toEqual(ACCOUNTS);

    const reloaded = await reloadedWindow(store);
    const starting = cli(new Error('app-server is starting')).adapter;

    expect(await reloaded.accountStandingForTurns(secrets, starting)).toEqual({
      kind: 'mismatch',
      accounts: ACCOUNTS,
    });
  });

  it('still carries for a session found to match while the agent cannot be asked yet', async () => {
    const store = new ExtensionContext().globalState as unknown as vscode.Memento;
    keepAccountComparisonsIn(store);
    const secrets = editorSession();
    await standingAccountMismatch(secrets, cli({ signedIn: true, email: 'a@example.com' }).adapter);

    const reloaded = await reloadedWindow(store);
    const starting = cli(new Error('app-server is starting')).adapter;

    expect(await reloaded.accountStandingForTurns(secrets, starting)).toEqual({ kind: 'clear' });
  });

  it('does not apply to another editor session', async () => {
    const store = new ExtensionContext().globalState as unknown as vscode.Memento;
    keepAccountComparisonsIn(store);
    await standingAccountMismatch(
      editorSession(),
      cli({ signedIn: true, email: 'b@example.com' }).adapter,
    );

    const reloaded = await reloadedWindow(store);
    const starting = cli(new Error('app-server is starting')).adapter;

    expect(await reloaded.accountStandingForTurns(editorSession(), starting)).toEqual({
      kind: 'unconfirmed',
    });
  });

  it('keeps the two emails only while they differ, and nothing once the editor signs out', async () => {
    const store = new ExtensionContext().globalState as unknown as vscode.Memento;
    keepAccountComparisonsIn(store);
    const secrets = editorSession();
    const { adapter, state } = cli({ signedIn: true, email: 'b@example.com' });
    await standingAccountMismatch(secrets, adapter);
    expect(JSON.stringify(store.get('agiWorkforce.accountComparison'))).toContain('b@example.com');

    state.status = { signedIn: true, email: 'a@example.com' };
    await standingAccountMismatch(secrets, adapter);
    expect(JSON.stringify(store.get('agiWorkforce.accountComparison'))).not.toContain('@');

    await standingAccountMismatch(secretsHolding({}), adapter);
    expect(store.get('agiWorkforce.accountComparison')).toBeUndefined();
  });
});

describe('what a turn takes from the editor account', () => {
  const facts = [{ id: 'memory-1', text: 'Prefers tabs', createdAt: '2026-07-25T00:00:00.000Z' }];

  it('carries the applied project and the account memory when the accounts match', async () => {
    const context = new ExtensionContext();
    await setActiveCloudProject(context.workspaceState, PROJECT);
    const { adapter } = cli({ signedIn: true, email: 'a@example.com' });
    const store = { turnFacts: vi.fn(async () => facts) };

    const turn = await resolveTurnAccountContext(context.workspaceState, editorSession(), adapter);

    expect(turn).toEqual({ appliedProject: PROJECT, project: PROJECT, withheldFor: undefined });
    expect(await turnMemoryFacts(turn, store)).toEqual(facts);
  });

  it('carries neither while another account runs the chats, and keeps the project applied', async () => {
    const context = new ExtensionContext();
    await setActiveCloudProject(context.workspaceState, PROJECT);
    const { adapter } = cli({ signedIn: true, email: 'b@example.com' });
    const store = { turnFacts: vi.fn(async () => facts) };

    const turn = await resolveTurnAccountContext(context.workspaceState, editorSession(), adapter);

    expect(turn).toEqual({
      appliedProject: PROJECT,
      project: undefined,
      withheldFor: { accounts: ACCOUNTS },
    });
    expect(await turnMemoryFacts(turn, store)).toEqual([]);
    expect(store.turnFacts).not.toHaveBeenCalled();
    expect(getActiveCloudProject(context.workspaceState)).toEqual(PROJECT);
  });

  it('carries the project again once chats sign in as the editor account', async () => {
    const context = new ExtensionContext();
    const secrets = editorSession();
    await setActiveCloudProject(context.workspaceState, PROJECT);
    const { adapter, state } = cli({ signedIn: true, email: 'b@example.com' });
    expect(
      (await resolveTurnAccountContext(context.workspaceState, secrets, adapter)).project,
    ).toBeUndefined();

    state.status = { signedIn: true, email: 'a@example.com' };

    expect(
      (await resolveTurnAccountContext(context.workspaceState, secrets, adapter)).project,
    ).toEqual(PROJECT);
  });

  describe('the project as the account has it now', () => {
    const WEBSITE = { ...PROJECT, name: 'Roadmap 2027', instructions: 'Answer in French.' };
    let getProject: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      getProject = vi.fn(async () => WEBSITE);
      vi.spyOn(projectsClient, 'resolveProjectsWorkspace').mockResolvedValue({
        status: 'ready',
        workspace: { projects: { getProject } } as unknown as ProjectsWorkspace,
      });
      return () => vi.mocked(projectsClient.resolveProjectsWorkspace).mockRestore();
    });

    async function openedWindow() {
      const context = new ExtensionContext();
      await context.workspaceState.update(ACTIVE_CLOUD_PROJECT_KEY, PROJECT);
      const secrets = editorSession();
      const { adapter } = cli({ signedIn: true, email: 'a@example.com' });
      const turn = () => resolveTurnAccountContext(context.workspaceState, secrets, adapter);
      return { state: context.workspaceState, turn };
    }

    it('carries what the website says now, and keeps it', async () => {
      const { state, turn } = await openedWindow();

      expect((await turn()).project).toEqual(WEBSITE);
      expect(getProject).toHaveBeenCalledWith(PROJECT.id, { signal: expect.any(AbortSignal) });
      expect(getActiveCloudProject(state)).toEqual(WEBSITE);
    });

    it('asks once for turns close together, and again later', async () => {
      const { state, turn } = await openedWindow();
      vi.useFakeTimers();

      await Promise.all([turn(), turn()]);
      await turn();
      expect(getProject).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(PROJECT_READ_FRESH_MS);
      await turn();
      expect(getProject).toHaveBeenCalledTimes(2);

      await setActiveCloudProject(state, WEBSITE);
      vi.advanceTimersByTime(PROJECT_READ_FRESH_MS - 1);
      await turn();
      expect(getProject).toHaveBeenCalledTimes(2);
    });

    it('keeps the copy it has when the account cannot be read, and does not ask on every turn', async () => {
      const { state, turn } = await openedWindow();
      getProject.mockRejectedValue(new Error('HTTP 404'));

      expect((await turn()).project).toEqual(PROJECT);
      expect((await turn()).project).toEqual(PROJECT);
      expect(getProject).toHaveBeenCalledTimes(1);
      expect(getActiveCloudProject(state)).toEqual(PROJECT);
    });

    it('does not hold a turn for a slow account, and uses its answer from then on', async () => {
      const { turn } = await openedWindow();
      let answer = (_project: typeof WEBSITE): void => undefined;
      getProject.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
      vi.useFakeTimers();

      const first = turn();
      await vi.advanceTimersByTimeAsync(TURN_COMPARISON_BUDGET_MS);
      expect((await first).project).toEqual(PROJECT);

      answer(WEBSITE);
      await vi.advanceTimersByTimeAsync(0);
      expect((await turn()).project).toEqual(WEBSITE);
    });

    it.each([
      ['stopped using it', undefined],
      ['picked another', { id: 'project-b', name: 'Launch', instructions: 'Launch plan.' }],
      ['edited it here', { ...PROJECT, instructions: 'Answer in German.' }],
    ])('leaves alone what the person did meanwhile (%s)', async (_did, chosen) => {
      const { state, turn } = await openedWindow();
      getProject.mockImplementation(async () => {
        if (chosen === undefined) await clearActiveCloudProject(state);
        else await setActiveCloudProject(state, chosen);
        return WEBSITE;
      });

      expect((await turn()).project).toEqual(chosen);
      expect(getActiveCloudProject(state)).toEqual(chosen);
    });
  });

  it('does not run a typed memory command, and says nothing was saved or deleted', () => {
    const ui = { confirmForget: vi.fn(), notify: vi.fn() };

    declineTurnMemoryCommand('remember that I prefer tabs', { accounts: ACCOUNTS }, ui);
    declineTurnMemoryCommand('How do tabs work in Go?', { accounts: ACCOUNTS }, ui);

    expect(ui.notify).toHaveBeenCalledTimes(1);
    expect(ui.notify).toHaveBeenCalledWith(
      'memory is paused, so nothing was saved or deleted: the editor is signed in as a@example.com, and chats run as b@example.com.',
      'warning',
    );
  });

  it('does not run a typed memory command before the account that runs chats is confirmed', () => {
    const ui = { confirmForget: vi.fn(), notify: vi.fn() };

    declineTurnMemoryCommand('forget that I prefer tabs', {}, ui);

    expect(ui.notify).toHaveBeenCalledWith(
      'memory is paused, so nothing was saved or deleted: the account that runs chats is not confirmed yet. Try again in a moment.',
      'warning',
    );
  });
});

describe('who may read what a turn takes from the editor account', () => {
  const SOURCE = path.resolve(__dirname, '..');

  function filesCalling(call: string): string[] {
    const found: string[] = [];
    const walk = (folder: string): void => {
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__') walk(full);
        } else if (entry.name.endsWith('.ts') && fs.readFileSync(full, 'utf8').includes(call)) {
          found.push(path.relative(SOURCE, full).split(path.sep).join('/'));
        }
      }
    };
    walk(SOURCE);
    return found.sort();
  }

  // A new turn path that read the stored project or the memory store itself would send them
  // whatever account runs the chat. Turns ask `resolveTurnAccountContext`; the other readers
  // listed here manage the applied project and never build a turn.
  it('keeps the stored project behind the turn resolver', () => {
    expect(filesCalling('getActiveCloudProject(')).toEqual([
      'core/commandSetup.ts',
      'features/projects/activeProject.ts',
      'features/projects/projectActions.ts',
    ]);
    expect(filesCalling('readActiveCloudProject(')).toEqual([
      'features/projects/activeProject.ts',
      'features/surfaces/turnAccountContext.ts',
    ]);
  });

  it('keeps the account memory for a turn behind the turn resolver', () => {
    expect(filesCalling('turnFacts()')).toEqual([
      'features/surfaces/turnAccountContext.ts',
      'memory/accountMemoryStore.ts',
    ]);
  });
});

describe('applying a project while another account runs the chats', () => {
  const project: ManagedCloudProject = {
    id: PROJECT.id,
    ownerUserId: 'user-a',
    organizationId: null,
    name: PROJECT.name,
    description: null,
    instructions: PROJECT.instructions,
    color: null,
    isArchived: false,
    metadata: null,
    defaultPrivacyMode: 'managed',
    defaultProviderMode: 'ManagedGateway',
    allowedSurfaces: ['web', 'vscode'],
    defaultModelId: null,
    knowledgeFileCount: 0,
    conversationCount: 0,
    memberCount: 1,
    lastUsedAt: null,
    iconEmoji: null,
    accentColor: null,
    importedFrom: null,
    isOrgShared: false,
    createdAt: '2026-09-01T09:00:00.000Z',
    updatedAt: '2026-09-13T11:00:00.000Z',
  };

  it('keeps the project and gives the reason instead of saying turns now apply it', async () => {
    const context = new ExtensionContext();
    const explainIfPaused = vi.fn(async () => true);

    await applyProjectToChat(project, {
      webOrigin: 'https://example.test',
      workspaceState: context.workspaceState,
      onChanged: vi.fn(),
      explainIfPaused,
    });

    expect(getActiveCloudProject(context.workspaceState)).toEqual(PROJECT);
    expect(explainIfPaused).toHaveBeenCalledWith(PROJECT);
    expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
  });

  it('does not call a paused project used in this chat, and gives the reason in its detail', () => {
    const detail = { project, knowledgeFiles: [], conversations: [] };
    const action = (items: ReturnType<typeof buildProjectDetailItems>) =>
      items.find((item) => item.action === 'use-in-chat');

    expect(action(buildProjectDetailItems({ ...detail, isActive: true }))?.label).toBe(
      '$(check) Used in this chat',
    );
    expect(
      action(buildProjectDetailItems({ ...detail, isActive: true, pausedReason: 'Why it waits.' })),
    ).toMatchObject({
      label: '$(debug-pause) Applied here, paused',
      description: 'Select to stop using it',
      detail: 'Why it waits.',
    });
    expect(
      action(buildProjectDetailItems({ ...detail, isActive: false, pausedReason: 'Unused.' }))
        ?.label,
    ).toBe('$(rocket) Use in this chat');
  });

  it('reads the reason while the opening notice still shows, so its wait is not a silent gap', async () => {
    const context = new ExtensionContext();
    await setActiveCloudProject(context.workspaceState, PROJECT);
    let noticeShowing = false;
    vi.mocked(vscode.window.withProgress).mockImplementationOnce((async (
      _options: unknown,
      task: () => Promise<unknown>,
    ) => {
      noticeShowing = true;
      try {
        return await task();
      } finally {
        noticeShowing = false;
      }
    }) as never);
    const askedWhileShowing: boolean[] = [];
    const workspace = {
      projects: { getProject: async () => project },
      knowledge: { listKnowledgeFiles: async () => [] },
      chat: { listConversations: async () => ({ conversations: [] }) },
    } as unknown as ProjectsWorkspace;

    await showProjectDetail(workspace, project.id, {
      webOrigin: 'https://example.test',
      workspaceState: context.workspaceState,
      onChanged: vi.fn(),
      pausedReason: async (applied) => {
        askedWhileShowing.push(noticeShowing);
        return `Why "${applied.name}" waits.`;
      },
    });

    expect(askedWhileShowing).toEqual([true]);
    const shown = vi.mocked(vscode.window.showQuickPick).mock.calls.at(-1)?.[0] as
      ReturnType<typeof buildProjectDetailItems> | undefined;
    expect(shown?.find((item) => item.action === 'use-in-chat')).toMatchObject({
      label: '$(debug-pause) Applied here, paused',
      detail: 'Why "Roadmap" waits.',
    });
  });

  it('does not ask for a reason when the project opened is not the one applied here', async () => {
    const context = new ExtensionContext();
    await setActiveCloudProject(context.workspaceState, { id: 'another-project', name: 'Other' });
    const pausedReason = vi.fn(async () => 'Unused.');
    const workspace = {
      projects: { getProject: async () => project },
      knowledge: { listKnowledgeFiles: async () => [] },
      chat: { listConversations: async () => ({ conversations: [] }) },
    } as unknown as ProjectsWorkspace;

    await showProjectDetail(workspace, project.id, {
      webOrigin: 'https://example.test',
      workspaceState: context.workspaceState,
      onChanged: vi.fn(),
      pausedReason,
    });

    expect(pausedReason).not.toHaveBeenCalled();
    const shown = vi.mocked(vscode.window.showQuickPick).mock.calls.at(-1)?.[0] as
      ReturnType<typeof buildProjectDetailItems> | undefined;
    expect(shown?.find((item) => item.action === 'use-in-chat')?.label).toBe(
      '$(rocket) Use in this chat',
    );
  });

  it('says turns now apply it when nothing holds it back', async () => {
    const context = new ExtensionContext();

    await applyProjectToChat(project, {
      webOrigin: 'https://example.test',
      workspaceState: context.workspaceState,
      onChanged: vi.fn(),
      explainIfPaused: async () => false,
    });

    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      expect.stringContaining('turns in this workspace now apply "Roadmap" and its instructions.'),
    );
  });
});
