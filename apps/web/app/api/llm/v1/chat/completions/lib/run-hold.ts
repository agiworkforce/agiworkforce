import 'server-only';

import {
  USAGE_LIMIT_STOP_DELTA_KEY,
  classifyManagedQuotaErrorCode,
  type UsageLimitStop,
} from '@agiworkforce/types';
import { USAGE_LIMIT_FINISH_REASON } from '@agiworkforce/unified-chat/continue-generation';

import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { refusalResetShown, usageRefusalForAccount } from '@/lib/services/account-usage-refusal';
import {
  createObservedProviderUsage,
  observedManagedUsageChargeMicrousd,
  type ObservedProviderUsage,
} from '@/lib/services/managed-usage-accounting-service';
import {
  coverManagedUsageStep,
  estimateMicrousdOf,
  type ManagedUsageRequestError,
} from '@/lib/services/managed-usage-request-service';

import type { ProcessedRequest } from './request-processor';
import {
  affordableHostedTools,
  answeredPrompt,
  expectedStepCost,
  hostedToolsMicrousd,
  withHostedToolLimits,
  type AnsweredPrompt,
  type HostedToolLimits,
} from './step-hold';

type ProviderRequest = ProcessedRequest['llmRequest'];

export interface ProviderCallToCover {
  /** The call's number in the run. A retry of the same call keeps it. */
  step: number;
  serving: ProcessedRequest;
  request: ProviderRequest;
  /** A later call that has to stay possible, such as the report of a research run. */
  keepRoomFor?: ProviderRequest;
  hostedSearches?: number;
  /** A run that was admitted to finish on its plan, such as research. */
  hasToFinish?: boolean;
}

export interface RunHold {
  /** Asks the run's own ledger what it has spent, in this process and before it. */
  readRecordedSpend(): Promise<void>;
  spent(priceOf: (usage: ObservedProviderUsage) => number): number;
  /**
   * Holds what a provider call is expected to cost, or throws the refusal of the
   * ledger. Answers how often the provider may use its own tools when the room
   * does not pay for as often as the request asks, and null when it does.
   */
  cover(call: ProviderCallToCover): Promise<HostedToolLimits | null>;
  noteAnswered(
    serving: ProcessedRequest,
    request: ProviderRequest,
    usage: ObservedProviderUsage,
  ): void;
}

/**
 * What a run holds while it goes from call to call, for the tool loop and for
 * research. The ledger decides each top-up from the hold and the spend it has on
 * the request; this keeps what the ledger has to be told.
 */
export function createRunHold(input: {
  processed: ProcessedRequest;
  /** What this process counted, call by call. */
  usage: ObservedProviderUsage;
  /**
   * What the whole run spent under its billing key. A run that goes on in
   * another process has to give it: what is counted here starts from nothing.
   */
  recordedUsage?: (() => Promise<ObservedProviderUsage>) | undefined;
  /** The most the run may use, where whoever started it set less than the account has. */
  ceilingMicrousd?: number | undefined;
}): RunHold {
  const { processed, usage } = input;
  let recorded: { run: ObservedProviderUsage; counted: ObservedProviderUsage } | null = null;
  let answered: AnsweredPrompt | null = null;
  let covered = { step: 0, microusd: 0, available: 0 };

  const spent: RunHold['spent'] = (priceOf) =>
    recorded ? priceOf(recorded.run) + priceOf(usage) - priceOf(recorded.counted) : priceOf(usage);

  return {
    spent,
    async readRecordedSpend() {
      if (!input.recordedUsage || !(processed.managedUsage || processed.freeTrial)) return;
      const run = await input.recordedUsage();
      recorded = { run, counted: structuredClone(usage) };
    },
    async cover({ step, serving, request, keepRoomFor, hostedSearches, hasToFinish }) {
      const reservation = processed.managedUsage;
      if (!reservation) return null;
      const costOf = (call: ProviderRequest) =>
        expectedStepCost({
          provider: serving.provider,
          request: call,
          previous: answered,
          hostedSearches,
        });
      const cost = costOf(request);
      const kept = keepRoomFor ? costOf(keepRoomFor).callMicrousd : 0;
      const expected = cost.callMicrousd + hostedToolsMicrousd(cost) + kept;
      const pricing = { provider: processed.provider, model: processed.chatRequest.model };
      const spentMicrousd = spent((counted) =>
        observedManagedUsageChargeMicrousd(counted, pricing),
      );
      const left = (input.ceilingMicrousd ?? Number.POSITIVE_INFINITY) - spentMicrousd;
      const limits = () =>
        affordableHostedTools(
          cost,
          Math.min(covered.available, left) - kept,
          processed.creditFunded || left < covered.available ? 0 : 1,
        );
      if (covered.step === step && expected <= covered.microusd) return limits();

      const held = estimateMicrousdOf(reservation);
      // Admission's hold covers a first call it sized: nothing to ask the ledger.
      if (step === 1 && covered.step === 0 && spentMicrousd === 0 && expected <= held) {
        covered = { step, microusd: expected, available: held };
        return expected > left ? limits() : null;
      }
      const { availableMicrousd } = await coverManagedUsageStep({
        reservation,
        operationKey: `provider:${step}`,
        spentMicrousd,
        expectedMicrousd: expected,
        minimumMicrousd: processed.creditFunded
          ? cost.callMicrousd + kept
          : Math.min(cost.callMicrousd, estimateMicrousdOf(processed)),
        hasToFinish: hasToFinish === true && !processed.creditFunded,
        planTier: processed.subscriptionTier ?? '',
        isFlagship: processed.isFlagshipRequest,
      });
      covered = { step, microusd: expected, available: availableMicrousd };
      return limits();
    },
    noteAnswered(serving, request, callUsage) {
      if (!processed.managedUsage) return;
      answered = answeredPrompt(serving.provider, request, callUsage) ?? answered;
    },
  };
}

