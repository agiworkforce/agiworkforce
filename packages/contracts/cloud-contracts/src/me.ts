import { z } from 'zod';
import { TEAM_SEAT_TYPES } from '@agiworkforce/types';
import { EffectiveCapabilityDocumentSchema } from './capability-handshake';
import { ChatAttachmentLimitsWireSchema } from './chat-attachments';
import { ManagedCloudChatMessageLimitsWireSchema } from './conversations';
export { CLIENT_VERSION_HEADER } from './header-names';

export const ME_CLIENT_VERSION_PARAM = 'client_version';

export const MeSubscriptionSourceSchema = z.enum(['none', 'stripe', 'apple', 'google', 'manual']);

export const MeBillingOwnerSchema = z.enum(['organization', 'personal']);

export const MePlanSchema = z.object({
  tier: z.string(),
  display_name: z.string(),
  status: z.string(),
  current_period_end: z.number().nullable(),
  cancel_at_period_end: z.boolean().optional(),
  subscription_source: MeSubscriptionSourceSchema.optional(),
  billing_owner: MeBillingOwnerSchema.optional(),
  effective_tier: z.string().optional(),
  seat_type: z.enum(TEAM_SEAT_TYPES).nullable().optional(),
});

/**
 * A plan the person pays for themselves while a seat is the plan in effect, as
 * after a failed renewal. The store or Stripe can still charge it.
 */
export const MeOwnSubscriptionSchema = MePlanSchema.pick({
  tier: true,
  display_name: true,
  status: true,
  current_period_end: true,
  cancel_at_period_end: true,
}).extend({ subscription_source: z.enum(['stripe', 'apple', 'google']) });

export const MeFeatureFlagsSchema = z
  .object({
    advanced_model_access: z.boolean(),
    code_execution: z.boolean().optional(),
    generic_web_search: z.boolean().optional(),
  })
  // Forward-compat: the server may add flags before clients know about them.
  .catchall(z.unknown());

export const ME_ROUTING_PREFERENCES_PATH = '/api/me/routing-preferences';
export const ME_MEDIA_MODEL_OPTIONS_PATH = '/api/me/routing-preferences/media-models';

export const ROUTING_GEO_OVERLAYS = ['auto', 'us', 'in', 'cn'] as const;

/** What the routing preferences route stores and returns; unknown keys are dropped. */
/** A catalog model id; the server checks it is a runnable media model before saving. */
const MediaModelPreferenceSchema = z.string().trim().min(1).max(128);

export const RoutingPreferencesSchema = z.object({
  us_only: z.boolean().optional(),
  geo_overlay: z.enum(ROUTING_GEO_OVERLAYS).optional(),
  /**
   * The image model a chat on any text model uses when the request names none.
   * Absent means Automatic, the registry's image slot; null in a write clears it.
   */
  image_model: MediaModelPreferenceSchema.nullable().optional(),
  /** The video equivalent of `image_model`. */
  video_model: MediaModelPreferenceSchema.nullable().optional(),
});
export type RoutingPreferences = z.infer<typeof RoutingPreferencesSchema>;

/** One image or video model the account may save, and why it cannot be chosen when it cannot. */
export const ImageModelPreferenceOptionSchema = z.object({
  model_id: z.string(),
  name: z.string(),
  runnable: z.boolean(),
  /** One line, present only when `runnable` is false. */
  reason: z.string().optional(),
});
export type ImageModelPreferenceOption = z.infer<typeof ImageModelPreferenceOptionSchema>;

const MediaModelPreferenceKindSchema = z.object({
  /** The model Automatic resolves to today, or null when none can run. */
  automatic: z.object({ model_id: z.string(), name: z.string() }).nullable(),
  options: z.array(ImageModelPreferenceOptionSchema),
  /** Present when the saved model can no longer run; generations use Automatic. */
  notice: z.string().optional(),
});

/** What Settings offers for the image and video models. */
export const MediaModelPreferenceOptionsReplySchema = z.object({
  image: MediaModelPreferenceKindSchema,
  video: MediaModelPreferenceKindSchema,
});
export type MediaModelPreferenceOptionsReply = z.infer<
  typeof MediaModelPreferenceOptionsReplySchema
