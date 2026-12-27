import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { AgiHoverProvider } from '../features/hover/hoverProvider';

const token = { isCancellationRequested: false } as vscode.CancellationToken;

const sections: string[] = [];

function configured(hoverEnabled: unknown): void {
  vi.mocked(vscode.workspace.getConfiguration).mockImplementation((section?: string) => {
    sections.push(section ?? '');
    return {
      get: vi.fn((key: string) => (key === 'hoverEnabled' ? hoverEnabled : undefined)),
      update: vi.fn(),
      has: vi.fn().mockReturnValue(true),
      inspect: vi.fn(),
    } as unknown as vscode.WorkspaceConfiguration;
  });
}

const TEXT = [
  'const limit = 3;',
  '',
  'export async function load(',
  '  id: string,',
  '): Promise<User> {',
  '  return db.get(id);',
  '}',
].join('\n');

const WORD_RANGE = new vscode.Range(4, 3, 4, 10);

function documentWithWord(wordRange: vscode.Range | undefined, text = TEXT): vscode.TextDocument {
  return {
    uri: vscode.Uri.file('/workspace/src/app.ts'),
    languageId: 'typescript',
    getWordRangeAtPosition: vi.fn(() => wordRange),
    getText: () => text,
  } as unknown as vscode.TextDocument;
}

function hoverOver(wordRange: vscode.Range | undefined): vscode.Hover | undefined {
  return new AgiHoverProvider().provideHover(
    documentWithWord(wordRange),
    new vscode.Position(4, 8),
    token,
  );
}

beforeEach(() => {
  sections.length = 0;
  vi.clearAllMocks();
  configured(true);
});

describe('AgiHoverProvider', () => {
  it('offers nothing while the hover setting is off', () => {
    configured(false);
    expect(hoverOver(WORD_RANGE)).toBeUndefined();
  });

  it('offers nothing when the setting has never been set', () => {
    configured(undefined);
    expect(hoverOver(WORD_RANGE)).toBeUndefined();
  });

  it('reads the setting from the agiWorkforce section', () => {
    hoverOver(WORD_RANGE);
    expect(sections).toEqual(['agiWorkforce']);
  });

  it('offers nothing when the cursor is not over a word', () => {
    expect(hoverOver(undefined)).toBeUndefined();
  });

  it('anchors the hover to the word under the cursor', () => {
    const hover = hoverOver(WORD_RANGE);
    expect(hover?.range).toBe(WORD_RANGE);
  });

  it('links each quick action to the command that runs it', () => {
    const markdown = hoverOver(WORD_RANGE)?.contents as vscode.MarkdownString;

    expect(markdown.value).toContain('command:agi-workforce.explain');
    expect(markdown.value).toContain('command:agi-workforce.fix');
    expect(markdown.value).toContain('command:agi-workforce.generateTests');
  });

  it('trusts the markdown so the command links are clickable', () => {
    const markdown = hoverOver(WORD_RANGE)?.contents as vscode.MarkdownString;

    expect(markdown.isTrusted).toBe(true);
    expect(markdown.supportThemeIcons).toBe(true);
  });

  it('labels the actions under the product name', () => {
    const markdown = hoverOver(WORD_RANGE)?.contents as vscode.MarkdownString;

    expect(markdown.value).toContain(`**${PRODUCT_NAMES.code}**`);
    expect(markdown.value).toContain('Explain');
    expect(markdown.value).toContain('Fix');
    expect(markdown.value).toContain('Tests');
  });

  it('passes each link the function around the word, so it works with nothing selected', () => {
    for (const argument of linkArguments(hoverAt(5))) {
      expect(argument).toEqual({
        startLineNumber: 3,
        startColumn: 1,
        endLineNumber: 7,
        endColumn: 2,
      });
    }
  });

  it('passes the line of a word that stands outside every declaration', () => {
    for (const argument of linkArguments(hoverAt(0))) {
      expect(argument).toEqual({
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: 1,
        endColumn: 17,
      });
    }
  });

  it('offers nothing inside a function whose end cannot be told, and still helps below it', () => {
    const text = ['function load() {', '  run("a");', '', 'const limit = 3;'].join('\n');

    expect(hoverAt(0, text)).toBeUndefined();
    expect(hoverAt(1, text)).toBeUndefined();
    expect(linkArguments(hoverAt(3, text))[0]).toMatchObject({ startLineNumber: 4 });
  });

  it('passes the selection when the pointer is over it', () => {
    const selection = Object.assign(new vscode.Selection(5, 2, 5, 19), { contains: () => true });
    (vscode.window as { activeTextEditor: unknown }).activeTextEditor = {
      document: documentWithWord(WORD_RANGE),
      selection,
    };
    try {
      for (const argument of linkArguments(hoverAt(5))) {
        expect(argument).toMatchObject({ startLineNumber: 6, startColumn: 3, endColumn: 20 });
      }
    } finally {
      (vscode.window as { activeTextEditor: unknown }).activeTextEditor = undefined;
    }
  });
});

function hoverAt(line: number, text?: string): vscode.Hover | undefined {
  return new AgiHoverProvider().provideHover(
    documentWithWord(new vscode.Range(line, 6, line, 9), text),
    new vscode.Position(line, 7),
    token,
  );
}

function linkArguments(hover: vscode.Hover | undefined): unknown[] {
  const { value } = hover?.contents as vscode.MarkdownString;
  const queries = [...value.matchAll(/\(command:agi-workforce\.\w+\?(\S+) "/gu)];
  expect(queries).toHaveLength(3);
  return queries.map((match) => (JSON.parse(decodeURIComponent(match[1]!)) as unknown[])[0]);
}
