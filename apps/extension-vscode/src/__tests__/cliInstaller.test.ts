import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { cliReleaseState, installCli, installCommandFor } from '../integrations/cliInstaller';

function feed(status: number, body?: unknown): typeof fetch {
  return vi.fn(async () => new Response(JSON.stringify(body ?? {}), { status })) as never;
}

describe('cliReleaseState', () => {
  it('reads the version from the configured service, not from production', async () => {
    const fetchImpl = feed(200, { version: 'v0.0.11' });

    await expect(cliReleaseState('http://localhost:3000', fetchImpl)).resolves.toEqual({
      state: 'published',
      version: '0.0.11',
    });
    expect(vi.mocked(fetchImpl).mock.calls[0]?.[0]).toBe(
      'http://localhost:3000/api/releases/cli/latest',
    );
  });

  it('tells apart no release, a feed that cannot be read, and a version that is not one', async () => {
    await expect(cliReleaseState('http://localhost:3000', feed(404))).resolves.toEqual({
      state: 'unpublished',
    });
    await expect(cliReleaseState('http://localhost:3000', feed(500))).resolves.toEqual({
      state: 'unreachable',
    });
    await expect(
      cliReleaseState('http://localhost:3000', feed(200, { version: '1.0.0; rm -rf ~' })),
    ).resolves.toEqual({ state: 'unreachable' });
  });
});

describe('installCommandFor', () => {
  it('pins the version and can leave PATH alone', () => {
    expect(installCommandFor('0.0.11', true)).toBe(
      'curl -fsSL https://agiworkforce.com/install.sh | bash -s -- --version 0.0.11',
    );
    expect(installCommandFor('0.0.11', false)).toContain('--no-modify-path');
  });

  it('refuses a version that is not plain', () => {
    expect(() => installCommandFor('1.0.0; echo hi', true)).toThrow('Not a CLI version');
  });
});

describe('installCli', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ version: '0.0.11' }), { status: 200 }),
    );
    vi.mocked(vscode.window.createTerminal).mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // llm-guardrail-allow: on Windows the installer runs a PowerShell script and edits no shell profile
  it.skipIf(process.platform === 'win32')(
    'asks first, naming the version and the shell profile edit, and installs nothing if declined',
    async () => {
      vi.mocked(vscode.window.showInformationMessage).mockResolvedValue(undefined);

      await expect(installCli()).resolves.toBe(false);

      const [message, options] = vi
        .mocked(vscode.window.showInformationMessage)
        .mock.calls.at(-1) as [string, { modal: boolean; detail: string }];
      expect(message).toBe('Install AGI CLI 0.0.11?');
      expect(options.modal).toBe(true);
      expect(options.detail).toContain('shell profile');
      expect(options.detail).toContain('~/.agi/bin');
      expect(vscode.window.createTerminal).not.toHaveBeenCalled();
    },
  );
});
