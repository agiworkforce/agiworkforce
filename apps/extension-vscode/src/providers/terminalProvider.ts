import { PRODUCT_NAMES } from '@agiworkforce/types';
import type { EditorTerminalCommand } from '@agiworkforce/types/protocol';
import * as vscode from 'vscode';
import {
  appendTerminalOutput,
  emptyTerminalCapture,
  formatTerminalCapture,
  parseSuggestedCommands,
  runSuggestedCommand,
  stripTerminalControlSequences,
  validateSuggestedCommand,
  type CodeTerminalCapture,
  type CodeTerminalSession,
} from '@agiworkforce/ide-runtime';
import { noticeText } from '../platform/noticeText';
import {
  classifyCloudUtilityFailure,
  showCloudUtilityErrorActions,
  showLocalModelRefusal,
} from '../core/cloudUtilityErrorActions';
import { cloudUtilityModel, LocalModelSelectedError } from '../core/cloudModelBoundary';
import { chatCompletion, type LlmChatMessage } from '../utils/api';
import { buildExplainTerminalPrompt, runEditorUtility } from '../features/editor-utilities';
import {
  getActiveWorkspaceFolderSync,
  getWorkspaceDisplayName,
  shellExecutableForCurrentPlatform,
} from '../platform/workspaceFolders';
import { resolveConfiguredCli } from '../platform/config';
import {
  cliProbeMessage,
  describeRemoteEnvironment,
  unresolvedCliProbe,
} from '../platform/remoteEnvironment';
import { setTerminalOutputSource, type TerminalOutput } from '../data/terminalOutput';
import { isContainedIn } from '@agiworkforce/utils/path-containment';

const TERMINAL_NAME = PRODUCT_NAMES.code;

const CLI_PATH_NEEDS_NO_QUOTES = /^[A-Za-z0-9._\-/\\:]+$/u;

function quoteCliPathIfNeeded(cliPath: string): string {
  return CLI_PATH_NEEDS_NO_QUOTES.test(cliPath)
    ? cliPath
    : shellExecutableForCurrentPlatform(cliPath);
}

export { validateSuggestedCommand };

function terminalCreationCwd(terminal: vscode.Terminal): vscode.Uri | undefined {
  const cwd = (terminal.creationOptions as vscode.TerminalOptions | undefined)?.cwd;
  if (cwd === undefined) return undefined;
  return typeof cwd === 'string' ? vscode.Uri.file(cwd) : cwd;
}

interface CapturedExecution {
  readonly terminal: vscode.Terminal;
  readonly execution: vscode.TerminalShellExecution;
  readonly capture: CodeTerminalCapture;
  /**
   * The end of the output, where a command says how it went. The capture keeps
   * the beginning.
   */
  tail: string;
  tailCut: boolean;
}

const RECENT_COMMANDS_KEPT = 20;
const RECENT_COMMAND_TAIL_CHARS = 8_000;

export class TerminalProvider implements vscode.Disposable, CodeTerminalSession {
  readonly ide = 'vscode' as const;
  private _terminal: vscode.Terminal | undefined;
  private readonly _secrets: vscode.SecretStorage;
  private readonly _disposables: vscode.Disposable[] = [];
  /**
   * Latest drained execution per terminal. Extension memory only, dropped when the
   * terminal closes, never sent anywhere until "Explain Terminal Output" is run.
   */
  private readonly _lastExecutions = new Map<vscode.Terminal, CapturedExecution>();
  /** The newest executions of every open terminal, under the same rules. */
  private _recentExecutions: CapturedExecution[] = [];
  private readonly _runningExecutions = new Map<vscode.Terminal, vscode.TerminalShellExecution>();

