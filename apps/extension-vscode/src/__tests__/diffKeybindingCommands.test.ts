import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { setupCommands, type CommandDeps } from '../core/commandSetup';
import { DiffDecorationProvider } from '../providers/diffDecorationProvider';
import { __resetSubsystemHealthForTests } from '../core/subsystemHealth';

type Handler = (...args: unknown[]) => unknown;

interface PkgKeybinding {
  command: string;
  when?: string;
}

function readKeybindings(): PkgKeybinding[] {
  const pkg = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8'),
  ) as {
    contributes?: { keybindings?: PkgKeybinding[] };
  };
  return pkg.contributes?.keybindings ?? [];
}

function makeEditor(uri: vscode.Uri, cursorLine: number) {
  const lines = Array.from({ length: 12 }, (_, index) => `line ${index}`);
  return {
    document: {
      uri,
      lineCount: lines.length,
      lineAt: (line: number) => ({ text: lines[line] ?? '' }),
    },
    selection: { active: { line: cursorLine, character: 0 } },
    setDecorations: vi.fn(),
  } as unknown as vscode.TextEditor;
}

let markedLines: number[] = [];

function tabInFront(tab: { input: unknown } | undefined): void {
  (vscode.window.tabGroups.activeTabGroup as { activeTab: unknown }).activeTab = tab;
}

function registerDiffCommands(): {
  handlers: Map<string, Handler>;
  provider: DiffDecorationProvider;
} {
  const handlers = new Map<string, Handler>();
  vi.mocked(vscode.commands.registerCommand).mockImplementation(((id: string, handler: Handler) => {
    handlers.set(id, handler);
    return new vscode.Disposable(() => undefined);
  }) as never);

  const provider = new DiffDecorationProvider();
  const stub = new Proxy({}, { get: () => vi.fn() });
  setupCommands(
    { subscriptions: [], secrets: {} } as unknown as vscode.ExtensionContext,
    {
      sidebarProvider: stub,
      conversationTreeProvider: stub,
      localRuntimes: stub,
      contextPanelProvider: stub,
      memoryTreeProvider: stub,
      diffDecorationProvider: provider,
      agentEditMarks: { changeLines: () => markedLines },
      diagnosticsProvider: stub,
    } as unknown as CommandDeps,
  );

  return { handlers, provider };
}

