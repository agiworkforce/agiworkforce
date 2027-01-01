/**
 * @file Server-side Deep Research loop for agentic chat completions.
 *
 * Upgrades the Research toggle from a one-shot prompt injection into a bounded
 * multi-turn research run (plan -> search rounds -> cited synthesis), mirroring
 * the OpenAI deep-research pattern (multi-step web_search calls followed by a
 * final message with citations) on top of OUR provider tool loop -- we never
 * call a provider "deep research" model; we orchestrate the run ourselves.
 *
 * REUSE:
 *   - `buildToolLoopStream` (tool-loop-anthropic.ts) -- the same table-driven
 *     per-provider adapter dispatch the agentic tool loop uses (restructure
 *     Wave 2, task #34): packages/ai/providers adapters via ADAPTER_PROVIDERS +
 *     startProviderStream, reshaped onto OpenAI-compatible SSE bytes by
 *     OpenAIWireAssembler. Every provider therefore reaches this loop on the
 *     same normalized wire, Anthropic included (route.ts's old
 *     `provider !== 'anthropic'` exclusion is gone -- see the dispatch comment
 *     there; it silently downgraded the DEFAULT provider to the single-turn
 *     fallback while showing the same Deep Research badge).
 *   - Provider-native web search tools injected by request-processor.ts
 *     (google_search / web_search_preview) run inside each turn; the loop
 *     never fabricates search results. A harness with no native search reaches
 *     the same rounds through the runtime `web_search` function tool, executed
 *     by this loop via `executeWebSearch` exactly as the chat tool loop does.
 *   - `x_tool_status` / `x_search_results` SSE shapes -- identical to the
 *     shapes the client (`useChatStream.ts`) already understands.
 *
 * Stream contract (additive-only; existing event shapes unchanged):
 *   - `x_research_status` delta (NEW): { phase, label, iteration,
 *     max_iterations, searches, sources, elapsed_ms } -- drives the client
 *     research activity header.
 *   - `x_tool_status` deltas: one `web_search` running/completed pair per
 *     gathering round (the round really did run web searches server-side).
 *   - `x_search_results` delta: the CUMULATIVE deduped source list (stable
 *     `position` numbering across the whole run) is re-emitted after each
 *     round; the client's last-write-wins handler therefore always holds the
 *     complete, stably-numbered list.
 *   - Gathering-round text (the model's research notes) is NOT forwarded as
 *     message content; only the final synthesis turn streams `delta.content`.
 *
 * Bounds (all enforced): max iterations, max total searches, wall-clock
 * budget, and how many of one turn's searches and page reads run at once
 * (their results still commit in call order, so citation numbers stay stable). Whatever stops the gathering phase, a synthesis turn always runs so
 * the user gets a cited report from the material collected so far.
 */

import 'server-only';

import { createHash } from 'node:crypto';

import type {
  Citation,
  ClarifyQuestion,
  ResearchDeliverableSpec,
  ResearchGap,
  ResearchReportStatus,
  ResearchRunConfig,
  ResearchSourceRequest,
  ResearchStep,
  ReasoningReplayBlock,
} from '@agiworkforce/types';
import {
  DEFAULT_RESEARCH_DELIVERABLE,
  RESEARCH_NOT_SEARCHED_PREFIX,
  RESEARCH_PAUSED_REASON,
  RESEARCH_STATUS_PROGRESS_ID,
  RESEARCH_STOPPED_STEP_NOTE,
  SERVED_MODEL_DELTA_KEY,
  researchStepProgressId,
} from '@agiworkforce/types';
import { cloudAgentRunSteerProgressId } from '@agiworkforce/cloud-contracts';
import { executeClarifyTool } from '@/lib/services/clarify-tool-service';
import {
  PLAN_MAX_QUESTIONS,
  PLAN_MAX_STEPS,
  placeholderDirective,
  planningDirective,
} from './research-planning';
import { logger } from '@/lib/logger';
import { classifyError } from '@agiworkforce/provider-runtime';
import { asksForSourceList, publisherFromTitle, rankSources } from '@agiworkforce/search';
import { buildToolLoopStream, type ToolLoopStepSink } from './tool-loop-anthropic';
import type { CanonicalBlockOrderEntry } from '@agiworkforce/provider-protocol';
import type { ToolLoopFailoverPlan, ToolLoopSteerMessage } from './tool-loop';
import {
  toolStatusEvent as loopToolStatusEvent,
  toolResultEvent,
  trimToolResultHistory,
  applyToolResultSecretPolicy,
  hasPrivateContext,
  hasUntrustedContext,
  switchedOffToolResult,
  toolCallIdsIn,
} from './tool-loop';
import { replayedAssistantStep } from './assistant-step-replay';
import { capturePersonShownUrls } from './turn-trust-context';
import { rememberResearchPlanSteps } from '@/lib/server/deep-research-count';
import {
  batchIntroducesUntrustedContent,
  collectContextUrls,
  gateHeldForInjection,
  resolveToolCallGate,
  type ToolCallGate,
} from './tool-call-gate';
import { classifyToolLoopInputs } from './tool-loop-routing';
import { toolFetchesUrl, toolRiskTier } from './tool-metadata';
import { applyAttachmentTurnStep, cardMarkerOf } from './attachment-turn-budget';
import { countFailuresOncePerStep, retargetMessagesToModel } from './managed-failover';
import {
  decisionTimeConnectorLevel,
  EMPTY_CONNECTOR_TOOL_PERMISSIONS,
  LOCKED_DOWN_CONNECTOR_TOOL_PERMISSIONS,
  type ConnectorToolPermissions,
} from './connector-tool-permissions';
import {
  DEFAULT_TOOL_APPROVAL_POLICY,
  type ToolApprovalPolicy,
} from '@shared/types/toolApprovalPolicy';
import { armProviderDeadlines, firstTokenDeadlinesFor } from './provider-deadlines';
import { waitForSameRoute } from './same-route-retry';
import {
  RESEARCH_CHECKPOINT_MAX_TOOL_CALL_ID_LENGTH,
  RESEARCH_CHECKPOINT_MAX_TOOL_CALL_IDS,
} from '@/lib/workflows/cloud-agent-workflow-input';
import { PROVIDER_STREAM_DEADLINE_MS, nestedDeadlineMs } from '@/lib/deadline-policy';
import { mapClassifiedUpstreamError } from './upstream-error-copy';
import {
  classifyEmptyTurn,
  isCancelledFinishReason,
  isEmptyTurnOutput,
  isTurnTruncated,
} from './turn-completeness';
import {
  executeUrlFetch,
  fenceFetchedPage,
  isUrlFetchTool,
  withGatedPageFetch,
} from '@/lib/url-fetch/url-fetch-tool';
import {
  researchConnectorOutcomeNote,
  researchConnectorSourcesPrompt,
  researchDomainAllowed,
  researchDomainDirective,
  researchFileOutcomeNote,
  researchFileOutcomePrompt,
  researchFileSourcesPrompt,
  type ResearchConnectorRead,
  type ResearchDomainPolicy,
  type ResearchFileOutcome,
  type ResearchFileSource,
} from './research-sources';
import { normalizeSourceUrlKey } from '@/lib/web-search/source-url-key';
import {
  enrichWebSearchResultTitles,
  executeWebSearch,
  isBareDomainTitle,
  formatWebSearchResultForModel,
  isWebSearchTool,
  resolveRoutingRedirectUrls,
  searchRefusalMessage,
  searchTemporarilyUnavailableMessage,
  webSearchBudgetExhaustedMessage,
  webSearchResultsToFetchedSources,
  WEB_SEARCH_MAX_CALLS_PER_TURN,
  WEB_SEARCH_TOOL,
} from '@/lib/web-search/web-search-tool';
import {
  reserveSearchCharge,
  resolveSearchBudget,
  type SearchAdmission,
} from '@/lib/web-search/search-budget';
import {
  PERPLEXITY_SEARCH_FEATURE,
  PERPLEXITY_SEARCH_PROVIDER_ID,
  perplexitySearchChargeMicrousd,
  settlePerplexitySearchCall,
} from '@/lib/web-search/perplexity-search-cost';
import { webSearchModeFor } from '@/lib/server/platform-services';
import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { classifyAttachedSearchTool, nativeSearchToolName } from '@/lib/web-search/required-search';
import {
  accumulateObservedProviderUsage,
  createObservedProviderUsage,
  mergeObservedProviderUsage,
  observedProviderCostMicrousd,
  providerAttemptWasAbandoned,
  recordAbandonedProviderAttempt,
  type ObservedProviderUsage,
} from '@/lib/services/managed-usage-accounting-service';
import { errorIsProviderFailure } from '@/lib/services/uncharged-day';
import { ungivenStepStaysUncharged } from './ungiven-step';
import {
  ManagedUsageRequestError,
  type ManagedUsageLimitContext,
} from '@/lib/services/managed-usage-request-service';
import { estimateTokens } from '@agiworkforce/routing';
import { withHostedToolLimits } from './step-hold';
import {
  createRunHold,
  fewerSearchesNotice,
  isUsageLimitRefusal,
  refusalForRun,
  usageLimitStopFrames,
  type ProviderCallToCover,
} from './run-hold';
import { estimateManagedPromptTokens, type ProcessedRequest } from './request-processor';
import {
  createAgentEventStreamEmitter,
  createPublicTextDeltaProjector,
} from './agent-event-stream';
import { displaySourceSnippet } from '@agiworkforce/unified-chat/message-sources';

// ─── Bounds ───────────────────────────────────────────────────────────────────

function envInt(name: string, fallback: number, min: number, max: number): number {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(raw)));
}

/** Total model calls (gathering rounds + the final synthesis turn). */
export const DEFAULT_RESEARCH_MAX_ITERATIONS = 6;
/** Total observed web searches across the run. */
export const DEFAULT_RESEARCH_MAX_SEARCHES = 12;
/** Wall-clock budget for the gathering phase (synthesis always still runs). */
export const DEFAULT_RESEARCH_BUDGET_MS = 4 * 60_000;
/** Searches and page reads from one gathering turn that run at the same time. */
export const DEFAULT_RESEARCH_MAX_PARALLEL_TOOL_CALLS = 3;

/** Research notes appended back into the thread are capped per turn. */
const MAX_NOTE_CHARS = 6_000;
export const STOPPED_REPORT_LEAD = 'Stopped before the report was written.';
const SEARCH_FAILED_NOTE = 'The search failed, so this was not researched';
const SEARCH_NOT_RUN_NOTE = 'The search could not run, so this was not researched';
const REPORT_PERSIST_ATTEMPTS = 3;
const REPORT_PERSIST_RETRY_MS = 250;

/**
 * url_fetch inside gathering rounds (parity with OpenAI/Anthropic deep
 * research, which read full pages during gathering): bounded so a fetch-happy
 * model cannot blow the token or wall-clock budget.
 */
/** Total url_fetch executions across the whole run. */
const MAX_RESEARCH_FETCHES = 8;
/** url_fetch executions within a single gathering round. */
const MAX_RESEARCH_FETCHES_PER_ROUND = 3;
/** Tool-resolution continuation turns within a single gathering round. */
const MAX_TOOL_PASSES_PER_ROUND = 2;
/** Per-page extracted-text cap inside research turns (tighter than the chat
 *  loop's 20k: fetched text rides in up to several turns per round). */
const RESEARCH_FETCH_MAX_CONTENT_CHARS = 12_000;

/** Marker the model emits when it has gathered enough material. */
export const READY_MARKER = 'READY_TO_REPORT';
/** Marker the model emits when it wants another search round. */
const CONTINUE_MARKER = 'CONTINUE_RESEARCH';
/**
 * Prefix the model uses to abandon a planned query on the record.
 *
 * `DROP <query>: <reason>`. It exists so that finishing early is a stated
 * decision with a reason a reader can see, rather than a plan step left
 * pending and a report that never mentions it.
 */
export const DROP_MARKER = 'DROP';

export type ResearchPhase =
  'planning' | 'awaiting_approval' | 'searching' | 'synthesizing' | 'paused' | 'complete' | 'error';

// Deliberately not derived from PLAN_MAX_STEPS: that bounds how many queries a
// run may plan, not how many times one step may be re-asked in other words.
export const DEFAULT_RESEARCH_MAX_QUERY_REWRITES = 4;
/** One planned query description is capped so a runaway plan cannot bloat SSE. */
const MAX_PLAN_QUERY_CHARS = 300;
/** Clarifying questions shown with the plan, answered before any search runs. */
const MAX_PLAN_QUESTION_CHARS = 200;
const MAX_PLAN_TITLE_CHARS = 120;
/**
 * A dedicated planning turn only runs when the iteration budget can afford it
 * (plan + at least one gathering round + synthesis). Below that the loop keeps
 * its pre-plan shape exactly, so the tightest budgets are unchanged.
 */
const MIN_ITERATIONS_FOR_PLANNING_TURN = 3;

/**
 * The report a finished (or abandoned) run hands to the durable sink.
 *
 * Shaped by the `ResearchReport` contract; the caller supplies the row's
 * identity (user, request, conversation) since the loop has no database handle.
 */
export interface ResearchRunReport {
  /** The research question the run was started from. */
  query: string;
  title: string;
  summary: string;
  content: string;
  citations: Citation[];
  steps: ResearchStep[];
  keyFindings: string[];
  gaps: ResearchGap[];
  deliverable: ResearchDeliverableSpec;
  sourceSelection: ResearchSourceRequest;
  status: ResearchReportStatus;
  sourcesConsulted: number;
  durationMs: number;
  error?: string;
}

/** Durable sink for {@link ResearchRunReport}; failures never break the stream. */
export type ResearchReportSink = (report: ResearchRunReport) => Promise<unknown>;

export interface ResearchLoopOptions {
  maxIterations?: number;
  maxSearches?: number;
  budgetMs?: number;
  /** Injectable clock for deterministic budget tests. */
  now?: () => number;
  /** Canonical usage accumulated across every provider call in this run. */
  usage?: ObservedProviderUsage;
  /** Whether the last model call of the run failed on the provider's side alone. */
  onProviderFault?: (fault: boolean) => void;
  /** What the whole run spent, from the ledger of its operations; see `createRunHold`. */
  recordedUsage?: () => Promise<ObservedProviderUsage>;
  /** Durable cancellation check evaluated before provider and fetch side effects. */
  isCancellationRequested?: () => Promise<boolean>;
  /**
   * The client's AbortSignal, so a client cancel stops the run instead of
   * billing a multi-round research run nobody sees.
   */
  signal?: AbortSignal;
  /**
   * The caller's managed-failover rotation state (built by
   * `createFailoverPlan`). Passed in rather than constructed here for the same
   * import-graph reason as the tool loop. Absent means no rotation.
   */
  failover?: ToolLoopFailoverPlan;
  /**
   * Durable report persistence. Injected rather than imported
   * so the loop keeps no database handle of its own (the route owns the
   * RLS-scoped adapter and the run's identity). Called at most once per run, on
   * every terminal path, completed, failed, and interrupted, so a retry
   * always has gathered material to resume from.
   */
  persistReport?: ResearchReportSink;
  /**
   * Sources carried forward from a previous attempt at the
   * SAME question. Pre-seeded into the aggregator so a retry keeps their stable
   * citation numbers and the model is told not to re-run those searches.
   */
  priorSources?: ResearchSourceEntry[];
  /**
   * Plan steps a previous attempt already completed. Completed steps are
   * restored as-is (never re-run) and the remainder becomes this run's plan.
   */
  priorSteps?: ResearchStep[];
  /**
   * The plan the user pressed Start on. Present only on the request that
   * follows an approval pause: it replaces this run's planning turn, so the
   * searches executed are exactly the ones that were shown and accepted.
   */
  approvedPlan?: ResearchStep[];
  /**
   * Stop after planning and hand the plan to the user for a Start/Cancel
   * decision instead of searching straight away. The approved plan comes back
   * on the next request, which is what makes this stateless, the paused run
   * holds no server-side session.
   */
  requirePlanApproval?: boolean;
  /** Told the plan a run stops on, so the reply can be stored with it. */
  onPlanProposed?: (plan: ProposedResearchPlan) => void;
  /**
   * §24 Domain restrictions: the sites this run may read. Applied to every
   * source the aggregator would keep and to url_fetch before it makes a
   * request, so an ignored directive still cannot widen the run.
   */
  domainPolicy?: ResearchDomainPolicy | null;
  /**
   * §24 File sources: the account's own indexed documents, searched for this
   * question. Injected rather than imported so the loop keeps no database
   * handle of its own, the same reason `persistReport` is injected.
   */
  fileSources?: readonly ResearchFileSource[];
  /** What became of that search; absent when the person did not choose their files. */
  fileOutcome?: ResearchFileOutcome;
  /**
   * What the run must produce, chosen before it starts. It carries the run's
   * explicit completion criteria (how many sources are enough, whether an
   * unproductive round ends the gathering phase) as well as the report's shape.
   */
  deliverable?: ResearchDeliverableSpec;
  toolApprovalPolicy?: ToolApprovalPolicy;
  connectorPermissions?: ConnectorToolPermissions;
  isPauseRequested?: () => Promise<boolean>;
  /** What the account is short of for another round and its report; null when it can pay. */
  nextRoundShortfall?: () => Promise<'plan' | 'credits' | null>;
  takeSteerMessages?: () => Promise<readonly ToolLoopSteerMessage[]>;
  guidance?: string;
  sources?: ResearchSourceRequest;
  readConnectorSources?: (queries: readonly string[]) => Promise<readonly ResearchConnectorRead[]>;
  operations?: ResearchOperationExecutor;
  resumeFrom?: ResearchLoopCheckpoint;
  invocation?: ResearchInvocationLimits;
  reloadConnectorPermissions?: () => Promise<ConnectorToolPermissions>;
}

/** The plan a run stopped on for the person's Start or Cancel. */
export interface ProposedResearchPlan {
  steps: ResearchStep[];
  runConfig: ResearchRunConfig;
  questions: readonly string[];
  clarify: readonly ClarifyQuestion[];
  title?: string;
  runId?: string;
}

export interface ResearchLoopCheckpoint {
  stage: 'gathering' | 'synthesis';
  round: number;
  iteration: number;
  startedAtMs: number;
  nextEventSequence: number;
  nextOperationOrdinal: number;
  plan: ResearchStep[];
  sources: ResearchSourceEntry[];
  messages: ProcessedRequest['llmRequest']['messages'];
  totalSearches: number;
  totalFetches: number;
  rewritesUsed: number;
  newSourcesPerRound: number[];
  cutShortReason: string | null;
  lastTurnError: string | null;
  sensitiveSourceAvailable: boolean;
  untrustedContentInContext: boolean;
  toolCallIds?: string[];
}

export interface ResearchInvocationLimits {
  startedAtMs: number;
  handOffAfterMs: number;
  synthesisStartsWithinMs: number;
  deadlineMs: number;
  onCheckpoint: (checkpoint: ResearchLoopCheckpoint) => Promise<void>;
}

/** How the searches a provider ran inside its own tool ended, one count per search. */
export interface HostedSearchOutcomes {
  answered: number;
  failed: number;
}

export interface ResearchTurnRecord {
  text: string;
  finishReason: string | null;
  searchEvents: number;
  /** Absent from a turn stored before it was counted. */
  hostedSearches?: HostedSearchOutcomes;
  hadToolCalls: boolean;
  toolCalls: ResearchToolCall[];
  promptTokens: number;
  completionTokens: number;
  canonicalText: string;
  thinkingBlocks: ReasoningReplayBlock[];
  blockOrder?: CanonicalBlockOrderEntry[];
  sourceAdds: ResearchSourceEntry[];
  usage: ObservedProviderUsage;
}

export interface ResearchUsageLimitRecord {
  message: string;
  status: number;
  code: string;
  limitContext: ManagedUsageLimitContext | null;
}

export interface ResearchToolRecord {
  content: string;
  isError: boolean;
  sourceAdds: ResearchSourceEntry[];
  readsUntrustedContent: boolean;
  outcome: 'ran' | 'refused';
  /** The usage limit that refused the call, kept so a replayed refusal still names it. */
  usageLimit?: ResearchUsageLimitRecord;
}

export interface ResearchOperation<T> {
  operationKey: string;
  payload: unknown;
  execute: () => Promise<T>;
}

export interface ResearchSteerRecord {
  steers: ToolLoopSteerMessage[];
}

