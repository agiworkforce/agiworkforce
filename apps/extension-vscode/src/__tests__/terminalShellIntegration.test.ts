import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { TerminalProvider } from '../providers/terminalProvider';
import { buildExplainTerminalPrompt } from '../features/editor-utilities';
import { chatCompletion } from '../utils/api';
type ScanModule0 = typeof import('../utils/api');

vi.mock('../utils/api', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, chatCompletion: vi.fn().mockResolvedValue('explanation') };
});

type ShellExecutionListener = (event: {
  terminal: vscode.Terminal;
  execution: vscode.TerminalShellExecution;
  exitCode?: number;
}) => void;

function makeTerminal(shellIntegrationActive: boolean): vscode.Terminal {
  return {
    name: 'zsh',
    show: vi.fn(),
    sendText: vi.fn(),
    dispose: vi.fn(),
    shellIntegration: shellIntegrationActive
      ? { cwd: undefined, executeCommand: vi.fn() }
      : undefined,
  } as unknown as vscode.Terminal;
}

function makeExecution(
  commandLine: string,
  chunks: string[],
  confidence: number = vscode.TerminalShellExecutionCommandLineConfidence.High,
): vscode.TerminalShellExecution {
  return {
    commandLine: { value: commandLine, isTrusted: true, confidence },
    cwd: undefined,
    read: () =>
      (async function* () {
        for (const chunk of chunks) yield chunk;
      })(),
  } as unknown as vscode.TerminalShellExecution;
}

