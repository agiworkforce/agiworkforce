import type * as vscode from 'vscode';
import type { ThreadAccountStanding, ThreadSummary, TurnStartParams } from '@agiworkforce/types';
import type { LocalRuntimeClient } from '../../integrations/localRuntimeClient';
import type { ProjectAddedBy } from '../instructions/customInstructions';
import { readActiveCloudProject, type ActiveCloudProject } from '../projects/activeProject';
import type { MemoryFact } from '../../memory/memoryStore';
import { t } from '../../l10n';
import { accountStandingForTurns, type AccountMismatch } from './accountAccess';
import type { CliCapabilityAdapter } from './cliCapabilities';

/**
 * Why a turn takes nothing from the editor's account. `accounts` names the two
 * accounts when they are known to differ; it is absent while which account runs
 * the chats has not been confirmed yet.
 */
export interface TurnWithholding {
  accounts?: AccountMismatch;
}

/** What one turn may carry from the editor's account. */
export interface TurnAccountContext {
  /** The project applied in this workspace, whether or not a turn carries it now. */
  appliedProject: ActiveCloudProject | undefined;
  /** The project a turn carries: the applied one, unless it is withheld. */
  project: ActiveCloudProject | undefined;
  /**
   * Set while the editor's own session and the agent are different accounts,
   * and until that has been ruled out for the session. A turn runs as the
   * agent's account, so the project, its instructions and the editor account's
   * memory stay out of it, on managed, Local and own-key turns alike.
   */
  withheldFor: TurnWithholding | undefined;
}

/**
 * The one place that decides what a turn takes from the editor's account.
 * Every turn, and everything that shows which project applies, reads this
 * instead of the stored project.
 */
export async function resolveTurnAccountContext(
  workspaceState: Pick<vscode.Memento, 'get' | 'update'>,
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<TurnAccountContext> {
  const [appliedProject, standing] = await Promise.all([
    readActiveCloudProject(workspaceState, secrets),
    accountStandingForTurns(secrets, adapter),
  ]);
  const withheldFor: TurnWithholding | undefined =
    standing.kind === 'clear'
      ? undefined
      : standing.kind === 'mismatch'
        ? { accounts: standing.accounts }
        : {};
  return {
    appliedProject,
    project: withheldFor === undefined ? appliedProject : undefined,
    withheldFor,
  };
}

/** Why the applied project does not reach chats, in the person's language; undefined when it does. */
export function pausedProjectReason(
  projectName: string,
  withheld: TurnWithholding | undefined,
): string | undefined {
  if (withheld === undefined) return undefined;
  return withheld.accounts === undefined
    ? t('project.pausedUntilConfirmed', { project: projectName })
    : t('project.pausedForAccounts', {
        project: projectName,
        editor: withheld.accounts.editor,
        cli: withheld.accounts.cli,
      });
}

/**
 * What keeps a chat's turns from `project`, or the chat itself, although the account runs them.
 * What the account said of the project asked for last says nothing of one picked since.
 */
export function chatStandingFor(
  thread: Pick<ThreadSummary, 'trustMode' | 'accountStanding'> | undefined,
  project: Pick<ActiveCloudProject, 'id'> | undefined,
): ThreadAccountStanding | undefined {
  const standing = thread?.trustMode === 'managed' ? thread.accountStanding : undefined;
  return standing !== undefined && 'projectId' in standing && standing.projectId !== project?.id
    ? undefined
    : standing;
}

const APART_REASONS: Record<ThreadAccountStanding['kind'], Parameters<typeof t>[0]> = {
  not_shown: 'project.chatNotInAccount',
  not_in_project: 'project.chatNotInProject',
  not_saved: 'project.chatNotSaved',
  project_unavailable: 'project.unavailable',
};

/** Why the server does not add the project to a chat's turns; they carry its instructions. */
export function chatApartReason(projectName: string, standing: ThreadAccountStanding): string {
  return t(APART_REASONS[standing.kind], { project: projectName });
}

/** Whether a copy of the chat would be in the account, and in the project. */
export function copyBringsChatBack(standing: ThreadAccountStanding): boolean {
  return standing.kind === 'not_shown' || standing.kind === 'not_in_project';
}

/** Who adds the project to a turn beside its prelude: nobody on a Local or own-key turn. */
export async function projectAddedBy(
  runtime: Pick<LocalRuntimeClient, 'offers'>,
  trustMode: ThreadSummary['trustMode'] | undefined,
): Promise<ProjectAddedBy | undefined> {
  if (trustMode !== 'managed') return undefined;
  return (await runtime.offers('cloudProjectInstructions')) ? 'runtime' : 'server';
}

/**
 * What a turn says of its project. The runtime reads the instructions on a managed turn only. It
 * takes an id without them for an editor that cannot say why a project was left out, so they go
 * with every id, empty when the project has none.
 */
export function projectTurnParams(
  project: ActiveCloudProject | undefined,
): Pick<TurnStartParams, 'cloudProjectId' | 'cloudProjectInstructions'> {
  return project === undefined
    ? {}
    : { cloudProjectId: project.id, cloudProjectInstructions: project.instructions };
}

/** The editor account's memory for a turn: none while the turn is withheld from. */
export async function turnMemoryFacts(
  turn: Pick<TurnAccountContext, 'withheldFor'>,
  store: { turnFacts(): Promise<MemoryFact[]> } | undefined,
): Promise<MemoryFact[]> {
  if (turn.withheldFor !== undefined) return [];
  return (await store?.turnFacts()) ?? [];
}
