/**
 * VSCODE-PROJECT-SELECTION-ACCOUNT-ISOLATION-01. A project applied in a
 * workspace carries its account's instructions into later turns, so it must
 * not outlive the account session that applied it, in this window or in any
 * other window that shares the session.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { setupCommands, type CommandDeps } from '../core/commandSetup';
import { getActiveCloudProject, setActiveCloudProject } from '../features/projects/activeProject';
import { USE_PROJECT_IN_CHAT_COMMAND } from '../features/projects';
import { clearAccountToken, getAccountToken, setAccountToken } from '../utils/api';
import { ExtensionContext } from './__mocks__/vscode';

type RenewalResult =
  { kind: 'renewed'; token: string; expiresAt: number; refreshToken: string } | { kind: 'revoked' };
const renewal = vi.hoisted(() => ({
  refreshDeviceSession: vi.fn<() => Promise<RenewalResult>>(),
}));
type DeviceAuthModule = typeof import('../features/account-auth/deviceAuth');
vi.mock('../features/account-auth/deviceAuth', async (importOriginal) => ({
  ...(await importOriginal<DeviceAuthModule>()),
  refreshDeviceSession: renewal.refreshDeviceSession,
}));

const OWNER_KEY = 'agiWorkforce.activeCloudProjectOwner';

/** Secret storage that tells every listener about every change, as the editor does across windows. */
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

type Handler = (...args: unknown[]) => unknown;
type Window = Awaited<ReturnType<typeof openWindow>>;

async function openWindow(secrets: vscode.SecretStorage, existing?: ExtensionContext) {
  const context = existing ?? new ExtensionContext();
  (context as unknown as { secrets: vscode.SecretStorage }).secrets = secrets;
  const handlers = new Map<string, Handler>();
  vi.mocked(vscode.commands.registerCommand).mockImplementation(((id: string, handler: Handler) => {
    handlers.set(id, handler);
    return new vscode.Disposable(() => undefined);
  }) as never);
  const sidebarProvider = new Proxy(
    { pushActiveProject: vi.fn() },
    { get: (target, name) => (target as never)[name] ?? vi.fn() },
  );
  const unused = new Proxy({}, { get: () => vi.fn() });
  setupCommands(
    context as unknown as vscode.ExtensionContext,
    {
      sidebarProvider,
      projectsTreeProvider: { refresh: vi.fn() },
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
  // Let the check that runs at start-up finish before the test acts.
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { context, handlers, sidebarProvider };
}

async function apply(window: Window, id: string, instructions: string) {
  await window.handlers.get(USE_PROJECT_IN_CHAT_COMMAND)?.({
    project: { id, name: `Project ${id}`, instructions },
  });
  await vi.waitFor(() => expect(window.context.workspaceState.get(OWNER_KEY)).toBeDefined());
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('the applied project follows the account session that applied it', () => {
  let secrets: vscode.SecretStorage;

  beforeEach(async () => {
    vi.clearAllMocks();
    renewal.refreshDeviceSession.mockReset();
    secrets = sharedSecrets();
    await setAccountToken(secrets, 'token-a', Date.now() + 600_000, 'renewal-a');
  });

  it('records the session that applied the project', async () => {
    const window = await openWindow(secrets);
    await apply(window, 'project-a', 'Quote the roadmap.');

    expect(getActiveCloudProject(window.context.workspaceState)?.id).toBe('project-a');
    expect(window.context.workspaceState.get(OWNER_KEY)).toMatchObject({ projectId: 'project-a' });
  });

  it('drops the project in another window when the shared session becomes another sign-in', async () => {
    const first = await openWindow(secrets);
    const other = await openWindow(secrets);
    await apply(other, 'project-a', 'Quote the roadmap.');

    await setAccountToken(secrets, 'token-b', Date.now() + 600_000, 'renewal-b');
    await vi.waitFor(() =>
      expect(getActiveCloudProject(other.context.workspaceState)).toBeUndefined(),
    );

    expect(other.context.workspaceState.get(OWNER_KEY)).toBeUndefined();
    expect(other.sidebarProvider.pushActiveProject).toHaveBeenCalled();
    expect(first.context.workspaceState.get(OWNER_KEY)).toBeUndefined();
  });

  it('drops the project in another window when the session is signed out or revoked', async () => {
    const other = await openWindow(secrets);
    await apply(other, 'project-a', 'Quote the roadmap.');

    await clearAccountToken(secrets);

    await vi.waitFor(() =>
      expect(getActiveCloudProject(other.context.workspaceState)).toBeUndefined(),
    );
  });

  it('drops the project when the session expires and cannot be renewed', async () => {
    secrets = sharedSecrets();
    await setAccountToken(secrets, 'token-a', Date.now() - 1);
    const window = await openWindow(secrets);
    await apply(window, 'project-a', 'Quote the roadmap.');

    await getAccountToken(secrets);

    await vi.waitFor(() =>
      expect(getActiveCloudProject(window.context.workspaceState)).toBeUndefined(),
    );
  });

  it('keeps the project through a routine renewal of the same session', async () => {
    secrets = sharedSecrets();
    await setAccountToken(secrets, 'token-a', Date.now() - 1, 'renewal-a');
    const window = await openWindow(secrets);
    await apply(window, 'project-a', 'Quote the roadmap.');
    renewal.refreshDeviceSession.mockResolvedValue({
      kind: 'renewed',
      token: 'token-a2',
      expiresAt: Date.now() + 600_000,
      refreshToken: 'renewal-a2',
    });

    await expect(getAccountToken(secrets)).resolves.toBe('token-a2');
    await settled();

    expect(getActiveCloudProject(window.context.workspaceState)?.id).toBe('project-a');
  });

  it('drops a project that was stored before an owner was recorded', async () => {
    const context = new ExtensionContext();
    await setActiveCloudProject(context.workspaceState, {
      id: 'legacy',
      name: 'Legacy',
      instructions: 'Quote the roadmap.',
    });

    await openWindow(secrets, context);
    await vi.waitFor(() => expect(getActiveCloudProject(context.workspaceState)).toBeUndefined());
  });

  it('drops a project it could not bind to a session, so another account cannot inherit it', async () => {
    let unreadable = false;
    const flaky = new Proxy(secrets, {
      get: (target, name) =>
        name === 'get'
          ? async (key: string) => {
              if (unreadable) throw new Error('keychain unavailable');
              return target.get(key);
            }
          : (target as never)[name],
    });
    const window = await openWindow(flaky);
    unreadable = true;
    await window.handlers.get(USE_PROJECT_IN_CHAT_COMMAND)?.({
      project: { id: 'project-a', name: 'Project a', instructions: 'Quote the roadmap.' },
    });
    unreadable = false;
    await settled();

    expect(getActiveCloudProject(window.context.workspaceState)).toBeUndefined();
    await setAccountToken(secrets, 'token-b', Date.now() + 600_000, 'renewal-b');
    await settled();
    expect(getActiveCloudProject(window.context.workspaceState)).toBeUndefined();
  });

  it('lets the next account apply its own project after the first one was dropped', async () => {
    const window = await openWindow(secrets);
    await apply(window, 'project-a', 'Quote the roadmap.');
    await setAccountToken(secrets, 'token-b', Date.now() + 600_000, 'renewal-b');
    await vi.waitFor(() =>
      expect(getActiveCloudProject(window.context.workspaceState)).toBeUndefined(),
    );

    await apply(window, 'project-b', 'Its own instructions.');
    await settled();

    expect(getActiveCloudProject(window.context.workspaceState)?.id).toBe('project-b');
  });
});
