import { BILLING_PLAN_PRICING, type SourceSurface } from '@agiworkforce/types';
import { z } from 'zod';

export const ADS_SURFACES = ['web', 'desktop'] as const satisfies readonly SourceSurface[];
export type AdsSurface = (typeof ADS_SURFACES)[number];

export const ADS_CANDIDATE_PLAN_TIERS = [
  BILLING_PLAN_PRICING.free.id,
  BILLING_PLAN_PRICING.basic.id,
] as const;
export type AdsCandidatePlanTier = (typeof ADS_CANDIDATE_PLAN_TIERS)[number];

export const AD_SENSITIVE_CATEGORIES = [
  'health',
  'mental_health',
  'crisis',
  'politics',
  'religion',
  'sexuality',
  'legal_trouble',
  'money_trouble',
  'minors',
] as const;
export const AdSensitiveCategorySchema = z.enum(AD_SENSITIVE_CATEGORIES);
export type AdSensitiveCategory = z.infer<typeof AdSensitiveCategorySchema>;

export const AD_TOPICS = [
  'software',
  'developer_tools',
  'productivity',
  'writing',
  'learning',
  'travel',
  'food_and_drink',
  'home',
  'electronics',
  'entertainment',
] as const;
export const AdTopicSchema = z.enum(AD_TOPICS);
export type AdTopic = z.infer<typeof AdTopicSchema>;

export const AD_REPORT_REASONS = [
  'misleading',
  'offensive',
  'irrelevant',
  'sensitive_topic',
  'repetitive',
  'other',
] as const;
export const AdReportReasonSchema = z.enum(AD_REPORT_REASONS);
export type AdReportReason = z.infer<typeof AdReportReasonSchema>;

export const AD_EVENT_TYPES = ['impression', 'click', 'hide', 'report'] as const;
export const AdEventTypeSchema = z.enum(AD_EVENT_TYPES);
export type AdEventType = z.infer<typeof AdEventTypeSchema>;

export const AD_MATCH_SIGNALS = ['current_turn', 'language', 'region'] as const;
export const AdMatchSignalSchema = z.enum(AD_MATCH_SIGNALS);
export type AdMatchSignal = z.infer<typeof AdMatchSignalSchema>;

export const AD_LANGUAGES = [
  'en',
  'es',
  'hi',
  'ar',
  'de',
  'fr',
  'it',
  'ja',
  'ko',
  'pt',
  'ru',
  'zh',
] as const;
export const AdLanguageSchema = z.enum(AD_LANGUAGES);
export type AdLanguage = z.infer<typeof AdLanguageSchema>;

export const AD_UNSURE = 'unsure';
export const AD_NO_TOPIC = 'none';

export const AD_ID_MAX_CHARS = 64;
export const AD_ADVERTISER_MAX_CHARS = 80;
export const AD_TITLE_MAX_CHARS = 90;
export const AD_BODY_MAX_CHARS = 300;
export const AD_CTA_LABEL_MAX_CHARS = 40;
export const AD_PATH_MAX_CHARS = 2048;

/**
 * A path on this origin. Browsers drop tabs and newlines inside a URL, so
 * `/<tab>/host` would become protocol-relative: whitespace and control
 * characters are refused along with `//`, backslashes and anything that
 * names a scheme or host.
 */
const SAME_ORIGIN_PATH = /^\/(?![/\\])[^\s\\\p{Cc}]*$/u;

/**
 * A creative's link or image never points at this origin's API: a click or an image fetch is a
 * plain GET, and `/api/` holds routes that act on the signed-in person's own session. The rules
 * are plain regexes with no decoding and no path resolution, so the database check in
 * migration 0469 repeats them exactly and a case table can hold both to the same answers.
 *   1. the first segment is not `api` (case-insensitive), whether the slash after it is raw or
 *      percent-encoded;
 *   2. the first segment spells none of the letters of `api` in percent-encoding, so the name
 *      cannot be assembled from encoded characters;
 *   3. no dot segment, raw or percent-encoded, which a browser resolves before it asks, so
 *      `/x/../api/me` would otherwise reach `/api/me`.
 */