export interface ResearchOperationExecutor {
  turn(operation: ResearchOperation<ResearchTurnRecord>): Promise<ResearchTurnRecord>;
  tool(operation: ResearchOperation<ResearchToolRecord>): Promise<ResearchToolRecord>;
  steers(operation: ResearchOperation<ResearchSteerRecord>): Promise<ResearchSteerRecord>;
}

const DIRECT_RESEARCH_OPERATIONS: ResearchOperationExecutor = {
  turn: (operation) => operation.execute(),
  tool: (operation) => operation.execute(),
  steers: (operation) => operation.execute(),
};

const failedTurnUsage = new WeakMap<object, ObservedProviderUsage>();

export function usageOfFailedResearchTurn(error: unknown): ObservedProviderUsage | null {
  return typeof error === 'object' && error !== null ? (failedTurnUsage.get(error) ?? null) : null;
}

function threadShape(messages: ProcessedRequest['llmRequest']['messages']): unknown[] {
  return messages.map((message) => ({
    role: message.role,
    toolCalls: Array.isArray(message.tool_calls)
      ? message.tool_calls.map((call) =>
          typeof call === 'object' && call !== null && 'id' in call ? call.id : null,
        )
      : [],
    toolCallId: message.tool_call_id ?? null,
  }));
}

function contextDigest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

// ─── SSE helpers ──────────────────────────────────────────────────────────────

function sseData(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

function sseDone(): string {
  return `data: [DONE]\n\n`;
}

function safeUpstreamErrorMessage(err: unknown, provider: string, requestedModel: string): string {
  return mapClassifiedUpstreamError(classifyError(err), provider, { requestedModel }).message;
}

/**
 * Build the additive `x_research_status` SSE event. Exported for unit tests;
 * external callers must not depend on the wire format directly.
 */
export function researchStatusEvent(
  status: {
    phase: ResearchPhase;
    label: string;
    iteration: number;
    maxIterations: number;
    searches: number;
    /**
     * The search cap this run is actually bounded by (enforced below at the
     * `totalSearches >= maxSearches` break). Reported so the client can show
     * how much of the budget is left rather than an open-ended count that
     * stops for no visible reason.
     */
    maxSearches: number;
    sources: number;
    elapsedMs: number;
    round?: number;
    maxRounds?: number;
    requestId?: string;
  },
  responseModel: string,
): string {
  return sseData({
    choices: [
      {
        delta: {
          x_research_status: {
            phase: status.phase,
            label: status.label,
            iteration: status.iteration,
            max_iterations: status.maxIterations,
            searches: status.searches,
            max_searches: status.maxSearches,
            sources: status.sources,
            elapsed_ms: status.elapsedMs,
            ...(status.round && status.maxRounds
              ? { round: status.round, max_rounds: status.maxRounds }
              : {}),
            ...(status.requestId ? { request_id: status.requestId } : {}),
          },
        },
        index: 0,
      },
    ],
    model: responseModel,
  });
}

/**
 * Build the additive `x_research_plan` SSE event.
 *
 * Carries the WHOLE plan every time (last-write-wins, exactly like
 * `x_search_results`), so a client that joins late or drops an event still
 * renders the complete queue. Wire fields are snake_case to match the
 * `x_research_status` convention; the client maps them back onto `ResearchStep`.
 *
 * Additive by construction: a client that ignores unknown `x_` deltas sees the
 * run exactly as it did before this event existed.
 */
export function researchPlanEvent(
  steps: ResearchStep[],
  responseModel: string,
  run?: ResearchRunConfig,
  questions: readonly string[] = [],
  asked: { title?: string; clarify?: readonly ClarifyQuestion[] } = {},
  runId?: string,
): string {
  return sseData({
    choices: [
      {
        delta: {
          x_research_plan: {
            // What the client sends back as `research_resume.run_id` to continue the run.
            ...(runId ? { run_id: runId } : {}),
            ...(questions.length > 0 ? { questions: [...questions] } : {}),
            ...(asked.clarify && asked.clarify.length > 0 ? { clarify: [...asked.clarify] } : {}),
            ...(asked.title ? { title: asked.title } : {}),
            ...(run
              ? {
                  run: {
                    files: run.sources.files,
                    allow_domains: run.sources.allowDomains,
                    deny_domains: run.sources.denyDomains,
                    connectors: run.sources.connectors,
                    deliverable: run.deliverable,
                  },
                }
              : {}),
            steps: steps.map((step) => ({
              id: step.id,
              type: step.type,
              description: step.description,
              status: step.status,
              ...(step.startedAt ? { started_at: step.startedAt } : {}),
              ...(step.completedAt ? { completed_at: step.completedAt } : {}),
              ...(typeof step.durationMs === 'number' ? { duration_ms: step.durationMs } : {}),
              ...(typeof step.sourcesConsulted === 'number'
                ? { sources_consulted: step.sourcesConsulted }
                : {}),
              ...(step.note ? { note: step.note } : {}),
              ...(step.query ? { query: step.query } : {}),
            })),
          },
        },
        index: 0,
      },
    ],
    model: responseModel,
  });
}

/**
 * Build the additive `x_research_gaps` SSE event. Same last-write-wins contract
 * as the plan event: the whole list every time.
 */
export function researchGapsEvent(gaps: readonly ResearchGap[], responseModel: string): string {
  return sseData({
    choices: [
      {
        delta: {
          x_research_gaps: {
            gaps: gaps.map((gap) => ({
              id: gap.id,
              question: gap.question,
              status: gap.status,
              reason: gap.reason,
            })),
          },
        },
        index: 0,
      },
    ],
    model: responseModel,
  });
}

/** A planned question counts as answered when this much of it reaches the report. */
export const GAP_COVERAGE_THRESHOLD = 0.5;

/**
 * The gap list is the plan measured against the report that was actually
 * written, so it cannot flatter the run: a step nobody searched is open, and so
 * is a step that was searched but left no trace in the report.
 */
export function deriveResearchGaps(
  plan: readonly ResearchStep[],
  reportContent: string,
): ResearchGap[] {
  const reportTokens = queryTokens(reportContent);
  const gaps: ResearchGap[] = [];
  for (const step of plan) {
    if (step.type !== 'search') continue;
    if (step.status === 'dropped' || step.status === 'pending' || step.status === 'failed') {
      gaps.push({
        id: step.id,
        question: step.description,
        status: 'open',
        reason: step.note ?? `This planned search ended as ${step.status} and was never answered.`,
      });
      continue;
    }
    const tokens = [...queryTokens(step.description)];
    const covered = tokens.filter((token) => reportTokens.has(token)).length;
    const coverage = tokens.length === 0 ? 1 : covered / tokens.length;
    gaps.push(
      coverage >= GAP_COVERAGE_THRESHOLD
        ? {
            id: step.id,
            question: step.description,
            status: 'closed',
            reason: 'Answered in the report.',
          }
        : {
            id: step.id,
            question: step.description,
            status: 'open',
            reason: 'Searched, but the report does not answer it.',
          },
    );
  }
  return gaps;
}

/**
 * A gathering round that brought back nothing the run did not already have is
 * the point where another identical round buys nothing. This is the
 * diminishing-returns rule the stop condition uses, and it is measured, not
 * declared by the model.
 */
/**
 * The run's search cap applied to the provider-hosted search tool for one turn.
 * A hosted search runs inside the provider's turn, so the loop cannot refuse it
 * the way it refuses its own search calls: the tool is bounded to what the run
 * has left, and withdrawn once nothing is left.
 */
export function withNativeSearchAllowance<T>(
  tools: T[] | undefined,
  searchesLeft: number,
): T[] | undefined {
  if (!tools) return tools;
  const allowance = Math.max(0, Math.floor(searchesLeft));
  const bounded = tools.flatMap((tool): T[] => {
    if (nativeSearchToolName(tool) === '') return [tool];
    if (allowance === 0) return [];
    const maxUses = (tool as { max_uses?: unknown }).max_uses;
    return typeof maxUses === 'number' && maxUses > allowance
      ? [{ ...tool, max_uses: allowance }]
      : [tool];
  });
  return bounded.length > 0 ? bounded : undefined;
}

export function siteNameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function hasDiminishingReturns(newSourcesPerRound: readonly number[]): boolean {
  const latest = newSourcesPerRound.at(-1);
  return newSourcesPerRound.length > 0 && latest === 0;
}

/**
 * Parse the planning turn's reply into concrete search queries.
 *
 * Preferred shape is a JSON array of strings; a plain markdown/numbered list is
 * accepted as a fallback because models drift. Anything else yields an empty
 * plan, the loop then shows the round it really runs instead of inventing
 * queries the model never committed to.
 */
function parsePlanObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** The clarifying questions a planning turn asked, if any. Never invented. */
export function parsePlanQuestions(text: string): string[] {
  const raw = parsePlanObject(text)?.['questions'];
  if (!Array.isArray(raw)) return [];
  const questions: string[] = [];
  for (const entry of raw) {
    const asked =
      typeof entry === 'string'
        ? entry
        : entry &&
            typeof entry === 'object' &&
            typeof (entry as { question?: unknown }).question === 'string'
          ? (entry as { question: string }).question
          : null;
    if (asked === null) continue;
    const question = asked.trim().replace(/\s+/g, ' ').slice(0, MAX_PLAN_QUESTION_CHARS);
    if (
      !question ||
      questions.some((existing) => existing.toLowerCase() === question.toLowerCase())
    ) {
      continue;
    }
    questions.push(question);
    if (questions.length >= PLAN_MAX_QUESTIONS) break;
  }
  return questions;
}

/**
 * The planning turn's questions as the clarify card asks them: each with two to
 * four choices, an answer of one's own always offered, and the same rules the
 * clarify tool applies (no questions about format, tone or length the person
 * did not raise). Questions given as bare strings have no choices and are not
 * asked this way.
 */
export function parsePlanClarify(
  text: string,
  context: { requestId: string; userMessage: string },
): ClarifyQuestion[] {
  const raw = parsePlanObject(text)?.['questions'];
  if (!Array.isArray(raw)) return [];
  const withChoices = raw.filter(
    (entry) => entry && typeof entry === 'object' && !Array.isArray(entry),
  );
  if (withChoices.length === 0) return [];
  const outcome = executeClarifyTool(
    { questions: withChoices.slice(0, PLAN_MAX_QUESTIONS) },
    { toolCallId: `research-${context.requestId}`, userMessage: context.userMessage },
  );
  if (!outcome.ok || !outcome.card.recognized || outcome.card.kind !== 'clarify.v1') return [];
  return outcome.card.body.questions.slice(0, PLAN_MAX_QUESTIONS);
}

export function parsePlanTitle(text: string): string | undefined {
  const raw = parsePlanObject(text)?.['title'];
  if (typeof raw !== 'string') return undefined;
  const title = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_PLAN_TITLE_CHARS);
  return title || undefined;
}

export function searchOf(step: Pick<ResearchStep, 'description' | 'query'>): string {
  return step.query?.trim() || step.description;
}

const PLAN_PLACEHOLDER = /\[[^\]\n]{1,40}\]|<[^>\n]{1,40}>|\{[^}\n]{1,40}\}/;

export interface PlanEntry {
  step: string;
  search: string;
}

export function planEntryHasPlaceholder(entry: PlanEntry): boolean {
  return PLAN_PLACEHOLDER.test(entry.step) || PLAN_PLACEHOLDER.test(entry.search);
}

export const PLAN_FOCUS_QUESTION: ClarifyQuestion = {
  id: 'focus',
  header: 'Focus',
  question: 'What should this research focus on?',
  options: [],
  multiSelect: false,
  isOther: true,
  isSecret: false,
};

/**
 * The plan as steps a person reads and the search each one runs. A plan given
 * only as searches reads as those searches.
 */
export function parsePlanEntries(text: string): PlanEntry[] {
  const raw = parsePlanObject(text)?.['plan'];
  const entries: PlanEntry[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      const search = typeof record['search'] === 'string' ? record['search'] : '';
      const step = typeof record['step'] === 'string' ? record['step'] : search;
      const cleanSearch = search.trim().replace(/\s+/g, ' ').slice(0, MAX_PLAN_QUERY_CHARS);
      const cleanStep = step.trim().replace(/\s+/g, ' ').slice(0, MAX_PLAN_QUERY_CHARS);
      if (!cleanSearch || !cleanStep) continue;
      if (entries.some((entry) => entry.search.toLowerCase() === cleanSearch.toLowerCase())) {
        continue;
      }
      entries.push({ step: cleanStep, search: cleanSearch });
      if (entries.length >= PLAN_MAX_STEPS) break;
    }
    if (entries.length > 0) return entries;
  }
  return parsePlanQueries(text).map((query) => ({ step: query, search: query }));
}

export function parsePlanQueries(text: string): string[] {
  const queries: string[] = [];
  const push = (value: unknown): void => {
    if (typeof value !== 'string') return;
    const query = value.trim().replace(/\s+/g, ' ');
    if (!query || queries.length >= PLAN_MAX_STEPS) return;
    if (queries.some((existing) => existing.toLowerCase() === query.toLowerCase())) return;
    queries.push(query.slice(0, MAX_PLAN_QUERY_CHARS));
  };

  const planObject = parsePlanObject(text);
  if (planObject && Array.isArray(planObject['queries'])) {
    for (const entry of planObject['queries']) push(entry);
    if (queries.length > 0) return queries;
  }

  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start !== -1 && end > start) {
    try {
      const parsed: unknown = JSON.parse(text.slice(start, end + 1));
      if (Array.isArray(parsed)) {
        for (const entry of parsed) push(entry);
        if (queries.length > 0) return queries;
      }
    } catch {
      // Fall through to the list parser below.
    }
  }

  for (const line of text.split('\n')) {
    const match = /^\s*(?:[-*]|\d+[.)])\s+(.*\S)\s*$/.exec(line);
    if (match) push(match[1]?.replace(/^["'`]|["'`,]+$/g, ''));
    if (queries.length >= PLAN_MAX_STEPS) break;
  }
  return queries;
}

/**
 * Split a synthesized report into the outline fields the contract stores
 * separately. Purely derived from real report text, nothing is invented; every
 * field degrades to an empty value when the report does not contain it.
 */
export function extractReportOutline(content: string): {
  title: string;
  summary: string;
  keyFindings: string[];
} {
  const lines = content.split('\n');
  let title = '';
  const summaryParts: string[] = [];
  const keyFindings: string[] = [];
  let sawTitle = false;
  let inFindingsSection = false;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (summaryParts.length > 0) break;
      continue;
    }
    const heading = /^#{1,6}\s+(.*\S)\s*$/.exec(line);
    if (heading) {
      if (!sawTitle) {
        title = heading[1] ?? '';
        sawTitle = true;
        continue;
      }
      if (summaryParts.length > 0) break;
      inFindingsSection = /key\s+findings?|takeaways?|highlights?/i.test(heading[1] ?? '');
      continue;
    }
    const bullet = /^(?:[-*]|\d+[.)])\s+(.*\S)\s*$/.exec(line);
    if (bullet) {
      if (inFindingsSection && keyFindings.length < 10) keyFindings.push(bullet[1] ?? '');
      continue;
    }
    if (!sawTitle && summaryParts.length === 0) {
      // No heading at all: the first line is the best honest title we have.
      title = line.replace(/^\*+|\*+$/g, '');
      sawTitle = true;
      continue;
    }
    summaryParts.push(line);
  }

  // Second pass for key findings: a report may list them before any heading.
  if (keyFindings.length === 0) {
    for (const raw of lines) {
      const bullet = /^\s*(?:[-*]|\d+[.)])\s+(.*\S)\s*$/.exec(raw);
      if (!bullet) continue;
      keyFindings.push(bullet[1] ?? '');
      if (keyFindings.length >= 5) break;
    }
  }

  return {
    title: title.slice(0, 300),
    summary: summaryParts.join(' ').slice(0, 4_000),
    keyFindings,
  };
}

/**
 * The research question, taken from the LAST user message in the thread (the
 * turn that started this run). Multimodal content blocks contribute only their
 * text parts, so an image-bearing turn still yields a readable query.
 */
export function extractUserQuery(messages: ProcessedRequest['llmRequest']['messages']): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i] as { role?: string; content?: unknown } | undefined;
    if (message?.role !== 'user') continue;
    const content = message.content;
    if (typeof content === 'string') return content.trim().slice(0, 4_000);
    if (Array.isArray(content)) {
      const text = content
        .map((part) =>
          part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string'
            ? (part as { text: string }).text
            : '',
        )
        .filter(Boolean)
        .join('\n')
        .trim();
      if (text) return text.slice(0, 4_000);
    }
  }
  return '';
}

/**
 * A gathering round's own status row. The round is not one model call, so its
 * id names the round; the calls inside it carry their own ids.
 */
function toolStatusEvent(
  status: 'running' | 'completed' | 'failed',
  responseModel: string,
  round: number,
): string {
  const payload: Record<string, unknown> = {
    type: 'mcp_tool_use',
    name: 'web_search',
    status,
    tool_call_id: `research-round:${round}`,
  };
  if (status === 'running') {
    payload['status_phrase'] = 'Searching the web';
    payload['args'] = { round };
  }
  return sseData({
    choices: [{ delta: { x_tool_status: payload }, index: 0 }],
    model: responseModel,
  });
}

// ─── Source aggregation ───────────────────────────────────────────────────────

export interface ResearchSourceEntry {
  url: string;
  title: string;
  snippet?: string;
  /** When the page says it was published, so a report's cards are dated. */
  date?: string;
  retrievedAt?: string;
}

/**
 * Cumulative, URL-deduped source list with stable 1-based positions
 * (insertion order). Re-emitted in full after every round so the client's
 * last-write-wins `x_search_results` handler always holds the complete list.
 */
export class SourceAggregator {
  private readonly byUrl = new Map<string, ResearchSourceEntry>();

  /**
   * Every source the run keeps passes through `add`, so the domain policy is
   * enforced here rather than at each call site: a result from a refused domain
   * never reaches the citation list, the synthesis prompt, or the saved report.
   */
  constructor(
    private readonly domainPolicy: ResearchDomainPolicy | null = null,
    private readonly now: () => number = Date.now,
  ) {}

  add(
    entry: {
      url?: unknown;
      title?: unknown;
      snippet?: unknown;
      date?: unknown;
      retrievedAt?: unknown;
    },
    chosenByReader = false,
  ): boolean {
    const url = typeof entry.url === 'string' ? entry.url.trim() : '';
    if (!url) return false;
    if (!url.startsWith('/') && !chosenByReader && !researchDomainAllowed(this.domainPolicy, url)) {
      return false;
    }
    const key = normalizeSourceUrlKey(url);
    const existing = this.byUrl.get(key);
    if (existing) {
      // Backfill a better title/snippet/date if a later result has one.
      if (!existing.title && typeof entry.title === 'string') existing.title = entry.title;
      if (!existing.snippet && typeof entry.snippet === 'string') existing.snippet = entry.snippet;
      if (!existing.date && typeof entry.date === 'string') existing.date = entry.date;
      return false;
    }
    this.byUrl.set(key, {
      url,
      title: typeof entry.title === 'string' && entry.title ? entry.title : '',
      snippet: typeof entry.snippet === 'string' && entry.snippet ? entry.snippet : undefined,
      date: typeof entry.date === 'string' && entry.date ? entry.date : undefined,
      retrievedAt: this.retrievalTime(entry.retrievedAt),
    });
    return true;
  }

  private retrievalTime(carried: unknown): string {
    const carriedMs = typeof carried === 'string' ? Date.parse(carried) : Number.NaN;
    const nowMs = this.now();
    return new Date(
      Number.isFinite(carriedMs) && carriedMs <= nowMs ? carriedMs : nowMs,
    ).toISOString();
  }

  get size(): number {
    return this.byUrl.size;
  }

  list(): Array<ResearchSourceEntry & { position: number }> {
    return [...this.byUrl.values()].map((s, i) => ({ ...s, position: i + 1 }));
  }

  positionOf(url: string): number | undefined {
    const key = normalizeSourceUrlKey(url);
    let position = 0;
    for (const existing of this.byUrl.keys()) {
      position += 1;
      if (existing === key) return position;
    }
    return undefined;
  }