  constructor(secrets: vscode.SecretStorage) {
    this._secrets = secrets;

    this._disposables.push(
      vscode.window.onDidCloseTerminal((closed) => {
        if (closed === this._terminal) {
          this._terminal = undefined;
        }
        this._lastExecutions.delete(closed);
        this._recentExecutions = this._recentExecutions.filter(
          (captured) => captured.terminal !== closed,
        );
        this._runningExecutions.delete(closed);
      }),
      vscode.window.onDidStartTerminalShellExecution((event) => {
        const captured: CapturedExecution = {
          terminal: event.terminal,
          execution: event.execution,
          capture: emptyTerminalCapture(),
          tail: '',
          tailCut: false,
        };
        this._recentExecutions = [...this._recentExecutions, captured].slice(-RECENT_COMMANDS_KEPT);
        this._lastExecutions.set(event.terminal, captured);
        this._runningExecutions.set(event.terminal, event.execution);
        void this._drainExecution(captured);
      }),
      vscode.window.onDidEndTerminalShellExecution((event) => {
        if (this._runningExecutions.get(event.terminal) === event.execution) {
          this._runningExecutions.delete(event.terminal);
        }
        // A long command can outlive its place among the recent ones, while it is
        // still the last one of its own terminal.
        const captured = [this._lastExecutions.get(event.terminal), ...this._recentExecutions].find(
          (candidate) => candidate?.execution === event.execution,
        );
        if (captured === undefined) return;
        captured.capture.ended = true;
        captured.capture.exitCode = event.exitCode ?? null;
      }),
    );
  }

  private _canTakeCommand(terminal: vscode.Terminal, folder: vscode.Uri | undefined): boolean {
    if (!vscode.window.terminals.includes(terminal)) return false;
    if (this._runningExecutions.has(terminal)) return false;
    if (folder === undefined) return true;
    const cwd = terminal.shellIntegration?.cwd ?? terminalCreationCwd(terminal);
    return cwd === undefined || isContainedIn(folder.fsPath, cwd.fsPath);
  }

  getOrCreateTerminal(): vscode.Terminal {
    const workspaceUri = getActiveWorkspaceFolderSync()?.uri;
    const reusable = [
      this._terminal,
      ...vscode.window.terminals.filter((t) => t.name === TERMINAL_NAME),
    ].find(
      (candidate): candidate is vscode.Terminal =>
        candidate !== undefined && this._canTakeCommand(candidate, workspaceUri),
    );
    if (reusable !== undefined) {
      this._terminal = reusable;
      reusable.show(true);
      return reusable;
    }

    this._terminal = vscode.window.createTerminal(
      workspaceUri !== undefined
        ? { name: TERMINAL_NAME, cwd: workspaceUri }
        : { name: TERMINAL_NAME },
    );
    this._terminal.show(true);
    return this._terminal;
  }

  runCommand(command: string): void {
    if (!vscode.workspace.isTrusted) {
      vscode.window.showWarningMessage(
        `${PRODUCT_NAMES.code}: command execution is disabled in untrusted workspaces. Trust the workspace to run terminal commands.`,
      );
      return;
    }
    const terminal = this.getOrCreateTerminal();
    terminal.show(/* preserveFocus */ false);
    terminal.sendText(command);
  }

  workspaceRoot(): string | null {
    return getActiveWorkspaceFolderSync()?.uri.fsPath ?? null;
  }

  terminalCwd(): string | null {
    const existing =
      this._terminal ?? vscode.window.terminals.find((t) => t.name === TERMINAL_NAME);
    return existing?.shellIntegration?.cwd?.fsPath ?? null;
  }

  async captureTerminal(): Promise<CodeTerminalCapture | null> {
    const terminal = vscode.window.activeTerminal ?? this.getOrCreateTerminal();
    const captured = this._lastExecutions.get(terminal);
    return captured === undefined ? null : withCommandLine(captured);
  }

  /**
   * The only path model-authored text may take to {@link runCommand}. The shared
   * gate re-runs at the sink so nothing reaches the shell unvalidated.
   */
  runSuggestedCommand(command: string): boolean {
    const rejection = runSuggestedCommand(this, command);
    if (rejection !== undefined) {
      vscode.window.showErrorMessage(
        noticeText(`${PRODUCT_NAMES.code}: Refused to run command, ${rejection}`),
      );
      return false;
    }
    return true;
  }

