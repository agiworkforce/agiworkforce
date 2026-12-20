/**
 * VSCODE-MISMATCH-PROJECT-RIDES-01, through the commands as a window registers
 * them: applying a project while another account runs the chats, and what the
 * agent-account choice does to a project the editor account applied.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { setupCommands, type CommandDeps } from '../core/commandSetup';
import { getActiveCloudProject } from '../features/projects/activeProject';
import { USE_PROJECT_IN_CHAT_COMMAND } from '../features/projects';
import { keepAccountComparisonsIn } from '../features/surfaces/accountAccess';
import { fetchAccountIdentity, setAccountToken } from '../utils/api';
import { ExtensionContext } from './__mocks__/vscode';

type ApiModule = typeof import('../utils/api');
type DeviceAuthModule = typeof import('../features/account-auth/deviceAuth');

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