  async enrichTitles(): Promise<void> {
    const entries = [...this.byUrl.entries()];
    if (entries.length === 0) return;
    // A grounded result arrives with the routing provider's redirect, which
    // expires, so a saved report accumulates dead citations. Resolved here,
    // the one ingestion hop that may make a network call, and written back
    // under the ORIGINAL key: positions are already visible to the model, and
    // re-keying could merge two entries and renumber markers already written.
    const resolvedUrls = await resolveRoutingRedirectUrls(entries.map(([, value]) => value));
    // A redirect can land on a site the domain rules refuse. The router said
    // where it points without that page being read; the page is never fetched
    // for metadata and the source leaves the citation list.
    const kept: Array<[string, ResearchSourceEntry]> = [];
    const publisherUrls: ResearchSourceEntry[] = [];
    entries.forEach(([key, value], i) => {
      const resolved = resolvedUrls[i] ?? value;
      if (resolved.url !== value.url && !researchDomainAllowed(this.domainPolicy, resolved.url)) {
        this.byUrl.delete(key);
        return;
      }
      kept.push([key, value]);
      publisherUrls.push(resolved);
    });
    // A grounded entry's title is its publisher's domain, which the card shows
    // anyway; blanking it is what lets the page's own title, description and
    // date fill the three fields a searched source already has.
    const enriched = (
      await enrichWebSearchResultTitles(
        publisherUrls.map((entry) =>
          isBareDomainTitle(entry.title) ? { ...entry, title: '' } : entry,
        ),
      )
    ).map((entry, index) =>
      // The domain comes back when the page gave no title of its own: a card
      // headed by its publisher reads better than one headed by nothing, and
      // far better than a path fragment such as a record number.
      entry.title
        ? entry
        : { ...entry, title: publisherUrls[index]?.title || siteNameOf(entry.url) },
    );
    kept.forEach(([key], i) => {
      const value = enriched[i];
      if (value) this.byUrl.set(key, value);
    });
  }

  /** Full cumulative x_search_results event (client shape unchanged). */
  toSearchResultsEvent(responseModel: string): string | null {
    if (this.byUrl.size === 0) return null;
    return sseData({
      choices: [
        {
          delta: {
            x_search_results: {
              content: this.list().map((s) => ({
                type: 'web_search_result',
                url: s.url,
                title: s.title,
                // Client maps `encrypted_content` to the snippet field.
                encrypted_content: s.snippet ?? '',
                ...(s.date ? { page_age: s.date } : {}),
                ...(s.retrievedAt ? { retrieved_at: s.retrievedAt } : {}),
                position: s.position,
              })),
            },
          },
          index: 0,
        },
      ],
      model: responseModel,
    });
  }

  /**
   * The cumulative sources as contract `Citation`s, numbered by the SAME stable
   * positions the report's inline `[n]` markers use.
   */
  toCitations(accessedAt: string): Citation[] {
    return this.list().map((source) => ({
      id: String(source.position),
      title: source.title,
      url: source.url,
      ...(source.snippet ? { snippet: source.snippet } : {}),
      accessedAt: source.retrievedAt ?? accessedAt,
    }));
  }

  /** Numbered source list for the synthesis directive. */
  toPromptList(): string {
    return this.list()
      .map((s) => `[${s.position}] ${s.title}, ${s.url}`)
      .join('\n');
  }
}

// ─── Turn collection ──────────────────────────────────────────────────────────

/** One complete function tool_call parsed from a turn's streamed fragments. */
export interface ResearchToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

interface TurnResult {
  /** The turn's client-facing wire text, `<thinking>` markers included. */
  text: string;
  finishReason: string | null;
  searchEvents: number;
  hostedSearches?: HostedSearchOutcomes;
  hadToolCalls: boolean;
  /** Accumulated function tool_calls (only url_fetch is ever offered here). */
  toolCalls: ResearchToolCall[];
  promptTokens: number;
  completionTokens: number;
}

/** What one gathering round's own tool calls did. */
interface ResearchRoundCounts {
  fetches: number;
  searches: number;
  answered: string[];
  unanswered: string[];
  /** Why the last unanswered search brought nothing back. */
  unansweredNote: string | null;
}

/** A completed turn plus the continuity data only the step sink can supply. */
interface ResearchTurn extends TurnResult {
  /**
   * The turn's assistant text with NO inline `<thinking>`/`</thinking>`
   * markers. Both wire modes the loop rides (`legacy-web` for Anthropic and
   * Google, `openai-passthrough` for the other ten) render `thinking-delta`s
   * as literal tag text inside `delta.content`, so `text` is the right thing
   * to FORWARD to a client that strips them and the wrong thing to feed back
   * into the thread, hand to the plan parser, or persist as a report body.
   */
  canonicalText: string;
  /**
   * Signed thinking blocks this turn produced (Anthropic extended thinking).
   * Replayed on the assistant tool_use turn -- see `runFetchCalls`.
   */
  thinkingBlocks: ReasoningReplayBlock[];
}

/**
 * Remove inline `<thinking>` sections from an already-accumulated turn text,
 * using the SAME parser the public agent-event text stream uses so the two can
 * never disagree. Only a fallback: `ToolLoopStepSink.text` is authoritative
 * whenever the provider stream really filled it (a test double or a future
 * bridge that cannot may still leave it empty).
 */
function stripThinkingTags(text: string): string {
  const projector = createPublicTextDeltaProjector();
  return projector.push(text) + projector.flush();
}

/**
 * Consume one OpenAI-compatible provider SSE stream.
 *
 * `forwardContent` controls whether text/citation deltas are passed to the
 * client (true only for the synthesis turn). Tool-status events pass through
 * in every mode; raw x_search_results events are always absorbed into the
 * aggregator (the loop re-emits the cumulative list itself).
 *
 * Yields SSE lines to forward; returns the collected turn result.
 */
/**
 * One search frame's results, best first, in the shape the aggregator adds.
 * Anything the frame did not carry is left absent rather than guessed at.
 */
export function rankResearchResults(
  content: readonly unknown[],
  queryText: string,
): Array<{ url?: unknown; title?: unknown; snippet?: unknown; date?: unknown }> {
  const entries = content.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const record = entry as Record<string, unknown>;
    const url = typeof record['url'] === 'string' ? record['url'] : '';
    if (!url) return [];
    const title = typeof record['title'] === 'string' ? record['title'] : undefined;
    const snippet =
      displaySourceSnippet(record['encrypted_content'] ?? record['snippet']) || undefined;
    const pageAge = record['page_age'] ?? record['date'];
    return [
      {
        url,
        ...(title !== undefined ? { title } : {}),
        ...(snippet !== undefined ? { snippet } : {}),
        ...(typeof pageAge === 'string' ? { publishedDate: pageAge } : {}),
        ...(publisherFromTitle(title) ? { publisher: publisherFromTitle(title) } : {}),
      },
    ];
  });
  return rankSources(entries, { queryText }).map(({ source }) => ({
    url: source.url,
    title: source.title,
    snippet: source.snippet,
    date: source.publishedDate,
  }));
}

const RANDOM_TOOL_CALL_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * The ids only stop a later stream from reusing one, so the list is bounded to
 * what the checkpoint schema accepts. Random v4 ids go first: no provider
 * numbering can repeat them. The earliest of the rest are kept, because a
 * provider that numbers calls per stream reuses its lowest numbers most.
 */
export function checkpointToolCallIds(
  runIds: Iterable<string>,
  threadIds: ReadonlySet<string>,
): string[] {
  const ids = [...runIds].filter(
    (id) =>
      id.length > 0 &&
      id.length <= RESEARCH_CHECKPOINT_MAX_TOOL_CALL_ID_LENGTH &&
      !threadIds.has(id),
  );
  if (ids.length <= RESEARCH_CHECKPOINT_MAX_TOOL_CALL_IDS) return ids;
  return ids
    .filter((id) => !RANDOM_TOOL_CALL_ID.test(id))
    .slice(0, RESEARCH_CHECKPOINT_MAX_TOOL_CALL_IDS);
}

/** Anthropic's code for a search past the `max_uses` its tool was sent with. */
const SEARCH_ALLOWANCE_SPENT_CODE = 'max_uses_exceeded';

/** The code of a hosted search that answered with an error in place of its results. */
function webSearchErrorCode(content: unknown): string | null {
  if (typeof content !== 'object' || content === null || Array.isArray(content)) return null;
  const { type, error_code: code } = content as { type?: unknown; error_code?: unknown };
  if (type !== 'web_search_tool_result_error') return null;
  return typeof code === 'string' ? code : 'unknown';
}

async function* collectTurn(
  stream: ReadableStream,
  sources: Pick<SourceAggregator, 'add'>,
  forwardContent: boolean,
  queryText: string,
  takenToolCallIds: ReadonlySet<string>,
  emitPublicText?: (delta: string) => string,
): AsyncGenerator<string, TurnResult> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let finishReason: string | null = null;
  let searchEvents = 0;
  // One search is announced and then answered, so its two frames are joined by id.
  // A frame with no id counts as a search that answered.
  const searchAnsweredById = new Map<string, boolean>();
  let answeredWithoutId = 0;
  const noteSearch = (id: unknown, answered: boolean): void => {
    if (typeof id === 'string' && id) searchAnsweredById.set(id, answered);
    else if (answered) answeredWithoutId += 1;
  };
  let hadToolCalls = false;
  let promptTokens = 0;
  let completionTokens = 0;
  const publicTextProjector = forwardContent ? createPublicTextDeltaProjector() : null;
  // Accumulate streamed tool_call fragments by index (OpenAI streaming shape:
  // name arrives first, arguments as partial-JSON fragments). Mirrors
  // tool-loop.ts's collectProviderStream.
  const toolCallAccum: Map<number, { id: string; name: string; argsJson: string }> = new Map();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n');
      buffer = parts.pop() ?? '';

      for (const raw of parts) {
        const line = raw.trim();
        if (!line.startsWith('data: ')) continue;
        const jsonStr = line.slice(6);
        if (jsonStr === '[DONE]') continue; // the loop decides when the run ends

        let event: Record<string, unknown>;
        try {
          event = JSON.parse(jsonStr) as Record<string, unknown>;
        } catch {
          continue;
        }

        const choice = (event['choices'] as Array<Record<string, unknown>> | undefined)?.[0];
        const delta = choice?.['delta'] as Record<string, unknown> | undefined;

        // Text content: accumulate always; forward only on synthesis turns.
        const content = delta?.['content'];
        if (typeof content === 'string' && content.length > 0) {
          text += content;
          if (forwardContent) {
            yield raw.trim() + '\n\n';
            const publicTextDelta = publicTextProjector?.push(content) ?? '';
            if (publicTextDelta && emitPublicText) yield emitPublicText(publicTextDelta);
          }
        }

        // Tool status pass-through (e.g. provider server_tool_use searching events).
        const toolStatus = delta?.['x_tool_status'] as Record<string, unknown> | undefined;
        if (toolStatus) {
          if (toolStatus['status'] === 'searching') {
            searchEvents += 1;
            noteSearch(toolStatus['tool_use_id'], true);
          }
          yield raw.trim() + '\n\n';
        }

        // Search results: absorb into the aggregator; the loop re-emits the
        // cumulative deduped list itself (never forward the raw per-turn list,
        // which would clobber earlier rounds client-side).
        const searchResults = delta?.['x_search_results'] as Record<string, unknown> | undefined;
        const resultsContent = searchResults?.['content'];
        const searchId = searchResults?.['tool_use_id'];
        const searchError = webSearchErrorCode(resultsContent);
        if (searchError === SEARCH_ALLOWANCE_SPENT_CODE) {
          // The provider held the search to the run's own cap; it did not run.
          if (typeof searchId === 'string') searchAnsweredById.delete(searchId);
        } else if (searchError !== null) {
          noteSearch(searchId, false);
        }
        if (Array.isArray(resultsContent)) {
          searchEvents += 1;
          noteSearch(searchId, searchResults?.['is_error'] !== true);
          // Ranked before insertion, because the aggregator's insertion order
          // IS the citation numbering: a frame's primary account has to enter
          // the list ahead of the aggregator copies that arrived with it.
          for (const entry of rankResearchResults(resultsContent, queryText)) {
            sources.add(entry);
          }
        }

        // Function tool_calls: accumulate fragments so the loop can execute
        // url_fetch calls (the only function tool research turns keep, see
        // the tools filter in runResearchLoop).
        if (Array.isArray(delta?.['tool_calls']) && (delta['tool_calls'] as unknown[]).length > 0) {
          hadToolCalls = true;
          for (const tc of delta['tool_calls'] as unknown[]) {
            if (typeof tc !== 'object' || tc === null) continue;
            const tcObj = tc as Record<string, unknown>;
            const idx = typeof tcObj['index'] === 'number' ? tcObj['index'] : 0;
            let entry = toolCallAccum.get(idx);
            if (!entry) {
              entry = { id: '', name: '', argsJson: '' };
              toolCallAccum.set(idx, entry);
            }
            if (typeof tcObj['id'] === 'string' && tcObj['id']) entry.id = tcObj['id'];
            const fn = tcObj['function'];
            if (fn && typeof fn === 'object') {
              const fnObj = fn as Record<string, unknown>;
              if (typeof fnObj['name'] === 'string' && fnObj['name']) entry.name = fnObj['name'];
              if (typeof fnObj['arguments'] === 'string') entry.argsJson += fnObj['arguments'];
            }
          }
        }

        const fr = choice?.['finish_reason'];
        if (typeof fr === 'string' && fr) finishReason = fr;

        const usage = event['usage'] as Record<string, unknown> | undefined;
        if (usage) {
          const pt = usage['prompt_tokens'];
          const ct = usage['completion_tokens'];
          if (typeof pt === 'number') promptTokens = Math.max(promptTokens, pt);
          if (typeof ct === 'number') completionTokens = Math.max(completionTokens, ct);
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  const publicTextTail = publicTextProjector?.flush() ?? '';
  if (publicTextTail && emitPublicText) yield emitPublicText(publicTextTail);

  const toolCalls: ResearchToolCall[] = [];
  const turnToolCallIds = new Set(takenToolCallIds);
  for (const [, tc] of toolCallAccum) {
    if (!tc.name) continue;
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(tc.argsJson || '{}') as Record<string, unknown>;
    } catch {
      args = { _raw: tc.argsJson };
    }
    let id = tc.id || crypto.randomUUID();
    if (turnToolCallIds.has(id)) id = crypto.randomUUID();
    turnToolCallIds.add(id);
    toolCalls.push({ id, name: tc.name, args });
  }

  return {
    text,
    finishReason,
    searchEvents,
    hostedSearches: {
      answered:
        answeredWithoutId + [...searchAnsweredById.values()].filter((answered) => answered).length,
      failed: [...searchAnsweredById.values()].filter((answered) => !answered).length,
    },
    hadToolCalls,
    toolCalls,
    promptTokens,
    completionTokens,
  };
}

// ─── Directives ───────────────────────────────────────────────────────────────

/**
 * The planning turn's directive. Deliberately tool-free and machine-readable:
 * the loop turns the reply into the `x_research_plan` queue the user sees, so a
 * free-form answer would leave the plan surface empty rather than guessed at.
 */
function guidanceNote(guidance: string): string {
  return (
    'Guidance from the user, sent while this research was running. The rest of the research and the report must follow it:\n' +
    guidance
  );
}

function replanDirective(completedQueries: string[], pendingQueries: string[]): string {
  const completed =
    completedQueries.length > 0
      ? `\n\nAlready searched, do NOT repeat:\n${completedQueries.map((query) => `- ${query}`).join('\n')}`
      : '';
  const pending =
    pendingQueries.length > 0
      ? `\n\nStill planned:\n${pendingQueries.map((query) => `- ${query}`).join('\n')}`
      : '';
  return (
    'Revise the searches this research still has to run so that it follows the guidance above.' +
    ' Keep a planned search only if it still serves the request and the guidance.' +
    ` Reply with ONLY a JSON array of 1-${PLAN_MAX_STEPS} short search query strings for the searches still to run, e.g. ["query one", "query two"].` +
    ' No prose, no markdown fences, no explanation. Do not search yet.' +
    completed +
    pending
  );
}

const MAX_RESUME_SNIPPET_CHARS = 300;
const STEER_RECEIVED_SUMMARY = 'Read your message';

function resumeContextNote(completedQueries: string[], sources: SourceAggregator): string {
  const searched =
    completedQueries.length > 0
      ? `\n\nThese searches already ran, do NOT repeat them:\n${completedQueries.map((query) => `- ${query}`).join('\n')}`
      : '';
  const found =
    sources.size > 0
      ? `\n\nWhat the research has gathered so far (cite as [n]):\n${sources
          .list()
          .map(
            (source) =>
              `[${source.position}] ${source.title}, ${source.url}${
                source.snippet ? `: ${source.snippet.slice(0, MAX_RESUME_SNIPPET_CHARS)}` : ''
              }`,
          )
          .join('\n')}`
      : '';
  return `This research stopped partway and is now resuming from where it stopped.${searched}${found}`.slice(
    0,
    MAX_NOTE_CHARS,
  );
}

function gatheringDirective(
  round: number,
  maxRounds: number,
  sources: SourceAggregator,
  canFetch: boolean,
  runtimeSearch: boolean,
  plannedQueries: string[] = [],
  domainPolicy: ResearchDomainPolicy | null = null,
  resumed = false,
): string {
  const planned =
    plannedQueries.length > 0
      ? `\n\nRun these planned searches now:\n${plannedQueries.map((query) => `- ${query}`).join('\n')}\n`
      : '';
  const base =
    round === 1 && !resumed
      ? plannedQueries.length > 0
        ? `Research phase, round 1: run the searches you planned.${planned}`
        : 'Research phase, round 1: break the request into 3-5 distinct, targeted web search queries covering different angles, then run those searches now.'
      : plannedQueries.length > 0
        ? `Research phase, round ${round} of up to ${maxRounds}: these planned searches have still not been run.${planned}`
        : `Research phase, round ${round} of up to ${maxRounds}: review your notes so far, identify the biggest remaining gaps or unverified claims, and run more targeted web searches to close them.`;
  const searchNote = runtimeSearch
    ? ` Every search runs through the ${WEB_SEARCH_TOOL} tool: call it (one query per call, at most ${WEB_SEARCH_MAX_CALLS_PER_TURN} calls this round, all of them in the same reply so they run at the same time) and wait for the results before writing any notes.`
    : '';
  const fetchNote = canFetch
    ? ' When a specific page matters (the user provided a URL, or a search result looks central to the question), call the url_fetch tool to read that page in full before writing your notes; request every page you need in the same reply so they are read at the same time.'
    : '';
  const sourceNote =
    sources.size > 0
      ? ` You have collected ${sources.size} source${sources.size === 1 ? '' : 's'} so far.`
      : '';
  const dropNote =
    plannedQueries.length > 0
      ? ` A planned search you are not going to run must be said so on its own line, as` +
        ` "${DROP_MARKER} <the planned query>: <why it is not worth running>". That line goes in the report;` +
        ` leaving a planned search silently unrun does not.`
      : '';
  return (
    base +
    searchNote +
    fetchNote +
    sourceNote +
    dropNote +
    researchDomainDirective(domainPolicy) +
    ' Reply ONLY with concise research notes: key facts found, with the source they came from.' +
    ` Do not write the report yet. End your reply with the single line ${READY_MARKER} if you have enough material to write a thorough report, or ${CONTINUE_MARKER} if another round of searching is needed.`
  );
}

const DELIVERABLE_DEPTH_DIRECTIVE: Record<ResearchDeliverableSpec['depth'], string> = {
  'executive-summary':
    ' Deliverable: an executive summary. Open with the answer in no more than 200 words, then at most three short sections carrying only what changes a decision. Do not write a long report.',
  'full-report':
    ' Deliverable: a full report. Structure it with a brief executive summary and clearly labeled sections.',
};

const DELIVERABLE_FORMAT_DIRECTIVE: Record<ResearchDeliverableSpec['format'], string> = {
  prose: '',
  'prose-with-tables':
    ' Every comparison of three or more options, figures or dates goes in a markdown table, with one column citing the source for each row.',
  'bullet-brief':
    ' Write it as bullets, one claim per bullet, each with its citation. No paragraphs.',
};

const MAX_REPORT_CHARTS = 3;

