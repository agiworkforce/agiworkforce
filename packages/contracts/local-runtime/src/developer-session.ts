/**
 * The cross-surface half of the developer-session contract: the one permission
 * vocabulary and the one version rule that the CLI, VS Code, the desktop shell
 * and the Chrome bridge all answer to. Versions and error codes are read from
 * the table generated from `crates/agiworkforce-protocol/src/developer_session.rs`,
 * which is the source of truth; the test beside this file holds the
 * vocabularies written out here to that table.
 */

import {
  EFFORT_LABEL,
  DEVELOPER_SESSION_PROTOCOL_VERSION,
  PROTOCOL_VERSION_UNSUPPORTED_ERROR_CODE,
  getModelMetadataById,
} from '@agiworkforce/types';
import {
  DEVELOPER_SESSION_TABLE,
  type DeveloperAgentMode,
  type DeveloperChildTaskState,
  type DeveloperReasoningEffort,
} from '@agiworkforce/types/protocol';

export type { DeveloperAgentMode, DeveloperChildTaskState, DeveloperReasoningEffort };

/** Every posture on the wire, weakest first. */
export const DEVELOPER_AGENT_MODES = [
  'plan',
  'ask',
  'auto',
  'bypass',
] as const satisfies readonly DeveloperAgentMode[];

/**
 * The posture of a turn whose sender named none. The CLI keeps its posture
 * from one turn to the next, so a shell names one on every turn rather than
 * let a turn inherit whatever the last one ran in.
 */
export const DEVELOPER_UNNAMED_TURN_AGENT_MODE: DeveloperAgentMode = 'ask';

/**
 * The posture a turn started away from this computer may name, or null to
 * leave the thread in the mode it was last saved in. Bypass is confirmed here,
 * by the person at this screen, and a turn a paired phone starts never names
 * it whatever that turn asks for.
 */
export function remoteTurnAgentMode(
  requested: DeveloperAgentMode | null | undefined,
): DeveloperAgentMode | null {
  return requested && requested !== 'bypass' ? requested : null;
}

// E44 (docs/decisions/2026-12-04-engineering-decisions.md): the composer keeps "Auto" for the
// model picker only, so no approval mode is named Auto. "Edit and run" says this mode also runs
// commands: known-safe ones, and others a second model lets through. VS Code's edit-only posture is the separate "Edit automatically".
export const DEVELOPER_AGENT_MODE_LABELS: Record<DeveloperAgentMode, string> = {
  plan: 'Plan',
  ask: 'Ask first',
  auto: 'Edit and run',
  bypass: 'Bypass permissions',
};

export const DEVELOPER_AUTO_MODE_DESCRIPTION =
  'Applies ordinary edits and runs commands known to be safe. A second model checks other ordinary commands and either lets them run, stops them with a reason, or asks you. It sees the command, not the files a build or test runs, and the agent may have written those. With a local model you are asked instead. It can be wrong, so use Ask first for changes you want to see first.';
export const DEVELOPER_ASK_MODE_DESCRIPTION =
  'Asks before file edits and commands that need approval. Read-only actions and allowed commands can run without prompting.';

/**
 * Read a posture out of any surface's own spelling. Separators and case are
 * ignored. An unknown word returns null rather than a default, so a vocabulary
 * this build does not know can never widen a posture by accident.
 */
export function normalizeDeveloperAgentMode(
  raw: string | null | undefined,
): DeveloperAgentMode | null {
  switch ((raw ?? '').trim().toLowerCase().replace(/[-_ ]/g, '')) {
    // `default` is the CLI's name for the posture that prompts and `dontask`
    // is its headless refusal to prompt: neither may approve anything itself.
    case 'ask':
    case 'default':
    case 'dontask':
      return 'ask';
    case 'auto':
    case 'acceptedits':
      return 'auto';
    case 'plan':
      return 'plan';
    case 'bypass':
    case 'bypasspermissions':
      return 'bypass';
    default:
      return null;
  }
}