const API_FIRST_SEGMENT = /^\/api(?:[/?#]|%2f|$)/i;
const ENCODED_API_LETTER_IN_FIRST_SEGMENT = /^\/[^/?#]*%(?:41|49|50|61|69|70)/i;
const DOT_SEGMENT = /(?:^|\/)(?:\.|%2e){1,2}(?:$|[/?#]|%2f)/i;

/** Whether a path that satisfies the same-origin rule would still reach this origin's API. */
export function adPathReachesApi(value: string): boolean {
  return (
    API_FIRST_SEGMENT.test(value) ||
    ENCODED_API_LETTER_IN_FIRST_SEGMENT.test(value) ||
    DOT_SEGMENT.test(value)
  );
}

export const AdSameOriginPathSchema = z
  .string()
  .max(AD_PATH_MAX_CHARS)
  .regex(SAME_ORIGIN_PATH, 'must be a same-origin relative path')
  .refine((value) => !adPathReachesApi(value), 'must not point at this origin\u2019s API');

const AdIdSchema = z
  .string()
  .min(1)
  .max(AD_ID_MAX_CHARS)
  .regex(/^[A-Za-z0-9_-]+$/);

export const AdDecisionRequestSchema = z
  .object({
    conversationId: z.string().uuid(),
    messageId: z.string().uuid(),
  })
  .strict();
export type AdDecisionRequest = z.infer<typeof AdDecisionRequestSchema>;

const AdvertiserSchema = z.string().trim().min(1).max(AD_ADVERTISER_MAX_CHARS);
const AdTitleSchema = z.string().trim().min(1).max(AD_TITLE_MAX_CHARS);

export const AdUnitSchema = z
  .object({
    id: AdIdSchema,
    advertiser: AdvertiserSchema,
    title: AdTitleSchema,
    body: z.string().trim().min(1).max(AD_BODY_MAX_CHARS),
    ctaLabel: z.string().trim().min(1).max(AD_CTA_LABEL_MAX_CHARS),
    href: AdSameOriginPathSchema,
    imageUrl: AdSameOriginPathSchema.optional(),
  })
  .strict();
export type AdUnit = z.infer<typeof AdUnitSchema>;

export const AdWhySchema = z
  .object({
    topic: AdTopicSchema,
    signals: z.array(AdMatchSignalSchema).min(1).max(AD_MATCH_SIGNALS.length),
  })
  .strict();
export type AdWhy = z.infer<typeof AdWhySchema>;

export const AdSummarySchema = z
  .object({
    id: AdIdSchema,
    advertiser: AdvertiserSchema,
    title: AdTitleSchema,
  })
  .strict();
export type AdSummary = z.infer<typeof AdSummarySchema>;

export const AdDecisionResponseSchema = z.discriminatedUnion('outcome', [
  z
    .object({
      outcome: z.literal('ad'),
      decisionId: z.string().uuid(),
      ad: AdUnitSchema,
      why: AdWhySchema,
    })
    .strict(),
  z.object({ outcome: z.literal('none') }).strict(),
]);
export type AdDecisionResponse = z.infer<typeof AdDecisionResponseSchema>;

export const AdEventRequestSchema = z.discriminatedUnion('type', [
  z
    .object({
      decisionId: z.string().uuid(),
      type: z.enum(['impression', 'click', 'hide']),
    })
    .strict(),
  z
    .object({
      decisionId: z.string().uuid(),
      type: z.literal('report'),
      reason: AdReportReasonSchema.optional(),
    })
    .strict(),
]);
export type AdEventRequest = z.infer<typeof AdEventRequestSchema>;

export const AD_HISTORY_MAX_ITEMS = 500;

export const AdControlsResponseSchema = z
  .object({
    history: z
      .array(
        z
          .object({
            decisionId: z.string().uuid(),
            shownAt: z.string().datetime({ offset: true }),
            ad: AdSummarySchema,
            why: AdWhySchema,
          })
          .strict(),
      )
      .max(AD_HISTORY_MAX_ITEMS),
    hiddenAds: z.array(AdSummarySchema).max(AD_HISTORY_MAX_ITEMS),
    hiddenTopics: z.array(AdTopicSchema).max(AD_TOPICS.length),
  })
  .strict();
export type AdControlsResponse = z.infer<typeof AdControlsResponseSchema>;

export const AdControlsUpdateSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('unhide_ad'), adId: AdIdSchema }).strict(),
  z.object({ action: z.literal('hide_topic'), topic: AdTopicSchema }).strict(),
  z.object({ action: z.literal('show_topic'), topic: AdTopicSchema }).strict(),
]);
export type AdControlsUpdate = z.infer<typeof AdControlsUpdateSchema>;

export const AdClassifierOutputSchema = z
  .object({
    sensitive: z.enum(['yes', 'no', AD_UNSURE]),
    categories: z.array(AdSensitiveCategorySchema).max(AD_SENSITIVE_CATEGORIES.length),
    topic: z.union([AdTopicSchema, z.literal(AD_NO_TOPIC), z.literal(AD_UNSURE)]),
    language: z.union([AdLanguageSchema, z.literal(AD_UNSURE)]),
  })
  .strict();
export type AdClassifierOutput = z.infer<typeof AdClassifierOutputSchema>;

export const ADS_DECISION_PATH = '/api/ads/decision';
export const ADS_EVENTS_PATH = '/api/ads/events';
export const ADS_CONTROLS_PATH = '/api/ads/controls';
export const ADS_CONTROLS_DATA_PATH = '/api/ads/controls/data';
export const ADS_CONTROLS_PAGE_PATH = '/settings/ads';
