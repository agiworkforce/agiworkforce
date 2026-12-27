import { PRODUCT_NAMES } from '@agiworkforce/types';
import * as path from 'path';
import * as vscode from 'vscode';
import { noticeText } from '../../platform/noticeText';
import { pickAuthoringRoot } from './skillAuthoring';

const AGENT_NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/u;

/**
 * The runtime reads one line per field and strips straight quotes from both
 * ends of a value, so those are written as typographic ones.
 */
function descriptionLine(description: string): string {
  const text = description
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/"([^"]*)"/gu, '“$1”')
    .replace(/"/gu, "'")
    .replace(/^'/u, '‘')
    .replace(/'$/u, '’');
  return `description: "${text}"`;
}

export function agentFile(name: string, description: string): string {
  return [
    '---',
    `name: ${name}`,
    descriptionLine(description),
    '---',
    '',
    `You are ${name}. Say here, step by step, what this agent does, what it must not do and what`,
    'it hands back when it is finished.',
    '',
  ].join('\n');
}

export async function createAgent(): Promise<boolean> {
  const title = `${PRODUCT_NAMES.code}, New agent`;
  const root = await pickAuthoringRoot({
    directory: 'agents',
    title,
    placeHolder: 'Where should the agent live?',
    projectNote: 'shared with anyone who opens it',
  });
  if (root === undefined) return false;

  const name = (
    await vscode.window.showInputBox({
      title,
      prompt: 'A short name in lowercase with hyphens, such as release-reviewer',
      ignoreFocusOut: true,
      validateInput: (value) =>
        AGENT_NAME_RE.test(value.trim()) ? null : 'Use lowercase letters, digits and hyphens.',
    })
  )?.trim();
  if (!name) return false;

  const description = (
    await vscode.window.showInputBox({
      title: `${PRODUCT_NAMES.code}, ${name}`,
      prompt: 'When should work go to this agent? The model reads this to decide.',
      ignoreFocusOut: true,
      validateInput: (value) => (value.trim() === '' ? 'Describe when to use it.' : null),
    })
  )?.trim();
  if (!description) return false;

  const file = vscode.Uri.file(path.join(root, `${name}.md`));
  try {
    await vscode.workspace.fs.stat(file);
    void vscode.window.showWarningMessage(
      noticeText(`${PRODUCT_NAMES.code}: an agent named ${name} already exists there.`),
    );
    return false;
  } catch {
    await vscode.workspace.fs.writeFile(file, Buffer.from(agentFile(name, description), 'utf8'));
  }
  await vscode.window.showTextDocument(file);
  return true;
}
