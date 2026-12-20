import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import * as path from 'node:path';
type VscodeModule = typeof import('vscode');

vi.mock('vscode', async (importOriginal) => {
  const original = await importOriginal<VscodeModule>();
  class TabInputText {
    constructor(readonly uri: vscode.Uri) {}
  }
  return { ...original, TabInputText };
});

const { ContextPanelProvider } = await import('../features/trees/contextPanelProvider');
const { setInstructionFileLister } = await import('../data/projectInstructions');

const root = path.resolve('/workspace');

function openTabs(...files: string[]): void {
  (vscode.window.tabGroups as { all: unknown[] }).all = [
    { tabs: files.map((file) => ({ input: new vscode.TabInputText(vscode.Uri.file(file)) })) },
  ];
}

afterEach(() => {
  (vscode.window.tabGroups as { all: unknown[] }).all = [];
});

describe('Context panel files (VSCODE-HIDDEN-OPEN-TAB-CONTEXT-01)', () => {
  it('never sends open tabs on their own, only files the user added', () => {
    const app = path.join(root, 'src/app.ts');
    const pinned = path.join(root, 'src/pinned.ts');
    openTabs(path.join(root, '.env'), app, path.join(root, 'src/other.ts'));

    const provider = new ContextPanelProvider();
    expect(provider.getContextFiles()).toEqual([]);

    provider.addFile(vscode.Uri.file(pinned));
    openTabs(app);
    provider.refreshAutoContext();

    expect(provider.getContextFiles()).toEqual([pinned]);
    provider.removeFile(vscode.Uri.file(pinned));
    expect(provider.getContextFiles()).toEqual([]);
    provider.dispose();
  });

  it('lists no open-tab group in the context surface', () => {
    openTabs(path.join(root, 'src/app.ts'));
    const provider = new ContextPanelProvider();

    const labels = provider.getChildren().map((group) => String(group.label));

    expect(labels.some((label) => label.startsWith('Auto-detected'))).toBe(false);
    provider.dispose();
  });
});

describe('Context panel instructions come from the CLI, on first show', () => {
  it('asks the CLI only when the surface is shown, not at activation', async () => {
    const lister = vi.fn(async () => []);
    setInstructionFileLister(lister);
    vscode.workspace.workspaceFolders = [
      { name: 'workspace', index: 0, uri: vscode.Uri.file(root) },
    ];
    const provider = new ContextPanelProvider(new vscode.ExtensionContext());

    await Promise.resolve();
    expect(lister).not.toHaveBeenCalled();

    provider.getChildren();
    await vi.waitFor(() => expect(lister).toHaveBeenCalledWith(root));
    provider.dispose();
    setInstructionFileLister(undefined);
  });
});
