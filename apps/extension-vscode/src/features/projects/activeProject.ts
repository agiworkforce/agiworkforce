import type * as vscode from 'vscode';
import { PROJECT_INSTRUCTIONS_MAX_LENGTH } from '@agiworkforce/cloud-contracts';
import { accountRequestSignal } from '../../platform/platformHeaders';
import { settledWithin } from '../../utils/settledWithin';
import { projectTitle } from './projectPresentation';
import { resolveProjectsWorkspace } from './projectsClient';

export const ACTIVE_CLOUD_PROJECT_KEY = 'agiWorkforce.activeCloudProject';
/** How long the stored copy is used before the account is asked for the project again. */
export const PROJECT_READ_FRESH_MS = 30_000;
/** How long a turn waits for that answer before it goes with the copy it has. */
const PROJECT_READ_BUDGET_MS = 3_000;

export interface ActiveCloudProject {
  id: string;
  name: string;
  instructions: string;
}

type ProjectMemento = Pick<vscode.Memento, 'get' | 'update'>;

interface ProjectRead {
  at: number;
  settled: Promise<void>;
}

/** When each window's stored copy last came from the account, or was asked for. */
const lastReads = new WeakMap<ProjectMemento, ProjectRead>();

function isActiveCloudProject(value: unknown): value is ActiveCloudProject {
  if (value === null || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate['id'] === 'string' &&
    candidate['id'] !== '' &&
    typeof candidate['name'] === 'string' &&
    typeof candidate['instructions'] === 'string'
  );
}

export function getActiveCloudProject(memento: ProjectMemento): ActiveCloudProject | undefined {
  const stored = memento.get<unknown>(ACTIVE_CLOUD_PROJECT_KEY);
  return isActiveCloudProject(stored) ? stored : undefined;
}

/**
 * The applied project with the name and instructions the account has now, because the person may
 * have changed them on the website. The stored copy stands in while the account does not answer.
 */
export async function readActiveCloudProject(
  memento: ProjectMemento,
  secrets: vscode.SecretStorage,
): Promise<ActiveCloudProject | undefined> {
  const stored = getActiveCloudProject(memento);
  if (stored === undefined) return undefined;
  let read = lastReads.get(memento);
  if (read === undefined || Date.now() - read.at >= PROJECT_READ_FRESH_MS) {
    read = { at: Date.now(), settled: Promise.resolve() };
    lastReads.set(memento, read);
    read.settled = updateFromAccount(memento, secrets, stored.id, read).catch(() => undefined);
  }
  await settledWithin(read.settled, PROJECT_READ_BUDGET_MS);
  return getActiveCloudProject(memento);
}

async function updateFromAccount(
  memento: ProjectMemento,
  secrets: vscode.SecretStorage,
  projectId: string,
  read: ProjectRead,
): Promise<void> {
  const account = await resolveProjectsWorkspace(secrets);
  if (account.status !== 'ready') return;
  const project = await account.workspace.projects.getProject(projectId, {
    signal: accountRequestSignal(),
  });
  // Applying, editing or clearing a project meanwhile replaces the read, and that choice stands.
  if (lastReads.get(memento) !== read) return;
  await setActiveCloudProject(memento, {
    id: projectId,
    name: projectTitle(project),
    instructions: project.instructions ?? '',
  });
}

function withinInstructionLimit(instructions: string): string {
  // With the u flag this matches only half a surrogate pair, which the CLI's JSON reader refuses.
  return instructions.slice(0, PROJECT_INSTRUCTIONS_MAX_LENGTH).replace(/[\uD800-\uDBFF]$/u, '');
}

export async function setActiveCloudProject(
  memento: ProjectMemento,
  project: { id: string; name: string; instructions?: string | null },
): Promise<ActiveCloudProject> {
  const stored: ActiveCloudProject = {
    id: project.id,
    name: project.name.trim() || 'Untitled project',
    instructions: withinInstructionLimit(project.instructions ?? ''),
  };
  lastReads.set(memento, { at: Date.now(), settled: Promise.resolve() });
  await memento.update(ACTIVE_CLOUD_PROJECT_KEY, stored);
  return stored;
}

export async function clearActiveCloudProject(memento: ProjectMemento): Promise<void> {
  lastReads.delete(memento);
  await memento.update(ACTIVE_CLOUD_PROJECT_KEY, undefined);
}

/**
 * Names only what this surface actually sends. The project's knowledge files
 * are not uploaded with a VS Code turn, so the prelude must not imply they are,
 * nor deny them where the server may add them.
 */
export function formatActiveProjectPrelude(
  project: ActiveCloudProject | undefined,
  serverMayAddFiles = false,
): string {
  if (project === undefined) return '';
  const instructions = project.instructions.trim();
  const escaped = instructions.replace(/<\/project_instructions>/giu, (match) =>
    match.replace(/</gu, '&lt;').replace(/>/gu, '&gt;'),
  );
  const header =
    `## Active AGI Cloud project: ${project.name}\n` +
    'This developer turn belongs to that project.' +
    (serverMayAddFiles
      ? ''
      : ' Its knowledge files are not attached here, ask for anything you need from the workspace instead.');
  return instructions === ''
    ? header
    : `${header}\n\n<project_instructions>\n${escaped}\n</project_instructions>`;
}
