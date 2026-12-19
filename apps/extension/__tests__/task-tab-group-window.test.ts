import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, '../src/background.ts'), 'utf8');
const program = ts.createSourceFile('background.ts', source, ts.ScriptTarget.Latest, true);
const declaration = program.statements.find(
  (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'ensureTabGroup',
);
if (!declaration) throw new Error('ensureTabGroup is missing from the worker.');
const compiled = ts.transpileModule(declaration.getText(program), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;

interface FakeGroup {
  id: number;
  title: string;
  windowId: number;
}

function harness(groups: FakeGroup[], tabWindowId: number) {
  const chrome = {
    tabs: {
      get: vi.fn(async () => ({ id: 7, windowId: tabWindowId })),
      group: vi.fn(
        async (_options: {
          tabIds: number[];
          groupId?: number;
          createProperties?: { windowId?: number };
        }) => 99,
      ),
    },
    tabGroups: {
      query: vi.fn(async (filter: { title?: string; windowId?: number }) =>
        groups.filter(
          (group) =>
            (filter.title === undefined || group.title === filter.title) &&
            (filter.windowId === undefined || group.windowId === filter.windowId),
        ),
      ),
      update: vi.fn(async () => undefined),
    },
  };
  // llm-guardrail-allow: executes the worker's own grouping function with a fake chrome.
  const ensureTabGroup = new Function(
    'chrome',
    'TAB_GROUP_NAME',
    'logger',
    `${compiled}\nreturn ensureTabGroup;`,
  )(chrome, 'AGI', { debug: vi.fn() }) as (tabId: number) => Promise<boolean>;
  return { chrome, ensureTabGroup };
}

describe('a task tab joins only its own window’s AGI group', () => {
  it('never groups a tab into another window’s group, which would move it there', async () => {
    const { chrome, ensureTabGroup } = harness([{ id: 1, title: 'AGI', windowId: 100 }], 200);
    await expect(ensureTabGroup(7)).resolves.toBe(true);
    // The new group is made in the tab's own window, not the focused one.
    expect(chrome.tabs.group).toHaveBeenCalledExactlyOnceWith({
      tabIds: [7],
      createProperties: { windowId: 200 },
    });
    expect(chrome.tabGroups.update).toHaveBeenCalledWith(99, { title: 'AGI', color: 'blue' });
  });

  it('joins the group already in the tab’s window', async () => {
    const { chrome, ensureTabGroup } = harness(
      [
        { id: 1, title: 'AGI', windowId: 100 },
        { id: 2, title: 'AGI', windowId: 200 },
      ],
      200,
    );
    await ensureTabGroup(7);
    expect(chrome.tabs.group).toHaveBeenCalledExactlyOnceWith({ tabIds: [7], groupId: 2 });
  });
});
