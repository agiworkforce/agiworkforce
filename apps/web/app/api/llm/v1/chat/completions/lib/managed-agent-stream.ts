import 'server-only';

import { logger } from '@/lib/logger';
import {
  absorbedTurnCost,
  accumulateObservedProviderUsage,
  finalizeObservedManagedUsage,
  observedTurnCost,
  type ObservedProviderUsage,
} from '@/lib/services/managed-usage-accounting-service';
import { estimateTokens } from '@agiworkforce/routing';
import { markManagedUsageClientDelivered } from '@/lib/services/managed-usage-request-service';
import type { GenerationAttempt } from '@/lib/services/generation-attempt';
import { classifyError } from '@agiworkforce/provider-runtime';
import { buildCpstUsageFields } from '@/lib/cpst-telemetry';
import { settleFreeTrialRequest } from '@/lib/services/free-trial-service';
import { observeFreeLaneSettlement } from '@/lib/services/free-lane/runtime-state-service';
import {
  recordCloudAgentRunSettledUsage,
  transitionCloudAgentRun,
} from '@/lib/services/cloud-agent-run-service';
import { createCloudAgentEventJournal } from '@/lib/services/cloud-agent-event-journal';
import { readCloudAgentRunAssistantText } from '@/lib/services/cloud-agent-run-service';
import { parseAgentEventDelta } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  admitInteractiveCard,
  INTERACTIVE_CARDS_MAX_PER_MESSAGE,
  type InteractiveCard,
} from '@agiworkforce/types';
import type {
  AgentEventEnvelope,
  AgentEventStopReason,
  AgentTaskState,
} from '@agiworkforce/types/protocol';
import type { ProcessedRequest } from './request-processor';
import {
  canPersistAssistantTurn,
  continuesSavedAnswer,
  extractAssistantFinishReason,
  extractAssistantTextDelta,
  patchAssistantTurnSourceUrls,
  persistAssistantTurn,
} from './assistant-turn-persistence';
import { recordStoppedRunAssistantTurn } from './stopped-run-turn';
import { extractAssistantInteractiveCardDeltas } from './interactive-card-stream';
import { createPublicTextDeltaProjector } from './agent-event-stream';
import {
  AssistantTurnSourceCollector,
  type PersistedTurnCitation,
  type PersistedTurnSource,
} from './assistant-turn-sources';
import {
  buildPersistedTurnResearch,
  buildProposedTurnResearch,
  type PersistedTurnResearch,
} from './assistant-turn-research';
import type { ProposedResearchPlan } from './research-loop';
import { failureIsUncharged } from './turn-charge';
import {
  eventCarriesReasoning,
  eventDelivers,
  providerRanTool,
  researchDeliveredNothing,
} from './turn-delivery';
import { isEmptyTurnOutput } from './turn-completeness';
import { recordResearchRunSettledCost } from '@/lib/services/research-report-settlement';
import type { PersistedResearchReport } from '@/lib/services/research-report-service';

const TERMINAL_EVENT = 'data: [DONE]\n\n';

export function isManagedAgentTerminalEvent(value: Uint8Array): boolean {
  return new TextDecoder().decode(value).trim() === 'data: [DONE]';
}

const EMPTY_TURN_FAILURE_CODE = 'empty_response';
/** The class a provider block was always settled under (`classifyEmptyTurn`). */
const SAFETY_DECLINED_ERROR_CLASS = 'content_blocked';
const EMPTY_TURN_FAILURE_MESSAGE = 'No answer came back. Try again or pick another model.';

export function containsManagedAgentReportedFailure(value: Uint8Array): boolean {
  const text = new TextDecoder().decode(value);
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
    try {
      const event = JSON.parse(line.slice(6)) as {
        choices?: Array<{
          delta?: {
            x_stream_error?: unknown;
            x_research_status?: { phase?: unknown };
          };
        }>;
      };
      const delta = event.choices?.[0]?.delta;
      if (delta?.x_stream_error !== undefined || delta?.x_research_status?.phase === 'error') {
        return true;
      }
    } catch {
      // Non-JSON/custom SSE events are forwarded unchanged and are not treated
      // as a billing outcome signal.
    }
  }
  return false;
}

