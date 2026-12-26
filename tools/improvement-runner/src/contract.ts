/**
 * What the runner shares with the server. The bodies are types only: Node runs these files
 * without a compiler, and the schemas need zod, which the runner does not carry. The risk
 * rules have no imports, so they are the server's own file and never a copy.
 */
export type {
  FixResult,
  ImprovementCheckState,
  ImprovementFixState,
  ImprovementStep,
  ImprovementStepState,
  ImprovementSurface,
  InvestigationResult,
  RunnerDeployment,
  RunnerDeploymentResult,
  RunnerFinishRequest,
  RunnerFixObservation,
  RunnerHeartbeatResponse,
  RunnerHistoryEntry,
  RunnerIssueBrief,
  RunnerObservationsRequest,
  RunnerStepRequest,
  RunnerTask,
  RunnerWatchResponse,
  RunnerWatchedFix,
} from '../../../packages/contracts/cloud-contracts/src/improvement.ts';

export {
  assessChangeRisk,
  isTestPath,
  LOW_RISK_PATHS,
  normalizeRepositoryPath,
} from '../../../packages/contracts/cloud-contracts/src/improvement-risk.ts';
export type { ImprovementRiskAssessment } from '../../../packages/contracts/cloud-contracts/src/improvement-risk.ts';

/** The most entries `RunnerHistoryRequestSchema` takes at once. */
export const HISTORY_BATCH = 200;
/** The most files `RunnerFixObservationSchema` takes, and the longest path. */
export const LISTED_FILES = 200;
export const PATH_LENGTH = 400;

const COMMIT_SHA = /^[0-9a-f]{40}$/;

export function isCommitSha(value: unknown): value is string {
  return typeof value === 'string' && COMMIT_SHA.test(value);
}