describe('diff keybinding commands (SIX-14)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetSubsystemHealthForTests();
    vscode.window.activeTextEditor = undefined;
    vscode.window.visibleTextEditors = [];
    tabInFront(undefined);
    markedLines = [];
    vi.mocked(vscode.workspace.applyEdit).mockResolvedValue(true);
    // Accept now reads the file to confirm nobody edited those lines first.
    vi.mocked(vscode.workspace.openTextDocument).mockResolvedValue({
      getText: () => 'old value',
      version: 1,
    } as never);
  });

  it('binds acceptDiff and rejectDiff with no arguments, the shape under test', () => {
    const bindings = readKeybindings().filter(
      (kb) =>
        kb.command === 'agi-workforce.acceptDiff' || kb.command === 'agi-workforce.rejectDiff',
    );
    expect(bindings.map((kb) => kb.command).sort()).toEqual([
      'agi-workforce.acceptDiff',
      'agi-workforce.rejectDiff',
    ]);
  });

  it('rejectDiff invoked with no arguments dismisses the diff under the cursor', async () => {
    const { handlers, provider } = registerDiffCommands();
    const uri = vscode.Uri.file('/mock/workspace/src/app.ts');
    const editor = makeEditor(uri, 3);
    vscode.window.activeTextEditor = editor;

    provider.showDiff(editor, 'old value', 'new value', new vscode.Range(3, 0, 3, 9));
    expect(provider.sessionCount).toBe(1);

    await handlers.get('agi-workforce.rejectDiff')?.();

    expect(provider.sessionCount).toBe(0);
  });

  it('acceptDiff invoked with no arguments applies the diff under the cursor', async () => {
    const { handlers, provider } = registerDiffCommands();
    const uri = vscode.Uri.file('/mock/workspace/src/app.ts');
    const editor = makeEditor(uri, 3);
    vscode.window.activeTextEditor = editor;

    provider.showDiff(editor, 'old value', 'new value', new vscode.Range(3, 0, 3, 9));

    await handlers.get('agi-workforce.acceptDiff')?.();

    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
    expect(provider.sessionCount).toBe(0);
  });

  it('still honours the session id the CodeLens passes', async () => {
    const { handlers, provider } = registerDiffCommands();
    const uri = vscode.Uri.file('/mock/workspace/src/app.ts');
    const editor = makeEditor(uri, 0);
    vscode.window.activeTextEditor = editor;

    const first = provider.showDiff(editor, 'a', 'b', new vscode.Range(1, 0, 1, 1));
    const second = provider.showDiff(editor, 'c', 'd', new vscode.Range(9, 0, 9, 1));
    expect(provider.sessionCount).toBe(2);

    await handlers.get('agi-workforce.rejectDiff')?.(second.id);

    expect(provider.getSession(second.id)).toBeUndefined();
    expect(provider.getSession(first.id)).toBeDefined();
  });

  it('says so when the accept chord resolves nothing instead of failing silently', async () => {
    const { handlers, provider } = registerDiffCommands();
    const editor = makeEditor(vscode.Uri.file('/mock/workspace/src/app.ts'), 3);
    provider.showDiff(editor, 'old', 'new', new vscode.Range(3, 0, 3, 3));
    vscode.window.activeTextEditor = makeEditor(vscode.Uri.file('/mock/workspace/src/other.ts'), 0);

    await handlers.get('agi-workforce.acceptDiff')?.();

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining('no suggestion to accept in the active editor'),
    );
    expect(provider.sessionCount).toBe(1);
  });

  it('keeps Escape silent when there is nothing under the cursor to dismiss', async () => {
    const { handlers, provider } = registerDiffCommands();
    const editor = makeEditor(vscode.Uri.file('/mock/workspace/src/app.ts'), 3);
    provider.showDiff(editor, 'old', 'new', new vscode.Range(3, 0, 3, 3));
    vscode.window.activeTextEditor = makeEditor(vscode.Uri.file('/mock/workspace/src/other.ts'), 0);

    await handlers.get('agi-workforce.rejectDiff')?.();

    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
    expect(provider.sessionCount).toBe(1);
  });

  it('leaves a proposal alone when the cursor is outside it, however close', async () => {
    const { handlers, provider } = registerDiffCommands();
    const editor = makeEditor(vscode.Uri.file('/mock/workspace/src/app.ts'), 10);
    vscode.window.activeTextEditor = editor;
    provider.showDiff(editor, 'old', 'new', new vscode.Range(3, 0, 3, 3));

    expect(provider.rejectCurrentDiff()).toBe(false);
    await handlers.get('agi-workforce.rejectDiff')?.();
    await expect(provider.acceptCurrentDiff()).resolves.toBe(false);

    expect(provider.sessionCount).toBe(1);
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });

  it('marks the cursor context only while the cursor is inside a proposal', () => {
    const { provider } = registerDiffCommands();
    const editor = makeEditor(vscode.Uri.file('/mock/workspace/src/app.ts'), 3);
    vscode.window.activeTextEditor = editor;
    const contextWrites = (): unknown[] =>
      vi
        .mocked(vscode.commands.executeCommand)
        .mock.calls.filter(
          ([command, key]) => command === 'setContext' && key === 'agi-workforce.diffUnderCursor',
        )
        .map(([, , value]) => value);

    const session = provider.showDiff(editor, 'old', 'new', new vscode.Range(3, 0, 3, 3));
    expect(contextWrites()).toEqual([true]);

    provider.rejectDiff(session.id);
    expect(contextWrites()).toEqual([true, false]);
  });

  it('binds no editing key to a window-wide diff flag', () => {
    const editingKeys = new Set(['escape', 'ctrl+shift+enter', 'ctrl+shift+r', 'ctrl+shift+a']);
    for (const binding of readKeybindings() as Array<PkgKeybinding & { key?: string }>) {
      if (!/Diff/.test(binding.command) || !editingKeys.has(binding.key ?? '')) continue;
      expect(binding.when, binding.command).toContain('agi-workforce.diffUnderCursor');
      expect(binding.when, binding.command).not.toContain('agi-workforce.hasDiff');
    }
    const escape = readKeybindings().find(
      (binding) => (binding as { key?: string }).key === 'escape' && /Diff/.test(binding.command),
    );
    for (const guard of [
      '!suggestWidgetVisible',
      '!editorHasMultipleSelections',
      '!inSnippetMode',
    ]) {
      expect(escape?.when).toContain(guard);
    }
  });

  it('every keybound diff command tolerates a zero-argument invocation', async () => {
    const { handlers } = registerDiffCommands();
    const diffCommands = readKeybindings()
      .map((kb) => kb.command)
      .filter((id) => /Diff/.test(id));
    expect(diffCommands.length).toBeGreaterThan(0);

    for (const id of diffCommands) {
      const handler = handlers.get(id);
      expect(handler, `${id} is keybound but not registered`).toBeDefined();
      await expect(
        Promise.resolve(handler?.()),
        `${id} threw when invoked with no arguments`,
      ).resolves.not.toThrow();
    }
  });

  describe('in the comparison of a proposal', () => {
    function inFront(cursorLine: number) {
      const { handlers, provider } = registerDiffCommands();
      const uri = vscode.Uri.file('/mock/workspace/src/app.ts');
      const editor = makeEditor(uri, cursorLine);
      provider.showDiff(editor, 'other', 'new', new vscode.Range(1, 0, 1, 5));
      const session = provider.showDiff(editor, 'old value', 'new', new vscode.Range(3, 0, 3, 9));
      const proposal = uri.with({ scheme: 'agi-diff-proposal', query: session.id });
      tabInFront({
        input: new vscode.TabInputTextDiff(uri, proposal),
      });
      return { handlers, provider, session, editor, proposal };
    }

    it.each([
      ['the proposed side', true],
      ["the file's own side", false],
    ])(
      'a key means the proposal of that tab, wherever the cursor is in %s',
      async (_side, right) => {
        const { handlers, provider, session, editor, proposal } = inFront(11);
        vscode.window.activeTextEditor = right ? makeEditor(proposal, 11) : editor;

        expect(provider.currentSession()).toBe(session);
        await handlers.get('agi-workforce.acceptDiff')?.();

        expect(provider.getSession(session.id)).toBeUndefined();
        expect(provider.sessionCount).toBe(1);
      },
    );

    it('the title bar buttons answer for the proposal of that tab', async () => {
      const { handlers, provider, session, proposal } = inFront(11);
      tabInFront(undefined);

      await handlers.get('agi-workforce.rejectDiff')?.(proposal, { groupId: 0 });

      expect(provider.getSession(session.id)).toBeUndefined();
      expect(provider.sessionCount).toBe(1);
    });
  });

  it('steps through proposals and marked edits of the file in order, going round', async () => {
    const { handlers, provider } = registerDiffCommands();
    const editor = Object.assign(
      makeEditor(vscode.Uri.file('/mock/workspace/src/app.ts'), 2) as object,
      { revealRange: vi.fn() },
    ) as unknown as vscode.TextEditor;
    provider.showDiff(editor, 'line 5', 'x', new vscode.Range(5, 0, 5, 6));
    vscode.window.activeTextEditor = editor;
    markedLines = [2, 9];
    const visited: number[] = [];
    for (const step of ['next', 'next', 'next', 'previous', 'previous']) {
      await handlers.get(`agi-workforce.${step}Change`)?.();
      visited.push(editor.selection.active.line);
    }

    expect(visited).toEqual([5, 9, 2, 9, 5]);
  });

  it("hands the step to VS Code's own changes when the file has none of ours", async () => {
    const { handlers } = registerDiffCommands();
    vscode.window.activeTextEditor = makeEditor(vscode.Uri.file('/mock/workspace/src/app.ts'), 2);

    await handlers.get('agi-workforce.nextChange')?.();

    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      'workbench.action.editor.nextChange',
    );
  });
});
