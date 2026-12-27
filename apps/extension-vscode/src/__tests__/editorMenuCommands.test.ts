import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { setupCommands, type CommandDeps } from '../core/commandSetup';
import { __resetSubsystemHealthForTests } from '../core/subsystemHealth';
import { setEditorUtilityChat } from '../features/editor-utilities';

vi.mock('../core/cloudModelBoundary', async (original) => ({
  ...(await original<object>()),
  cloudUtilityModel: () => ({ route: 'local' }),
}));

type Handler = (...args: unknown[]) => unknown;

const LINES = ['const a = 1;', 'const b = 2;', 'const c = 3;'];
const uri = vscode.Uri.file(fileURLToPath(import.meta.url));

/** Refuses anything but a range, as VS Code does. */
function getText(range?: vscode.Range): string {
  if (!(range instanceof vscode.Range)) throw new Error('Invalid argument');
  return LINES.slice(range.start.line, range.end.line + 1).join('\n');
}

let handlers: Map<string, Handler>;
const prompts: string[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  __resetSubsystemHealthForTests();
  prompts.length = 0;
  handlers = new Map();
  vi.mocked(vscode.commands.registerCommand).mockImplementation(((id: string, handler: Handler) => {
    handlers.set(id, handler);
    return new vscode.Disposable(() => undefined);
  }) as never);
  const stub = new Proxy({}, { get: () => vi.fn() });
  setupCommands(
    { subscriptions: [], secrets: {} } as unknown as vscode.ExtensionContext,
    new Proxy({}, { get: () => stub }) as unknown as CommandDeps,
  );
  setEditorUtilityChat(({ prompt }) => void prompts.push(prompt));
  vscode.window.activeTextEditor = {
    document: { uri, version: 1, languageId: 'typescript', lineCount: LINES.length, getText },
    selection: new vscode.Selection(1, 0, 1, 12),
  } as unknown as vscode.TextEditor;
});

afterEach(() => {
  setEditorUtilityChat(undefined);
  vscode.window.activeTextEditor = undefined;
});

describe('the commands of the right-click menu, which passes them the file', () => {
  it.each(['explain', 'fix', 'refactor', 'generateTests', 'docs'])(
    '%s works on the selection',
    async (command) => {
      await handlers.get(`agi-workforce.${command}`)!(uri);

      expect(prompts).toHaveLength(1);
      expect(prompts[0]).toContain('const b = 2;');
      expect(prompts[0]).not.toContain('const a = 1;');
    },
  );

  it.each(['explain', 'fix', 'refactor', 'generateTests', 'docs'])(
    '%s works on the range a link passes',
    async (command) => {
      await handlers.get(`agi-workforce.${command}`)!(new vscode.Range(2, 0, 2, 12));

      expect(prompts[0]).toContain('const c = 3;');
      expect(prompts[0]).not.toContain('const b = 2;');
    },
  );
});

describe('Allow and Deny on a comparison whose question is over', () => {
  it.each(['allowProposedChange', 'denyProposedChange'])('%s says so', async (command) => {
    await handlers.get(`agi-workforce.${command}`)!(uri.with({ scheme: 'agi-proposed' }));

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      `${PRODUCT_NAMES.code}: this question no longer waits for an answer, so nothing happened. You can close this comparison.`,
    );
  });
});
