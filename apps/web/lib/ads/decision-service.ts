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

import { adCapReached, readAdCapState } from './caps';
import type { AdClassifier } from './classifier';
import type { AdsConfig } from './config';
import {
  AD_ELIGIBLE_TASK_TYPES,
  type AdArm,
  type AdDecisionReason,
  type AdRefusalReason,
} from './constants';
import { evaluateAdEligibility, readAdTurnTexts } from './eligibility';
import type { AdsHoldoutArm } from './holdout';
import { sensitiveCategoriesIn, topicsCuedIn } from './lexical';
import { readAdPreferences } from './preferences';
import type { AdProvider } from './provider';
import { matchSignalsFor } from './signals';

/**
 * One decision, in the order that keeps the model call last: the cheap checks
 * (switches, eligibility from recorded facts, the opt-out signal, the holdout,
 * the caps, the person's hidden topics, a creative that could match), then the
 * word lists, then the one classifier call. Anything unsure is no ad.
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
 * The one write of a decision. The table has no update grant, so a decision is
 * never a pending row finished later: it is one insert, and a conflict on the
 * message means another request already decided this answer.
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

function refuse(reason: AdRefusalReason): AdDecisionResponse {
  logger.debug({ event: 'ads_refused', reason }, '[ads] no ad before the holdout');
  return NONE;
}

async function replayExisting(
  deps: AdDecisionDeps,
  existing: ExistingDecision,
  signal: AbortSignal,
): Promise<AdDecisionResponse> {
  if (existing.outcome !== 'ad' || existing.ad_id === null || existing.topic === null) return NONE;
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
  const progress: { arm: AdArm | null; inClassifier: boolean } = { arm: null, inClassifier: false };

  const record = (decision: Omit<NewDecision, 'arm' | 'latencyMs'>): Promise<string | null> =>
    insertDecision(deps.db, input, {
      ...decision,
      arm: progress.arm ?? 'ads',
      latencyMs: now() - startedAt,
    });

  const none = async (reason: AdDecisionReason): Promise<AdDecisionResponse> => {
    await record({ outcome: 'none', reason });
    return NONE;
  };

  try {
    return await withinDeadline(
      (async (): Promise<AdDecisionResponse> => {
        // A decision already taken for this answer is replayed, never retaken,
        // and costs no model call.
        const existing = await readExisting(deps.db, input.userId, input.messageId);
        if (existing) return replayExisting(deps, existing, signal);

        if (!(ADS_SURFACES as readonly string[]).includes(input.surface ?? '')) {
          return refuse('surface_not_allowed');
        }
        if (!(ADS_CANDIDATE_PLAN_TIERS as readonly string[]).includes(input.planTier ?? '')) {
          return refuse('plan_not_allowed');
        }
        if (input.organizationId !== null) return refuse('workspace_scope');
        if ((await deps.readAdultEligibility(input.userId)) !== 'confirmed') {
          return refuse('adult_unconfirmed');
        }
        if (input.optedOut) return refuse('opt_out_signal');

        const eligibility = await evaluateAdEligibility(deps.db, {
          userId: input.userId,
          conversationId: input.conversationId,
          messageId: input.messageId,
          freshnessMs: deps.config.decisionFreshnessMs,
        });
        if (!eligibility.eligible) {
          logger.debug({ event: 'ads_ineligible', reason: eligibility.reason }, '[ads] ineligible');
          return NONE;
        }

        const assigned = await deps.resolveArm(input.subject);
        if (assigned === 'none') return refuse('no_experiment');
        progress.arm = assigned;
        if (assigned === 'control') return none('holdout');

        if (!input.providerHouseOn) return none('provider_off');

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

        const texts = await readAdTurnTexts(deps.db, {
          conversationId: input.conversationId,
          messageId: input.messageId,
          userMessageId: eligibility.turn.userMessageId,
          maxChars: deps.config.classifierInputChars,
        });
        if (!texts) return none('error');

        if (!(AD_ELIGIBLE_TASK_TYPES as readonly string[]).includes(eligibility.turn.taskType)) {
          return none('no_intent');
        }
        const combined = `${texts.userText}\n${texts.answerText}`;
        if (topicsCuedIn(combined, candidateTopics).length === 0) return none('no_intent');
        if (sensitiveCategoriesIn(combined).length > 0) return none('sensitive_terms');

        progress.inClassifier = true;
        const raw = await deps.classifier(
          {
            // Only so the call is admitted under this person's own routing preferences.
            userId: input.userId,
            userText: texts.userText,
            answerText: texts.answerText,
            providerLimits: eligibility.turn.providerLimits,
          },
          signal,
        );
        progress.inClassifier = false;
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
        // A conflict means a parallel request decided this answer first.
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
    // Only an answer that reached the holdout gate has an exposure to record.
    if (progress.arm !== null) {
      const reason: AdDecisionReason = timedOut
        ? progress.inClassifier
          ? 'classifier_timeout'
          : 'deadline'
        : 'error';
      await record({ outcome: 'none', reason }).catch(() => null);
    }
    return NONE;
  } finally {
    clearTimeout(timer);
  }
}
