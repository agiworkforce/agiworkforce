import { PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';
import { noticeText } from '../../platform/noticeText';
import { describeOutboundRefusal } from '../../core/outboundContentGuard';
import { redactWithPolicy } from '@agiworkforce/utils/secret-redaction';

const CONTEXT_RADIUS = 15;

export type EditorUtility = 'explain' | 'explainError' | 'askAboutCode' | 'explainTerminal';

interface Refusal {
  ok: false;
  message: string;
}

interface Prompt {
  ok: true;
  prompt: string;
}

export type EditorUtilityPrompt = Prompt | Refusal;

let askChat: ((prompt: string) => void | PromiseLike<void>) | undefined;

export function setEditorUtilityChat(sink?: (prompt: string) => void | PromiseLike<void>): void {
  askChat = sink;
}

export async function runEditorUtility(built: EditorUtilityPrompt): Promise<void> {
  if (!built.ok) {
    vscode.window.showWarningMessage(noticeText(`${PRODUCT_NAMES.code}: ${built.message}`));
    return;
  }
  if (askChat === undefined) {
    vscode.window.showWarningMessage(
      `${PRODUCT_NAMES.code}: The chat view is not available in this window. Reload the window and try again.`,
    );
    return;
  }
  await askChat(built.prompt);
}

function fence(language: string, body: string): string {
  return `\`\`\`${language}\n${body}\n\`\`\``;
}

export function buildExplainSelectionPrompt(targetRange?: vscode.Range): EditorUtilityPrompt {
  const editor = vscode.window.activeTextEditor;
  if (editor === undefined) return { ok: false, message: 'No active editor. Open a file first.' };

  const range = targetRange ?? (editor.selection.isEmpty ? undefined : editor.selection);
  if (range === undefined) return { ok: false, message: 'Select some code first.' };

  const refusal = describeOutboundRefusal(editor.document);
  if (refusal !== null) return { ok: false, message: refusal };

  const selected = editor.document.getText(range);
  if (selected.trim() === '') return { ok: false, message: 'Select some code first.' };

  const language = editor.document.languageId;
  const path = vscode.workspace.asRelativePath(editor.document.uri);
  return {
    ok: true,
    prompt:
      `Explain this ${language} code from ${path}, lines ${range.start.line + 1}-${range.end.line + 1}. ` +
      `Be concise.\n\n${fence(language, selected)}`,
  };
}

export function buildExplainErrorPrompt(): EditorUtilityPrompt {
  const editor = vscode.window.activeTextEditor;
  if (editor === undefined) return { ok: false, message: 'No active editor. Open a file first.' };

  const { document, selection } = editor;
  const refusal = describeOutboundRefusal(document);
  if (refusal !== null) return { ok: false, message: refusal };

  const relevant = vscode.languages
    .getDiagnostics(document.uri)
    .filter((diagnostic) =>
      selection.isEmpty
        ? diagnostic.range.start.line <= selection.active.line &&
          diagnostic.range.end.line >= selection.active.line
        : diagnostic.range.start.line <= selection.end.line &&
          diagnostic.range.end.line >= selection.start.line,
    );
  if (relevant.length === 0) return { ok: false, message: 'No errors on this line.' };

  const summary = relevant
    .map((diagnostic, index) => {
      const source = diagnostic.source === undefined ? '' : ` [${diagnostic.source}]`;
      const code =
        diagnostic.code === undefined
          ? ''
          : ` (${typeof diagnostic.code === 'object' ? diagnostic.code.value : diagnostic.code})`;
      return `${index + 1}. ${severityLabel(diagnostic.severity)}${source}${code}: ${diagnostic.message}`;
    })
    .join('\n');

  const anchor = selection.isEmpty ? selection.active.line : selection.start.line;
  const startLine = Math.max(0, anchor - CONTEXT_RADIUS);
  const endLine = Math.min(document.lineCount - 1, anchor + CONTEXT_RADIUS);
  const body = document.getText(
    new vscode.Range(startLine, 0, endLine, document.lineAt(endLine).text.length),
  );
  const language = document.languageId;

  return {
    ok: true,
    prompt:
      `Explain why these problems are reported in ${vscode.workspace.asRelativePath(document.uri)} ` +
      `and give me the corrected code.\n\n### Problems\n${summary}\n\n` +
      `### Lines ${startLine + 1}-${endLine + 1}\n${fence(language, body)}`,
  };
}

export function buildAskAboutCodePrompt(question: string): EditorUtilityPrompt {
  const trimmed = question.trim();
  if (trimmed === '') return { ok: false, message: 'Ask a question first.' };

  const editor = vscode.window.activeTextEditor;
  if (editor === undefined) return { ok: true, prompt: trimmed };

  const { document } = editor;
  const refusal = describeOutboundRefusal(document);
  if (refusal !== null) return { ok: true, prompt: trimmed };

  const language = document.languageId;
  const path = vscode.workspace.asRelativePath(document.uri);
  const visible = editor.visibleRanges[0];
  const range = editor.selection.isEmpty ? visible : editor.selection;
  if (range === undefined) return { ok: true, prompt: `${trimmed}\n\nFile in view: ${path}` };

  const label = editor.selection.isEmpty ? 'Visible code' : 'Selected code';
  return {
    ok: true,
    prompt:
      `${trimmed}\n\n### Context\n${path} (${language}), ` +
      `${label} lines ${range.start.line + 1}-${range.end.line + 1}:\n` +
      fence(language, document.getText(range)),
  };
}

export function buildExplainTerminalPrompt(output: string): EditorUtilityPrompt {
  if (output.trim() === '') return { ok: false, message: 'No terminal output to explain.' };
  const refusal = describeOutboundRefusal();
  if (refusal !== null) return { ok: false, message: refusal };
  return {
    ok: true,
    prompt:
      'Explain this terminal output. If it failed, say what went wrong and how to fix it.\n\n' +
      fence('', redactWithPolicy(output, 'model')),
  };
}

function severityLabel(severity: vscode.DiagnosticSeverity): string {
  switch (severity) {
    case vscode.DiagnosticSeverity.Error:
      return 'Error';
    case vscode.DiagnosticSeverity.Warning:
      return 'Warning';
    case vscode.DiagnosticSeverity.Information:
      return 'Info';
    case vscode.DiagnosticSeverity.Hint:
      return 'Hint';
    default:
      return 'Diagnostic';
  }
}

const PULL_REQUEST_REF_RE = /^(?:#?\d+|[A-Za-z0-9._\-/]{1,255})$/u;

export function buildPullRequestReviewPrompt(reference: string): EditorUtilityPrompt {
  const ref = reference.trim();
  if (!PULL_REQUEST_REF_RE.test(ref)) {
    return { ok: false, message: 'Name a pull request number or a branch.' };
  }
  const number = /^#?\d+$/u.test(ref) ? ref.replace('#', '') : undefined;
  const readDiff =
    number === undefined
      ? `Read the change with \`git diff $(git merge-base HEAD ${ref})...${ref}\`.`
      : `Read it with \`gh pr view ${number}\` and \`gh pr diff ${number}\`.`;
  return {
    ok: true,
    prompt: `Review ${number === undefined ? `the branch ${ref}` : `pull request #${number}`} in this repository. ${readDiff} Report bugs, risky changes and missing tests file by file, cite the lines, and say what you would change before merging. Do not edit files.`,
  };
}

/** What a change review covers. */
export type ChangeReviewScope = 'uncommitted' | 'staged' | 'branch';

export const CHANGE_REVIEW_SCOPES: ReadonlyArray<{
  scope: ChangeReviewScope;
  label: string;
  description: string;
}> = [
  {
    scope: 'uncommitted',
    label: 'Uncommitted changes',
    description: 'Staged and unstaged edits to tracked files, and new files',
  },
  { scope: 'staged', label: 'Staged changes', description: 'Only what the next commit would hold' },
  {
    scope: 'branch',
    label: 'This branch against the default branch',
    description: 'Every commit since the branch left the default branch, and uncommitted edits',
  },
];

/**
 * A review of local changes in the chat, read with git by the agent: uncommitted, staged, or the
 * branch against its merge base. The review reads, it never edits.
 */
export function buildChangeReviewPrompt(scope: ChangeReviewScope): EditorUtilityPrompt {
  const read =
    scope === 'staged'
      ? 'Read only the staged changes with `git diff --cached`; ignore unstaged edits.'
      : scope === 'uncommitted'
        ? 'Read them with `git status` and `git diff HEAD`, and read any new untracked files `git status` lists.'
        : 'Read them with `git diff $(git merge-base HEAD origin/HEAD)` (fall back to the local default branch if there is no remote), plus `git status` for uncommitted edits.';
  const what =
    scope === 'staged'
      ? 'the staged changes'
      : scope === 'uncommitted'
        ? 'the uncommitted changes'
        : 'the changes on this branch';
  return {
    ok: true,
    prompt: `Review ${what} in this repository. ${read} Report bugs, regressions, risky changes and missing tests file by file, with the line, why it matters and the fix. Run the project's tests if that is quick and safe. Say plainly if you find nothing. Do not edit files.`,
  };
}

export function buildSecurityReviewPrompt(): EditorUtilityPrompt {
  return {
    ok: true,
    prompt:
      'Do a security review of the pending changes on the current branch. Read them with `git status` and `git diff HEAD`, and against the default branch with `git diff $(git merge-base HEAD origin/HEAD)`. Look for injection, broken authentication or authorization, secrets in code, unsafe deserialization, path traversal, SSRF and missing input validation. For each finding give the file and line, why it is exploitable, its severity and the fix. Say plainly if you find nothing. Do not edit files.',
  };
}