/** Every reasoning level on the wire, least first. */
export const DEVELOPER_REASONING_EFFORTS = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const satisfies readonly DeveloperReasoningEffort[];

/** A developer surface names each level by its API value, as every chat surface does. */
export const DEVELOPER_REASONING_EFFORT_LABELS: Readonly<Record<DeveloperReasoningEffort, string>> =
  EFFORT_LABEL;

/**
 * The levels a host that does not advertise `reasoningEffortLadder` accepts.
 * It answers invalid params for any other level.
 */
export const LEGACY_DEVELOPER_REASONING_EFFORTS = [
  'low',
  'medium',
  'high',
  'max',
] as const satisfies readonly DeveloperReasoningEffort[];

export function developerEffortLadder(
  hostTakesFullLadder: boolean,
): readonly DeveloperReasoningEffort[] {
  return hostTakesFullLadder ? DEVELOPER_REASONING_EFFORTS : LEGACY_DEVELOPER_REASONING_EFFORTS;
}

/**
 * The levels of `ladder` a model's catalog row says it takes, in ladder
 * order. Null when the catalog does not know the model or names no list, so
 * the whole ladder is offered and the runtime maps a level to the nearest one
 * the model takes; empty when the model takes no reasoning effort.
 */
export function developerEffortLevels(
  modelId: string | null | undefined,
  ladder: readonly DeveloperReasoningEffort[] = DEVELOPER_REASONING_EFFORTS,
): DeveloperReasoningEffort[] | null {
  if (!modelId) return null;
  const reasoning = getModelMetadataById(modelId)?.reasoning;
  if (reasoning === undefined) return null;
  if (!reasoning.capable) return [];
  const supported = reasoning.supportedEfforts;
  if (supported === undefined) return null;
  return ladder.filter((effort) => supported.includes(effort));
}

/** The level of `levels` closest to `effort` on the ladder, the lower one on a tie. */
export function nearestDeveloperEffort(
  effort: DeveloperReasoningEffort,
  levels: readonly DeveloperReasoningEffort[],
): DeveloperReasoningEffort {
  if (levels.length === 0 || levels.includes(effort)) return effort;
  const rank = (level: DeveloperReasoningEffort) => DEVELOPER_REASONING_EFFORTS.indexOf(level);
  const wanted = rank(effort);
  return levels.reduce((best, level) =>
    Math.abs(rank(level) - wanted) < Math.abs(rank(best) - wanted) ? level : best,
  );
}

export const DEVELOPER_CHILD_TASK_STATE_LABELS: Record<DeveloperChildTaskState, string> = {
  queued: 'Queued',
  running: 'Running',
  awaiting_input: 'Waiting for input',
  paused: 'Interrupted',
  completed: 'Done',
  cancelled: 'Stopped',
  failed: 'Failed',
};

export { DEVELOPER_SESSION_PROTOCOL_VERSION, PROTOCOL_VERSION_UNSUPPORTED_ERROR_CODE };
export const LEGACY_DEVELOPER_SESSION_PROTOCOL_VERSION =
  DEVELOPER_SESSION_TABLE.legacyProtocolVersion;
export const SUPPORTED_DEVELOPER_SESSION_PROTOCOL_VERSIONS =
  DEVELOPER_SESSION_TABLE.supportedProtocolVersions;
/** JSON-RPC code of a request refused because another program holds the thread's writer lease. */
export const THREAD_WRITER_CONFLICT_ERROR_CODE =
  DEVELOPER_SESSION_TABLE.errorCodes.THREAD_WRITER_CONFLICT_ERROR_CODE;
/**
 * JSON-RPC code of an `mcp/approval/grant` refused because the launch is no
 * longer the one the fingerprint names. Its `data` is the approval request
 * for the launch as it is now.
 */
export const MCP_APPROVAL_STALE_ERROR_CODE =
  DEVELOPER_SESSION_TABLE.errorCodes.MCP_APPROVAL_STALE_ERROR_CODE;
