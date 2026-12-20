import { describe, expect, it, vi } from 'vitest';
import * as path from 'node:path';
import * as vscode from 'vscode';

import { agentConfigPath, openAgentConfig } from '../features/config/agentConfig';

describe('agent configuration path', () => {
  it('resolves the CLI-owned config file from the active extension-host home directory', () => {
    expect(agentConfigPath('/host-home', {})).toBe(
      path.join('/host-home', '.agiworkforce', 'config.toml'),
    );
  });

  it('follows AGIWORKFORCE_HOME the way the CLI does', () => {
    expect(agentConfigPath('/host-home', { AGIWORKFORCE_HOME: '/profiles/qa/cli-home' })).toBe(
      path.join('/profiles/qa/cli-home', 'config.toml'),
    );
  });

  it('refuses to open a config root the CLI itself would refuse', async () => {
    const fileSystem = { mkdir: vi.fn(), open: vi.fn() };
    await expect(
      openAgentConfig({
        homeDirectory: '/host-home',
        environment: { AGIWORKFORCE_HOME: 'relative/home' },
        fileSystem,
      }),
    ).rejects.toThrow('AGIWORKFORCE_HOME must be an absolute path, got relative/home');
    await expect(
      openAgentConfig({
        homeDirectory: '/host-home',
        environment: { AGIWORKFORCE_HOME: '  ' },
        fileSystem,
      }),
    ).rejects.toThrow('AGIWORKFORCE_HOME must be a non-empty absolute path');
    expect(fileSystem.mkdir).not.toHaveBeenCalled();
    expect(fileSystem.open).not.toHaveBeenCalled();
  });

  it('opens the file under AGIWORKFORCE_HOME, never the home folder default', async () => {
    const fileSystem = {
      mkdir: vi.fn().mockResolvedValue(undefined),
      open: vi.fn().mockResolvedValue({ close: vi.fn().mockResolvedValue(undefined) }),
    };
    const opened = await openAgentConfig({
      homeDirectory: '/host-home',
      environment: { AGIWORKFORCE_HOME: '/profiles/qa/cli-home' },
      fileSystem,
    });
    expect(opened).toBe(path.join('/profiles/qa/cli-home', 'config.toml'));
    expect(fileSystem.mkdir).toHaveBeenCalledWith('/profiles/qa/cli-home', {
      recursive: true,
      mode: 0o700,
    });
  });

  it('creates a private file when needed and opens it without truncating existing config', async () => {
    const close = vi.fn().mockResolvedValue(undefined);
    const fileSystem = {
      mkdir: vi.fn().mockResolvedValue(undefined),
      open: vi.fn().mockResolvedValue({ close }),
    };

    const openedPath = await openAgentConfig({
      homeDirectory: '/host-home',
      environment: {},
      fileSystem,
    });

    expect(fileSystem.mkdir).toHaveBeenCalledWith(path.join('/host-home', '.agiworkforce'), {
      recursive: true,
      mode: 0o700,
    });
    expect(fileSystem.open).toHaveBeenCalledWith(openedPath, 'a', 0o600);
    expect(close).toHaveBeenCalledOnce();
    expect(vscode.workspace.openTextDocument).toHaveBeenCalledWith(vscode.Uri.file(openedPath));
    expect(vscode.window.showTextDocument).toHaveBeenCalledWith(expect.anything(), {
      preview: false,
    });
  });
});
