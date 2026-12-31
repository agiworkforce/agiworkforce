import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { PRODUCT_NAMES } from '@agiworkforce/types';

import { activate } from '../extension';
import { SidebarProvider } from '../features/sidebar-webview/sidebarProvider';
import { LocalRuntimePool } from '../integrations/localRuntimePool';
import { __resetSubsystemHealthForTests } from '../core/subsystemHealth';
import { noticesLikeVsCode } from './noticesLikeVsCode';

type Listener = (...args: unknown[]) => unknown;

function listenersOf(mock: unknown): Listener[] {
  return vi
    .mocked(mock as (listener: Listener) => vscode.Disposable)
    .mock.calls.map((call) => call[0]);
}

describe('the developer-runtime banner has a way out', () => {
  let refreshRuntimeStatus: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    __resetSubsystemHealthForTests();
    vscode.workspace.isTrusted = true;
    refreshRuntimeStatus = vi
      .spyOn(SidebarProvider.prototype, 'refreshRuntimeStatus')
      .mockImplementation(() => undefined);
    activate(new vscode.ExtensionContext());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    __resetSubsystemHealthForTests();
  });

  it('re-probes the runtime when the host grants workspace trust', () => {
    const listeners = listenersOf(vscode.workspace.onDidGrantWorkspaceTrust);
    expect(listeners).toHaveLength(1);

    refreshRuntimeStatus.mockClear();
    listeners[0]!();

    expect(refreshRuntimeStatus).toHaveBeenCalledOnce();
  });

  it('re-probes the runtime when the open folder set changes', () => {
    const listeners = listenersOf(vscode.workspace.onDidChangeWorkspaceFolders);
    expect(listeners.length).toBeGreaterThan(0);

    refreshRuntimeStatus.mockClear();
    for (const listener of listeners) listener({ added: [], removed: [] });

    expect(refreshRuntimeStatus).toHaveBeenCalled();
  });

  it('re-probes after the CLI path changes, whether or not the restart succeeded', async () => {
    const restartAll = vi
      .spyOn(LocalRuntimePool.prototype, 'restartAll')
      .mockRejectedValue(new Error('protocol handshake failed'));
    const listeners = listenersOf(vscode.workspace.onDidChangeConfiguration);
    expect(listeners.length).toBeGreaterThan(0);

    refreshRuntimeStatus.mockClear();
    for (const listener of listeners) {
      listener({ affectsConfiguration: (key: string) => key === 'agiWorkforce.cliPath' });
    }
    await vi.waitFor(() => expect(refreshRuntimeStatus).toHaveBeenCalled());

    expect(restartAll).toHaveBeenCalledOnce();
  });
  it.each([undefined, 'Restart Local Runtime'])(
    'requires an explicit restart after permissions change (%s)',
    async (choice) => {
      vi.spyOn(LocalRuntimePool.prototype, 'requiresPermissionRestart').mockReturnValue(true);
      const restart = vi
        .spyOn(LocalRuntimePool.prototype, 'restartAll')
        .mockResolvedValue({ restartedWorkspaces: 1 });
      const asked = vi.mocked(vscode.window.showWarningMessage);
      asked.mockClear();
      asked.mockResolvedValueOnce('Review' as never).mockResolvedValueOnce(choice);
      const listeners = listenersOf(vscode.workspace.onDidChangeConfiguration);
      for (const listener of listeners) {
        listener({ affectsConfiguration: (key: string) => key === 'agiWorkforce.agent.mode' });
      }
      await vi.waitFor(() =>
        expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
          'Apply the changed agent permissions?',
          expect.objectContaining({
            modal: true,
            detail: expect.stringContaining(
              'Restarting stops running replies in this window. Cancel keeps them running. You can restart later with',
            ),
          }),
          'Restart Local Runtime',
        ),
      );
      expect(asked.mock.calls[0]).toEqual([
        `${PRODUCT_NAMES.code}: Apply the changed agent permissions?`,
        'Review',
      ]);
      if (choice === undefined) expect(restart).not.toHaveBeenCalled();
      else await vi.waitFor(() => expect(restart).toHaveBeenCalledOnce());
    },
  );

  it('offers the restart again after an ignored notice, and not once nothing needs it', async () => {
    const needed = vi
      .spyOn(LocalRuntimePool.prototype, 'requiresPermissionRestart')
      .mockReturnValue(true);
    const modals: string[] = [];
    const notices = noticesLikeVsCode((question) => void modals.push(question));
    const notice = `${PRODUCT_NAMES.code}: Apply the changed agent permissions?`;
    const changeMode = (): void => {
      for (const listener of listenersOf(vscode.workspace.onDidChangeConfiguration)) {
        listener({ affectsConfiguration: (key: string) => key === 'agiWorkforce.agent.mode' });
      }
    };
    const shown = vi.mocked(vscode.window.showWarningMessage);

    changeMode();
    await vi.waitFor(() => expect(notices.open()).toEqual([notice]));
    changeMode();
    await vi.waitFor(() => expect(shown).toHaveBeenCalledTimes(2));
    notices.press(notice);
    await vi.waitFor(() => expect(modals).toHaveLength(1));

    changeMode();
    await vi.waitFor(() => expect(notices.open()).toEqual([notice]));
    needed.mockReturnValue(false);
    notices.press(notice);
    await new Promise((resolve) => setImmediate(resolve));
    expect(modals).toHaveLength(1);
    shown.mockReset();
  });
});