function listeners(): { start: ShellExecutionListener; end: ShellExecutionListener } {
  const start = vi.mocked(vscode.window.onDidStartTerminalShellExecution).mock
    .calls[0]?.[0] as unknown as ShellExecutionListener;
  const end = vi.mocked(vscode.window.onDidEndTerminalShellExecution).mock
    .calls[0]?.[0] as unknown as ShellExecutionListener;
  expect(start, 'provider never subscribed to onDidStartTerminalShellExecution').toBeTypeOf(
    'function',
  );
  expect(end, 'provider never subscribed to onDidEndTerminalShellExecution').toBeTypeOf('function');
  return { start, end };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

describe('terminal shell-integration capture (SIX-15)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(chatCompletion).mockResolvedValue('explanation');
    vscode.window.activeTerminal = undefined;
    vscode.window.terminals = [];
  });

  it('does not read a property the VS Code API never had', () => {
    const source = fs.readFileSync(
      path.resolve(__dirname, '../providers/terminalProvider.ts'),
      'utf8',
    );
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

    expect(code).not.toMatch(/shellIntegration\.executions/);
    expect(code).not.toMatch(/interface TerminalShellIntegration/);
    expect(code).toContain('onDidStartTerminalShellExecution');
    expect(code).toContain('onDidEndTerminalShellExecution');
  });

  it('explains the captured execution instead of asking the user to paste it', async () => {
    const provider = new TerminalProvider({} as vscode.SecretStorage);
    const terminal = makeTerminal(true);
    vscode.window.activeTerminal = terminal;
    const { start, end } = listeners();

    const execution = makeExecution('pnpm test', ['3 passing\n', '1 failing\n']);
    start({ terminal, execution });
    await flush();
    end({ terminal, execution, exitCode: 1 });

    const captured = await provider.captureOutput();

    expect(vscode.window.showInputBox).not.toHaveBeenCalled();
    expect(captured).toContain('3 passing');
    expect(captured).toContain('1 failing');
    expect(captured).toContain('$ pnpm test');
    expect(captured).toContain('[exit code 1]');
  });

  it('removes recognized keys from the output it asks about', async () => {
    const key = `sk-${'a1B2'.repeat(10)}`;
    const prompt = buildExplainTerminalPrompt(`$ env\nOPENAI=${key}\n1 failed`);
    expect(prompt).toMatchObject({ ok: true, prompt: expect.stringContaining('1 failed') });
    expect(JSON.stringify(prompt)).not.toContain(key);
  });

  it('strips terminal control sequences before the output reaches the model', async () => {
    const provider = new TerminalProvider({} as vscode.SecretStorage);
    const terminal = makeTerminal(true);
    vscode.window.activeTerminal = terminal;
    const { start, end } = listeners();

    const execution = makeExecution('git status', [
      '\u001B[31mmodified:\u001B[0m src/app.ts\r\n',
      '\u001B]0;title\u0007done\n',
    ]);
    start({ terminal, execution });
    await flush();
    end({ terminal, execution, exitCode: 0 });

    const captured = await provider.captureOutput();

    expect(captured).toContain('modified: src/app.ts');
    expect(captured).toContain('done');
    expect(captured).not.toContain('\u001B');
    expect(captured).not.toContain('title');
  });

  it('marks output as truncated rather than sending an unbounded transcript', async () => {
    const provider = new TerminalProvider({} as vscode.SecretStorage);
    const terminal = makeTerminal(true);
    vscode.window.activeTerminal = terminal;
    const { start, end } = listeners();

    const execution = makeExecution('cat huge.log', ['x'.repeat(20_000)]);
    start({ terminal, execution });
    await flush();
    end({ terminal, execution, exitCode: 0 });

    const captured = await provider.captureOutput();

    expect(captured).toContain('... [output truncated]');
    expect(captured.length).toBeLessThan(10_000);
  });

  it('omits a low-confidence command line rather than asserting a command that may be wrong', async () => {
    const provider = new TerminalProvider({} as vscode.SecretStorage);
    const terminal = makeTerminal(true);
    vscode.window.activeTerminal = terminal;
    const { start, end } = listeners();

    const execution = makeExecution(
      'probably-not-what-ran',
      ['some output\n'],
      vscode.TerminalShellExecutionCommandLineConfidence.Low,
    );
    start({ terminal, execution });
    await flush();
    end({ terminal, execution, exitCode: 0 });

    const captured = await provider.captureOutput();

    expect(captured).toContain('some output');
    expect(captured).not.toContain('probably-not-what-ran');
  });

  it('reports output while the command is still running', async () => {
    const provider = new TerminalProvider({} as vscode.SecretStorage);
    const terminal = makeTerminal(true);
    vscode.window.activeTerminal = terminal;
    const { start } = listeners();

    const execution = makeExecution('pnpm build', ['compiling…\n']);
    start({ terminal, execution });
    await flush();

    const captured = await provider.captureOutput();

    expect(captured).toContain('compiling…');
    expect(captured).toContain('[command is still running]');
  });

  it('says shell integration is inactive only when it really is', async () => {
    const provider = new TerminalProvider({} as vscode.SecretStorage);
    vscode.window.activeTerminal = makeTerminal(false);
    vi.mocked(vscode.window.showInputBox).mockResolvedValue('pasted output');

    const captured = await provider.captureOutput();

    const prompt = vi.mocked(vscode.window.showInputBox).mock.calls[0]?.[0]?.prompt ?? '';
    expect(prompt).toContain('Shell integration is not active in this terminal.');
    expect(captured).toContain('pasted output');
  });

  it('distinguishes "no command captured yet" from "no shell integration"', async () => {
    const provider = new TerminalProvider({} as vscode.SecretStorage);
    vscode.window.activeTerminal = makeTerminal(true);
    vi.mocked(vscode.window.showInputBox).mockResolvedValue('pasted output');

    await provider.captureOutput();

    const prompt = vi.mocked(vscode.window.showInputBox).mock.calls[0]?.[0]?.prompt ?? '';
    expect(prompt).toContain('No command output has been captured in this terminal yet.');
    expect(prompt).not.toContain('Shell integration is not active');
  });

  it('captures per terminal and drops the buffer when the terminal closes', async () => {
    const provider = new TerminalProvider({} as vscode.SecretStorage);
    const terminal = makeTerminal(true);
    const other = makeTerminal(true);
    const { start, end } = listeners();

    const execution = makeExecution('pnpm test', ['captured for this terminal\n']);
    start({ terminal, execution });
    await flush();
    end({ terminal, execution, exitCode: 0 });

    vscode.window.activeTerminal = other;
    vi.mocked(vscode.window.showInputBox).mockResolvedValue('pasted output');
    await provider.captureOutput();
    expect(vscode.window.showInputBox).toHaveBeenCalledTimes(1);

    const onClose = vi.mocked(vscode.window.onDidCloseTerminal).mock.calls[0]?.[0] as unknown as (
      t: vscode.Terminal,
    ) => void;
    onClose(terminal);
    vscode.window.activeTerminal = terminal;
    await provider.captureOutput();
    expect(vscode.window.showInputBox).toHaveBeenCalledTimes(2);
  });

  it('refuses the turn instead of sending an empty transcript', async () => {
    const provider = new TerminalProvider({} as vscode.SecretStorage);
    vscode.window.activeTerminal = makeTerminal(true);
    vi.mocked(vscode.window.showInputBox).mockResolvedValue(undefined);

    await expect(provider.captureOutput()).resolves.toBe('');
    expect(chatCompletion).not.toHaveBeenCalled();
    expect(buildExplainTerminalPrompt('')).toEqual({
      ok: false,
      message: 'No terminal output to explain.',
    });
  });

  it("offers the active terminal's last command and output to the chat, and nothing before one runs", async () => {
    const provider = new TerminalProvider({} as vscode.SecretStorage);
    const terminal = makeTerminal(true);
    vscode.window.activeTerminal = terminal;
    expect(provider.latestOutput()).toBeUndefined();

    const { start, end } = listeners();
    const execution = makeExecution('npm test', ['FAIL src/math.test.ts\n']);
    start({ terminal, execution });
    await flush();
    end({ terminal, execution, exitCode: 1 });

    expect(provider.latestOutput()).toEqual({
      terminalName: 'zsh',
      transcript: '$ npm test\nFAIL src/math.test.ts\n[exit code 1]',
    });
    expect(vscode.window.showInputBox).not.toHaveBeenCalled();
  });

  it('keeps the newest commands of every open terminal for the agent, with how each ended', async () => {
    const provider = new TerminalProvider({} as vscode.SecretStorage);
    const { start, end } = listeners();
    const first = makeTerminal(true);
    const second = makeTerminal(true);
    const run = async (
      terminal: vscode.Terminal,
      command: string,
      output: string[],
      exitCode?: number,
      cwd?: string,
    ) => {
      const execution = {
        ...makeExecution(command, output),
        cwd: cwd === undefined ? undefined : vscode.Uri.file(cwd),
      } as vscode.TerminalShellExecution;
      start({ terminal, execution });
      await flush();
      if (exitCode !== undefined) end({ terminal, execution, exitCode });
    };
    await run(first, 'pnpm build', ['built'], 0, '/workspace');
    await run(second, 'cat notes', ['private'], 0, '/elsewhere');
    await run(first, 'pnpm test', ['1 failing'], 1, '/workspace/app');
    await run(second, 'pnpm dev', ['listening'], undefined, '/workspace');

    expect(provider.recentCommands('/workspace', 10)).toEqual([
      { terminal: 'zsh', command: 'pnpm build', output: 'built', running: false, exitCode: 0 },
      { terminal: 'zsh', command: 'pnpm test', output: '1 failing', running: false, exitCode: 1 },
      { terminal: 'zsh', command: 'pnpm dev', output: 'listening', running: true },
    ]);
    expect(provider.recentCommands('/workspace', 1).map(({ command }) => command)).toEqual([
      'pnpm dev',
    ]);

    const closed = vi.mocked(vscode.window.onDidCloseTerminal).mock.calls[0]?.[0];
    closed?.(first);
    expect(provider.recentCommands('/workspace', 10)).toHaveLength(1);
  });

  it('says how a long command ended after many newer ones ran in another terminal', async () => {
    const provider = new TerminalProvider({} as vscode.SecretStorage);
    const { start, end } = listeners();
    const server = makeTerminal(true);
    const other = makeTerminal(true);
    const dev = makeExecution('pnpm dev', ['listening on 3000']);
    start({ terminal: server, execution: dev });
    await flush();
    for (let run = 0; run < 25; run += 1) {
      const quick = makeExecution('git status', ['clean']);
      start({ terminal: other, execution: quick });
      await flush();
      end({ terminal: other, execution: quick, exitCode: 0 });
    }
    end({ terminal: server, execution: dev, exitCode: 130 });

    vscode.window.activeTerminal = server;
    expect(provider.latestOutput()?.transcript).toBe(
      '$ pnpm dev\nlistening on 3000\n[exit code 130]',
    );
    expect(provider.recentCommands('/workspace', 100)).toHaveLength(20);
  });

  it('keeps the end of a long output in whole lines, so no half of a key is left', async () => {
    const provider = new TerminalProvider({} as vscode.SecretStorage);
    const { start } = listeners();
    const line = `token=${'k'.repeat(90)}\n`;
    start({
      terminal: makeTerminal(true),
      execution: makeExecution('pnpm verbose', [...Array<string>(200).fill(line), 'the end']),
    });
    for (let round = 0; round < 60; round += 1) await flush();

    const [recent] = provider.recentCommands('/workspace', 1);
    expect(recent?.truncated).toBe(true);
    expect(recent?.output.endsWith('the end')).toBe(true);
    expect(recent?.output.startsWith('token=')).toBe(true);
    expect(recent?.output.length).toBeLessThanOrEqual(8_000);
  });
});