  latestOutput(): TerminalOutput | undefined {
    const terminal = vscode.window.activeTerminal;
    if (terminal === undefined) return undefined;
    const captured = this._lastExecutions.get(terminal);
    if (captured === undefined) return undefined;
    const transcript = formatTerminalCapture(withCommandLine(captured));
    return transcript.trim() === '' ? undefined : { terminalName: terminal.name, transcript };
  }

  recentCommands(folder: string, limit: number): EditorTerminalCommand[] {
    return this._recentExecutions
      .filter((captured) => {
        const cwd = captured.execution.cwd ?? terminalCreationCwd(captured.terminal);
        return cwd === undefined || isContainedIn(folder, cwd.fsPath);
      })
      .slice(-limit)
      .map((captured) => {
        const { commandLine, ended, exitCode } = withCommandLine(captured);
        return {
          terminal: captured.terminal.name,
          ...(commandLine === '' ? {} : { command: commandLine }),
          output: wholeLines(captured),
          ...(captured.tailCut ? { truncated: true } : {}),
          running: !ended,
          ...(exitCode === null ? {} : { exitCode }),
        };
      });
  }

  async captureOutput(): Promise<string> {
    const terminal = vscode.window.activeTerminal ?? this.getOrCreateTerminal();
    return (await this._captureOutput(terminal)) ?? '';
  }

  async suggestCommand(
    context: string,
    cancellationToken: vscode.CancellationToken,
  ): Promise<string | undefined> {
    const selected = cloudUtilityModel();
    if (selected.route === 'local') {
      throw new LocalModelSelectedError(selected.model, 'Suggest Terminal Command');
    }
    const workspaceFolder = getWorkspaceDisplayName();
    const platform =
      process.platform === 'win32' ? 'Windows' : process.platform === 'darwin' ? 'macOS' : 'Linux';

    const messages: LlmChatMessage[] = [
      {
        role: 'system',
        content:
          `You are ${PRODUCT_NAMES.code}, a terminal command expert. ` +
          'Given the user context, suggest 1 to 5 terminal commands that would be helpful. ' +
          'Output EXACTLY one command per line, with no explanations, no numbering, no markdown, ' +
          'no backticks, and no blank lines. Just the raw shell commands.\n\n' +
          `Platform: ${platform}\n` +
          `Workspace: ${workspaceFolder}\n` +
          'Only suggest safe, non-destructive commands. Never suggest commands that delete ' +
          'data, force-push, or modify system files.',
      },
      {
        role: 'user',
        content: context,
      },
    ];

    const response = await chatCompletion(this._secrets, messages, cancellationToken);

    const suggestions = parseSuggestedCommands(response);

    if (suggestions.length === 0) {
      vscode.window.showWarningMessage(
        `${PRODUCT_NAMES.code}: No command suggestions were generated.`,
      );
      return undefined;
    }

    type SuggestionItem = vscode.QuickPickItem & { _cmd: string; _valid: boolean };
    const items: SuggestionItem[] = suggestions.map((cmd) => {
      const err = validateSuggestedCommand(cmd);
      if (err !== undefined) {
        return {
          label: `$(error) ${cmd}`,
          description: `BLOCKED, ${err}`,
          detail: 'This command will NOT be run.',
          _cmd: cmd,
          _valid: false,
        };
      }
      return {
        label: cmd,
        description: 'Suggested by AI, review carefully before running',
        _cmd: cmd,
        _valid: true,
      };
    });

    const picked = await vscode.window.showQuickPick(items, {
      title: `${PRODUCT_NAMES.code}, Suggested Commands (AI-generated, verify before running)`,
      placeHolder: 'Select a command to run in the terminal',
    });

    if (picked === undefined) {
      return undefined;
    }

    if (!picked._valid) {
      vscode.window.showErrorMessage(
        noticeText(
          `${PRODUCT_NAMES.code}: Refused to run command, ${picked.description ?? 'safety check failed'}`,
        ),
      );
      return undefined;
    }

    const cmd = picked._cmd;

    const confirmed = await vscode.window.showWarningMessage(
      `Run the following command in your terminal?\n\n${cmd}\n\nThis command was suggested by AI. Review it carefully before proceeding.`,
      { modal: true },
      'Run Command',
    );

    if (confirmed !== 'Run Command') {
      return undefined;
    }

    return this.runSuggestedCommand(cmd) ? cmd : undefined;
  }

