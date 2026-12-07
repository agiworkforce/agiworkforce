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

const root = path.resolve('/workspace');

function openTabs(...files: string[]): void {
  (vscode.window.tabGroups as { all: unknown[] }).all = [
    { tabs: files.map((file) => ({ input: new vscode.TabInputText(vscode.Uri.file(file)) })) },
  ];
}

afterEach(() => {
  (vscode.window.tabGroups as { all: unknown[] }).all = [];
});

describe('Context panel open-tab list', () => {
  it('does not list an open credential tab as context', () => {
    const app = path.join(root, 'src/app.ts');
    openTabs(path.join(root, '.env'), app, path.join(root, 'id_rsa'));

    const provider = new ContextPanelProvider();

    expect(provider.getContextFiles()).toEqual([app]);
    provider.dispose();
  });
});
