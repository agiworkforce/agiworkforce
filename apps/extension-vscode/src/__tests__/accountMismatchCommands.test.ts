/**
 * VSCODE-MISMATCH-PROJECT-RIDES-01, through the commands as a window registers
 * them: applying a project while another account runs the chats, and what the
 * agent-account choice does to a project the editor account applied.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import type { ManagedCloudProject } from '@agiworkforce/cloud-contracts';
import { setupCommands, type CommandDeps } from '../core/commandSetup';
import { getActiveCloudProject } from '../features/projects/activeProject';
import { OPEN_PROJECT_COMMAND, USE_PROJECT_IN_CHAT_COMMAND } from '../features/projects';
import { keepAccountComparisonsIn } from '../features/surfaces/accountAccess';
import { fetchAccountIdentity, setAccountToken } from '../utils/api';
import { ExtensionContext } from './__mocks__/vscode';

type ApiModule = typeof import('../utils/api');
type DeviceAuthModule = typeof import('../features/account-auth/deviceAuth');
type ProjectsClientModule = typeof import('../features/projects/projectsClient');

/** The project as the server returns it when its detail is opened. */
const ROADMAP: ManagedCloudProject = {
  id: 'project-a',
  ownerUserId: 'user-a',
  organizationId: null,
  name: 'Roadmap',
  description: null,
  instructions: 'Quote the roadmap.',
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

vi.mock('../utils/api', async (importOriginal) => ({
  ...(await importOriginal<ApiModule>()),
  fetchAccountIdentity: vi.fn(async () => undefined),
}));
// Nothing here may reach a server: a request that slips through fails the test.
vi.mock('https', () => ({ request: vi.fn() }));
vi.mock('../features/account-auth/deviceAuth', async (importOriginal) => ({
  ...(await importOriginal<DeviceAuthModule>()),
  revokeDeviceAuthorization: vi.fn(async () => true),
}));
vi.mock('../features/projects/projectsClient', async (importOriginal) => ({
  ...(await importOriginal<ProjectsClientModule>()),
  resolveProjectsWorkspace: vi.fn(async () => ({
    status: 'ready',
    workspace: {
      projects: { getProject: async () => ROADMAP },
      knowledge: { listKnowledgeFiles: async () => [] },
      chat: { listConversations: async () => ({ conversations: [] }) },
    },
  })),
}));

type CliAccount = { signedIn: boolean; email?: string } | Error;
type Handler = (...args: unknown[]) => unknown;

/** Secret storage that tells every listener about every change, as the editor does. */
function sharedSecrets(): vscode.SecretStorage {
  const values = new Map<string, string>();
  const listeners = new Set<(change: { key: string }) => void>();
  const announce = (key: string) => listeners.forEach((listener) => listener({ key }));
  return {
    get: async (key: string) => values.get(key),
    store: async (key: string, value: string) => {
      values.set(key, value);
      announce(key);
    },
    delete: async (key: string) => {
      values.delete(key);
      announce(key);
    },
    onDidChange: (listener: (change: { key: string }) => void) => {
      listeners.add(listener);
      return { dispose: () => listeners.delete(listener) };
    },
  } as unknown as vscode.SecretStorage;
}

/** A window whose agent (CLI) is signed in as `cliAccount`, with the real commands registered. */
async function openWindow(secrets: vscode.SecretStorage, cliAccount: CliAccount) {
  const context = new ExtensionContext();
  (context as unknown as { secrets: vscode.SecretStorage }).secrets = secrets;
  const handlers = new Map<string, Handler>();
  vi.mocked(vscode.commands.registerCommand).mockImplementation(((id: string, handler: Handler) => {
    handlers.set(id, handler);
    return new vscode.Disposable(() => undefined);
  }) as never);
  const withDefaults = <T extends object>(target: T) =>
    new Proxy(target, { get: (held, name) => (held as never)[name] ?? vi.fn() });
  const unused = withDefaults({});
  const localRuntimes = withDefaults({
    forWorkspace: () => ({
      accountStatus: async () => {
        if (cliAccount instanceof Error) throw cliAccount;
        return cliAccount;
      },
    }),
  });
  setupCommands(
    context as unknown as vscode.ExtensionContext,
    {
      sidebarProvider: withDefaults({ pushActiveProject: vi.fn() }),
      projectsTreeProvider: { refresh: vi.fn() },
      conversationTreeProvider: unused,
      localRuntimes,
      contextPanelProvider: unused,
      memoryTreeProvider: unused,
      diffDecorationProvider: unused,
      diagnosticsProvider: unused,
      artifactsTreeProvider: unused,
      artifactContentProvider: unused,
    } as unknown as CommandDeps,
  );
  // Let the check that runs at start-up finish before the test acts.
  await new Promise((resolve) => setTimeout(resolve, 0));
  return {
    context,
    applyRoadmap: () =>
      handlers.get(USE_PROJECT_IN_CHAT_COMMAND)?.({
        project: { id: 'project-a', name: 'Roadmap', instructions: 'Quote the roadmap.' },
      }),
    /** Opens the project's detail and returns the row that applies it or stops using it. */
    openRoadmap: async () => {
      await handlers.get(OPEN_PROJECT_COMMAND)?.(ROADMAP.id);
      const rows = vi.mocked(vscode.window.showQuickPick).mock.calls.at(-1)?.[0] as
        readonly { label: string; detail?: string; action?: string }[] | undefined;
      return rows?.find((row) => row.action === 'use-in-chat');
    },
  };
}

const PAUSED_FOR_ACCOUNTS =
  '"Roadmap" is not applied to chats: it belongs to a@example.com, and chats run as b@example.com.';
const USE_AGENT_ACCOUNT = 'Use b@example.com everywhere';
const SIGN_CHATS_IN = 'Sign chats in as a@example.com';

describe('applying a project in a window whose chats run as another account', () => {
  let secrets: vscode.SecretStorage;

  beforeEach(async () => {
    vi.clearAllMocks();
    vscode.workspace.workspaceFolders = [
      { name: 'workspace', index: 0, uri: vscode.Uri.file('/workspace') },
    ];
    keepAccountComparisonsIn(new ExtensionContext().globalState as unknown as vscode.Memento);
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValue(undefined as never);
    vi.mocked(fetchAccountIdentity).mockResolvedValue({
      displayName: 'a@example.com',
      email: 'a@example.com',
      accountType: 'Personal account',
      planName: 'Premium',
      tier: 'premium',
    });
    secrets = sharedSecrets();
    await setAccountToken(secrets, 'token-a', Date.now() + 600_000, 'renewal-a');
  });

  it('keeps the project and gives the reason with the two ways out, not that turns apply it', async () => {
    const window = await openWindow(secrets, { signedIn: true, email: 'b@example.com' });

    await window.applyRoadmap();

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining(PAUSED_FOR_ACCOUNTS),
      USE_AGENT_ACCOUNT,
      SIGN_CHATS_IN,
    );
    expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
    expect(getActiveCloudProject(window.context.workspaceState)?.id).toBe('project-a');
  });

  it('drops the project once the person chooses the agent account everywhere', async () => {
    vi.mocked(vscode.window.showWarningMessage).mockImplementation((async (message: string) =>
      message.includes(PAUSED_FOR_ACCOUNTS) ? USE_AGENT_ACCOUNT : undefined) as never);
    const window = await openWindow(secrets, { signedIn: true, email: 'b@example.com' });

    await window.applyRoadmap();

    await vi.waitFor(() =>
      expect(getActiveCloudProject(window.context.workspaceState)).toBeUndefined(),
    );
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      'The editor and chats now use b@example.com.',
    );
  });

  it('says turns now apply it when the agent is the same account', async () => {
    const window = await openWindow(secrets, { signedIn: true, email: 'a@example.com' });

    await window.applyRoadmap();

    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      expect.stringContaining('turns in this workspace now apply "Roadmap" and its instructions.'),
    );
  });

  it('shows the project as applied here but paused in its detail, with the same reason', async () => {
    const window = await openWindow(secrets, { signedIn: true, email: 'b@example.com' });
    await window.applyRoadmap();

    expect(await window.openRoadmap()).toEqual(
      expect.objectContaining({
        label: '$(debug-pause) Applied here, paused',
        description: 'Select to stop using it',
        detail: PAUSED_FOR_ACCOUNTS,
      }),
    );
  });

  it('shows the project as used in this chat in its detail when the agent is the same account', async () => {
    const window = await openWindow(secrets, { signedIn: true, email: 'a@example.com' });
    await window.applyRoadmap();

    const row = await window.openRoadmap();

    expect(row?.label).toBe('$(check) Used in this chat');
    expect(row?.detail).toBeUndefined();
  });

  it('says it waits for the account to be confirmed while the agent cannot be asked', async () => {
    const window = await openWindow(secrets, new Error('app-server is starting'));

    await window.applyRoadmap();

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining(
        '"Roadmap" is not applied to chats until the account that runs them is confirmed.',
      ),
    );
    expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
    expect(getActiveCloudProject(window.context.workspaceState)?.id).toBe('project-a');
  });
});
