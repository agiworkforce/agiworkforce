import 'server-only';

import {
  AD_NO_TOPIC,
  AD_UNSURE,
  ADS_CANDIDATE_PLAN_TIERS,
  ADS_SURFACES,
  AdClassifierOutputSchema,
  type AdDecisionResponse,
  type AdTopic,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import { logger } from '@/lib/logger';

import {
  adCapReached,
  classifierCapReached,
  readAdCapState,
  readClassifierCallState,
} from './caps';
import type { AdClassifier } from './classifier';
import type { AdsConfig } from './config';
import {
  AD_ELIGIBLE_TASK_TYPES,
  type AdArm,
  type AdDecisionReason,
  type AdRefusalReason,
} from './constants';
import {
  conversationHeldSensitive,
  evaluateAdEligibility,
  readAdTurnTexts,
  readEarlierUserMessages,
  type AdEligibleTurn,
} from './eligibility';
import type { AdsHoldoutArm } from './holdout';
import { sensitiveCategoriesIn, topicsCuedIn } from './lexical';
import { readAdPreferences } from './preferences';
import type { AdProvider } from './provider';
import { matchSignalsFor } from './signals';

/**
 * One decision, in the order that keeps the model call last: the cheap checks
 * (switches, eligibility from recorded facts, the opt-out signal, the holdout),
 * the word lists over the whole conversation, then the caps, the person's
 * hidden topics and a creative that could match, then the claim of the answer,
 * the daily limits on model calls and the one classifier call. The word lists
 * run before the caps so a sensitive turn is always remembered as one. Anything
 * unsure is no ad.
 *
 * A request for an answer that already has a decision repeats every cheap check
 * before it returns that decision, and counts nothing: no second model call and
 * no second cap count. The claim is the decision's first row, written before
 * the model is called, so a parallel request for the same answer finds it and
 * answers none; it is finished once, into the ad or the reason there was none.
 *
 * The holdout sits straight after the checks both arms share. A control-arm
 * person stops there with a row, and every ads-arm person who got that far ends
 * with exactly one row too, so the two arms' exposure counts the same
 * population and the caps, which only the ads arm can reach, cannot skew it.
 */

export interface AdDecisionDeps {
  /** The person's own handle: every read and write is under their row security. */
  db: DatabaseAdapter;
  provider: AdProvider;
  /** Injected, so tests pass a double and only the route wires the model. */
  classifier: AdClassifier;
  resolveArm: (subject: FlagSubject) => Promise<AdsHoldoutArm>;
  readAdultEligibility: (userId: string) => Promise<string>;
  /** The provider the topic check will call, from the registry; null when it cannot be read. */
  classifierProvider: () => string | null;
  config: AdsConfig;
  now?: () => number;
}

export interface AdDecisionInput {
  userId: string;
  conversationId: string;
  messageId: string;
  /** What the verified credential proved, never a header. */
  surface: string | null;
  /** The plan the entitlement holds now. */
  planTier: string | null;
  /** An active workspace scope: a workspace never sees an ad. */
  organizationId: string | null;
  /** `Sec-GPC: 1` on the request. */
  optedOut: boolean;
  providerHouseOn: boolean;
  subject: FlagSubject;
  /** A coarse region for the provider, never a country. */
  countryGroup: string | null;
}

const NONE: AdDecisionResponse = { outcome: 'none' };

/** Written to the claim row before it is finished. */
const CLAIM_REASON: AdDecisionReason = 'classifying';

interface ExistingDecision {
  id: string;
  outcome: string;
  topic: string | null;
  ad_id: string | null;
}

interface NewDecision {
  arm: AdArm;
  outcome: 'ad' | 'none';
  reason: AdDecisionReason;
  topic?: AdTopic;
  provider?: string;
  adId?: string;
  /** What the person saw, copied so the history survives a pause of the creative. */
  adAdvertiser?: string;
  adTitle?: string;
  latencyMs: number;
}

class DeadlineError extends Error {
  constructor() {
    super('ads decision deadline');
    this.name = 'DeadlineError';
  }
}

/** Resolves with the work, or rejects when the budget is spent, whichever comes first. */
function withinDeadline<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DeadlineError());
      return;
    }
    const onAbort = () => reject(new DeadlineError());
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error instanceof Error ? error : new Error('ads decision step failed'));
      },
    );
  });
}

