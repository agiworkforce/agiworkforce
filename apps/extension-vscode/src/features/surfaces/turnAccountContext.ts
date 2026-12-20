import type * as vscode from 'vscode';
import { getActiveCloudProject, type ActiveCloudProject } from '../projects/activeProject';
import type { MemoryFact } from '../../memory/memoryStore';
import { standingAccountMismatch, type AccountMismatch } from './accountAccess';
import type { CliCapabilityAdapter } from './cliCapabilities';

/** What one turn may carry from the editor's account. */
export interface TurnAccountContext {
  /** The project applied in this workspace, whether or not a turn carries it now. */
  appliedProject: ActiveCloudProject | undefined;
  /** The project a turn carries: the applied one, unless it is withheld. */
  project: ActiveCloudProject | undefined;
  /**
   * Set while the editor's own session and the agent are different accounts.
   * A turn runs as the agent's account, so the project, its instructions and
   * the editor account's memory stay out of it, on managed, Local and own-key
   * turns alike, until the person settles which account to use.
   */
  withheldFor: AccountMismatch | undefined;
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
  const appliedProject = getActiveCloudProject(workspaceState);
  const withheldFor = await standingAccountMismatch(secrets, adapter);
  return {
    appliedProject,
    project: withheldFor === undefined ? appliedProject : undefined,
    withheldFor,
  };
}

/** The editor account's memory for a turn: none while another account runs it. */
export async function turnMemoryFacts(
  turn: Pick<TurnAccountContext, 'withheldFor'>,
  store: { turnFacts(): Promise<MemoryFact[]> } | undefined,
): Promise<MemoryFact[]> {
  if (turn.withheldFor !== undefined) return [];
  return (await store?.turnFacts()) ?? [];
}
