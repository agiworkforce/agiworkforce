import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { REMOTE_CONTROL_COMING_SOON_MESSAGE } from '@agiworkforce/types';
import { REMOTE_CONTROL_COMMAND, registerRemoteControl } from '../features/remote-control';
import type { LocalRuntimePool } from '../integrations/localRuntimePool';
import * as api from '../utils/api';

describe('Code: Remote Control while it is coming soon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('says so and never asks for a pairing', async () => {
    const getToken = vi.spyOn(api, 'getAccountToken');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const context = {
      secrets: { get: vi.fn(), store: vi.fn(), delete: vi.fn() },
      globalState: { get: vi.fn(), update: vi.fn() },
      subscriptions: [],
    } as unknown as vscode.ExtensionContext;

    const disposable = registerRemoteControl(context, {} as LocalRuntimePool);
    const registered = vi
      .mocked(vscode.commands.registerCommand)
      .mock.calls.find(([command]) => command === REMOTE_CONTROL_COMMAND);
    expect(registered).toBeDefined();

    await (registered![1] as () => Promise<void>)();

    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      REMOTE_CONTROL_COMING_SOON_MESSAGE,
    );
    expect(vscode.window.withProgress).not.toHaveBeenCalled();
    expect(getToken).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    disposable.dispose();
  });
});