async function readExisting(
  db: DatabaseAdapter,
  userId: string,
  messageId: string,
): Promise<ExistingDecision | null> {
  const [row] = await db.query<ExistingDecision>(
    `select id, outcome, topic, ad_id
       from public.ad_decisions
      where message_id = $1::uuid
        and user_id = $2`,
    [messageId, userId],
  );
  return row ?? null;
}

/**
 * The first write of a decision. A conflict on the message means another
 * request already decided, or is deciding, this answer.
 */
async function insertDecision(
  db: DatabaseAdapter,
  input: AdDecisionInput,
  decision: NewDecision,
): Promise<string | null> {
  const [row] = await db.query<{ id: string }>(
    `insert into public.ad_decisions
       (user_id, conversation_id, message_id, arm, outcome, reason, topic, provider, ad_id,
        ad_advertiser, ad_title, latency_ms)
     values ($1, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     on conflict (message_id) do nothing
     returning id`,
    [
      input.userId,
      input.conversationId,
      input.messageId,
      decision.arm,
      decision.outcome,
      decision.reason,
      decision.topic ?? null,
      decision.provider ?? null,
      decision.adId ?? null,
      decision.adAdvertiser ?? null,
      decision.adTitle ?? null,
      Math.max(0, Math.round(decision.latencyMs)),
    ],
  );
  return row?.id ?? null;
}

/**
 * Finishes the claim of an answer, once. The only update the table takes: it
 * fixes the columns a finished decision carries, only where the row is still a
 * claim and is the person's own, so a second finish or a finished decision is
 * left alone. No row back means the claim is gone (their ads data was deleted
 * meanwhile), and nothing may be shown from a decision that is not stored.
 */
async function finishClaim(
  db: DatabaseAdapter,
  input: AdDecisionInput,
  claimId: string,
  decision: NewDecision,
): Promise<string | null> {
  const [row] = await db.query<{ id: string }>(
    `update public.ad_decisions
        set outcome = $3, reason = $4, topic = $5, provider = $6, ad_id = $7,
            ad_advertiser = $8, ad_title = $9, latency_ms = $10
      where id = $1::uuid
        and user_id = $2
        and reason = $11
      returning id`,
    [
      claimId,
      input.userId,
      decision.outcome,
      decision.reason,
      decision.topic ?? null,
      decision.provider ?? null,
      decision.adId ?? null,
      decision.adAdvertiser ?? null,
      decision.adTitle ?? null,
      Math.max(0, Math.round(decision.latencyMs)),
      CLAIM_REASON,
    ],
  );
  return row?.id ?? null;
}

function refuse(reason: AdRefusalReason): AdDecisionResponse {
  logger.debug({ event: 'ads_refused', reason }, '[ads] no ad before the holdout');
  return NONE;
}

type CheapChecks = { open: true; turn: AdEligibleTurn } | { open: false };

/**
 * The checks a decision depends on that cost no model call, in the order the first request and
 * every repeat of it both take. A failure is no ad and, before the holdout, no row.
 */
async function passCheapChecks(deps: AdDecisionDeps, input: AdDecisionInput): Promise<CheapChecks> {
  const closed = (reason: AdRefusalReason): CheapChecks => {
    refuse(reason);
    return { open: false };
  };
  if (!(ADS_SURFACES as readonly string[]).includes(input.surface ?? '')) {
    return closed('surface_not_allowed');
  }
  if (!(ADS_CANDIDATE_PLAN_TIERS as readonly string[]).includes(input.planTier ?? '')) {
    return closed('plan_not_allowed');
  }
  if (input.organizationId !== null) return closed('workspace_scope');
  if ((await deps.readAdultEligibility(input.userId)) !== 'confirmed') {
    return closed('adult_unconfirmed');
  }
  if (input.optedOut) return closed('opt_out_signal');

  const eligibility = await evaluateAdEligibility(deps.db, {
    userId: input.userId,
    conversationId: input.conversationId,
    messageId: input.messageId,
    freshnessMs: deps.config.decisionFreshnessMs,
    classifierProvider: deps.classifierProvider(),
  });
  if (!eligibility.eligible) {
    logger.debug({ event: 'ads_ineligible', reason: eligibility.reason }, '[ads] ineligible');
    return { open: false };
  }
  return { open: true, turn: eligibility.turn };
}

/**
 * A decision already taken for this answer is returned, never retaken, and costs no model call and
 * no cap count. Everything that could have changed since it was taken is checked again first: the
 * provider switch, the person's hidden ads and topics, and that the creative is still approved and
 * inside its dates. Any failure is no ad.
 */
