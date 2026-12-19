import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { setupCommands, type CommandDeps } from '../core/commandSetup';
import { __resetSubsystemHealthForTests } from '../core/subsystemHealth';
import { CREATE_PROJECT_COMMAND } from '../features/projects/projectActions';
import { ExtensionContext } from './__mocks__/vscode';

type ProjectsModule = typeof import('../features/projects');
vi.mock('../features/projects', async (importOriginal) => ({
  ...(await importOriginal<ProjectsModule>()),
  resolveProjectsWorkspace: vi.fn(async () => ({ status: 'signed-out' })),
}));

type Handler = (...args: unknown[]) => unknown;

function registerHandlers(): Map<string, Handler> {
  const handlers = new Map<string, Handler>();
  vi.mocked(vscode.commands.registerCommand).mockImplementation(((id: string, handler: Handler) => {
    handlers.set(id, handler);
    return new vscode.Disposable(() => undefined);
  }) as never);
  const unused = new Proxy({}, { get: () => vi.fn() });
  setupCommands(
    new ExtensionContext() as unknown as vscode.ExtensionContext,
    new Proxy({}, { get: () => unused }) as unknown as CommandDeps,
  );
  return handlers;
}

// A signed-out person is asked before a device sign-in starts, as personalization and the
// marketplace already do.
describe('cloud surfaces while signed out', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetSubsystemHealthForTests();
  });

  it('asks before signing in from New Project, and signs in only when asked to', async () => {
    const handlers = registerHandlers();
    vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce(undefined);

    await handlers.get(CREATE_PROJECT_COMMAND)?.();

    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      expect.stringContaining('projects belong to your AGI Cloud account'),
      'Sign in',
    );
    expect(vscode.commands.executeCommand).not.toHaveBeenCalledWith('agi-workforce.signIn');

    vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce('Sign in' as never);
    await handlers.get(CREATE_PROJECT_COMMAND)?.();
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith('agi-workforce.signIn');
  });
});
