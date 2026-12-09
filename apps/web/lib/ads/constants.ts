/**
 * What the ads module fixes in code. Nothing here is a tunable: the caps live
 * in `config.ts`, the switches in `flags.ts`.
 *
 * This file imports nothing from the server, so the web client can read the
 * same defaults the server starts from.
 */

/**
 * How long the browser waits for a decision, in milliseconds. It is fixed in
 * code: the server's own deadline (`config.ts`) is bounded below it, so the
 * server always answers first.
 */
export const AD_CLIENT_BUDGET_MS = 4_500;

/** The most a server deadline may be set to, so it stays under the browser's wait. */
export const AD_SERVER_DEADLINE_CEILING_MS = AD_CLIENT_BUDGET_MS - 500;

/** User-level ad data is deleted this many days after it was written. */
export const ADS_RETENTION_DAYS = 30;

/** The holdout's arms, as `ad_decisions.arm` and `ad_metrics_daily.arm` store them. */
export const AD_ARMS = ['control', 'ads'] as const;
export type AdArm = (typeof AD_ARMS)[number];

/** The provider id the house catalogue writes into `ad_decisions.provider`. */
export const AD_PROVIDER_HOUSE = 'house';

/**
 * Why a decision ended without an ad. The reason stays in the server row and
 * is never sent to the client. Every code satisfies the table's shape check
 * (`^[a-z][a-z0-9_]{0,63}$`).
 */
export const AD_DECISION_REASONS = [
  'ad_shown',
  'holdout',
  'provider_off',
  'cap_per_day',
  'cap_per_conversation',
  'cap_spacing',
  'no_creative',
  'topic_hidden',
  'no_intent',
  'sensitive_terms',
  'classifier_failed',
  'classifier_sensitive',
  'classifier_unsure',
  'classifier_no_topic',
  'classifier_timeout',
  'no_match',
  'deadline',
  'error',
  /** The answer's claim: the topic check is running, or the request died while it ran. */
  'classifying',
  /** An earlier message of the conversation, or an earlier decision, was sensitive. */
  'sensitive_conversation',
  'cap_classifier_user',
  'cap_classifier_global',
] as const;
export type AdDecisionReason = (typeof AD_DECISION_REASONS)[number];

/**
 * The reasons a decision row can only have once the classifier was started: the claim and every way
 * a started check ends. The daily call limits and the roll-up count these rows. Migration 0469's
 * partial index and `ads_classifier_calls_last_day()` name the same list, which its test holds equal.
 */
export const AD_CLASSIFIER_CALL_REASONS: readonly AdDecisionReason[] = [
  'classifying',
  'ad_shown',
  'classifier_failed',
  'classifier_sensitive',
  'classifier_unsure',
  'classifier_no_topic',
  'classifier_timeout',
  'no_match',
];

/**
 * The reasons that make a conversation sensitive for good: any later answer in it gets no ad
 * without a model call. The reason of the row that first found the sensitivity is one of these.
 */
export const AD_SENSITIVE_DECISION_REASONS: readonly AdDecisionReason[] = [
  'sensitive_terms',
  'sensitive_conversation',
  'classifier_sensitive',
];

/** `ad_metrics_daily.arm` for a total that belongs to no arm. */
export const AD_METRIC_ARM_ALL = 'all';

/** Rows past the retention window that the nightly purge had not yet deleted when it stopped. */
export const AD_PURGE_BACKLOG_METRIC = 'purge_backlog_rows';

/**
 * Why a request was answered with no ad before the holdout gate. These are
 * logged as closed codes and never stored: no arm exists yet to key a row by.
 */
export const AD_REFUSAL_REASONS = [
  'surface_not_allowed',
  'plan_not_allowed',
  'workspace_scope',
  'adult_unconfirmed',
  'opt_out_signal',
  'not_eligible',
  'no_experiment',
] as const;
export type AdRefusalReason = (typeof AD_REFUSAL_REASONS)[number];

/** The turn kinds that may carry an ad, as recorded in `ad_turn_facts.task_type`. */
export const AD_ELIGIBLE_TASK_TYPES = ['general', 'simple_chat', 'creative_writing'] as const;

/** Largest conversation path the eligibility rule will read. Longer is ineligible. */
export const ADS_MAX_PATH_MESSAGES = 1000;