async function replayExisting(
  deps: AdDecisionDeps,
  input: AdDecisionInput,
  existing: ExistingDecision,
  signal: AbortSignal,
): Promise<AdDecisionResponse> {
  if (existing.outcome !== 'ad' || existing.ad_id === null || existing.topic === null) return NONE;
  if (!input.providerHouseOn) return NONE;
  const preferences = await readAdPreferences(deps.db, input.userId);
  if (preferences.hiddenAdIds.includes(existing.ad_id)) return NONE;
  if (preferences.hiddenTopics.includes(existing.topic as AdTopic)) return NONE;
  const ad = await deps.provider.find(existing.ad_id, signal);
  if (!ad) return NONE;
  return {
    outcome: 'ad',
    decisionId: existing.id,
    ad,
    why: {
      topic: existing.topic as AdTopic,
      signals: matchSignalsFor(deps.provider.id),
    },
  };
}

export async function decideAd(
  deps: AdDecisionDeps,
  input: AdDecisionInput,
): Promise<AdDecisionResponse> {
  const now = deps.now ?? Date.now;
  const startedAt = now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.config.decisionDeadlineMs);
  const { signal } = controller;
  // Held in one object because the steps below assign it from inside the async body.
  const progress: {
    arm: AdArm | null;
    claimId: string | null;
    /** The classifier was called: its spend is real whatever happens next. */
    called: boolean;
  } = { arm: null, claimId: null, called: false };

  const record = (decision: Omit<NewDecision, 'arm' | 'latencyMs'>): Promise<string | null> => {
    const full: NewDecision = {
      ...decision,
      arm: progress.arm ?? 'ads',
      latencyMs: now() - startedAt,
    };
    return progress.claimId === null
      ? insertDecision(deps.db, input, full)
      : finishClaim(deps.db, input, progress.claimId, full);
  };

  const none = async (reason: AdDecisionReason): Promise<AdDecisionResponse> => {
    await record({ outcome: 'none', reason });
    return NONE;
  };

  try {
    return await withinDeadline(
      (async (): Promise<AdDecisionResponse> => {
        const checks = await passCheapChecks(deps, input);
        if (!checks.open) return NONE;
        const { turn } = checks;

        // Read after the checks, so a repeat of a request is held to every one of them.
        const existing = await readExisting(deps.db, input.userId, input.messageId);
        if (existing) return replayExisting(deps, input, existing, signal);

        const assigned = await deps.resolveArm(input.subject);
        // The deadline has already answered the request. What this body still runs would write rows
        // and spend a model call for an answer nobody is waiting on, so it stops.
        if (signal.aborted) throw new DeadlineError();
        if (assigned === 'none') return refuse('no_experiment');
        progress.arm = assigned;
        if (assigned === 'control') return none('holdout');

        if (!input.providerHouseOn) return none('provider_off');

        // The sensitivity screen comes before the caps and the hidden-topic stop, so a sensitive turn
        // is recorded as one even on a day it could never have been shown an ad, and the conversation
        // stays sensitive. A conversation that was sensitive once stays so; that is asked first.
        if (
          await conversationHeldSensitive(deps.db, {
            userId: input.userId,
            conversationId: input.conversationId,
          })
        ) {
          return none('sensitive_conversation');
        }

        const texts = await readAdTurnTexts(deps.db, {
          conversationId: input.conversationId,
          messageId: input.messageId,
          userMessageId: turn.userMessageId,
          maxChars: deps.config.classifierInputChars,
        });
        if (!texts) return none('error');

        const combined = `${texts.userText}\n${texts.answerText}`;
        if (sensitiveCategoriesIn(combined).length > 0) return none('sensitive_terms');
        const earlier = await readEarlierUserMessages(deps.db, {
          conversationId: input.conversationId,
          leafMessageId: input.messageId,
          messages: deps.config.sensitiveScreenMessages,
          chars: deps.config.sensitiveScreenChars,
        });
        if (earlier.some((message) => sensitiveCategoriesIn(message).length > 0)) {
          return none('sensitive_conversation');
        }

        const caps = adCapReached(
          await readAdCapState(deps.db, {
            userId: input.userId,
            conversationId: input.conversationId,
          }),
          deps.config,
        );
        if (caps) return none(caps);

        const preferences = await readAdPreferences(deps.db, input.userId);
        const offered = await deps.provider.availableTopics(signal);
        if (offered.length === 0) return none('no_creative');
        const candidateTopics = offered.filter(
          (topic) => !preferences.hiddenTopics.includes(topic),
        );
        if (candidateTopics.length === 0) return none('topic_hidden');

        if (!(AD_ELIGIBLE_TASK_TYPES as readonly string[]).includes(turn.taskType)) {
          return none('no_intent');
        }
        if (topicsCuedIn(combined, candidateTopics).length === 0) {
          // A cue only for a topic the person hid is their choice, not an answer with no intent.
          const hiddenOffered = offered.filter((topic) => preferences.hiddenTopics.includes(topic));
          return none(
            topicsCuedIn(combined, hiddenOffered).length > 0 ? 'topic_hidden' : 'no_intent',
          );
        }

        if (signal.aborted) throw new DeadlineError();

        // One check per answer: the claim is a row, so a parallel request finds it and answers none.
        progress.claimId = await insertDecision(deps.db, input, {
          arm: 'ads',
          outcome: 'none',
          reason: CLAIM_REASON,
          latencyMs: now() - startedAt,
        });
        if (progress.claimId === null) return NONE;
        // A claim that outlived the deadline is finished here: nothing else will, and no call was made.
        if (signal.aborted) return none('deadline');

        // Counted after the claim, which is counted: parallel requests see each other, and a
        // count that cannot be read is the limit reached.
        const spent = classifierCapReached(
          await readClassifierCallState(deps.db, input.userId),
          deps.config,
        );
        if (spent) return none(spent);
        if (signal.aborted) return none('deadline');

        progress.called = true;
        const raw = await deps.classifier(
          {
            // Only so the call is admitted under this person's own routing preferences.
            userId: input.userId,
            userText: texts.userText,
            answerText: texts.answerText,
            servedProvider: turn.servedProvider,
            providerLimits: turn.providerLimits,
          },
          signal,
        );
        // The model call cannot be stopped, so a reply that arrives after the budget is dropped.
        if (signal.aborted) throw new DeadlineError();
        const verdict = AdClassifierOutputSchema.safeParse(raw);
        if (!verdict.success) return none('classifier_failed');
        const { sensitive, categories, topic, language } = verdict.data;
        if (sensitive === 'yes' || categories.length > 0) return none('classifier_sensitive');
        if (sensitive === AD_UNSURE || topic === AD_UNSURE || language === AD_UNSURE) {
          return none('classifier_unsure');
        }
        if (topic === AD_NO_TOPIC) return none('classifier_no_topic');
        if (!candidateTopics.includes(topic)) return none('no_match');

        const selection = await deps.provider.select(
          {
            topic,
            locale: language,
            countryGroup: input.countryGroup,
            excludedAdIds: preferences.hiddenAdIds,
            hiddenTopics: preferences.hiddenTopics,
          },
          signal,
        );
        if (!selection) return none('no_match');

        const decisionId = await record({
          outcome: 'ad',
          reason: 'ad_shown',
          topic: selection.topic,
          provider: deps.provider.id,
          adId: selection.ad.id,
          adAdvertiser: selection.ad.advertiser,
          adTitle: selection.ad.title,
        });
        // No row back: a parallel request decided this answer first, or the claim was deleted.
        if (decisionId === null) return NONE;
        return {
          outcome: 'ad',
          decisionId,
          ad: selection.ad,
          why: { topic: selection.topic, signals: matchSignalsFor(deps.provider.id) },
        };
      })(),
      signal,
    );
  } catch (error) {
    const timedOut = error instanceof DeadlineError;
    logger.warn(
      {
        event: timedOut ? 'ads_deadline' : 'ads_decision_failed',
        errorKind: error instanceof Error ? error.name : 'unknown',
      },
      '[ads] decision ended with no ad',
    );
    // Only an answer that reached the holdout gate has an exposure to record, and a claim must
    // always be finished. Once the classifier was called, its spend counts whatever ended it.
    if (progress.arm !== null) {
      const reason: AdDecisionReason = progress.called
        ? timedOut
          ? 'classifier_timeout'
          : 'classifier_failed'
        : timedOut
          ? 'deadline'
          : 'error';
      await record({ outcome: 'none', reason }).catch(() => null);
    }
    return NONE;
  } finally {
    clearTimeout(timer);
  }
}