  private async _captureOutput(terminal: vscode.Terminal): Promise<string | undefined> {
    const captured = this._lastExecutions.get(terminal);
    if (captured !== undefined) {
      const transcript = formatTerminalCapture(withCommandLine(captured));
      if (transcript.trim() !== '') return transcript;
    }

    return this._askUserForOutput(terminal);
  }

  private async _drainExecution(captured: CapturedExecution): Promise<void> {
    try {
      for await (const data of captured.execution.read()) {
        const text = stripTerminalControlSequences(typeof data === 'string' ? data : String(data));
        appendTerminalOutput(captured.capture, text);
        const tail = captured.tail + text;
        captured.tailCut ||= tail.length > RECENT_COMMAND_TAIL_CHARS;
        captured.tail = tail.slice(-RECENT_COMMAND_TAIL_CHARS);
      }
    } catch {
      // The stream can error if the execution is disposed mid-read. Whatever
      // was already captured stays usable; nothing is invented in its place.
    }
  }

  private async _askUserForOutput(terminal: vscode.Terminal): Promise<string | undefined> {
    const reason =
      terminal.shellIntegration === undefined
        ? 'Shell integration is not active in this terminal.'
        : 'No command output has been captured in this terminal yet.';

    const pastedOutput = await vscode.window.showInputBox({
      title: `${PRODUCT_NAMES.code}, Paste Terminal Output`,
      prompt: `${reason} Copy the terminal output you want explained and paste it here.`,
      placeHolder: 'Paste terminal output here…',
      ignoreFocusOut: true,
    });

    if (pastedOutput === undefined || pastedOutput.trim() === '') {
      return undefined;
    }

    return pastedOutput;
  }

  dispose(): void {
    for (const d of this._disposables) {
      d.dispose();
    }
    this._disposables.length = 0;
    this._lastExecutions.clear();
    this._recentExecutions = [];
  }
}

/**
 * The kept end of the output without its first, cut line: half of a key no
 * longer looks like one to the check that removes secrets.
 */
function wholeLines(captured: CapturedExecution): string {
  if (!captured.tailCut) return captured.tail;
  const lineEnd = captured.tail.indexOf('\n');
  return lineEnd === -1 ? captured.tail : captured.tail.slice(lineEnd + 1);
}

/**
 * The host's own reading of what ran. A command line the shell integration is
 * not confident about is dropped rather than shown as fact.
 */
function withCommandLine(captured: CapturedExecution): CodeTerminalCapture {
  const { commandLine } = captured.execution;
  const trusted =
    commandLine.confidence === vscode.TerminalShellExecutionCommandLineConfidence.High
      ? commandLine.value
      : '';
  return { ...captured.capture, commandLine: trusted };
}