export function managedAgentReportedFailureCode(value: Uint8Array): string | undefined {
  const text = new TextDecoder().decode(value);
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
    try {
      const event = JSON.parse(line.slice(6)) as {
        choices?: Array<{ delta?: { x_stream_error?: { code?: unknown } } }>;
      };
      const code = event.choices?.[0]?.delta?.x_stream_error?.code;
      if (typeof code === 'string') return code;
    } catch {
      continue;
    }
  }
  return undefined;
}

export function extractManagedAgentEventEnvelopes(value: Uint8Array): AgentEventEnvelope[] {
  const envelopes: AgentEventEnvelope[] = [];
  const text = new TextDecoder().decode(value);
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
    try {
      const payload = JSON.parse(line.slice(6)) as {
        choices?: Array<{ delta?: { x_agent_event?: unknown } }>;
      };
      for (const choice of payload.choices ?? []) {
        const envelope = parseAgentEventDelta(choice.delta?.x_agent_event);
        if (envelope) envelopes.push(envelope);
      }
    } catch {
      // Other OpenAI-compatible/custom events are not canonical activity.
    }
  }
  return envelopes;
}

export interface ManagedAgentStreamInput {
  generator: AsyncGenerator<Uint8Array, unknown>;
  processed: ProcessedRequest;
  usage: ObservedProviderUsage;
  completionReason: string;
  cancellationReason: string;
  runJournal?: {
    db: DatabaseAdapter;
    userId: string;
    runId: string;
  };
  persistsRunContinuation?: boolean;
  /**
   * `safetyDeclined` marks a leg the provider's safety layer blocked before any
   * content: the callback must start no follow-on model call (auto-memory) for it.
   */
  onTerminal?: (
    outcome: 'completed' | 'failed' | 'cancelled',
    details?: { readonly safetyDeclined: boolean },
  ) => Promise<void>;
  /** The tool loop marked this leg blocked before any text (`ToolLoopOptions.onSafetyDeclined`). */
  safetyDeclined?: () => boolean;
  /** The step that ended the run failed on the provider's side alone (`ToolLoopOptions.onProviderFault`). */
  providerFault?: () => boolean;
  preserveAwaitingInputOnCancel?: () => boolean;
  getServingRequest?: () => ProcessedRequest;
  /**
   * The Deep Research report this run stored, read at the moment the turn is
   * persisted. The loop writes the report before the terminal event, so the
   * turn's own row can carry the activity the header renders instead of
   * leaving it to a client save that a research turn's metadata size can sink.
   */
  getResearchReport?: () => PersistedResearchReport | null;
  /** The plan the run stopped on, for the same reason; read only when there is no report. */
  getProposedResearchPlan?: () => ProposedResearchPlan | null;
  userId?: string;
  /**
   * A reader that disconnects does not stop a turn the run journal can replay:
   * the producer keeps draining into the journal and settles the turn. The hook
   * receives the drain so the host can keep the request alive until it ends.
   */
  survivesReaderDisconnect?: (drain: Promise<void>) => void;
}