const CHART_DIRECTIVE =
  ' Where the sources give comparable figures, such as a trend over time or three or more options measured the same way,' +
  ` add a chart of them as a mermaid code block, at most ${MAX_REPORT_CHARTS} in the report.` +
  ' Use xychart-beta for bars or lines and pie for shares of a whole, in exactly this shape:' +
  '\n```mermaid\nxychart-beta\n    title "Revenue by year"\n    x-axis ["2022", "2023", "2024"]\n    y-axis "USD billion"\n    bar [12.1, 15.4, 19.8]\n```\n' +
  '```mermaid\npie title Market share, 2024\n    "Company A" : 41\n    "Company B" : 33\n    "Others" : 26\n```\n' +
  'Chart only figures the report states and cites, keep their citations in the sentence that introduces the chart,' +
  ' and never estimate or invent a value to complete one. Leave the chart out when the figures are not comparable.';

const REPORT_ONLY_DIRECTIVE =
  ' Your reply is shown to the person as the report exactly as you write it:' +
  ' begin with the report itself, and write nothing about how you are writing it,' +
  ' such as sources you could not match to claims or steps you will not take.';

// The app lists the numbered sources beside the report, so by default the
// report repeats none; a person who asked for the list in the text gets it.
const SOURCE_LIST_SHOWN_BY_APP_DIRECTIVE =
  ' Do not end with a Sources or References list and never paste a raw URL into the report:' +
  ' the app renders the numbered sources beside the report from the numbers you cite.';

const SOURCE_LIST_ASKED_DIRECTIVE =
  ' The person asked for the sources to be listed in the report: end it with a Sources list,' +
  ' one line per cited source in number order, each with its title and its full URL from the' +
  ' list below, and no source the report does not cite.';

const ATTACHED_FILES_IN_PART_DIRECTIVE =
  " Not all of the attached files' text is included above, so say in the report that it is based on part of the attached files.";

function synthesisDirective(
  sources: SourceAggregator,
  cutShortReason: string | null,
  unsearchedSteps: readonly ResearchStep[] = [],
  deliverable: ResearchDeliverableSpec = DEFAULT_RESEARCH_DELIVERABLE,
  attachedFilesSentInPart = false,
  sourceListAsked = false,
): string {
  const sourceList =
    sources.size > 0 ? `\n\nSources gathered (cite as [n]):\n${sources.toPromptList()}` : '';
  const cutShort = cutShortReason
    ? ` Note: the research phase ended early (${cutShortReason}); state clearly in the report if coverage is therefore incomplete.`
    : '';
  // A planned query that was never run is a hole in the report, and the reader
  // finds it far later than the writer does. Naming it is cheaper than a reader
  // trusting a section that was never researched.
  const unsearched =
    unsearchedSteps.length > 0
      ? `\n\nThese planned searches were not run or did not finish. Say so in the report, in the section each belongs to, with the reason given:\n${unsearchedSteps
          .map(
            (step) =>
              `- ${step.description} (${step.note ?? (step.status === 'failed' ? 'the search did not finish' : 'no reason recorded')})`,
          )
          .join('\n')}`
      : '';
  return (
    'Synthesis phase: write the final research report now, based on your research notes above.' +
    DELIVERABLE_DEPTH_DIRECTIVE[deliverable.depth] +
    DELIVERABLE_FORMAT_DIRECTIVE[deliverable.format] +
    CHART_DIRECTIVE +
    ' Inline-cite every factual claim with a bracketed number, e.g. [1], matching the numbered source list below when present.' +
    (sourceListAsked ? SOURCE_LIST_ASKED_DIRECTIVE : SOURCE_LIST_SHOWN_BY_APP_DIRECTIVE) +
    ' Do not include the markers or your raw notes in the report.' +
    REPORT_ONLY_DIRECTIVE +
    (attachedFilesSentInPart ? ATTACHED_FILES_IN_PART_DIRECTIVE : '') +
    cutShort +
    sourceList +
    unsearched
  );
}

function stripMarkers(text: string): string {
  return text
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      return t !== READY_MARKER && t !== CONTINUE_MARKER && !DROP_LINE.test(t);
    })
    .join('\n')
    .trim();
}

const DROP_LINE = new RegExp(`^${DROP_MARKER}\\s+(.+?):\\s*(.+)$`, 'i');

/** Words that carry meaning, for matching a dropped query back to its step. */
function queryTokens(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .split(/[^\p{Letter}\p{Number}]+/u)
      .filter((token) => token.length > 2),
  );
}