>;

export const MeRoutingPreferencesSchema = z
  .object({
    us_only: z.boolean().optional(),
    geo_overlay: z.string().optional(),
    image_model: z.string().optional(),
    video_model: z.string().optional(),
  })
  .catchall(z.unknown());

/**
 * A capability the server has switched off, with the sentence to show whoever
 * hits it. `reason` is null when the switch carries no explanation, which is
 * the difference between "this build is held off, here is why" and "off".
 */
export const MeDisabledFeatureSchema = z.object({
  capability: z.string(),
  reason: z.string().nullable(),
});

export const MeProfileSchema = z.object({
  display_name: z.string().nullable(),
  preferred_name: z.string().nullable(),
  work_description: z.string().nullable(),
});

/** The region the member's active workspace stores its data in; null outside a workspace. */
export const MeWorkspaceDataRegionSchema = z.object({
  id: z.string(),
  label: z.string(),
});

export const MeResponseSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  name: z.string(),
  profile: MeProfileSchema.optional(),
  avatar_url: z.string().nullable(),
  created_at: z.union([z.string(), z.number()]).nullable(),
  updated_at: z.number(),
  plan: MePlanSchema,
  /** Present only beside a seat, and only while the plan is not over. */
  own_subscription: MeOwnSubscriptionSchema.optional(),
  feature_flags: MeFeatureFlagsSchema,
  feature_flag_variants: z.record(z.string(), z.string()).optional(),
  routing_preferences: MeRoutingPreferencesSchema,
  capability_handshake: EffectiveCapabilityDocumentSchema.optional(),
  /** On Free: bought credits pay now for what Free does not include. */
  credits_pay: z.boolean().optional(),
  disabled_features: z.array(MeDisabledFeatureSchema).optional(),
  workspace_data_region: MeWorkspaceDataRegionSchema.nullable().optional(),
  /**
   * The chat attachment limits this account is held to, so a client can raise
   * its own checks without a release. A malformed block reads as absent and the
   * client keeps the limits it was built with.
   */
  attachment_limits: ChatAttachmentLimitsWireSchema.optional().catch(undefined),
  /**
   * The chat message length limits the server enforces, so a client sends a
   * longer newest message only to a server that accepts it. A malformed block
   * reads as absent and the client keeps the limit it was built with.
   */
  message_limits: ManagedCloudChatMessageLimitsWireSchema.optional().catch(undefined),
  /**
   * The session that asked, and when the server ends it however much it is used
   * (milliseconds since the epoch). Absent when the server does not know.
   */
  session: z.object({ id: z.string(), ends_at: z.number() }).optional().catch(undefined),
});

export type MePlan = z.infer<typeof MePlanSchema>;
export type MeOwnSubscription = z.infer<typeof MeOwnSubscriptionSchema>;
export type MeSubscriptionSource = z.infer<typeof MeSubscriptionSourceSchema>;
export type MeBillingOwner = z.infer<typeof MeBillingOwnerSchema>;
export type MeProfile = z.infer<typeof MeProfileSchema>;
export type MeDisabledFeature = z.infer<typeof MeDisabledFeatureSchema>;
export type MeWorkspaceDataRegion = z.infer<typeof MeWorkspaceDataRegionSchema>;
export type MeResponse = z.infer<typeof MeResponseSchema>;

export function parseMeResponse(data: unknown): MeResponse {
  return MeResponseSchema.parse(data);
}

/**
 * How long a client may act on a plan it read from `/api/me` before reading it
 * again. The server enforces every request regardless; this bounds how long a
 * client shows or routes on a plan that changed on another device.
 */
export const ME_PLAN_MAX_AGE_MS = 5 * 60_000;

export function isMePlanStale(readAtIso: string | null, nowMs: number = Date.now()): boolean {
  if (readAtIso === null) return true;
  const readAtMs = Date.parse(readAtIso);
  return !Number.isFinite(readAtMs) || nowMs - readAtMs >= ME_PLAN_MAX_AGE_MS;
}