export function activateTerminal(
  context: vscode.ExtensionContext,
  secrets: vscode.SecretStorage,
): void {
  const provider = new TerminalProvider(secrets);
  context.subscriptions.push(provider);
  setTerminalOutputSource(provider);
  context.subscriptions.push({ dispose: () => setTerminalOutputSource(undefined) });

  context.subscriptions.push(
    vscode.commands.registerCommand('agi-workforce.runCommand', async () => {
      const command = await vscode.window.showInputBox({
        title: `${PRODUCT_NAMES.code}, Run Command`,
        prompt: `Enter a command to run in the ${PRODUCT_NAMES.code} terminal`,
        placeHolder: 'e.g. npm install, git status, cargo build',
        ignoreFocusOut: true,
        validateInput: (value) => {
          if (value.trim() === '') return 'Command cannot be empty.';
          return undefined;
        },
      });

      if (command === undefined || command.trim() === '') {
        return;
      }

      try {
        provider.runCommand(command.trim());
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        vscode.window.showErrorMessage(
          noticeText(`${PRODUCT_NAMES.code}: Failed to run command, ${message}`),
        );
      }
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('agi-workforce.signInProvider', (raw?: unknown) => {
      // The CLI owns provider credentials and the app-server has no login RPC.
      // The id is validated here because it reaches a shell.
      const providerId = typeof raw === 'string' ? raw.trim() : '';
      if (!/^[A-Za-z0-9_-]{1,64}$/u.test(providerId)) {
        vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: no provider was named, so there is nothing to sign in to.`,
        );
        return;
      }
      const cli = resolveConfiguredCli();
      if (!cli.ok) {
        vscode.window.showWarningMessage(
          noticeText(
            cliProbeMessage(
              unresolvedCliProbe(cli),
              describeRemoteEnvironment(vscode.env.remoteName),
            ),
          ),
        );
        return;
      }
      provider.runCommand(`${quoteCliPathIfNeeded(cli.path)} login ${providerId}`);
    }),
    vscode.commands.registerCommand('agi-workforce.explainTerminal', async () => {
      await runEditorUtility(buildExplainTerminalPrompt(await provider.captureOutput()));
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('agi-workforce.suggestCommand', async () => {
      const selected = cloudUtilityModel();
      if (selected.route === 'local') {
        await showLocalModelRefusal(
          new LocalModelSelectedError(selected.model, 'Suggest Terminal Command'),
        );
        return;
      }
      const contextParts: string[] = [];

      const editor = vscode.window.activeTextEditor;
      if (editor !== undefined) {
        const fileName = vscode.workspace.asRelativePath(editor.document.uri);
        contextParts.push(`Current file: ${fileName} (${editor.document.languageId})`);
      }

      const workspaceFolder = getActiveWorkspaceFolderSync();
      if (workspaceFolder !== undefined) {
        contextParts.push(`Workspace: ${workspaceFolder.name}`);
      }

      const userContext = await vscode.window.showInputBox({
        title: `${PRODUCT_NAMES.code}, Suggest Command`,
        prompt:
          'What are you trying to do? (e.g., "run tests", "find large files", "check git history")',
        placeHolder: 'Describe what you need…',
        ignoreFocusOut: true,
        validateInput: (value) => {
          if (value.trim() === '') return 'Please describe what you need.';
          return undefined;
        },
      });

      if (userContext === undefined || userContext.trim() === '') {
        return;
      }

      contextParts.push(`User request: ${userContext.trim()}`);

      const failure = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `${PRODUCT_NAMES.code}: Generating command suggestions…`,
          cancellable: true,
        },
        async (_progress, progressToken): Promise<unknown> => {
          const cancelSource = new vscode.CancellationTokenSource();
          progressToken.onCancellationRequested(() => cancelSource.cancel());

          try {
            const result = await provider.suggestCommand(
              contextParts.join('\n'),
              cancelSource.token,
            );
            cancelSource.dispose();

            if (result !== undefined) {
              vscode.window.showInformationMessage(
                noticeText(`${PRODUCT_NAMES.code}: Running "${result}"`),
              );
            }
            return undefined;
          } catch (err) {
            cancelSource.dispose();
            return err;
          }
        },
      );

      if (failure === undefined) return;
      if (classifyCloudUtilityFailure(failure) === 'cancelled') return;
      await showCloudUtilityErrorActions(failure, {
        title: `${PRODUCT_NAMES.code}: Failed to suggest command`,
        retry: () => vscode.commands.executeCommand('agi-workforce.suggestCommand'),
        secrets,
      });
    }),
  );
}