function normalizedQuery(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

function queryOverlap(a: string, b: string): number {
  const left = queryTokens(a);
  const right = queryTokens(b);
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return shared / Math.min(left.size, right.size);
}

/** The share of a planned query's words a drop line must name to be about it. */
export const DROP_MATCH_THRESHOLD = 0.5;

// A run with no plan has nothing to deviate from, so nothing there counts as a
// rewrite and the budget never bites.
export function isQueryRewrite(query: string, plannedQueries: readonly string[]): boolean {
  if (!query.trim() || plannedQueries.length === 0) return false;
  return !plannedQueries.some((planned) => queryOverlap(query, planned) >= DROP_MATCH_THRESHOLD);
}

export interface QueryRewriteBudget {
  readonly used: number;
  /** True when this query may run; false once the rewrite allowance is spent. */
  admit(query: string, plannedQueries: readonly string[]): boolean;
}

export function createQueryRewriteBudget(limit: number, alreadyUsed = 0): QueryRewriteBudget {
  let used = alreadyUsed;
  return {
    get used() {
      return used;
    },
    admit(query, plannedQueries) {
      if (!isQueryRewrite(query, plannedQueries)) return true;
      if (used >= limit) return false;
      used += 1;
      return true;
    },
  };
}

export function queryRewriteBudgetExhaustedMessage(limit: number): string {
  return (
    `This run has already rewritten its planned queries ${limit} times. ` +
    'Search one of the planned queries as written, or drop it on the record with ' +
    `${DROP_MARKER} <query>: <reason>.`
  );
}

/**
 * Which of this round's planned steps the round actually searched.
 *
 * Two cases, and the difference is what the loop can observe rather than what
 * a model reports. When the loop ran the searches itself, it has the query text
 * of each one and matches them to planned steps, so a round that ran one of
 * three planned queries covers exactly one.
 *
 * A provider that searched natively never says which query produced which
 * result, so attribution falls back to the count: one planned query per
 * observed search, in plan order. That is weaker than matching and it is the
 * strongest claim the wire supports today, because `server-tool-use` carries no
 * query. It is still the point of the rule: a round that grounded once no
 * longer closes a plan of five, so the loop comes back for the other four
 * instead of finishing on whichever marker the model happened to emit.
 *
 * A round that searched nothing covers nothing either way.
 */
export function coveredPlanStepIds(
  plannedStepIds: readonly string[],
  executedQueries: readonly string[],
  searchEvents: number,
  descriptionOf: (id: string) => string,
): string[] {
  if (plannedStepIds.length === 0) return [];
  if (executedQueries.length > 0) {
    const covered: string[] = [];
    const unmatched = [...executedQueries];
    for (const id of plannedStepIds) {
      const index = unmatched.findIndex(
        (query) => queryOverlap(query, descriptionOf(id)) >= DROP_MATCH_THRESHOLD,
      );
      if (index === -1) continue;
      unmatched.splice(index, 1);
      covered.push(id);
    }
    // A loop-run search the plan did not name still closed one planned query's
    // worth of work; without this a model that rewords its own plan could never
    // finish. Attribution stops at the number of searches actually run.
    for (const id of plannedStepIds) {
      if (unmatched.length === 0) break;
      if (covered.includes(id)) continue;
      unmatched.pop();
      covered.push(id);
    }
    return covered;
  }
  return plannedStepIds.slice(0, Math.max(0, searchEvents));
}

/**
 * Planned steps the turn explicitly abandoned, each with the reason it gave.
 *
 * A drop line that names no planned query is ignored rather than guessed at:
 * dropping the wrong step would record a gap the run does not have and hide
 * one it does.
 */
export function parseDroppedPlanSteps(
  text: string,
  pending: readonly ResearchStep[],
): Array<{ id: string; reason: string }> {
  const dropped = new Map<string, string>();
  for (const rawLine of text.split('\n')) {
    const match = DROP_LINE.exec(rawLine.trim());
    const query = match?.[1]?.trim();
    const reason = match?.[2]?.trim();
    if (!query || !reason) continue;
    let best: ResearchStep | undefined;
    let bestOverlap = DROP_MATCH_THRESHOLD;
    for (const step of pending) {
      if (dropped.has(step.id)) continue;
      const overlap = queryOverlap(query, searchOf(step));
      if (overlap >= bestOverlap) {
        best = step;
        bestOverlap = overlap;
      }
    }
    if (best) dropped.set(best.id, reason.slice(0, MAX_PLAN_QUERY_CHARS));
  }
  return [...dropped].map(([id, reason]) => ({ id, reason }));
}

function nextPlanStepNumber(plan: readonly ResearchStep[]): number {
  let highest = 0;
  for (const step of plan) {
    const match = /^plan-(\d+)$/.exec(step.id);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return highest + 1;
}

function uniqueStepId(plan: readonly ResearchStep[], base: string): string {
  if (!plan.some((step) => step.id === base)) return base;
  let suffix = 2;
  while (plan.some((step) => step.id === `${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

// ─── Main loop ────────────────────────────────────────────────────────────────

/**
 * Run the deep-research loop, yielding SSE chunks (Uint8Array).
 *
 * Usage is accumulated across ALL turns from canonical provider chunks. The
 * route owns durable financial settlement; this loop only updates quota
 * counters in its finally block so cancellation cannot skip accounting.
 */
async function* streamWhile<T>(
  run: (emit: (chunk: Uint8Array) => void) => Promise<T>,
): AsyncGenerator<Uint8Array, T> {
  const queue: Uint8Array[] = [];
  let wake: (() => void) | null = null;
  let settled = false;
  const running = run((chunk) => {
    queue.push(chunk);
    wake?.();
  }).finally(() => {
    settled = true;
    wake?.();
  });
  running.catch(() => undefined);
  for (;;) {
    while (queue.length > 0) yield queue.shift()!;
    if (settled) return await running;
    await new Promise<void>((resolve) => {
      wake = resolve;
    });
    wake = null;
  }
}

function recordingAggregator(
  sources: SourceAggregator,
  adds: ResearchSourceEntry[],
): Pick<SourceAggregator, 'add'> {
  return {
    add: (entry, chosenByReader) => {
      const kept = sources.add(entry, chosenByReader);
      const held =
        kept || (typeof entry.url === 'string' && sources.positionOf(entry.url) !== undefined);
      if (held && typeof entry.url === 'string') {
        adds.push({
          url: entry.url,
          title: typeof entry.title === 'string' ? entry.title : '',
          ...(typeof entry.snippet === 'string' ? { snippet: entry.snippet } : {}),
          ...(typeof entry.date === 'string' ? { date: entry.date } : {}),
          ...(typeof entry.retrievedAt === 'string' ? { retrievedAt: entry.retrievedAt } : {}),
        });
      }
      return kept;
    },
  };
}

function progressStatusOf(
  status: ResearchStep['status'],
): 'running' | 'completed' | 'failed' | null {
  if (status === 'running') return 'running';
  if (status === 'completed') return 'completed';
  if (status === 'failed' || status === 'dropped') return 'failed';
  return null;
}

function boundedConcurrency(limit: number): <T>(task: () => Promise<T>) => Promise<T> {
  let active = 0;
  const waiting: Array<() => void> = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    else active += 1;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  };
}

/**
 * The tools a research run offers the model: client-custom function tools are
 * stripped EXCEPT the two platform tools this loop executes itself, url_fetch
 * and the runtime web_search fallback (request-processor only offers either
 * when the resolved model supports function calling and, for web_search, when a
 * search backend is configured, so their presence here already implies both).
 * The provider's own page fetch runs inside its turn, where the injection check
 * never sees it. A run always searches, so it always holds outside content, and
 * the gated url_fetch takes the provider fetch's place.
 *
 * The route classifies this same set when it admits a durable run, so the
 * approval mode carried on the run matches the one the loop gates with.
 */
export function researchToolsOffered<T>(tools: readonly T[] | undefined): T[] {
  const offered = (tools ?? []).filter((t) => {
    if (!(t && typeof t === 'object')) return false;
    const fn = (t as { function?: { name?: string } }).function;
    if (fn) return isUrlFetchTool(fn.name ?? '') || isWebSearchTool(fn.name ?? '');
    return true;
  });
  return withGatedPageFetch(offered) ?? [];
}

export async function* runResearchLoop(
  processed: ProcessedRequest,
  _billing: { userId: string; token: string },
  options: ResearchLoopOptions = {},
): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  const responseModel = processed.requestedModel;
  const now = options.now ?? Date.now;
  const resume = options.resumeFrom ?? null;
  const startedAt = resume?.startedAtMs ?? now();
  const turnId = processed.requestId || crypto.randomUUID();
  const eventStream = createAgentEventStreamEmitter({
    sessionId: processed.conversationId ?? turnId,
    turnId,
    responseModel,
    now,
    ...(resume ? { initialSequence: resume.nextEventSequence } : {}),
  });
  const operations = options.operations ?? DIRECT_RESEARCH_OPERATIONS;
  let operationOrdinal = resume?.nextOperationOrdinal ?? 0;
  const nextOperationKey = (kind: string): string => `research:${kind}:${operationOrdinal++}`;
  let handedOff = false;

  const maxIterations =
    options.maxIterations ??
    envInt('AGI_RESEARCH_MAX_ITERATIONS', DEFAULT_RESEARCH_MAX_ITERATIONS, 2, 8);
  const maxSearches =
    options.maxSearches ??
    envInt('AGI_RESEARCH_MAX_SEARCHES', DEFAULT_RESEARCH_MAX_SEARCHES, 3, 15);
  const budgetMs =
    options.budgetMs ??
    envInt('AGI_RESEARCH_BUDGET_MS', DEFAULT_RESEARCH_BUDGET_MS, 30_000, 10 * 60_000);
  const maxParallelToolCalls = envInt(
    'AGI_RESEARCH_MAX_PARALLEL_TOOL_CALLS',
    DEFAULT_RESEARCH_MAX_PARALLEL_TOOL_CALLS,
    1,
    8,
  );
  /**
   * A real planning turn backs the `planning` phase. It costs one model call,
   * so the gathering budget shrinks by one and the run's total provider calls
   * stay within `maxIterations`. Budgets too small to afford it (< 3
   * iterations) run without a plan.
   */
  const planningTurnEnabled = maxIterations >= MIN_ITERATIONS_FOR_PLANNING_TURN;
  const maxGatherRounds = planningTurnEnabled
    ? Math.max(1, maxIterations - 2) // plan + gathering rounds + synthesis
    : maxIterations - 1; // the last iteration is always synthesis

  // Managed failover state for this run. The caller's plan returns null for
  // anything that is not an availability-class failure, so credential, safety
  // and context errors still fail fast.
  let servingProcessed: ProcessedRequest = processed;
  let announcedServedModel = processed.chatRequest.model;

  function researchScopedDb() {
    return createClaimedUserScopedDb(getNeonDb(), {
      userId: _billing.userId,
      organizationId: processed.organizationId ?? null,
    });
  }

  async function admitResearchSearch(
    callRef: string,
  ): Promise<
    | { admitted: false; message: string; usageLimit?: ResearchToolRecord['usageLimit'] }
    | { admitted: true; admission: SearchAdmission }
  > {
    try {
      const decision = await resolveSearchBudget({
        userId: _billing.userId,
        planTier: processed.subscriptionTier ?? null,
        callerKind: 'automated',
        research: true,
      });
      if (decision.outcome !== 'charge') {
        return { admitted: false, message: searchTemporarilyUnavailableMessage() };
      }
      const reserved = await reserveSearchCharge({
        userId: _billing.userId,
        organizationId: processed.organizationId ?? null,
        planTier: processed.subscriptionTier ?? null,
        requestId: processed.requestId,
        callRef,
        feature: PERPLEXITY_SEARCH_FEATURE,
        provider: PERPLEXITY_SEARCH_PROVIDER_ID,
        chargeMicrousd: perplexitySearchChargeMicrousd(),
        attribution: processed.managedUsage?.attribution,
        continuesAdmittedRun: !processed.creditFunded,
        db: researchScopedDb(),
      });
      if (reserved.outcome === 'refused') {
        const { message, status: httpStatus, code, limitContext } = reserved.error;
        return {
          admitted: false,
          message: searchRefusalMessage(reserved.error),
          ...(isUsageLimitRefusal(reserved.error)
            ? { usageLimit: { message, status: httpStatus, code, limitContext } }
            : {}),
        };
      }
      return { admitted: true, admission: reserved.admission };
    } catch (error) {
      logger.warn({ error }, '[research] search charge could not be held; the search is skipped');
      return { admitted: false, message: searchTemporarilyUnavailableMessage() };
    }
  }

  const domainPolicy = options.domainPolicy ?? null;
  const sources = new SourceAggregator(domainPolicy, now);
  const maxQueryRewrites = envInt(
    'AGI_RESEARCH_MAX_QUERY_REWRITES',
    DEFAULT_RESEARCH_MAX_QUERY_REWRITES,
    0,
    12,
  );
  const rewriteBudget = createQueryRewriteBudget(maxQueryRewrites, resume?.rewritesUsed ?? 0);
  let totalSearches = resume?.totalSearches ?? 0;
  let totalFetches = resume?.totalFetches ?? 0;
  let iteration = resume?.iteration ?? 0;
  let gatherRound = resume?.round ?? 0;
  const observedUsage = options.usage ?? createObservedProviderUsage();
  const runHold = createRunHold({
    processed,
    usage: observedUsage,
    recordedUsage: options.recordedUsage,
  });
  let cancellationEmitted = false;
  let fewerSearchesAnnounced = false;
  /** Searches the account's own usage would not cover. */
  const searchRefusals: ManagedUsageRequestError[] = [];

  // A retry carries the previous attempt's sources forward so
  // their citation numbers stay stable and the model is told not to redo the
  // searches that already succeeded. Seeded FIRST so prior sources keep the
  // lowest positions.
  for (const priorSource of resume ? [] : (options.priorSources ?? [])) {
    sources.add(priorSource);
  }
  for (const handedOffSource of resume?.sources ?? []) {
    sources.add(handedOffSource, true);
  }
  /** Queries a previous attempt already completed, never re-run. */
  const carriedQueries = (options.priorSteps ?? [])
    .filter((step) => step.type === 'search' && step.status === 'completed')
    .map((step) => searchOf(step))
    .filter((description) => description.trim().length > 0)
    .slice(0, PLAN_MAX_STEPS);

  /**
   * The live research plan. Completed steps carried in from a
   * retry are restored verbatim; new steps come from this run's planning turn.
   */
  const deliverable: ResearchDeliverableSpec = options.deliverable ?? DEFAULT_RESEARCH_DELIVERABLE;
  const plan: ResearchStep[] = resume
    ? resume.plan.map((step) => ({ ...step }))
    : (options.priorSteps ?? [])
        .filter((step) => step.status === 'completed')
        .map((step) => ({ ...step }));
  const firstApprovedStepNumber = nextPlanStepNumber(plan);
  const approvedPlan = (options.approvedPlan ?? [])
    .filter(
      (step) =>
        step.type === 'search' &&
        step.description.trim().length > 0 &&
        !carriedQueries.some(
          (carried) => carried.toLowerCase() === searchOf(step).trim().toLowerCase(),
        ),
    )
    .slice(0, PLAN_MAX_STEPS)
    .map((step, index) => ({
      ...step,
      id: `plan-${firstApprovedStepNumber + index}`,
      status: 'pending' as const,
    }));
  if (!resume) plan.push(...approvedPlan);
  const continuingRun = approvedPlan.length > 0 || carriedQueries.length > 0;
  const resumingRun = carriedQueries.length > 0 || (options.priorSources?.length ?? 0) > 0;
  const sourceSelection: ResearchSourceRequest = options.sources ?? {
    files: false,
    allowDomains: [],
    denyDomains: [],
    connectors: [],
  };
  const emittedStepProgress = new Map<string, string>();
  const planProgress = (): string => {
    let events = '';
    for (const step of plan) {
      const progress = progressStatusOf(step.status);
      if (!progress) continue;
      const note = progress === 'running' ? undefined : step.note;
      const signature = `${progress}:${note ?? ''}`;
      if (emittedStepProgress.get(step.id) === signature) continue;
      emittedStepProgress.set(step.id, signature);
      events += eventStream.emit({
        type: 'progress-update',
        progressId: researchStepProgressId(step),
        summary: step.description,
        ...(note ? { detail: note } : {}),
        status: progress,
      });
    }
    return events;
  };
  let planQuestions: string[] = [];
  let planClarify: ClarifyQuestion[] = [];
  let planTitle: string | undefined;
  // A turn that runs an approved plan records the steps it holds, those it adds
  // included, so a retry of any of them continues the run without a new count.
  let planRecorded: Promise<void> = Promise.resolve();
  const recordRunPlan = (): void => {
    if (!continuingRun) return;
    const searchSteps = plan.filter((step) => step.type === 'search');
    planRecorded = planRecorded.then(() =>
      rememberResearchPlanSteps(_billing.userId, processed.researchRunId, searchSteps),
    );
  };
  const planEvent = (): Uint8Array => {
    recordRunPlan();
    return encoder.encode(
      researchPlanEvent(
        plan,
        responseModel,
        { sources: sourceSelection, deliverable },
        [],
        {},
        processed.researchRunId,
      ) + planProgress(),
    );
  };
  const gapEvent = (content: string): Uint8Array =>
    encoder.encode(researchGapsEvent(deriveResearchGaps(plan, content), responseModel));

  /** Move every step in `ids` to `status`, stamping honest timing. */
  const markPlanSteps = (ids: string[], status: ResearchStep['status']): void => {
    const stamp = new Date(now()).toISOString();
    for (const step of plan) {
      if (!ids.includes(step.id)) continue;
      step.status = status;
      if (status === 'running') {
        step.startedAt = stamp;
      } else if (status === 'completed' || status === 'failed' || status === 'dropped') {
        step.completedAt = stamp;
        if (step.startedAt) {
          const started = Date.parse(step.startedAt);
          if (Number.isFinite(started)) step.durationMs = Math.max(0, now() - started);
        }
        step.sourcesConsulted = sources.size;
      }
    }
  };

  const pendingPlanStepIds = (): string[] =>
    plan.filter((step) => step.status === 'pending').map((step) => step.id);

  /** Planned queries still owed a search, in the order they were planned. */
  const pendingPlannedQueries = (): ResearchStep[] =>
    plan.filter((step) => step.status === 'pending' && step.id.startsWith('plan-'));

  /**
   * Record a planned query the run will not search, and why. A dropped step is
   * not a completed one and not a failed one: it is a decision, and the report
   * carries the reason so a reader can weigh the gap rather than discover it.
   */
  const dropPlanSteps = (ids: string[], reason: string): void => {
    markPlanSteps(ids, 'dropped');
    for (const step of plan) {
      if (ids.includes(step.id)) step.note = reason;
    }
  };

  const searchFailedOn = (id: string): boolean => {
    const note = plan.find((step) => step.id === id)?.note;
    return note === SEARCH_FAILED_NOTE || note === SEARCH_NOT_RUN_NOTE;
  };

  // ── Durable report persistence ──
  let reportPersisted = false;
  let reportSaved = true;
  /** A run paused for approval gathered nothing; a stored empty report would be noise. */
  let awaitingApproval = false;
  const userQuery = extractUserQuery(processed.llmRequest.messages);

  /**
   * Persist the run exactly once. Never throws into the stream: a storage
   * outage must not destroy a report the user is already reading, so the
   * write is retried a few times, then the failure is logged and the run
   * continues. Resolves false when the report was not stored, so the terminal
   * status can say so instead of advertising a saved report.
   */
  async function persistRun(
    status: ResearchReportStatus,
    content: string,
    error?: string,
  ): Promise<boolean> {
    if (reportPersisted || !options.persistReport) return !options.persistReport;
    reportPersisted = true;
    const outline = extractReportOutline(content);
    const report = {
      query: userQuery,
      title: outline.title,
      summary: outline.summary,
      content,
      citations: sources.toCitations(new Date(now()).toISOString()),
      steps: plan.map((step) => ({ ...step })),
      keyFindings: outline.keyFindings,
      gaps: deriveResearchGaps(plan, content),
      deliverable,
      sourceSelection,
      status,
      sourcesConsulted: sources.size,
      durationMs: Math.max(0, now() - startedAt),
      ...(error ? { error } : {}),
    };
    for (let attempt = 1; attempt <= REPORT_PERSIST_ATTEMPTS; attempt += 1) {
      try {
        await options.persistReport(report);
        return true;
      } catch (persistError) {
        logger.error(
          {
            requestId: processed.requestId,
            status,
            attempt,
            error: persistError instanceof Error ? persistError.message : String(persistError),
          },
          '[research-loop] research report could not be persisted',
        );
        if (attempt < REPORT_PERSIST_ATTEMPTS) {
          await new Promise((resolve) => setTimeout(resolve, REPORT_PERSIST_RETRY_MS * attempt));
        }
      }
    }
    return false;
  }

  /** Notes each gathering round wrote, the material a stopped run hands over. */
  const roundNotes: string[] = [];

  function gatheredNotesReport(): string {
    const notes = roundNotes.filter((note) => note.trim().length > 0);
    if (notes.length === 0 && sources.size === 0) return '';
    const count = `${sources.size} source${sources.size === 1 ? '' : 's'}`;
    const lead =
      notes.length > 0
        ? `${STOPPED_REPORT_LEAD} These are the research notes from ${count} so far.`
        : `${STOPPED_REPORT_LEAD} ${count} gathered so far are listed with this report.`;
    return [lead, ...notes].join('\n\n');
  }

  function stopOpenSteps(): void {
    const open = plan
      .filter((step) => step.status === 'running' || step.status === 'pending')
      .map((step) => step.id);
    if (open.length > 0) dropPlanSteps(open, RESEARCH_STOPPED_STEP_NOTE);
  }

  function contentDelta(content: string): Uint8Array {
    return encoder.encode(
      sseData({ choices: [{ delta: { content }, index: 0 }], model: responseModel }),
    );
  }

  /**
   * A plain client abort stops the run at the next boundary, in addition to
   * the durable cancellation poll.
   */
  async function isCancelled(): Promise<boolean> {
    if (options.signal?.aborted) return true;
    return (await options.isCancellationRequested?.()) === true;
  }

  async function* flushCancellationIfRequested(): AsyncGenerator<Uint8Array, boolean> {
    if (cancellationEmitted || !(await isCancelled())) return false;
    cancellationEmitted = true;
    // A cancelled run keeps whatever it really gathered so a retry can resume
    // from it instead of re-searching from zero, and hands over what it found.
    stopOpenSteps();
    const partial = gatheredNotesReport();
    await persistRun('interrupted', partial, 'Research was cancelled.');
    yield planEvent();
    if (partial) yield contentDelta(partial);
    yield encoder.encode(
      eventStream.emit({
        type: 'task-state-changed',
        taskId: turnId,
        state: 'cancelled',
        summary: 'Research was cancelled.',
      }),
    );
    yield encoder.encode(eventStream.emit({ type: 'stop', reason: 'cancelled' }));
    yield encoder.encode(sseDone());
    return true;
  }

  /** Ends the run at a usage limit: what it gathered stays, and the client is told the limit. */
  async function* stopAtUsageLimit(
    caught: ManagedUsageRequestError,
    openStepIds: string[],
  ): AsyncGenerator<Uint8Array> {
    const { error: refusal } = await refusalForRun(caught, processed, _billing.userId);
    if (openStepIds.length > 0) markPlanSteps(openStepIds, 'failed');
    stopOpenSteps();
    yield planEvent();
    const partial = gatheredNotesReport();
    if (partial) {
      yield contentDelta(partial);
      const cumulative = sources.toSearchResultsEvent(responseModel);
      if (cumulative) yield encoder.encode(cumulative);
    }
    yield status(
      'error',
      partial ? 'Research stopped at a usage limit' : 'Research stopped before it began',
    );
    await persistRun('interrupted', partial, refusal.message);
    if (partial && isUsageLimitRefusal(refusal)) {
      for (const frame of usageLimitStopFrames(refusal, responseModel)) yield encoder.encode(frame);
      yield encoder.encode(eventStream.emit({ type: 'stop', reason: 'max-tokens' }));
    } else {
      yield encoder.encode(
        eventStream.emit({
          type: 'error',
          message: refusal.message,
          code: refusal.code,
          retryable: refusal.status === 429 || refusal.status === 503,
        }),
      );
      yield encoder.encode(eventStream.emit({ type: 'stop', reason: 'error' }));
    }
    yield encoder.encode(sseDone());
  }

  async function readNextRoundShortfall(): Promise<'plan' | 'credits' | null> {
    try {
      return (await options.nextRoundShortfall?.()) ?? null;
    } catch (error) {
      logger.warn(
        { requestId: processed.requestId, error: error instanceof Error ? error.message : error },
        '[research-loop] what the account has left could not be read; the run continues',
      );
      return null;
    }
  }

  async function pauseWasRequested(): Promise<boolean> {
    if (!options.isPauseRequested) return false;
    try {
      return await options.isPauseRequested();
    } catch (error) {
      logger.warn(
        { requestId: processed.requestId, error: error instanceof Error ? error.message : error },
        '[research-loop] pause request could not be read; the run continues',
      );
      return false;
    }
  }

  async function takeSteers(): Promise<readonly ToolLoopSteerMessage[]> {
    const takeSteerMessages = options.takeSteerMessages;
    if (!takeSteerMessages) return [];
    try {
      const record = await operations.steers({
        operationKey: nextOperationKey('steers'),
        payload: { kind: 'steers' },
        execute: async () => ({
          steers: (await takeSteerMessages()).map((steer) => ({ id: steer.id, text: steer.text })),
        }),
      });
      return record.steers;
    } catch (error) {
      logger.warn(
        { requestId: processed.requestId, error: error instanceof Error ? error.message : error },
        '[research-loop] steering messages could not be read; the run continues',
      );
      return [];
    }
  }

  async function* pauseIfRequested(): AsyncGenerator<Uint8Array, boolean> {
    if (!(await pauseWasRequested())) return false;
    await persistRun('interrupted', '', RESEARCH_PAUSED_REASON);
    yield planEvent();
    const gathered = sources.toSearchResultsEvent(responseModel);
    if (gathered) yield encoder.encode(gathered);
    yield status('paused', 'Research paused');
    yield encoder.encode(eventStream.emit({ type: 'lifecycle', phase: 'paused' }));
    yield encoder.encode(eventStream.emit({ type: 'stop', reason: 'end-turn' }));
    yield encoder.encode(sseDone());
    return true;
  }

  const researchTools = researchToolsOffered(processed.llmRequest.tools);
  const fetchAvailable = researchTools.some((t) =>
    isUrlFetchTool((t as { function?: { name?: string } }).function?.name ?? ''),
  );
  const runtimeSearchAvailable = researchTools.some(
    (t) => classifyAttachedSearchTool([t]) === 'generic-function',
  );
  const nativeSearchAvailable = researchTools.some((t) => nativeSearchToolName(t) !== '');
  const baseRequest = {
    ...processed.llmRequest,
    tools: researchTools.length > 0 ? researchTools : undefined,
    tool_choice: undefined,
    stream: true,
  };
  const messages: ProcessedRequest['llmRequest']['messages'] = resume
    ? resume.messages.map((message) => ({ ...message }))
    : [...baseRequest.messages];
  const researchQuestion = extractUserQuery(processed.llmRequest.messages);
  const sourceListAsked = asksForSourceList(researchQuestion);
  /**
   * Some providers number tool calls per stream, so a later step can reuse an
   * id an earlier step already gave to a different call. Clients and the next
   * request match calls by id, so every id the run has handed out is kept here.
   */
  const runToolCallIds = toolCallIdsIn(messages);
  for (const id of resume?.toolCallIds ?? []) runToolCallIds.add(id);

  // §24 File sources. Seeded before planning so the plan already knows what the
  // account holds, and added to the aggregator so the report cites a saved file
  // by the same numbers it cites a web page.
  const fileSourcesPrompt = resume ? '' : researchFileSourcesPrompt(options.fileSources ?? []);
  if (fileSourcesPrompt) {
    messages.unshift({ role: 'system', content: fileSourcesPrompt });
    for (const fileSource of options.fileSources ?? []) {
      sources.add({ url: fileSource.url, title: fileSource.title, snippet: fileSource.snippet });
    }
  }

  const toolApprovalPolicy = options.toolApprovalPolicy ?? DEFAULT_TOOL_APPROVAL_POLICY;
  let connectorPermissions = options.connectorPermissions ?? EMPTY_CONNECTOR_TOOL_PERMISSIONS;

  async function refreshConnectorPermissions(): Promise<void> {
    if (!options.reloadConnectorPermissions) return;
    try {
      connectorPermissions = await options.reloadConnectorPermissions();
    } catch (error) {
      logger.warn(
        { requestId: processed.requestId, error: error instanceof Error ? error.message : error },
        '[research-loop] tool permissions could not be read mid-run; refusing tool calls',
      );
      connectorPermissions = LOCKED_DOWN_CONNECTOR_TOOL_PERMISSIONS;
    }
  }

  function toolCallSignal(): AbortSignal | undefined {
    const invocation = options.invocation;
    if (!invocation) return options.signal;
    const remaining = Math.max(1, invocation.deadlineMs - (now() - invocation.startedAtMs));
    const deadline = AbortSignal.timeout(remaining);
    return options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
  }
  function toolCallSignalOption(): { signal?: AbortSignal } {
    const signal = toolCallSignal();
    return signal ? { signal } : {};
  }
  const approvalMode = classifyToolLoopInputs([], researchTools, toolApprovalPolicy).approvalMode;
  let sensitiveSourceAvailable =
    resume?.sensitiveSourceAvailable ??
    (hasPrivateContext(processed, messages) || (options.fileSources?.length ?? 0) > 0);
  let untrustedContentInContext =
    resume?.untrustedContentInContext ?? hasUntrustedContext(processed, messages);
  const approvedQueries = new Set(approvedPlan.map((step) => normalizedQuery(searchOf(step))));
  // A page fetch runs unasked only for a URL the person wrote or a search
  // returned as a result link. URLs inside fetched pages, tool results or
  // recalled text are written by whoever wrote that content, so they do not count.
  const personShownUrls = capturePersonShownUrls(processed.llmRequest.messages);

  function gateResearchCall(
    call: ResearchToolCall,
    batch: readonly ResearchToolCall[],
  ): ToolCallGate {
    return resolveToolCallGate(
      {
        qualifiedName: call.name,
        savedLevel: decisionTimeConnectorLevel(
          connectorPermissions,
          call.name,
          toolRiskTier(call.name),
        ),
        batchIntroducesUntrustedContent: batchIntroducesUntrustedContent(
          call.id,
          batch.map((other) => ({ id: other.id, qualifiedName: other.name })),
        ),
        args: call.args,
      },
      {
        approvalMode,
        toolApprovalPolicy,
        unattended: false,
        deviceHostPresent: false,
        cloudHostPresent: false,
        untrustedContentInContext,
        sensitiveSourceAvailable,
        ...(toolApprovalPolicy === 'autonomous' && toolFetchesUrl(call.name)
          ? {
              knownUrls: collectContextUrls([
                ...personShownUrls,
                ...sources.list().map((source) => source.url),
              ]),
            }
          : {}),
      },
    );
  }

  // The run was admitted with web search open; a long or resumed run reads the
  // operator switch again before each search or page it reads, as the chat loop does.
  async function researchSwitchRefusal(toolName: string): Promise<{
    content: string;
    isError: true;
    readsUntrustedContent: false;
    outcome: 'refused';
  } | null> {
    const refused = await switchedOffToolResult(
      processed.killSwitchSubject,
      'canUseWebSearch',
      'Web search',
    );
    if (!refused) return null;
    return {
      content: await applyToolResultSecretPolicy(_billing.userId, toolName, refused.content),
      isError: true,
      readsUntrustedContent: false,
      outcome: 'refused',
    };
  }

  function researchCallRefusal(call: ResearchToolCall, gate: ToolCallGate): string | null {
    if (gate.verdict === 'allow') return null;
    if (gate.verdict === 'deny') {
      return `Tool "${call.name}" is blocked by this account's permissions and was not run. Do not retry it; continue with the material already gathered.`;
    }
    if (isWebSearchTool(call.name) && approvedQueries.has(normalizedQuery(call.args['query']))) {
      return null;
    }
    return gateHeldForInjection(gate)
      ? `Tool "${call.name}" was not run: untrusted content is in this research and the call could send data out of it, which a person has to approve, and a research run cannot stop partway through to ask. Do not retry it; continue with the material already gathered.`
      : `Tool "${call.name}" was not run: this account asks before actions like this one, and a research run cannot stop partway through to ask. Only the searches approved on the research plan run, exactly as written. Continue with the material already gathered.`;
  }

  let emittedStatusProgress = '';
  const statusProgress = (phase: ResearchPhase, label: string): string => {
    const progress = phase === 'error' ? 'failed' : phase === 'complete' ? 'completed' : 'running';
    const signature = `${progress}:${label}`;
    if (signature === emittedStatusProgress) return '';
    emittedStatusProgress = signature;
    return eventStream.emit({
      type: 'progress-update',
      progressId: RESEARCH_STATUS_PROGRESS_ID,
      summary: label,
      status: progress,
    });
  };
  const status = (phase: ResearchPhase, label: string): Uint8Array =>
    encoder.encode(
      researchStatusEvent(
        {
          phase,
          label,
          iteration,
          maxIterations,
          searches: totalSearches,
          maxSearches,
          sources: sources.size,
          elapsedMs: now() - startedAt,
          round: gatherRound,
          maxRounds: maxGatherRounds,
          requestId: processed.requestId,
        },
        responseModel,
      ) + statusProgress(phase, label),
    );

  const largeFileTurn = processed.largeFileTurn;
  /**
   * Every research call resends the thread, attached files included, so each
   * one is a step of the turn's file ledger. The step processing already built
   * and charged is sent as is. The step is applied to the thread without the
   * call's own directives, so the ledger's note of files left out lands on a
   * user message the thread keeps, and the rewrite is copied back so later
   * calls start from what the ledger left.
   */
  function chargeLargeFileStep(turnMessages: typeof messages): void {
    if (!largeFileTurn) return;
    if (largeFileTurn.pendingStepAllowance !== undefined) {
      delete largeFileTurn.pendingStepAllowance;
      return;
    }
    const thread = turnMessages.slice(0, messages.length);
    applyAttachmentTurnStep(thread, largeFileTurn);
    thread.forEach((message, index) => {
      messages[index] = message;
      turnMessages[index] = message;
    });
  }

  function attachedFilesSentInPart(turnMessages: typeof messages): boolean {
    if (!largeFileTurn) return false;
    if (largeFileTurn.readingClosed) return true;
    return turnMessages.some((message) =>
      (message.multimodal_content ?? []).some((part) => cardMarkerOf(part)?.partial === true),
    );
  }

  /** Run one provider turn, forwarding per collectTurn rules. */
  async function* runTurn(
    kind: string,
    turnMessages: typeof messages,
    forwardContent: boolean,
    turnOptions: {
      withoutTools?: boolean;
      closingDirective?: () => string;
      searchesLeft?: number;
    } = {},
  ): AsyncGenerator<Uint8Array, ResearchTurn> {
    // Bound accumulated tool-result history so a long multi-round research run can't
    // overflow the model context window (shared with the main tool loop). In place +
    // message-preserving, so tool_call/result pairing stays valid.
    trimToolResultHistory(turnMessages);
    chargeLargeFileStep(turnMessages);
    // Built after the charge, which decides how much of the attached files the
    // directive can say were sent.
    if (turnOptions.closingDirective) {
      turnMessages.push({ role: 'user', content: turnOptions.closingDirective() });
    }
    // The planning and synthesis turns must not search: planning plans the
    // searches the gathering rounds then really run, and the synthesis turn's
    // text is the report itself, so a search or page read there would put the
    // model's narration of it into the report.
    const stepRequest = turnOptions.withoutTools
      ? { ...baseRequest, tools: undefined, messages: turnMessages }
      : {
          ...baseRequest,
          tools:
            turnOptions.searchesLeft === undefined
              ? baseRequest.tools
              : withNativeSearchAllowance(baseRequest.tools, turnOptions.searchesLeft),
          messages: turnMessages,
        };
    const ownDeadline = kind === 'synthesis';
    const operationKey = nextOperationKey(kind);
    const callToCover = {
      step: operationOrdinal,
      // A round is only worth running while the report after it can still be paid for.
      ...(kind === 'synthesis'
        ? {}
        : { keepRoomFor: { ...baseRequest, tools: undefined, messages } }),
      hostedSearches: Math.max(1, turnOptions.searchesLeft ?? 1),
      // What admission allowed holds for the whole run on a plan.
      hasToFinish: true,
    };
    await runHold.readRecordedSpend();
    const hostedToolLimits = await runHold.cover({
      ...callToCover,
      serving: servingProcessed,
      request: { ...stepRequest, model: servingProcessed.llmRequest.model },
    });
    if (hostedToolLimits && !fewerSearchesAnnounced) {
      fewerSearchesAnnounced = true;
      yield encoder.encode(
        eventStream.emit({
          type: 'progress-update',
          progressId: `hosted-tools:${turnId}`,
          ...fewerSearchesNotice(hostedToolLimits),
          status: 'completed',
        }),
      );
    }
    let executed = false;
    let record: ResearchTurnRecord;
    try {
      record = yield* streamWhile((emit) =>
        operations.turn({
          operationKey,
          payload: {
            kind,
            withoutTools: turnOptions.withoutTools === true,
            context: contextDigest(threadShape(stepRequest.messages)),
          },
          execute: async () => {
            executed = true;
            return executeTurn(
              withHostedToolLimits(stepRequest, hostedToolLimits),
              forwardContent,
              emit,
              ownDeadline,
              callToCover,
            );
          },
        }),
      );
    } catch (error) {
      const failedUsage = usageOfFailedResearchTurn(error);
      if (failedUsage) mergeObservedProviderUsage(observedUsage, failedUsage);
      options.onProviderFault?.(!options.signal?.aborted && errorIsProviderFailure(error));
      throw error;
    }
    options.onProviderFault?.(false);
    if (!executed) {
      for (const added of record.sourceAdds) sources.add(added, true);
    }
    mergeObservedProviderUsage(observedUsage, record.usage);
    runHold.noteAnswered(
      servingProcessed,
      { ...stepRequest, model: servingProcessed.llmRequest.model },
      record.usage,
    );
    if (record.searchEvents > 0) untrustedContentInContext = true;
    const servedModel = servingProcessed.chatRequest.model;
    if (servedModel !== announcedServedModel) {
      // The response header named the model the run started on.
      announcedServedModel = servedModel;
      const reason = servingProcessed.fallbackReason;
      yield encoder.encode(
        sseData({
          choices: [
            {
              index: 0,
              delta: {
                [SERVED_MODEL_DELTA_KEY]: { model: servedModel, ...(reason ? { reason } : {}) },
              },
            },
          ],
          model: responseModel,
        }),
      );
    }
    for (const call of record.toolCalls) runToolCallIds.add(call.id);
    const { sourceAdds: _sourceAdds, usage: _usage, ...turn } = record;
    return turn;
  }

  async function executeTurn(
    stepRequest: typeof baseRequest,
    forwardContent: boolean,
    emit: (chunk: Uint8Array) => void,
    ownDeadline: boolean,
    callToCover: Omit<ProviderCallToCover, 'serving' | 'request'>,
  ): Promise<ResearchTurnRecord> {
    const turnUsage = createObservedProviderUsage();
    const stepSink: ToolLoopStepSink = { thinkingBlocks: [], text: '', usage: turnUsage };
    try {
      return await streamTurn(
        stepRequest,
        forwardContent,
        emit,
        stepSink,
        turnUsage,
        ownDeadline,
        callToCover,
      );
    } catch (error) {
      await settleUnreportedTurn(error, stepRequest, stepSink, turnUsage, callToCover.step);
      if (typeof error === 'object' && error !== null) failedTurnUsage.set(error, turnUsage);
      throw error;
    }
  }

  /**
   * A turn that failed before its counts came: what it had used is estimated, and booked as
   * absorbed while the account's day for uncharged turns has room. A call the provider refused
   * has billed nothing.
   */
  async function settleUnreportedTurn(
    error: unknown,
    stepRequest: typeof baseRequest,
    stepSink: ToolLoopStepSink,
    turnUsage: ObservedProviderUsage,
    step: number,
  ): Promise<void> {
    const written = (stepSink.thinkingText ?? '') + stepSink.text;
    const answered = stepSink.openingUsage !== undefined || written.length > 0;
    if (
      turnUsage.providerCalls > 0 ||
      !processed.managedUsage ||
      (!answered && !providerAttemptWasAbandoned(error, options.signal))
    ) {
      return;
    }
    const model = servingProcessed.llmRequest.model;
    const pricing = { provider: servingProcessed.provider, model };
    const usage = {
      ...(stepSink.openingUsage ?? {
        inputTokens: estimateManagedPromptTokens({ ...stepRequest, model }),
      }),
      outputTokens: estimateTokens(written, model),
      tokenSource: 'estimated' as const,
    };
    const estimated = createObservedProviderUsage();
    accumulateObservedProviderUsage(estimated, usage, pricing);
    const attemptRef = `research:${step}`;
    const uncharged = await ungivenStepStaysUncharged(processed, {
      attemptRef,
      costMicrousd: observedProviderCostMicrousd(estimated, pricing),
      neverCharged: !options.signal?.aborted && errorIsProviderFailure(error),
    });
    if (uncharged) {
      await recordAbandonedProviderAttempt({
        reservation: processed.managedUsage,
        attemptRef,
        usage,
        pricing,
      });
    } else {
      mergeObservedProviderUsage(turnUsage, estimated);
    }
  }

  async function streamTurn(
    stepRequest: typeof baseRequest,
    forwardContent: boolean,
    emit: (chunk: Uint8Array) => void,
    stepSink: ToolLoopStepSink,
    turnUsage: ObservedProviderUsage,
    ownDeadline: boolean,
    callToCover: Omit<ProviderCallToCover, 'serving' | 'request'>,
  ): Promise<ResearchTurnRecord> {
    const sourceAdds: ResearchSourceEntry[] = [];
    // Rotate to the resolver's next managed-failover candidate when the provider fails on an availability-class error, and
    // thread the client's AbortSignal into every attempt. The rotation point is
    // `startProviderStream`'s first-chunk peek inside `buildToolLoopStream`,
    // which throws before any byte of this turn reaches the client, so a failed
    // attempt can never leak partial text. Research turns carry the url_fetch
    // tool definition, so `createFailoverPlan` keeps rotation within the same
    // provider by construction.
    // The gathering budget bounds the searching, not the writing: nested under
    // it, a run that spent its budget searching left the report one second.
    const runStreamMs = ownDeadline
      ? PROVIDER_STREAM_DEADLINE_MS
      : nestedDeadlineMs(PROVIDER_STREAM_DEADLINE_MS, budgetMs, now() - startedAt);
    const streamMs = options.invocation
      ? Math.min(
          runStreamMs,
          nestedDeadlineMs(
            runStreamMs,
            options.invocation.deadlineMs,
            now() - options.invocation.startedAtMs,
          ),
        )
      : runStreamMs;
    const firstTokenMs = nestedDeadlineMs(
      firstTokenDeadlinesFor(servingProcessed.llmRequest.model, servingProcessed.llmRequest.effort)
        .providerMs,
      streamMs,
      0,
    );
    const armed = armProviderDeadlines(
      {
        firstTokenMs,
        streamMs,
        model: servingProcessed.llmRequest.model,
      },
      options.signal,
    );

    let stream: ReadableStream;
    const turnStartedAtMs = now();
    let sameRouteTries = 1;
    const countedBefore = countFailuresOncePerStep();
    try {
      for (;;) {
        const attempt = servingProcessed;
        try {
          stream = await buildToolLoopStream(
            attempt.provider.toLowerCase(),
            attempt,
            {
              ...stepRequest,
              messages:
                attempt === processed
                  ? stepRequest.messages
                  : retargetMessagesToModel(
                      stepRequest.messages,
                      processed,
                      attempt.chatRequest.model,
                    ),
              model: attempt.llmRequest.model,
              effort: attempt.llmRequest.effort,
              thinking: attempt.llmRequest.thinking,
            },
            responseModel,
            stepSink,
            armed.signal,
          );
          break;
        } catch (error) {
          const failure = armed.expiry() ?? error;
          const alreadyObserved = countedBefore(
            { provider: attempt.provider, model: attempt.llmRequest.model },
            failure,
          );
          const nextAttempt = options.failover?.next(failure, { alreadyObserved });
          if (!nextAttempt) {
            // The one first-token timer runs on through the waits, so it is the room they have.
            const roomMs = firstTokenMs - (now() - turnStartedAtMs);
            const askAgain =
              armed.expiry() === undefined &&
              (await waitForSameRoute(error, { attempt: sameRouteTries, roomMs }, armed.signal));
            if (!askAgain) throw failure;
            sameRouteTries += 1;
            continue;
          }
          servingProcessed = nextAttempt.processed;
          // The route it moves to may be dearer than the one that was held for.
          await runHold.cover({
            ...callToCover,
            serving: servingProcessed,
            request: { ...stepRequest, model: servingProcessed.llmRequest.model },
          });
        }
      }
    } catch (error) {
      armed.release();
      throw error;
    }
    armed.markFirstToken();
    const gen = collectTurn(
      stream,
      recordingAggregator(sources, sourceAdds),
      forwardContent,
      userQuery,
      new Set([...runToolCallIds, ...toolCallIdsIn(stepRequest.messages)]),
      (delta) => eventStream.emit({ type: 'text-delta', delta }),
    );
    try {
      while (true) {
        const next = await gen.next().catch((error: unknown) => {
          throw armed.expiry() ?? error;
        });
        if (next.done) {
          // Unit-test streams and any future bridge that cannot expose
          // canonical StreamChunk usage still get a wire-level fallback. Do
          // not add it when the canonical sink already recorded this call.
          if (
            turnUsage.providerCalls === 0 &&
            (next.value.promptTokens > 0 || next.value.completionTokens > 0)
          ) {
            accumulateObservedProviderUsage(
              turnUsage,
              {
                inputTokens: next.value.promptTokens,
                outputTokens: next.value.completionTokens,
              },
              {
                provider: servingProcessed.provider,
                model: servingProcessed.chatRequest.model,
              },
            );
          }
          return {
            ...next.value,
            // Same fallback shape as the usage reconciliation above: prefer the
            // assembler's canonical capture, fall back to parsing the wire text
            // for streams that cannot fill the sink.
            canonicalText: stepSink.text || stripThinkingTags(next.value.text),
            thinkingBlocks: stepSink.thinkingBlocks,
            ...(stepSink.blockOrder ? { blockOrder: stepSink.blockOrder } : {}),
            sourceAdds,
            usage: turnUsage,
          };
        }
        emit(encoder.encode(next.value));
      }
    } finally {
      armed.release();
      void gen.return(undefined as never).catch(() => {});
    }
  }

  async function runToolOperation(
    call: ResearchToolCall,
    operationKey: string,
    turnToCommit: Promise<void>,
    execute: (
      sourceAdds: ResearchSourceEntry[],
      turnToCommit: Promise<void>,
    ) => Promise<ResearchToolRecord>,
  ): Promise<ResearchToolRecord> {
    let executed = false;
    const record = await operations.tool({
      operationKey,
      payload: { name: call.name, args: call.args },
      execute: () => {
        executed = true;
        return execute([], turnToCommit);
      },
    });
    if (!executed) {
      await turnToCommit;
      for (const added of record.sourceAdds) sources.add(added, true);
    }
    if (record.readsUntrustedContent) untrustedContentInContext = true;
    if (record.usageLimit) {
      const { message, status: httpStatus, code, limitContext } = record.usageLimit;
      const refusal = new ManagedUsageRequestError(message, httpStatus, code);
      refusal.limitContext = limitContext;
      searchRefusals.push(refusal);
    }
    return record;
  }

  /**
   * Execute one batch of tool calls a gathering turn emitted: append the
   * assistant tool_call turn + a tool result for EVERY call (providers reject
   * dangling tool_calls) to `turnMessages`, stream the tool timeline/result
   * events, and dedupe every page and search result INTO the shared
   * SourceAggregator so they join the same cumulative x_search_results list
   * (stable positions) as the provider-native search results.
   *
   * Every call gets an honest result: names this loop never offered and
   * over-budget calls get an explicit error result the model can react to.
   */
  async function* runToolCalls(
    calls: ResearchToolCall[],
    turn: ResearchTurn,
    turnMessages: ProcessedRequest['llmRequest']['messages'],
    roundCounts: ResearchRoundCounts,
  ): AsyncGenerator<Uint8Array, boolean> {
    // Anthropic extended-thinking continuity, mirroring runToolLoop: when
    // this turn produced signed thinking blocks, replay them ahead of the
    // tool_use blocks and use the TAG-FREE text, so the follow-up request
    // neither drops the signature nor double-represents reasoning as literal
    // `<thinking>` text. Strictly gated on signed blocks: every other provider
    // and every thinking-disabled turn pushes exactly what it pushed before.
    const assistantMessage: ProcessedRequest['llmRequest']['messages'][number] = {
      role: 'assistant',
      ...replayedAssistantStep(turn, turn.text),
      tool_calls: calls.map((c) => ({
        id: c.id,
        type: 'function' as const,
        function: { name: c.name, arguments: JSON.stringify(c.args) },
      })) as unknown[],
    };
    turnMessages.push(assistantMessage);

    await refreshConnectorPermissions();
    const refusals = new Map(
      calls
        .filter(
          (call) =>
            (runtimeSearchAvailable && isWebSearchTool(call.name)) || isUrlFetchTool(call.name),
        )
        .map(
          (call) => [call.id, researchCallRefusal(call, gateResearchCall(call, calls))] as const,
        ),
    );

    const runConcurrently = boundedConcurrency(maxParallelToolCalls);
    const parallelGroup =
      calls.length > 1 && maxParallelToolCalls > 1
        ? `research:${iteration}:${calls[0]!.id}`
        : undefined;
    let previousCommitted: Promise<void> = Promise.resolve();
    const launch = (
      kind: 'search' | 'fetch',
      call: ResearchToolCall,
      execute: (
        sourceAdds: ResearchSourceEntry[],
        turnToCommit: Promise<void>,
      ) => Promise<ResearchToolRecord>,
    ): Promise<ResearchToolRecord> => {
      const operationKey = nextOperationKey(kind);
      const turnToCommit = previousCommitted;
      let committed!: () => void;
      previousCommitted = new Promise<void>((resolve) => {
        committed = resolve;
      });
      const pending = runConcurrently(async () => {
        try {
          return await runToolOperation(call, operationKey, turnToCommit, execute);
        } finally {
          committed();
        }
      });
      pending.catch(() => undefined);
      return pending;
    };
    const outcomes: Array<{
      call: ResearchToolCall;
      kind: 'search' | 'fetch' | null;
      result: Promise<ResearchToolRecord> | { content: string };
    }> = [];

    for (const call of calls) {
      if (yield* flushCancellationIfRequested()) return true;
      let content: string;
      let isError: boolean;
      const refusal = refusals.get(call.id);

      if (refusal) {
        content = await applyToolResultSecretPolicy(_billing.userId, call.name, refusal);
        isError = true;
        yield encoder.encode(toolResultEvent(call.id, call.name, content, isError, responseModel));
      } else if (runtimeSearchAvailable && isWebSearchTool(call.name)) {
        const runBudgetReached = totalSearches + roundCounts.searches >= maxSearches;
        const searchBudgetReached =
          runBudgetReached || roundCounts.searches >= WEB_SEARCH_MAX_CALLS_PER_TURN;
        const plannedQueries = plan
          .filter((step) => step.id.startsWith('plan-'))
          .map((step) => searchOf(step));
        const rewritesBefore = rewriteBudget.used;
        const rewriteAdmitted =
          searchBudgetReached ||
          rewriteBudget.admit(
            typeof call.args['query'] === 'string' ? call.args['query'] : '',
            plannedQueries,
          );
        if (!searchBudgetReached && (rewriteBudget.used > rewritesBefore || !rewriteAdmitted)) {
          logger.info(
            { rewrites: rewriteBudget.used, maxQueryRewrites, admitted: rewriteAdmitted },
            '[research-loop] search rewrote a planned query',
          );
        }
        if (searchBudgetReached) {
          content = await applyToolResultSecretPolicy(
            _billing.userId,
            call.name,
            webSearchBudgetExhaustedMessage(
              runBudgetReached ? maxSearches : WEB_SEARCH_MAX_CALLS_PER_TURN,
            ),
          );
          isError = true;
          yield encoder.encode(
            toolResultEvent(call.id, call.name, content, isError, responseModel),
          );
        } else if (!rewriteAdmitted) {
          content = await applyToolResultSecretPolicy(
            _billing.userId,
            call.name,
            queryRewriteBudgetExhaustedMessage(maxQueryRewrites),
          );
          isError = true;
          yield encoder.encode(
            toolResultEvent(call.id, call.name, content, isError, responseModel),
          );
        } else {
          roundCounts.searches += 1;
          // Deep research runs unattended and searches in bulk, so its calls
          // are charged at the rate card rather than included.
          yield encoder.encode(
            loopToolStatusEvent(call, 'running', responseModel, call.args, parallelGroup),
          );
          const record = launch('search', call, async (sourceAdds, turnToCommit) => {
            const switchedOff = await researchSwitchRefusal(call.name);
            if (switchedOff) return { ...switchedOff, sourceAdds };
            const searchCharge = await admitResearchSearch(call.id);
            if (!searchCharge.admitted) {
              return {
                content: await applyToolResultSecretPolicy(
                  _billing.userId,
                  call.name,
                  searchCharge.message,
                ),
                isError: true,
                sourceAdds,
                readsUntrustedContent: false,
                outcome: 'refused',
                ...(searchCharge.usageLimit ? { usageLimit: searchCharge.usageLimit } : {}),
              };
            }
            const searchMode = await webSearchModeFor('research');
            const outcome = await executeWebSearch(call.args, {
              mode: searchMode,
              domainPolicy,
              userMessage: researchQuestion,
              ...toolCallSignalOption(),
            });
            await settlePerplexitySearchCall({
              userId: _billing.userId,
              organizationId: processed.organizationId ?? null,
              admission: searchCharge.admission,
              mode: searchMode,
              billableCalls: outcome.billableCalls,
              answered: outcome.ok,
              turnRef: turnId,
              callRef: call.id,
              surface: processed.chatSurface,
              attribution: processed.managedUsage?.attribution,
              db: researchScopedDb(),
            });
            await turnToCommit;
            if (outcome.ok) {
              const fetched = webSearchResultsToFetchedSources(outcome);
              const ranked = rankSources(
                fetched.map((result) => ({
                  ...result,
                  ...(result.date ? { publishedDate: result.date } : {}),
                  ...(publisherFromTitle(result.title)
                    ? { publisher: publisherFromTitle(result.title) }
                    : {}),
                })),
                { queryText: outcome.query },
              );
              const recorder = recordingAggregator(sources, sourceAdds);
              for (const { originalIndex } of ranked) recorder.add(fetched[originalIndex]!);
            }
            return {
              content: await applyToolResultSecretPolicy(
                _billing.userId,
                call.name,
                formatWebSearchResultForModel(outcome, (url) => sources.positionOf(url)),
              ),
              isError: !outcome.ok,
              sourceAdds,
              readsUntrustedContent: outcome.ok,
              outcome: 'ran',
            };
          });
          outcomes.push({ call, kind: 'search', result: record });
          continue;
        }
      } else if (!isUrlFetchTool(call.name)) {
        content = await applyToolResultSecretPolicy(
          _billing.userId,
          call.name,
          `Tool "${call.name}" is not available in research mode.`,
        );
        isError = true;
        yield encoder.encode(toolResultEvent(call.id, call.name, content, isError, responseModel));
      } else if (
        totalFetches >= MAX_RESEARCH_FETCHES ||
        roundCounts.fetches >= MAX_RESEARCH_FETCHES_PER_ROUND
      ) {
        content = await applyToolResultSecretPolicy(
          _billing.userId,
          call.name,
          'Fetch budget for this research run is exhausted; continue with the material already gathered.',
        );
        isError = true;
        yield encoder.encode(toolResultEvent(call.id, call.name, content, isError, responseModel));
      } else if (!researchDomainAllowed(domainPolicy, String(call.args?.['url'] ?? ''))) {
        content = await applyToolResultSecretPolicy(
          _billing.userId,
          call.name,
          'That page is outside the sites this research run was restricted to; it was not read.' +
            ' Continue with sites the restriction allows.',
        );
        isError = true;
        yield encoder.encode(loopToolStatusEvent(call, 'failed', responseModel));
        yield encoder.encode(toolResultEvent(call.id, call.name, content, isError, responseModel));
      } else {
        totalFetches += 1;
        roundCounts.fetches += 1;
        yield encoder.encode(
          loopToolStatusEvent(call, 'running', responseModel, call.args, parallelGroup),
        );
        const record = launch('fetch', call, async (sourceAdds, turnToCommit) => {
          const switchedOff = await researchSwitchRefusal(call.name);
          if (switchedOff) return { ...switchedOff, sourceAdds };
          const outcome = await executeUrlFetch(call.args, {
            maxContentChars: RESEARCH_FETCH_MAX_CONTENT_CHARS,
            domainPolicy,
            ...toolCallSignalOption(),
          });
          await turnToCommit;
          if (outcome.ok) {
            recordingAggregator(sources, sourceAdds).add({
              url: outcome.url,
              title: outcome.title,
              ...(outcome.snippet ? { snippet: outcome.snippet } : {}),
              ...(outcome.date ? { date: outcome.date } : {}),
            });
          }
          return {
            content: await applyToolResultSecretPolicy(
              _billing.userId,
              call.name,
              outcome.ok
                ? fenceFetchedPage(outcome.url, outcome.title, outcome.content)
                : `Fetch failed (${outcome.errorCode}): ${outcome.error}`,
            ),
            isError: !outcome.ok,
            sourceAdds,
            readsUntrustedContent: outcome.ok,
            outcome: 'ran',
          };
        });
        outcomes.push({ call, kind: 'fetch', result: record });
        continue;
      }

      outcomes.push({ call, kind: null, result: { content } });
    }

    for (const { call, kind, result } of outcomes) {
      let content: string;
      if (result instanceof Promise) {
        const record = await result;
        content = record.content;
        if (kind === 'search') {
          const query = typeof call.args['query'] === 'string' ? call.args['query'] : '';
          (record.isError ? roundCounts.unanswered : roundCounts.answered).push(query);
          if (record.isError) {
            roundCounts.unansweredNote =
              record.outcome === 'ran' ? SEARCH_FAILED_NOTE : SEARCH_NOT_RUN_NOTE;
          }
        }
        if (kind === 'fetch' || record.outcome === 'ran') {
          yield encoder.encode(
            loopToolStatusEvent(call, record.isError ? 'failed' : 'completed', responseModel),
          );
        }
        yield encoder.encode(
          toolResultEvent(call.id, call.name, content, record.isError, responseModel),
        );
      } else {
        content = result.content;
      }
      turnMessages.push({ role: 'tool', content, tool_call_id: call.id });
    }
    return false;
  }

  /** Puts the file search on the plan and tells the report writer when it gave nothing. */
  async function* reportFileSearch(outcome: ResearchFileOutcome): AsyncGenerator<Uint8Array, void> {
    const stamp = new Date(now()).toISOString();
    const note = researchFileOutcomeNote(outcome);
    const firstPending = plan.findIndex((step) => step.status === 'pending');
    plan.splice(firstPending === -1 ? plan.length : firstPending, 0, {
      id: uniqueStepId(plan, 'saved-files'),
      type: 'read',
      description: 'Search your files',
      status: outcome === 'failed' || outcome === 'temporary_chat' ? 'failed' : 'completed',
      startedAt: stamp,
      completedAt: stamp,
      sourcesConsulted: options.fileSources?.length ?? 0,
      ...(note ? { note } : {}),
    });
    const prompt = researchFileOutcomePrompt(outcome);
    if (prompt) messages.push({ role: 'user', content: prompt });
    yield planEvent();
  }

  async function* readConnectedApps(queries: readonly string[]): AsyncGenerator<Uint8Array, void> {
    if (!options.readConnectorSources) return;
    const placeholderId = uniqueStepId(plan, 'connected-apps');
    const firstPending = plan.findIndex((step) => step.status === 'pending');
    const insertAt = firstPending === -1 ? plan.length : firstPending;
    plan.splice(insertAt, 0, {
      id: placeholderId,
      type: 'read',
      description: 'Search your connected apps',
      status: 'pending',
    });
    markPlanSteps([placeholderId], 'running');
    yield planEvent();
    yield status('searching', 'Searching your connected apps');

    let reads: readonly ResearchConnectorRead[];
    try {
      reads = await options.readConnectorSources(queries);
    } catch (error) {
      logger.warn(
        {
          requestId: processed.requestId,
          error: error instanceof Error ? error.message : String(error),
        },
        '[research-loop] connected apps could not be searched; the run continues on the web',
      );
      markPlanSteps([placeholderId], 'failed');
      for (const step of plan) {
        if (step.id === placeholderId) step.note = 'The connected apps could not be searched.';
      }
      messages.push({
        role: 'user',
        content:
          'The connected apps the user chose as sources for this research could not be searched. Say so in the report rather than substituting a web result for them.',
      });
      yield planEvent();
      return;
    }

    // The journal has no event for a step that leaves the plan, so this one ends there first.
    const answered = reads.some((read) => read.outcome === 'read' || read.outcome === 'partial');
    markPlanSteps([placeholderId], answered || reads.length === 0 ? 'completed' : 'failed');
    yield encoder.encode(planProgress());

    const completedAt = new Date(now()).toISOString();
    const placeholder = plan.findIndex((step) => step.id === placeholderId);
    const startedAt = plan[placeholder]?.startedAt ?? completedAt;
    plan.splice(placeholder, 1);
    const readSteps: ResearchStep[] = [];
    for (const read of reads) {
      let added = 0;
      for (const source of read.sources) if (sources.add(source, true)) added += 1;
      const note = researchConnectorOutcomeNote(read);
      readSteps.push({
        id: uniqueStepId([...plan, ...readSteps], `connector-${read.connectorId}`),
        type: 'read',
        description: `Search ${read.label}`,
        status: read.outcome === 'read' ? 'completed' : 'failed',
        startedAt,
        completedAt,
        durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)),
        sourcesConsulted: added,
        ...(note ? { note } : {}),
      });
    }
    plan.splice(placeholder, 0, ...readSteps);

    const prompt = researchConnectorSourcesPrompt(reads);
    if (prompt) messages.push({ role: 'user', content: prompt });
    if (reads.some((read) => read.sources.length > 0)) {
      sensitiveSourceAvailable = true;
      untrustedContentInContext = true;
    }
    yield planEvent();
    const gathered = sources.toSearchResultsEvent(responseModel);
    if (gathered) yield encoder.encode(gathered);
  }

  async function* noteGuidance(guidance: string): AsyncGenerator<Uint8Array, void> {
    const stamp = new Date(now()).toISOString();
    const firstPending = plan.findIndex((step) => step.status === 'pending');
    plan.splice(firstPending === -1 ? plan.length : firstPending, 0, {
      id: uniqueStepId(plan, 'guidance'),
      type: 'analyze',
      description: guidance.slice(0, MAX_PLAN_QUERY_CHARS),
      status: 'completed',
      startedAt: stamp,
      completedAt: stamp,
    });
    messages.push({ role: 'user', content: guidanceNote(guidance) });
    yield planEvent();
  }

  async function* applyGuidance(guidance: string): AsyncGenerator<Uint8Array, void> {
    yield* noteGuidance(guidance);
    if (!planningTurnEnabled || !continuingRun) return;

    iteration = Math.max(iteration, 1);
    yield status('planning', 'Updating the plan to follow your guidance');
    try {
      const completedQueries = plan
        .filter((step) => step.type === 'search' && step.status === 'completed')
        .map((step) => searchOf(step));
      const replanTurn = yield* runTurn(
        'replan',
        [
          ...messages,
          {
            role: 'user',
            content: replanDirective(
              completedQueries,
              pendingPlannedQueries().map((step) => searchOf(step)),
            ),
          },
        ],
        false,
        { withoutTools: true },
      );
      const queries = parsePlanQueries(replanTurn.canonicalText).filter(
        (query) =>
          !completedQueries.some((completed) => completed.toLowerCase() === query.toLowerCase()),
      );
      if (queries.length === 0) {
        logger.warn(
          { provider: processed.provider, requestId: processed.requestId },
          '[research-loop] guidance produced no parseable queries; the plan is unchanged',
        );
        return;
      }
      const replaced = new Set(pendingPlannedQueries().map((step) => step.id));
      const firstNumber = nextPlanStepNumber(plan);
      for (let index = plan.length - 1; index >= 0; index--) {
        if (replaced.has(plan[index]!.id)) plan.splice(index, 1);
      }
      plan.push(
        ...queries.map((query, index) => ({
          id: `plan-${firstNumber + index}`,
          type: 'search' as const,
          description: query,
          status: 'pending' as const,
        })),
      );
      yield planEvent();
    } catch (err) {
      logger.error(
        {
          provider: processed.provider,
          error: err instanceof Error ? err.message : String(err),
        },
        '[research-loop] guidance could not re-plan the run; the plan is unchanged',
      );
    }
  }

  async function* applySteers(replan: boolean): AsyncGenerator<Uint8Array, void> {
    for (const steer of await takeSteers()) {
      yield encoder.encode(
        eventStream.emit({
          type: 'progress-update',
          progressId: cloudAgentRunSteerProgressId(steer.id),
          summary: STEER_RECEIVED_SUMMARY,
          detail: steer.text,
          status: 'completed',
        }),
      );
      yield* replan ? applyGuidance(steer.text) : noteGuidance(steer.text);
    }
  }

  try {
    if (yield* flushCancellationIfRequested()) return;

    if (!nativeSearchAvailable && !runtimeSearchAvailable) {
      const unavailableMessage =
        "Deep research needs web search, and this model can't search right now. Pick another model or try again later.";
      logger.warn(
        { provider: processed.provider, requestId: processed.requestId },
        '[research-loop] no web search available on the serving route',
      );
      yield status('error', 'No web search was available on this route');
      yield encoder.encode(
        sseData({
          choices: [{ delta: { content: unavailableMessage }, index: 0 }],
          model: responseModel,
        }),
      );
      await persistRun('failed', '', 'No web search was available on the serving route.');
      yield encoder.encode(eventStream.emit({ type: 'stop', reason: 'error' }));
      yield encoder.encode(sseDone());
      return;
    }

    if (resume) {
      yield status('searching', 'Continuing the research');
      yield planEvent();
      const carried = sources.toSearchResultsEvent(responseModel);
      if (carried) yield encoder.encode(carried);
    } else {
      yield status('planning', 'Planning research');

      for (const step of plan) {
        if (step.type === 'analyze' && step.status === 'completed') {
          messages.push({ role: 'user', content: guidanceNote(step.description) });
        }
      }
      if (resumingRun) {
        messages.push({ role: 'user', content: resumeContextNote(carriedQueries, sources) });
      }
      if (options.guidance?.trim()) {
        if (yield* flushCancellationIfRequested()) return;
        yield* applyGuidance(options.guidance.trim());
        if (yield* flushCancellationIfRequested()) return;
      }

      // ── Planning turn ──
      // One tool-free model call that commits to the searches this run will make.
      // Its output becomes the `x_research_plan` queue the user watches. A failed
      // or unparseable plan is NEVER fatal and is never guessed at: the run falls
      // back to showing the round it actually executes.
      if (planningTurnEnabled && !continuingRun) {
        iteration = 1;
        try {
          if (yield* flushCancellationIfRequested()) return;
          const mayAsk = !options.guidance?.trim();
          const planMessages: typeof messages = [
            ...messages,
            { role: 'user', content: planningDirective(carriedQueries, mayAsk) },
          ];
          let planTurn = yield* runTurn('plan', planMessages, false, { withoutTools: true });
          if (yield* flushCancellationIfRequested()) return;
          const readPlan = (text: string) => ({
            entries: parsePlanEntries(text),
            clarify: mayAsk
              ? parsePlanClarify(text, { requestId: processed.requestId, userMessage: userQuery })
              : [],
          });
          let read = readPlan(planTurn.canonicalText);
          const placeholdersIn = (entries: readonly PlanEntry[]): string[] =>
            entries.flatMap((entry) =>
              [entry.step, entry.search].flatMap((text) => text.match(PLAN_PLACEHOLDER) ?? []),
            );
          if (mayAsk && read.clarify.length === 0 && placeholdersIn(read.entries).length > 0) {
            planTurn = yield* runTurn(
              'plan',
              [
                ...planMessages,
                { role: 'assistant', content: planTurn.canonicalText },
                {
                  role: 'user',
                  content: placeholderDirective([...new Set(placeholdersIn(read.entries))]),
                },
              ],
              false,
              { withoutTools: true },
            );
            if (yield* flushCancellationIfRequested()) return;
            read = readPlan(planTurn.canonicalText);
            if (read.clarify.length === 0 && placeholdersIn(read.entries).length > 0) {
              read = { ...read, clarify: [PLAN_FOCUS_QUESTION] };
            }
          }
          planQuestions = parsePlanQuestions(planTurn.canonicalText);
          planClarify = read.clarify;
          const returnedQuestions = parsePlanObject(planTurn.canonicalText)?.['questions'];
          logger.debug(
            {
              requestId: processed.requestId,
              questionsReturned: Array.isArray(returnedQuestions) ? returnedQuestions.length : 0,
              questionsKept: planClarify.length,
              mayAsk,
            },
            '[research-loop] planning questions',
          );
          planTitle = parsePlanTitle(planTurn.canonicalText);
          const entries = read.entries.filter(
            (entry) =>
              !planEntryHasPlaceholder(entry) &&
              !carriedQueries.some(
                (carried) => carried.toLowerCase() === entry.search.toLowerCase(),
              ),
          );
          const queries = entries.map((entry) => entry.search);
          const firstNumber = nextPlanStepNumber(plan);
          for (const [index, entry] of entries.entries()) {
            plan.push({
              id: `plan-${firstNumber + index}`,
              type: 'search',
              description: entry.step,
              ...(entry.step !== entry.search ? { query: entry.search } : {}),
              status: 'pending',
            });
          }
          if (queries.length === 0) {
            logger.warn(
              { provider: processed.provider, requestId: processed.requestId },
              '[research-loop] planning turn produced no parseable queries',
            );
          }
        } catch (err) {
          if (yield* flushCancellationIfRequested()) return;
          if (err instanceof ManagedUsageRequestError) {
            yield* stopAtUsageLimit(err, []);
            return;
          }
          logger.error(
            {
              provider: processed.provider,
              error: err instanceof Error ? err.message : String(err),
            },
            '[research-loop] planning turn failed; continuing without a query plan',
          );
        }
      }

      // ── Approval gate ──
      // The plan is the user's to accept: searching costs their budget, so the
      // run stops here and the client re-sends the approved steps as
      // `research_resume`.
      //
      // This gate must not fail open, so it does not require a parsed plan: a
      // budget too small to afford a planning turn, or a planning turn whose
      // output did not parse into steps, would otherwise reach the network with
      // approval still outstanding and spend the user's budget on searches they
      // never saw.
      //
      // When there is nothing to show, the run still stops and says so. The user
      // decides whether to proceed blind; the loop does not decide for them.
      if (options.requirePlanApproval && !continuingRun) {
        if (pendingPlanStepIds().length === 0) {
          plan.push({
            id: `plan-${nextPlanStepNumber(plan)}`,
            type: 'search',
            description: 'Search for sources on this question',
            status: 'pending',
          });
        }
        awaitingApproval = true;
        options.onPlanProposed?.({
          steps: plan.map((step) => ({ ...step })),
          runConfig: { sources: sourceSelection, deliverable },
          questions: planQuestions,
          clarify: planClarify,
          ...(planTitle ? { title: planTitle } : {}),
          ...(processed.researchRunId ? { runId: processed.researchRunId } : {}),
        });
        yield encoder.encode(
          researchPlanEvent(
            plan,
            responseModel,
            { sources: sourceSelection, deliverable },
            planQuestions,
            { ...(planTitle ? { title: planTitle } : {}), clarify: planClarify },
            processed.researchRunId,
          ) + planProgress(),
        );
        yield status('awaiting_approval', 'Review the plan to start searching');
        yield encoder.encode(eventStream.emit({ type: 'lifecycle', phase: 'paused' }));
        yield encoder.encode(eventStream.emit({ type: 'stop', reason: 'end-turn' }));
        yield encoder.encode(sseDone());
        return;
      }
    }

    let cutShortReason: string | null = resume?.cutShortReason ?? null;
    /**
     * The real provider error from the last gathering round that threw.
     *
     * A round-1 failure reports the upstream message verbatim and stops. A
     * failure in round 2+ lets the loop keep the partial material and run
     * synthesis anyway, so the cause is kept here: when synthesis also comes
     * back empty, the failure branch names the real error (a credit balance too
     * low to call the provider, say) instead of blaming an empty report and
     * suggesting a retry that cannot succeed.
     */
    let lastTurnError: string | null = resume?.lastTurnError ?? null;

    /** Sources this round added that the run did not already hold. */
    const newSourcesPerRound: number[] = [...(resume?.newSourcesPerRound ?? [])];

    const handOffIfDue = async (
      stage: ResearchLoopCheckpoint['stage'],
      round: number,
      afterMs: number,
    ): Promise<boolean> => {
      const invocation = options.invocation;
      if (!invocation || now() - invocation.startedAtMs < afterMs) return false;
      await invocation.onCheckpoint({
        stage,
        round,
        iteration,
        startedAtMs: startedAt,
        nextEventSequence: eventStream.nextSequence(),
        nextOperationOrdinal: operationOrdinal,
        plan: plan.map((step) => ({ ...step })),
        sources: sources.list().map(({ position: _position, ...entry }) => entry),
        messages: messages.map((message) => ({ ...message })),
        totalSearches,
        totalFetches,
        rewritesUsed: rewriteBudget.used,
        newSourcesPerRound: [...newSourcesPerRound],
        cutShortReason,
        lastTurnError,
        sensitiveSourceAvailable,
        untrustedContentInContext,
        toolCallIds: checkpointToolCallIds(runToolCallIds, toolCallIdsIn(messages)),
      });
      handedOff = true;
      return true;
    };

    const firstRound = resume?.round ?? 1;
    if (resume?.stage !== 'synthesis') {
      // ── Gathering rounds ──
      for (let round = firstRound; round <= maxGatherRounds; round++) {
        if (
          round > firstRound &&
          (await handOffIfDue('gathering', round, options.invocation?.handOffAfterMs ?? 0))
        ) {
          return;
        }
        if (yield* pauseIfRequested()) return;
        const shortfall = round > firstRound ? await readNextRoundShortfall() : null;
        if (shortfall) {
          cutShortReason = `the ${shortfall === 'credits' ? 'credits' : 'usage'} left would not cover another round of searching`;
          break;
        }
        yield* applySteers(true);
        if (yield* flushCancellationIfRequested()) return;
        iteration = planningTurnEnabled ? round + 1 : round;
        gatherRound = round;
        if (round === 1 && options.fileOutcome) yield* reportFileSearch(options.fileOutcome);
        if (round === 1 && options.readConnectorSources) {
          if (yield* flushCancellationIfRequested()) return;
          const plannedQueries = pendingPlannedQueries().map((step) => searchOf(step));
          yield* readConnectedApps(plannedQueries.length > 0 ? plannedQueries : [userQuery]);
        }
        const sourcesBeforeRound = sources.size;

        // Plan bookkeeping. Round 1 executes the planned queries as one batch:
        // provider-native search does not attribute results back to an individual
        // query, so per-query completion cannot be observed and is not claimed.
        // the batch moves together. Later rounds are gap-filling work the plan did
        // not contain, so each appends its own honest step.
        let roundStepIds: string[];
        if (round === 1) {
          if (plan.every((step) => step.status !== 'pending')) {
            plan.push({
              id: uniqueStepId(plan, `round-${round}`),
              type: 'search',
              description: resumingRun
                ? 'Follow-up searches to close remaining gaps'
                : 'Initial web searches',
              status: 'pending',
            });
          }
          roundStepIds = pendingPlanStepIds();
        } else if (pendingPlannedQueries().length > 0) {
          // The plan still owes searches, so this round is those searches rather
          // than free-form gap filling. This is what makes the stop rule
          // plan-driven: the loop keeps returning to the plan until every query
          // has been run or dropped on the record.
          roundStepIds = pendingPlannedQueries().map((step) => step.id);
        } else {
          const followUpStepId = uniqueStepId(plan, `round-${round}`);
          plan.push({
            id: followUpStepId,
            type: 'search',
            description: `Follow-up searches to close remaining gaps (round ${round})`,
            status: 'pending',
          });
          roundStepIds = [followUpStepId];
        }
        markPlanSteps(roundStepIds, 'running');
        yield planEvent();

        yield status(
          'searching',
          round === 1 ? 'Searching the web' : `Searching the web (round ${round})`,
        );
        yield encoder.encode(toolStatusEvent('running', responseModel, round));

        let turn: ResearchTurn;
        let roundSearchEvents = 0;
        /** Searches this round that brought an answer back; one that failed covers nothing. */
        let roundAnsweredSearches = 0;
        /** Searches this round that a provider ran in its own tool and that failed. */
        let roundFailedHostedSearches = 0;
        const countHostedSearches = ({ hostedSearches, searchEvents }: ResearchTurn): void => {
          roundAnsweredSearches += hostedSearches?.answered ?? searchEvents;
          roundFailedHostedSearches += hostedSearches?.failed ?? 0;
        };
        /** Queries the loop itself issued this round, when the model has no native search. */
        let roundAnsweredQueries: string[] = [];
        let roundUnansweredQueries: string[] = [];
        let roundUnansweredNote: string | null = null;
        try {
          if (yield* flushCancellationIfRequested()) return;
          // Directives ride as 'user' turns: several providers (e.g. Google)
          // only honor the FIRST system message and silently drop the rest, so
          // a trailing system directive would never reach the model.
          const turnMessages: typeof messages = [
            ...messages,
            {
              role: 'user',
              content: gatheringDirective(
                round,
                maxGatherRounds,
                sources,
                fetchAvailable,
                runtimeSearchAvailable,
                plan
                  .filter((step) => roundStepIds.includes(step.id) && step.id.startsWith('plan-'))
                  .map((step) => searchOf(step)),
                domainPolicy,
                resumingRun,
              ),
            },
          ];
          turn = yield* runTurn('round', turnMessages, false, {
            searchesLeft: maxSearches - totalSearches,
          });
          if (yield* flushCancellationIfRequested()) return;
          roundSearchEvents += turn.searchEvents;
          countHostedSearches(turn);

          // Tool resolution passes: when the turn ended on tool_calls, execute
          // them (bounded), feed the results back, and let the model finish its
          // notes for this round. Search results and fetched text live only in
          // this round's turnMessages, the persistent thread gets the capped
          // notes below, so the token budget stays under control.
          let toolPasses = 0;
          const roundCounts: ResearchRoundCounts = {
            fetches: 0,
            searches: 0,
            answered: [],
            unanswered: [],
            unansweredNote: null,
          };
          while (
            turn.finishReason === 'tool_calls' &&
            turn.toolCalls.length > 0 &&
            toolPasses < MAX_TOOL_PASSES_PER_ROUND
          ) {
            toolPasses += 1;
            if (yield* runToolCalls(turn.toolCalls, turn, turnMessages, roundCounts)) return;
            const cumulativeAfterTools = sources.toSearchResultsEvent(responseModel);
            if (cumulativeAfterTools) yield encoder.encode(cumulativeAfterTools);
            if (yield* flushCancellationIfRequested()) return;
            turn = yield* runTurn('round', turnMessages, false, {
              searchesLeft: maxSearches - totalSearches - roundSearchEvents - roundCounts.searches,
            });
            if (yield* flushCancellationIfRequested()) return;
            roundSearchEvents += turn.searchEvents;
            countHostedSearches(turn);
          }
          roundAnsweredSearches += roundCounts.answered.length;
          roundSearchEvents += roundCounts.searches;
          roundAnsweredQueries = roundCounts.answered;
          const answered = new Set(roundAnsweredQueries.map(normalizedQuery));
          roundUnansweredQueries = roundCounts.unanswered.filter(
            (query) => !answered.has(normalizedQuery(query)),
          );
          roundUnansweredNote =
            roundCounts.unansweredNote ??
            (roundFailedHostedSearches > 0 ? SEARCH_FAILED_NOTE : null);
        } catch (err) {
          if (yield* flushCancellationIfRequested()) return;
          if (err instanceof ManagedUsageRequestError) {
            yield encoder.encode(toolStatusEvent('failed', responseModel, round));
            if (sources.size === 0) {
              yield* stopAtUsageLimit(err, roundStepIds);
              return;
            }
            markPlanSteps(roundStepIds, 'failed');
            yield planEvent();
            cutShortReason = 'the usage left would not cover another round of searching';
            break;
          }
          const msg = err instanceof Error ? err.message : String(err);
          const safeMessage = safeUpstreamErrorMessage(
            err,
            servingProcessed.provider,
            processed.requestedModel,
          );
          logger.error(
            { provider: processed.provider, round, error: msg },
            '[research-loop] gathering turn failed',
          );
          yield encoder.encode(toolStatusEvent('failed', responseModel, round));
          markPlanSteps(roundStepIds, 'failed');
          yield planEvent();
          if (round === 1 && sources.size === 0) {
            // Nothing gathered: surface an honest error and stop.
            yield status('error', 'Research failed before any results were gathered');
            yield encoder.encode(
              sseData({
                choices: [
                  {
                    delta: {
                      content: `Deep research failed before any results were gathered: ${safeMessage}`,
                    },
                    index: 0,
                  },
                ],
                model: responseModel,
              }),
            );
            await persistRun('failed', '', safeMessage);
            yield encoder.encode(eventStream.emit({ type: 'stop', reason: 'error' }));
            yield encoder.encode(sseDone());
            return;
          }
          // Partial material exists: keep it and synthesize what we have.
          lastTurnError = safeMessage;
          cutShortReason = 'a web search round failed mid-run';
          break;
        }

        if (totalSearches + roundSearchEvents > maxSearches) {
          logger.warn(
            {
              requestId: processed.requestId,
              provider: servingProcessed.provider,
              searches: totalSearches + roundSearchEvents,
              maxSearches,
            },
            '[research-loop] provider-hosted search ran past the run cap within one turn',
          );
        }
        totalSearches = Math.min(maxSearches, totalSearches + roundSearchEvents);
        newSourcesPerRound.push(Math.max(0, sources.size - sourcesBeforeRound));
        await sources.enrichTitles();
        yield encoder.encode(toolStatusEvent('completed', responseModel, round));

        // What this round covered, and what it did not. Provider-native search
        // does not say which query produced which result, so a round covers as
        // many planned queries as it ran searches, in plan order, and the rest
        // stay pending. Claiming the whole plan for one search was how a run
        // could report a completed plan it had not executed.
        const plannedThisRound = roundStepIds.filter((id) => id.startsWith('plan-'));
        const unplannedThisRound = roundStepIds.filter((id) => !id.startsWith('plan-'));
        const searchOfStep = (id: string): string => {
          const step = plan.find((candidate) => candidate.id === id);
          return step ? searchOf(step) : '';
        };
        const failedOnItsOwnWords = (id: string): boolean =>
          roundUnansweredQueries.some(
            (query) => queryOverlap(query, searchOfStep(id)) >= DROP_MATCH_THRESHOLD,
          );
        // A reworded search counts for the first planned one left, so those whose
        // own search failed come last.
        const coveredThisRound = coveredPlanStepIds(
          [
            ...plannedThisRound.filter((id) => !failedOnItsOwnWords(id)),
            ...plannedThisRound.filter(failedOnItsOwnWords),
          ],
          roundAnsweredQueries,
          roundAnsweredSearches,
          searchOfStep,
        );
        const everySearchFailed = roundAnsweredSearches === 0 && roundUnansweredNote !== null;
        markPlanSteps(
          [...(everySearchFailed ? [] : unplannedThisRound), ...coveredThisRound],
          'completed',
        );
        if (everySearchFailed) markPlanSteps(unplannedThisRound, 'failed');
        const failedThisRound = [
          ...(everySearchFailed ? unplannedThisRound : []),
          ...coveredPlanStepIds(
            plannedThisRound.filter((id) => !coveredThisRound.includes(id)),
            roundUnansweredQueries,
            roundFailedHostedSearches,
            searchOfStep,
          ),
        ];
        for (const step of plan) {
          if (coveredThisRound.includes(step.id)) delete step.note;
          else if (roundUnansweredNote && failedThisRound.includes(step.id)) {
            step.note = roundUnansweredNote;
          }
        }
        // A planned query this round did not reach goes back to pending, which is
        // what it is. Left running it would read as work in progress forever, and
        // the loop would take it for finished.
        for (const step of plan) {
          if (plannedThisRound.includes(step.id) && !coveredThisRound.includes(step.id)) {
            step.status = 'pending';
            delete step.startedAt;
          }
        }
        const dropped = parseDroppedPlanSteps(turn.canonicalText, pendingPlannedQueries());
        for (const { id, reason } of dropped) {
          if (searchFailedOn(id)) markPlanSteps([id], 'failed');
          else dropPlanSteps([id], reason);
        }
        yield planEvent();

        // Append the model's notes (truncated) so later turns build on them.
        const notes = stripMarkers(turn.canonicalText).slice(0, MAX_NOTE_CHARS);
        if (notes) roundNotes.push(notes);
        messages.push({
          role: 'assistant',
          content: notes || '(no notes recorded this round)',
        });

        const cumulative = sources.toSearchResultsEvent(responseModel);
        if (cumulative) yield encoder.encode(cumulative);
        yield status('searching', `Found ${sources.size} source${sources.size === 1 ? '' : 's'}`);

        // The stop rule is the plan's, not the model's. READY_TO_REPORT says the
        // model believes it has enough; it ends the gathering phase only once
        // every planned query has been searched or dropped on the record. One
        // model family emitted the marker after a single round and the loop
        // stopped there while another ran three, which made coverage a property
        // of the provider rather than of the question.
        if (
          turn.canonicalText.includes(READY_MARKER) &&
          pendingPlannedQueries().length === 0 &&
          sources.size >= deliverable.minSources
        ) {
          break;
        }
        if (searchRefusals.length > 0) {
          cutShortReason = 'the usage left would not cover more searches';
          break;
        }
        if (totalSearches >= maxSearches) {
          cutShortReason = 'the search budget was reached';
          break;
        }
        if (now() - startedAt >= budgetMs) {
          cutShortReason = 'the time budget was reached';
          break;
        }
        // Diminishing returns, measured: a round that added no source the run did
        // not already hold means another round of the same searching buys nothing.
        if (
          deliverable.stopWhenNoNewSources &&
          pendingPlannedQueries().length === 0 &&
          hasDiminishingReturns(newSourcesPerRound)
        ) {
          cutShortReason = 'a further round of searching stopped finding new sources';
          break;
        }
      }

      // Whatever the plan still owes when gathering ends was not searched, and
      // the report says so with the reason rather than carrying a pending step
      // nobody explains.
      const unsearched = pendingPlannedQueries();
      if (unsearched.length > 0) {
        const reason = `${RESEARCH_NOT_SEARCHED_PREFIX}${cutShortReason ?? 'the run reached its last gathering round'}`;
        const ids = unsearched.map((step) => step.id);
        markPlanSteps(ids.filter(searchFailedOn), 'failed');
        dropPlanSteps(
          ids.filter((id) => !searchFailedOn(id)),
          reason,
        );
        yield planEvent();
      }

      const searchSteps = plan.filter((step) => step.type === 'search');
      if (
        sources.size === 0 &&
        searchSteps.some((step) => searchFailedOn(step.id)) &&
        searchSteps.every((step) => step.status !== 'completed')
      ) {
        const refusal = searchRefusals.at(-1);
        if (refusal) {
          yield* stopAtUsageLimit(refusal, []);
          return;
        }
        yield status('error', 'No search could be completed');
        yield contentDelta(
          'Deep research could not search the web, so there is nothing to report. Every search failed. Try again in a few minutes.',
        );
        await persistRun('failed', '', 'Every web search failed.');
        yield encoder.encode(eventStream.emit({ type: 'stop', reason: 'error' }));
        yield encoder.encode(sseDone());
        return;
      }

      if (
        await handOffIfDue(
          'synthesis',
          maxGatherRounds + 1,
          options.invocation?.synthesisStartsWithinMs ?? 0,
        )
      ) {
        return;
      }
    }

    yield* applySteers(false);
    // ── Synthesis turn (always runs when any gathering succeeded) ──
    iteration = Math.min(iteration + 1, maxIterations);
    // Any plan step still pending never ran (the gathering phase was cut short
    // by a budget or the READY marker); leaving it pending is the honest state.
    const synthesisStepId = uniqueStepId(plan, 'synthesize');
    plan.push({
      id: synthesisStepId,
      type: 'synthesize',
      description: 'Write the cited report',
      status: 'pending',
    });
    markPlanSteps([synthesisStepId], 'running');
    yield planEvent();
    yield status('synthesizing', 'Writing report');
    try {
      if (yield* flushCancellationIfRequested()) return;
      const synthesisMessages: typeof messages = [...messages];
      const synthesis = yield* runTurn('synthesis', synthesisMessages, true, {
        withoutTools: true,
        closingDirective: () =>
          synthesisDirective(
            sources,
            cutShortReason,
            plan.filter(
              (step) =>
                step.status === 'dropped' || (step.type === 'search' && step.status === 'failed'),
            ),
            deliverable,
            attachedFilesSentInPart(synthesisMessages),
            sourceListAsked,
          ),
      });
      if (yield* flushCancellationIfRequested()) return;
      // Empty-synthesis guarantee: a run must NEVER end as a silent empty
      // message (an empty body also skips client persistence, so the whole
      // run would vanish on reload). If the model produced no report text,
      // emit an honest failure as real content and an error status.
      if (isEmptyTurnOutput({ text: synthesis.canonicalText })) {
        const emptyReport = classifyEmptyTurn({
          finishReason: synthesis.finishReason,
          reasoningReceived: synthesis.thinkingBlocks.length > 0 || synthesis.text.trim() !== '',
        });
        const emptyReportReason =
          emptyReport.code === 'empty_response'
            ? 'The model returned an empty report.'
            : emptyReport.message;
        logger.error(
          {
            provider: processed.provider,
            requestId: processed.requestId,
            sources: sources.size,
            lastTurnError,
            finishReason: synthesis.finishReason,
            emptyReport: emptyReport.code,
          },
          '[research-loop] synthesis turn produced no text',
        );
        markPlanSteps([synthesisStepId], 'failed');
        yield planEvent();
        // Attribute the failure to what actually caused it. "The model returned
        // an empty report" is only credible when the gathering rounds really did
        // gather something; with zero sources AND a captured upstream error the
        // far likelier story is that every provider call was rejected, and
        // telling the user to retry is then actively wrong, the retry cannot
        // succeed until whatever rejected the call is fixed.
        const upstreamFailed = lastTurnError !== null && sources.size === 0;
        const statusLabel = upstreamFailed
          ? 'Report generation failed upstream'
          : 'Report generation returned no text';
        const body = upstreamFailed
          ? `Deep research could not complete: every provider call failed. Last error: ${lastTurnError}.` +
            ' Retrying will not help until that is resolved.'
          : `Deep research gathered ${sources.size} source${sources.size === 1 ? '' : 's'} across ${totalSearches} search${totalSearches === 1 ? '' : 'es'}, but ${
              emptyReport.code === 'empty_response'
                ? 'the model returned an empty report.'
                : `no report was written. ${emptyReport.message}`
            }` + ' Try running the research again.';
        yield status('error', statusLabel);
        yield encoder.encode(
          sseData({
            choices: [{ delta: { content: body }, index: 0 }],
            model: responseModel,
          }),
        );
        const cumulativeOnEmpty = sources.toSearchResultsEvent(responseModel);
        if (cumulativeOnEmpty) yield encoder.encode(cumulativeOnEmpty);
        // Gathered sources are real and worth resuming from, so the row is
        // persisted even though the report body is empty.
        await persistRun(
          'failed',
          '',
          upstreamFailed ? `Every provider call failed: ${lastTurnError}` : emptyReportReason,
        );
        yield encoder.encode(eventStream.emit({ type: 'stop', reason: 'error' }));
        yield encoder.encode(sseDone());
        return;
      }
      const reportCutShort = isTurnTruncated({
        reportedFailure: false,
        finishReason: synthesis.finishReason,
        emptyOutput: false,
      });
      markPlanSteps([synthesisStepId], reportCutShort ? 'failed' : 'completed');
      yield planEvent();
      yield gapEvent(synthesis.canonicalText);
      if (reportCutShort) {
        const reportEndReason = isCancelledFinishReason(synthesis.finishReason)
          ? 'Research was cancelled.'
          : classifyEmptyTurn({ finishReason: synthesis.finishReason }).message;
        logger.warn(
          {
            provider: processed.provider,
            requestId: processed.requestId,
            finishReason: synthesis.finishReason,
          },
          '[research-loop] synthesis turn ended before the model finished the report',
        );
        await persistRun('interrupted', synthesis.canonicalText, reportEndReason);
        const cumulativeOnCutShort = sources.toSearchResultsEvent(responseModel);
        if (cumulativeOnCutShort) yield encoder.encode(cumulativeOnCutShort);
        yield status('error', 'Report cut short');
        yield encoder.encode(eventStream.emit({ type: 'stop', reason: 'error' }));
        yield encoder.encode(sseDone());
        return;
      }
      reportSaved = await persistRun('completed', synthesis.canonicalText);
    } catch (err) {
      if (yield* flushCancellationIfRequested()) return;
      if (err instanceof ManagedUsageRequestError) {
        yield* stopAtUsageLimit(err, [synthesisStepId]);
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      const safeMessage = safeUpstreamErrorMessage(
        err,
        servingProcessed.provider,
        processed.requestedModel,
      );
      logger.error(
        { provider: processed.provider, error: msg },
        '[research-loop] synthesis failed',
      );
      markPlanSteps([synthesisStepId], 'failed');
      yield planEvent();
      yield status('error', 'Report generation failed');
      yield contentDelta(
        `\n\nDeep research gathered ${sources.size} source${sources.size === 1 ? '' : 's'} but failed while writing the report: ${safeMessage}`,
      );
      const partial = gatheredNotesReport();
      if (partial) yield contentDelta(`\n\n${partial}`);
      const cumulative = sources.toSearchResultsEvent(responseModel);
      if (cumulative) yield encoder.encode(cumulative);
      await persistRun('failed', partial, safeMessage);
      yield encoder.encode(eventStream.emit({ type: 'stop', reason: 'error' }));
      yield encoder.encode(sseDone());
      return;
    }

    // Final cumulative sources + completion status.
    const cumulative = sources.toSearchResultsEvent(responseModel);
    if (cumulative) yield encoder.encode(cumulative);
    yield status(
      'complete',
      reportSaved ? 'Research complete' : 'Research complete, but the report could not be saved',
    );
    yield encoder.encode(eventStream.emit({ type: 'stop', reason: 'end-turn' }));
    yield encoder.encode(sseDone());
  } finally {
    await planRecorded;
    // Abrupt teardown (client abort finalizes the generator mid-yield) skips
    // every terminal path above. Whatever the run really gathered is still
    // persisted as `interrupted` so a retry can resume from it. `persistRun`
    // is a no-op once a terminal path already wrote the row.
    if (!reportPersisted && !awaitingApproval && !handedOff && options.persistReport) {
      stopOpenSteps();
      await persistRun(
        'interrupted',
        gatheredNotesReport(),
        'Research stopped before the report was written.',
      );
    }
    // Financial settlement and every enforced usage window belong to the
    // route's single managed-usage lifecycle. This block only preserves the
    // observed provider usage that lifecycle settles on normal completion,
    // provider error, and generator.return() cancellation.
    if (observedUsage.providerCalls === 0) {
      logger.warn(
        { provider: processed.provider, requestId: processed.requestId },
        '[research-loop] provider emitted no usage; managed settlement will use its reservation estimate',
      );
    }
  }
}
