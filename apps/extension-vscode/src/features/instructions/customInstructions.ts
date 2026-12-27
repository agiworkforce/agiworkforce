import type * as vscode from 'vscode';
import type { UserInput } from '@agiworkforce/types';

import {
  loadProjectInstructionSources,
  type ProjectInstructionSource,
} from '../../data/projectInstructions';
import { messageTextInputs } from '@agiworkforce/local-runtime-contract';
import { formatActiveProjectPrelude, type ActiveCloudProject } from '../projects/activeProject';

export const HOST_CUSTOM_INSTRUCTIONS_KEY = 'agiWorkforce.customInstructions.host';
export const WORKSPACE_CUSTOM_INSTRUCTIONS_KEY = 'agiWorkforce.customInstructions.workspace';
export const MAX_CUSTOM_INSTRUCTION_CHARS = 8_000;

export type CustomInstructionScope = 'host' | 'workspace';
export type EffectiveCustomInstructionScope = CustomInstructionScope | 'none';

export interface StoredCustomInstructions {
  host: string;
  workspace: string;
  effective: string;
  effectiveScope: EffectiveCustomInstructionScope;
}

export interface InstructionSourceSnapshot {
  fileName: string;
  path: string;
  content: string;
  truncated: boolean;
}

export interface InstructionContextSnapshot extends StoredCustomInstructions {
  turnPrelude: string;
  projectSources: InstructionSourceSnapshot[];
}

function readBounded(memento: Pick<vscode.Memento, 'get'>, key: string): string {
  const value = memento.get<unknown>(key);
  return typeof value === 'string' ? value.slice(0, MAX_CUSTOM_INSTRUCTION_CHARS) : '';
}

export function getStoredCustomInstructions(
  context: Pick<vscode.ExtensionContext, 'globalState' | 'workspaceState'>,
): StoredCustomInstructions {
  const host = readBounded(context.globalState, HOST_CUSTOM_INSTRUCTIONS_KEY);
  const workspace = readBounded(context.workspaceState, WORKSPACE_CUSTOM_INSTRUCTIONS_KEY);
  const workspaceActive = workspace.trim().length > 0;
  const hostActive = host.trim().length > 0;

  return {
    host,
    workspace,
    effective: workspaceActive ? workspace : hostActive ? host : '',
    effectiveScope: workspaceActive ? 'workspace' : hostActive ? 'host' : 'none',
  };
}

export async function saveCustomInstructions(
  context: Pick<vscode.ExtensionContext, 'globalState' | 'workspaceState'>,
  scope: CustomInstructionScope,
  value: string,
): Promise<void> {
  if (value.length > MAX_CUSTOM_INSTRUCTION_CHARS) {
    throw new Error(
      `Custom instructions must be ${MAX_CUSTOM_INSTRUCTION_CHARS.toLocaleString()} characters or fewer.`,
    );
  }
  const target = scope === 'host' ? context.globalState : context.workspaceState;
  const key = scope === 'host' ? HOST_CUSTOM_INSTRUCTIONS_KEY : WORKSPACE_CUSTOM_INSTRUCTIONS_KEY;
  await target.update(key, value);
}

export function formatCustomInstructionPrelude(instructions: StoredCustomInstructions): string {
  if (instructions.effectiveScope === 'none') return '';
  const escaped = instructions.effective.replace(/<\/custom_instructions>/giu, (match) =>
    match.replace(/</gu, '&lt;').replace(/>/gu, '&gt;'),
  );
  const scopeLabel =
    instructions.effectiveScope === 'workspace' ? 'this VS Code workspace' : 'this VS Code host';
  return (
    `## User-saved custom instructions (${scopeLabel})\n` +
    'Apply these preferences to this developer turn when they do not conflict with the current request, repository instructions, permissions, or safety policy.\n\n' +
    `<custom_instructions>\n${escaped}\n</custom_instructions>`
  );
}

/**
 * `runtime`: the CLI adds the instructions wherever the server does not. `server`: only the server
 * adds the project, and an older CLI does not say when it left it out.
 */
export type ProjectAddedBy = 'runtime' | 'server';

export interface TurnPreludeOptions {
  /**
   * The project this turn carries, or null for none. It comes from
   * `resolveTurnAccountContext`, never from the stored project directly, so a
   * project held back from turns cannot reach one through this prelude.
   */
  project: ActiveCloudProject | null;
  /** Who else adds the project to the turn (see `projectAddedBy`); absent when nobody does. */
  projectAddedBy?: ProjectAddedBy | undefined;
}

function projectPrelude(options: TurnPreludeOptions): string {
  return options.projectAddedBy === 'runtime' || options.project === null
    ? ''
    : formatActiveProjectPrelude(options.project, options.projectAddedBy === 'server');
}

export function buildTurnPrelude(
  context: Pick<vscode.ExtensionContext, 'globalState' | 'workspaceState'>,
  options: TurnPreludeOptions,
): string {
  return [
    projectPrelude(options),
    formatCustomInstructionPrelude(getStoredCustomInstructions(context)),
  ]
    .filter((section) => section !== '')
    .join('\n\n');
}

/**
 * The prelude as turn input. Only the saved instructions are the person's own words: whoever
 * shares a project chooses its name and instructions.
 */
export function buildCustomInstructionInputs(
  context: Pick<vscode.ExtensionContext, 'globalState' | 'workspaceState'>,
  options: TurnPreludeOptions,
): UserInput[] {
  const project = projectPrelude(options);
  const saved = formatCustomInstructionPrelude(getStoredCustomInstructions(context));
  return [
    ...(project === '' ? [] : [{ type: 'text' as const, text: project, text_elements: [] }]),
    ...messageTextInputs(saved),
  ];
}

function projectSourceSnapshot(source: ProjectInstructionSource): InstructionSourceSnapshot {
  return {
    fileName: source.fileName,
    path: source.uri.fsPath,
    content: source.content,
    truncated: source.truncated,
  };
}

/**
 * `turnProject` is the project a turn would carry now (see `resolveTurnAccountContext`), so the
 * preview never shows instructions a turn does not get.
 */
export async function buildInstructionContextSnapshot(
  context: Pick<vscode.ExtensionContext, 'globalState' | 'workspaceState'>,
  turnProject: ActiveCloudProject | undefined,
): Promise<InstructionContextSnapshot> {
  const stored = getStoredCustomInstructions(context);
  const projectSources = await loadProjectInstructionSources();
  return {
    ...stored,
    turnPrelude: buildTurnPrelude(context, { project: turnProject ?? null }),
    projectSources: projectSources.map(projectSourceSnapshot),
  };
}
