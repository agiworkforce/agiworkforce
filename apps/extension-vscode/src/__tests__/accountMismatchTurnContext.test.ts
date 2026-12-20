import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ManagedCloudProject } from '@agiworkforce/cloud-contracts';
import type { LocalRuntimePool } from '../integrations/localRuntimePool';
import {
  resolveAccountPresence,
  standingAccountMismatch,
  useCliAccountEverywhere,
} from '../features/surfaces/accountAccess';
import { CliCapabilityAdapter } from '../features/surfaces/cliCapabilities';
import {
  resolveTurnAccountContext,
  turnMemoryFacts,
} from '../features/surfaces/turnAccountContext';
import { applyProjectToChat } from '../features/projects/projectActions';
import { getActiveCloudProject, setActiveCloudProject } from '../features/projects/activeProject';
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

type CliStatus = { signedIn: boolean; email?: string; tier?: string } | Error;

/** A CLI whose account can be changed between calls, as `agi login` in a terminal changes it. */
function cli(initial: CliStatus) {
  const state = { status: initial, asked: 0 };
  const adapter = new CliCapabilityAdapter({
    forWorkspace: () => ({
      accountStatus: async () => {
        state.asked += 1;
        if (state.status instanceof Error) throw state.status;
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

beforeEach(() => {
  vi.clearAllMocks();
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

  it('does not stand, and does not ask the agent, when the editor has no session of its own', async () => {
    const borrowed = secretsHolding({
      'agiWorkforce.sharedAccountSession': JSON.stringify({
        ownerId: 'user-b',
        token: 'cli-token',
      }),
    });
    const signedOut = secretsHolding({});
    const { adapter, state } = cli({ signedIn: true, email: 'b@example.com' });

    expect(await standingAccountMismatch(borrowed, adapter)).toBeUndefined();
    expect(await standingAccountMismatch(signedOut, adapter)).toBeUndefined();
    expect(state.asked).toBe(0);
    expect(fetchAccountIdentity).not.toHaveBeenCalled();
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

  it('does not stand when no comparison could ever be made for this session', async () => {
    editorIs(undefined);
    const { adapter } = cli({ signedIn: true, email: 'b@example.com' });

    expect(await standingAccountMismatch(editorSession(), adapter)).toBeUndefined();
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

    expect(await standingAccountMismatch(editorSession(), adapter)).toBeUndefined();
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

    expect(turn).toEqual({ appliedProject: PROJECT, project: undefined, withheldFor: ACCOUNTS });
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

  it('does not run a typed memory command, and says nothing was saved or deleted', () => {
    const ui = { confirmForget: vi.fn(), notify: vi.fn() };

    declineTurnMemoryCommand('remember that I prefer tabs', ACCOUNTS, ui);
    declineTurnMemoryCommand('How do tabs work in Go?', ACCOUNTS, ui);

    expect(ui.notify).toHaveBeenCalledTimes(1);
    expect(ui.notify).toHaveBeenCalledWith(
      'memory is paused, so nothing was saved or deleted: the editor is signed in as a@example.com, and chats run as b@example.com.',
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