/**
 * The hold of an answer that is one provider call, asked again when the request as
 * it is sent is expected to cost more than admission held. Answers the request to
 * send. On a plan the hold grows as far as there is room and nothing is refused.
 */
export async function coverSingleCall(
  processed: ProcessedRequest,
  serving: ProcessedRequest,
): Promise<ProcessedRequest> {
  const hold = createRunHold({ processed, usage: createObservedProviderUsage() });
  const limits = await hold.cover({ step: 1, serving, request: serving.llmRequest });
  return limits
    ? { ...serving, llmRequest: withHostedToolLimits(serving.llmRequest, limits) }
    : serving;
}

/** What the person is told when the room does not pay for the searches a call asked for. */
export function fewerSearchesNotice(limits: HostedToolLimits): { summary: string; detail: string } {
  const searches = limits.search ?? limits.fetch ?? 0;
  return {
    summary: searches > 0 ? 'Fewer web searches this time' : 'No web search this time',
    detail:
      searches > 0
        ? `What is left of your usage covers ${searches} more web ${searches === 1 ? 'search' : 'searches'} here, so this answer may rest on fewer sources.`
        : 'What is left of your usage does not cover a web search, so this answer is written without one.',
  };
}

/** The refusal of a call, worded for this account as its admission refusal is, and what helps. */
export async function refusalForRun(
  refusal: ManagedUsageRequestError,
  processed: ProcessedRequest,
  userId: string | undefined,
): ReturnType<typeof usageRefusalForAccount> {
  if (!userId) return { error: refusal, recovery: null };
  return usageRefusalForAccount(refusal, {
    db: createClaimedUserScopedDb(getNeonDb(), {
      userId,
      organizationId: processed.organizationId ?? null,
    }),
    userId,
    surface: processed.chatSurface,
    resetShown: refusalResetShown(processed.chatSurface, refusal),
  });
}

/** Whether a refusal is a limit the person can wait for, raise or pay for. */
export function isUsageLimitRefusal(refusal: ManagedUsageRequestError): boolean {
  return Boolean(classifyManagedQuotaErrorCode(refusal.code));
}

/** The two frames that end a turn at a usage limit and keep what it wrote. */
export function usageLimitStopFrames(refusal: ManagedUsageRequestError, model: string): string[] {
  const stop: UsageLimitStop = {
    code: refusal.code,
    message: refusal.message,
    ...(refusal.limitContext?.resetsAt ? { resets_at: refusal.limitContext.resetsAt } : {}),
    ...(refusal.limitContext?.alternativeModel
      ? { alternative_model: refusal.limitContext.alternativeModel }
      : {}),
  };
  return [
    { choices: [{ index: 0, delta: { [USAGE_LIMIT_STOP_DELTA_KEY]: stop } }], model },
    { choices: [{ delta: {}, finish_reason: USAGE_LIMIT_FINISH_REASON, index: 0 }], model },
  ].map((frame) => `data: ${JSON.stringify(frame)}\n\n`);
}
