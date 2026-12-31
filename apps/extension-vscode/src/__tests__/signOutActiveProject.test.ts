import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { setupCommands, type CommandDeps } from '../core/commandSetup';
import { getActiveCloudProject, setActiveCloudProject } from '../features/projects/activeProject';
import { buildTurnPrelude } from '../features/instructions/customInstructions';
import { ExtensionContext } from './__mocks__/vscode';

type DeviceAuthModule = typeof import('../features/account-auth/deviceAuth');
type CliCapabilitiesModule = typeof import('../features/surfaces/cliCapabilities');
type AccountAccessModule = typeof import('../features/surfaces/accountAccess');

vi.mock('../features/account-auth/deviceAuth', async (importOriginal) => ({
  ...(await importOriginal<DeviceAuthModule>()),
  signOutOfAgiCloud: vi.fn(async () => undefined),
}));
vi.mock('../features/surfaces/accountAccess', async (importOriginal) => ({
  ...(await importOriginal<AccountAccessModule>()),
  signIn: vi.fn(async () => true),
}));
const cliLogout = vi.hoisted(() => ({
  result: { status: 'ok', value: undefined } as
    { status: 'ok'; value: undefined } | { status: 'unavailable'; reason: string },
}));
vi.mock('../features/surfaces/cliCapabilities', async (importOriginal) => {
  const original = await importOriginal<CliCapabilitiesModule>();
  class SignedOutCli extends original.CliCapabilityAdapter {
    override async logout() {
      return cliLogout.result;
    }
  }
  return { ...original, CliCapabilityAdapter: SignedOutCli };
});

type Handler = (...args: unknown[]) => unknown;

function register(context: ExtensionContext) {
  const handlers = new Map<string, Handler>();
  vi.mocked(vscode.commands.registerCommand).mockImplementation(((id: string, handler: Handler) => {
    handlers.set(id, handler);
    return new vscode.Disposable(() => undefined);
  }) as never);
  const sidebarProvider = new Proxy(
    { pushActiveProject: vi.fn() },
    { get: (target, name) => (target as never)[name] ?? vi.fn() },
  );
  const projectsTreeProvider = { refresh: vi.fn() };
  const unused = new Proxy({}, { get: () => vi.fn() });
  setupCommands(
    context as unknown as vscode.ExtensionContext,
    {
      sidebarProvider,
      projectsTreeProvider,
      conversationTreeProvider: unused,
      localRuntimes: unused,
      contextPanelProvider: unused,
      memoryTreeProvider: unused,
      diffDecorationProvider: unused,
      diagnosticsProvider: unused,
      artifactsTreeProvider: unused,
      artifactContentProvider: unused,
    } as unknown as CommandDeps,
  );
  return { handlers, sidebarProvider, projectsTreeProvider };
}

describe('sign-out and the applied project (VSCODE-PROJECT-SELECTION-ACCOUNT-ISOLATION-01)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('drops the project the signed-out account applied, so its instructions reach no later turn', async () => {
    const context = new ExtensionContext();
    await setActiveCloudProject(context.workspaceState, {
      id: 'project-of-account-a',
      name: 'Account A launch plan',
      instructions: 'Quote the confidential roadmap.',
    });
    const prelude = () =>
      buildTurnPrelude(context as never, {
        project: getActiveCloudProject(context.workspaceState) ?? null,
      });
    expect(prelude()).toContain('confidential roadmap');
    const { handlers, sidebarProvider, projectsTreeProvider } = register(context);

    await handlers.get('agi-workforce.signOut')?.();

    expect(getActiveCloudProject(context.workspaceState)).toBeUndefined();
    expect(prelude()).not.toContain('confidential roadmap');
    expect(projectsTreeProvider.refresh).toHaveBeenCalled();
    expect(sidebarProvider.pushActiveProject).toHaveBeenCalled();
  });

  it('asks before it takes unsent feedback along, and stops when the person would keep it', async () => {
    const context = new ExtensionContext();
    const key = 'agiWorkforce.feedbackQueue';
    await context.globalState.update(key, [
      {
        ownerId: 'editor:a',
        body: { report_id: 'r'.repeat(20), occurred_at: new Date().toISOString(), message: 'Mine' },
      },
    ]);
    const { handlers } = register(context);
    const signOut = vi.mocked(
      (await import('../features/account-auth/deviceAuth')).signOutOfAgiCloud,
    );

    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce(undefined);
    await handlers.get('agi-workforce.signOut')?.();
    expect(signOut).not.toHaveBeenCalled();
    expect(context.globalState.get(key)).toHaveLength(1);

    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Sign out' as never);
    await handlers.get('agi-workforce.signOut')?.();
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(context.globalState.get(key)).toBeUndefined();
  });

  it('says the CLI may still be signed in when it could not be reached (VSCODE-SIGNOUT-CLI-FAILURE-FEEDBACK-01)', async () => {
    cliLogout.result = { status: 'unavailable', reason: 'no CLI' };
    const context = new ExtensionContext();
    const { handlers } = register(context);

    await handlers.get('agi-workforce.signOut')?.();
    cliLogout.result = { status: 'ok', value: undefined };

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining(
        ": couldn't reach the AGI CLI, so it may still be signed in. Run `agi logout` in a terminal.",
      ),
    );
  });

  it("does not carry another account's project into a new sign-in", async () => {
    const context = new ExtensionContext();
    await setActiveCloudProject(context.workspaceState, {
      id: 'project-of-account-a',
      name: 'Account A launch plan',
      instructions: 'Quote the confidential roadmap.',
    });
    const { handlers } = register(context);

    await handlers.get('agi-workforce.signIn')?.();

    expect(getActiveCloudProject(context.workspaceState)).toBeUndefined();
  });
});