export function buildManagedAgentStream(
  input: ManagedAgentStreamInput,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let settled = false;
  let reportedFailure = false;
  let declinedBeforeContent = false;
  let reportedFailureCode: string | undefined;
  let lastErrorEvent: { message: string; code?: string } | undefined;
  let lastStopReason: AgentEventStopReason | undefined;
  let lastCanonicalTaskState: AgentTaskState | undefined;
  let lastTaskState: AgentTaskState | undefined;
  let terminalReported = false;
  const persistable = Boolean(input.userId) && canPersistAssistantTurn(input.processed);
  const publicText = createPublicTextDeltaProjector();
  const sourceCollector = new AssistantTurnSourceCollector();
  let assistantText = '';
  let unbilledText = '';
  let unbilledSinceProviderCalls = input.usage.providerCalls;
  const interactiveCards = new Map<string, InteractiveCard>();
  let deliveredSomething = false;
  let reasoningDelivered = false;
  let turnPersisted = false;
  let lastWireFinishReason: string | null = null;
  let settledCostMicrousd: number | null = null;
  let citedSourceUrls: {
    sources: readonly PersistedTurnSource[] | undefined;
    citations: readonly PersistedTurnCitation[] | undefined;
  } | null = null;
  const journal = input.runJournal ? createCloudAgentEventJournal(input.runJournal) : null;

  const flushJournal = async (): Promise<void> => {
    if (!journal) return;
    const state = await journal.flush();
    if (state !== undefined) lastTaskState = state;
  };

  const continuation = input.persistsRunContinuation ? input.runJournal : undefined;
  const priorRunText: Promise<string | null> | null = continuation
    ? readCloudAgentRunAssistantText(continuation.db, {
        userId: continuation.userId,
        runId: continuation.runId,
      }).then(
        (prior) => prior.text,
        (error: unknown) => {
          logger.warn(
            { error, runId: continuation.runId },
            'Run journal unreadable; the resumed turn keeps only this leg',
          );
          return null;
        },
      )
    : null;

  const continuedRunContent = async (legContent: string): Promise<string> => {
    const prior = priorRunText ? await priorRunText : null;
    return prior === null ? legContent : prior + legContent;
  };

  const persistTurn = async (outcome: 'completed' | 'failed' | 'cancelled'): Promise<void> => {
    if (!persistable || turnPersisted || !input.userId || input.processed.replacingQuestion) {
      return;
    }
    turnPersisted = true;
    const serving = input.getServingRequest?.() ?? input.processed;
    const sources = sourceCollector.snapshot();
    const citations = sourceCollector.citationSnapshot();
    citedSourceUrls = { sources, citations };
    const codeExecutionResult = sourceCollector.codeExecutionSnapshot();
    const generatedFiles = sourceCollector.generatedFilesSnapshot();
    const researchReport = input.getResearchReport?.() ?? null;
    const proposedPlan = researchReport ? null : (input.getProposedResearchPlan?.() ?? null);
    const research: PersistedTurnResearch | null = researchReport
      ? buildPersistedTurnResearch(researchReport)
      : proposedPlan
        ? buildProposedTurnResearch(proposedPlan)
        : null;
    const legContent = assistantText + publicText.flush();
    const content = await continuedRunContent(legContent);
    // A run that streamed no answer, no card and no artifact is recorded as
    // truncated, so a reload does not show a header and an action bar with
    // nothing between them. A Continue blocked before its own text still
    // leaves the saved answer on the row; any other empty Continue keeps its
    // error cause, so a reload names it.
    const producedNothing = isEmptyTurnOutput({
      text:
        (declinedBeforeContent ? (input.processed.assistantContinuationSeed ?? '') : '') + content,
      interactiveCards: interactiveCards.size,
      otherVisibleOutput: Boolean(
        sources || citations || codeExecutionResult || generatedFiles || research,
      ),
    });
    const truncated = outcome !== 'completed' || producedNothing;
    // A turn that ended with nothing to show is stored as the failure it was,
    // with its reason, never as a reply that only ran short: the reader gets an
    // error and Retry instead of an empty answer.
    const emptyTurnError =
      producedNothing && outcome !== 'cancelled'
        ? (lastErrorEvent ??
          (reportedFailureCode
            ? { message: EMPTY_TURN_FAILURE_MESSAGE, code: reportedFailureCode }
            : null) ?? {
            message: EMPTY_TURN_FAILURE_MESSAGE,
            code: EMPTY_TURN_FAILURE_CODE,
          })
        : null;
    // A continued answer is recorded on every save, however the leg ended, so
    // a row an earlier leg left is never kept as it was.
    const continuationLeg =
      input.persistsRunContinuation === true || continuesSavedAnswer(input.processed);
    await persistAssistantTurn({
      processed: input.processed,
      userId: input.userId,
      // A continuation leg always saves facts, so the merge moves the earlier
      // leg's row towards ineligible; a first leg the safety layer stopped is
      // no answer an ad may sit under.
      ...(continuationLeg ||
      (!declinedBeforeContent &&
        lastStopReason !== 'refusal' &&
        outcome === 'completed' &&
        (lastTaskState === 'ready_for_review' || lastTaskState === 'completed'))
        ? { recordAdTurnFacts: 'managed' as const, continuationLeg }
        : {}),
      snapshot: {
        content,
        model: serving.chatRequest.model,
        provider: serving.provider,
        inputTokens: input.usage.inputTokens,
        outputTokens: input.usage.outputTokens,
        truncated,
        ...(outcome === 'cancelled'
          ? {}
          : { finishReason: outcome === 'failed' ? null : lastWireFinishReason }),
        ...(emptyTurnError ? { streamError: emptyTurnError } : {}),
        interactiveCards: [...interactiveCards.values()],
        ...(sources ? { sources } : {}),
        ...(citations ? { citations } : {}),
        ...(codeExecutionResult ? { codeExecutionResult } : {}),
        ...(generatedFiles ? { generatedFiles } : {}),
        ...(research ? { research } : {}),
      },
    });
  };

  // Runs whether or not this leg wrote the row: a client that saves its own
  // turn may already have written it, and the run is cancelled only by now.
  const recordPersonStop = async (): Promise<void> => {
    if (!input.runJournal || input.processed.replacingQuestion) return;
    await recordStoppedRunAssistantTurn({
      userId: input.runJournal.userId,
      organizationId: input.processed.organizationId ?? null,
      runId: input.runJournal.runId,
      legRequestId: input.processed.requestId,
    });
  };

  /**
   * A grounded turn served through this path carries the routing provider's
   * redirect as every citation href, and those expire. Resolving them is a
   * network call, so it runs once the reader already holds the terminal event
   * and can only upgrade the row that was written, never delay what was sent.
   */
  const patchTurnSourceUrls = async (): Promise<void> => {
    const cited = citedSourceUrls;
    if (!cited || !input.userId) return;
    citedSourceUrls = null;
    await patchAssistantTurnSourceUrls({
      processed: input.processed,
      userId: input.userId,
      sources: cited.sources,
      citations: cited.citations,
    });
  };

  const reportTerminal = async (outcome: 'completed' | 'failed' | 'cancelled') => {
    if (terminalReported) return;
    await (declinedBeforeContent
      ? input.onTerminal?.(outcome, { safetyDeclined: true })
      : input.onTerminal?.(outcome));
    terminalReported = true;
  };

  const transitionJournal = async (state: AgentTaskState) => {
    if (!input.runJournal) return;
    // Buffered deltas must land before the run row moves, so a replaying client
    // never sees a terminal run whose last events are still in memory. A failed
    // flush is logged rather than rethrown: losing the tail of the text deltas
    // is recoverable, because the assistant turn is persisted from this leg's
    // own buffer after the earlier legs' text, read before this leg began,
    // whereas failing to record the terminal state strands the run.
    await flushJournal().catch((error: unknown) => {
      logger.warn(
        { error, requestId: input.processed.requestId },
        'Buffered cloud agent events could not be journaled before the run transition',
      );
    });
    if (lastTaskState === state) return;
    await transitionCloudAgentRun(input.runJournal.db, {
      userId: input.runJournal.userId,
      runId: input.runJournal.runId,
      state,
    });
    lastTaskState = state;
  };

  const servingRequest = (): ProcessedRequest => input.getServingRequest?.() ?? input.processed;

  const recordRunUsage = async (
    costCents: number | null,
    settlementKey: string,
    fundedByCredits?: boolean,
  ) => {
    if (!input.runJournal) return;
    try {
      await recordCloudAgentRunSettledUsage(input.runJournal.db, {
        userId: input.runJournal.userId,
        runId: input.runJournal.runId,
        billingIdempotencyKey: settlementKey,
        usage: {
          providerCalls: input.usage.providerCalls,
          inputTokens: input.usage.inputTokens,
          outputTokens: input.usage.outputTokens,
          reasoningTokens: input.usage.reasoningTokens,
          costCents,
          ...(fundedByCredits === undefined ? {} : { fundedByCredits }),
        },
      });
    } catch (error) {
      logger.warn(
        { error, requestId: input.processed.requestId },
        'Per-task usage could not be recorded on the cloud agent run',
      );
    }
  };

  /**
   * The report row is written by the loop before the terminal event and the
   * ledger settles after it, so the cost can only be joined to the run here.
   */
  const recordResearchRunCost = async (): Promise<void> => {
    const report = input.getResearchReport?.() ?? null;
    if (!report || settledCostMicrousd === null || !input.runJournal) return;
    const recorded = await recordResearchRunSettledCost(input.runJournal.db, {
      userId: input.runJournal.userId,
      requestId: input.processed.requestId,
      settledCostMicrousd,
    });
    if (recorded) report.settledCostMicrousd = settledCostMicrousd;
  };

  // A reader who stops a provider step before its usage frame leaves that step
  // unobserved after the provider has billed its prompt and the output so far,
  // which would release the reservation for text the reader kept. The prompt
  // estimate and the text that step delivered stand in, as `stoppedTurnUsage`
  // does for a direct stream; text from a step whose usage arrived is counted.
  const recordStoppedTurnUsage = (serving: ProcessedRequest): void => {
    if (input.usage.providerCalls !== unbilledSinceProviderCalls || !unbilledText.trim()) return;
    accumulateObservedProviderUsage(
      input.usage,
      {
        inputTokens: input.processed.estimatedPromptTokens,
        outputTokens: estimateTokens(unbilledText, serving.chatRequest.model),
        tokenSource: 'estimated',
      },
      { provider: serving.provider, model: serving.chatRequest.model },
    );
  };

  const turnDeliveredNothing = (): boolean => {
    const report = input.getResearchReport?.() ?? null;
    if (report) return researchDeliveredNothing(report);
    return (
      !deliveredSomething &&
      interactiveCards.size === 0 &&
      !providerRanTool(input.usage) &&
      !(
        sourceCollector.snapshot() ||
        sourceCollector.citationSnapshot() ||
        sourceCollector.codeExecutionSnapshot() ||
        sourceCollector.generatedFilesSnapshot()
      )
    );
  };

  const settle = async (
    reason: string,
    outcome: 'completed' | 'failed' | 'cancelled',
    attempt: GenerationAttempt | null = { outcome },
  ) => {
    if (settled) return;
    const serving = servingRequest();
    if (outcome === 'cancelled') recordStoppedTurnUsage(serving);
    // A block settles on what the provider reported, as it does on every path.
    const uncharged =
      outcome === 'failed' &&
      !declinedBeforeContent &&
      failureIsUncharged(
        input.processed,
        reportedFailure ? reportedFailureCode : lastErrorEvent?.code,
        { deliveredNothing: turnDeliveredNothing(), reasoningDelivered },
      );
    const neverCharged = uncharged && input.providerFault?.() === true;
    if (input.processed.managedUsage) {
      const finalization = await finalizeObservedManagedUsage({
        reservation: input.processed.managedUsage,
        provider: serving.provider,
        model: serving.chatRequest.model,
        usage: input.usage,
        reason,
        cancelled: outcome !== 'completed',
        stopped: outcome === 'cancelled',
        ...(uncharged ? { uncharged, neverCharged } : {}),
        attempt,
        cpst: buildCpstUsageFields(serving, {
          billingOutcome: outcome === 'completed' ? 'completed' : 'failed',
          ...(outcome === 'cancelled' ? { cancelled: true } : {}),
        }),
      });
      await recordRunUsage(
        finalization.actualCostCents,
        input.processed.managedUsage.idempotencyKey,
        input.processed.managedUsage.fundedByUsageCredits === true,
      );
      settledCostMicrousd = finalization.actualCostMicrousd ?? null;
      await recordResearchRunCost();
    } else if (input.processed.freeTrial) {
      const inputTokens = input.usage.inputTokens;
      const outputTokens = input.usage.outputTokens;
      await settleFreeTrialRequest({
        reservation: input.processed.freeTrial,
        outcome,
        attempt,
        ...(neverCharged ? { neverCharged } : {}),
        provider: serving.provider,
        model: serving.chatRequest.model,
        cost: (uncharged ? absorbedTurnCost : observedTurnCost)(input.usage, {
          provider: serving.provider,
          model: serving.chatRequest.model,
        }),
        usage: {
          promptTokens: inputTokens,
          completionTokens: outputTokens,
          totalTokens: inputTokens + outputTokens,
          cacheReadInputTokens: input.usage.cacheReadTokens,
          cacheCreationInputTokens: input.usage.cacheWriteTokens,
          cacheCreation1hInputTokens: input.usage.cacheWrite1hTokens,
          cacheCreation12hInputTokens: input.usage.cacheWrite12hTokens,
        },
      });
      await recordRunUsage(null, input.processed.freeTrial.requestId);
    }
    if (serving.freeLane && input.usage.providerCalls > 0) {
      observeFreeLaneSettlement({
        routeId: serving.freeLane.dispatchedRouteId,
        usage: { inputTokens: input.usage.inputTokens, outputTokens: input.usage.outputTokens },
        succeeded: outcome === 'completed',
      });
    }
    settled = true;
  };

  type StreamSink = Pick<
    ReadableStreamDefaultController<Uint8Array>,
    'enqueue' | 'close' | 'error'
  >;
  let readerDetached = false;
  let finished = false;
  let inFlightPull: Promise<void> = Promise.resolve();
  const detachedSink: StreamSink = {
    enqueue: () => undefined,
    close: () => undefined,
    error: () => undefined,
  };

  const pullInto = async (sink: StreamSink): Promise<void> => {
    if (priorRunText) await priorRunText;
    try {
      while (true) {
        const next = await input.generator.next();
        if (next.done) {
          const outcome = reportedFailure
            ? 'failed'
            : lastStopReason === 'cancelled' ||
                (lastStopReason === undefined && lastCanonicalTaskState === 'cancelled')
              ? 'cancelled'
              : lastCanonicalTaskState === 'failed' && lastStopReason === 'error'
                ? 'failed'
                : 'completed';
          if (input.runJournal) {
            await flushJournal();
            if (outcome !== 'completed') {
              await transitionJournal(outcome);
            } else if (
              lastTaskState === undefined ||
              lastTaskState === 'queued' ||
              lastTaskState === 'planning' ||
              lastTaskState === 'running' ||
              lastTaskState === 'resuming'
            ) {
              await transitionJournal('ready_for_review');
            }
          }
          // The provider's safety layer blocked this leg before any content. A
          // first leg's reply is the server's own declined sentence (wire
          // `stop`, canonical `refusal`); a continued leg ends on the refusal
          // finish under the text an earlier leg showed. Either way nothing the
          // provider wrote was delivered, so the usage settles as a block always
          // has: reported usage is billed and none releases the hold.
          declinedBeforeContent = outcome === 'completed' && input.safetyDeclined?.() === true;
          if (declinedBeforeContent) {
            await settle(`${input.completionReason}_safety_declined`, 'failed', {
              outcome: 'failed',
              errorClass: SAFETY_DECLINED_ERROR_CLASS,
            });
          } else {
            await settle(
              outcome === 'failed'
                ? `${input.completionReason}_reported_failure`
                : outcome === 'cancelled'
                  ? input.cancellationReason
                  : input.completionReason,
              outcome,
              reportedFailure
                ? { outcome: 'failed', errorClass: reportedFailureCode }
                : { outcome },
            );
          }
          if (input.processed.managedUsage && outcome === 'completed' && !declinedBeforeContent) {
            await markManagedUsageClientDelivered(input.processed.managedUsage).catch((error) => {
              logger.warn(
                { error, requestId: input.processed.requestId },
                'Managed agent delivery marker could not be persisted',
              );
            });
          }
          await persistTurn(outcome);
          if (outcome === 'cancelled') await recordPersonStop();
          await reportTerminal(outcome);
          sink.enqueue(encoder.encode(TERMINAL_EVENT));
          finished = true;
          sink.close();
          await patchTurnSourceUrls();
          return;
        }
        if (isManagedAgentTerminalEvent(next.value)) continue;
        if (containsManagedAgentReportedFailure(next.value)) {
          reportedFailure = true;
          reportedFailureCode ??= managedAgentReportedFailureCode(next.value);
        }
        const textDelta = publicText.push(extractAssistantTextDelta(next.value));
        if (input.usage.providerCalls !== unbilledSinceProviderCalls) {
          unbilledText = '';
          unbilledSinceProviderCalls = input.usage.providerCalls;
        }
        if (!input.processed.pageRepairAbsorbed) unbilledText += textDelta;
        if (textDelta.trim()) deliveredSomething = true;
        sourceCollector.ingestWireBytes(next.value);
        if (persistable) {
          assistantText += textDelta;
          lastWireFinishReason = extractAssistantFinishReason(next.value) ?? lastWireFinishReason;
          for (const card of extractAssistantInteractiveCardDeltas(next.value)) {
            const current = [...interactiveCards.values()];
            const admitted = admitInteractiveCard(current, card, INTERACTIVE_CARDS_MAX_PER_MESSAGE);
            if (admitted === current) continue;
            interactiveCards.clear();
            for (const kept of admitted) interactiveCards.set(kept.cardId, kept);
          }
        }
        for (const envelope of extractManagedAgentEventEnvelopes(next.value)) {
          if (eventDelivers(envelope.event)) deliveredSomething = true;
          if (eventCarriesReasoning(envelope.event)) reasoningDelivered = true;
          if (envelope.event.type === 'stop') lastStopReason = envelope.event.reason;
          if (envelope.event.type === 'error' && envelope.event.message) {
            lastErrorEvent = {
              message: envelope.event.message,
              ...(envelope.event.code ? { code: envelope.event.code } : {}),
            };
          }
          if (envelope.event.type === 'task-state-changed') {
            lastCanonicalTaskState = envelope.event.state;
          }
          if (journal) {
            const state = await journal.append(envelope);
            if (state !== undefined) lastTaskState = state;
          }
        }
        sink.enqueue(next.value);
        return;
      }
    } catch (error) {
      try {
        await input.generator.return(undefined);
      } catch {
        // Preserve the original stream failure.
      }
      try {
        await settle(`${input.completionReason}_stream_failed`, 'failed', {
          outcome: 'failed',
          errorClass: classifyError(error).category,
        });
      } catch (settlementError) {
        logger.error(
          { settlementError, requestId: input.processed.requestId },
          'Managed agent failure settlement could not be persisted',
        );
      }
      if (input.runJournal) {
        await transitionJournal('failed').catch((journalError) => {
          logger.error(
            { journalError, requestId: input.processed.requestId },
            'Managed agent failure state could not be persisted',
          );
        });
      }
      await reportTerminal('failed').catch((terminalError) => {
        logger.error(
          { terminalError, requestId: input.processed.requestId },
          'Managed agent terminal owner could not record failure',
        );
      });
      await persistTurn('failed').catch((persistError) => {
        logger.error(
          { persistError, requestId: input.processed.requestId },
          'Managed agent failure marker could not be persisted',
        );
      });
      finished = true;
      sink.error(error);
      await patchTurnSourceUrls();
    }
  };

  const guardedSink = (controller: StreamSink): StreamSink => ({
    enqueue: (chunk) => {
      if (!readerDetached) controller.enqueue(chunk);
    },
    close: () => {
      if (!readerDetached) controller.close();
    },
    error: (reason) => {
      if (!readerDetached) controller.error(reason);
    },
  });

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const turn = pullInto(guardedSink(controller));
      inFlightPull = turn.catch(() => undefined);
      await turn;
    },
    async cancel() {
      if (input.survivesReaderDisconnect && input.runJournal && !finished && !settled) {
        readerDetached = true;
        const drain = (async () => {
          await inFlightPull;
          while (!finished) await pullInto(detachedSink);
        })();
        input.survivesReaderDisconnect(drain);
        return;
      }
      try {
        await input.generator.return(undefined);
      } finally {
        const awaitingInput = input.preserveAwaitingInputOnCancel?.() ?? false;
        try {
          await settle(
            input.cancellationReason,
            'cancelled',
            awaitingInput ? null : { outcome: 'cancelled' },
          );
        } finally {
          if (input.runJournal) {
            await transitionJournal(awaitingInput ? 'awaiting_input' : 'cancelled');
          }
          if (!awaitingInput) {
            await persistTurn('cancelled');
            await recordPersonStop();
          }
          await reportTerminal('cancelled');
          await patchTurnSourceUrls();
        }
      }
    },
  });
}
