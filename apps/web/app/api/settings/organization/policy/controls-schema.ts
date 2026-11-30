import { z } from 'zod';
import { routeRestrictionVocabulary, type RouteRestrictionVocabulary } from '@agiworkforce/routing';
import {
  WORKSPACE_CODE_TOGGLE_KEYS,
  WORKSPACE_FEATURES,
  WORKSPACE_REASONING_EFFORTS,
  getModelMetadataById,
  isAutoModeModelId,
  type WorkspaceCodeToggleKey,
} from '@agiworkforce/types';

const MAX_ALLOWED_COUNTRIES = 250;
const FeatureAccessSchema = z
  .object(Object.fromEntries(WORKSPACE_FEATURES.map((feature) => [feature, z.boolean()])))
  .partial()
  .strict();
const ModelIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine(
    (id) => isAutoModeModelId(id) || Boolean(getModelMetadataById(id)),
    'That model is not in the model catalog',
  );
const MAX_CODE_HOSTS = 200;
const CodeHostSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^(\*\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/,
    'Use a hostname such as example.com or *.example.com',
  );

const MAX_INFERENCE_IDS = 200;

function registryIdList(
  pick: (vocabulary: RouteRestrictionVocabulary) => ReadonlySet<string>,
  label: string,
) {
  return z
    .array(z.string().trim().toLowerCase().min(1).max(100))
    .max(MAX_INFERENCE_IDS)
    .superRefine((ids, context) => {
      const known = pick(routeRestrictionVocabulary());
      for (const id of ids) {
        if (!known.has(id)) {
          context.addIssue({ code: 'custom', message: `"${id}" is not a known ${label}` });
        }
      }
    });
}

/**
 * The inference block: separate developer, operator, gateway, processing and
 * storage dimensions. An allow-list is `null` to lift it and a list to set it
 * (`[]` allows nothing; for gateways, direct connections only). Every id must
 * be one the registry's routes carry, so a block can never silently match
 * nothing.
 */
export const InferenceControlsPatchSchema = z
  .object({
    allowedDevelopers: registryIdList((v) => v.developers, 'model developer').nullable(),
    blockedDevelopers: registryIdList((v) => v.developers, 'model developer'),
    allowedOperators: registryIdList((v) => v.operators, 'inference provider').nullable(),
    blockedOperators: registryIdList((v) => v.operators, 'inference provider'),
    allowedGateways: registryIdList((v) => v.gateways, 'gateway').nullable(),
    blockedGateways: registryIdList((v) => v.gateways, 'gateway'),
    processingLocations: registryIdList((v) => v.locations, 'location').nullable(),
    storageLocations: registryIdList((v) => v.locations, 'location').nullable(),
  })
  .partial()
  .strict();

export const CodeControlsPatchSchema = z
  .object(
    Object.fromEntries(WORKSPACE_CODE_TOGGLE_KEYS.map((key) => [key, z.boolean()])) as Record<
      WorkspaceCodeToggleKey,
      z.ZodBoolean
    >,
  )
  .extend({
    allowedMcpServers: z.array(CodeHostSchema).max(MAX_CODE_HOSTS),
    allowedEgressHosts: z.array(CodeHostSchema).max(MAX_CODE_HOSTS),
    sessionRetentionDays: z.number().int().min(1).max(3650).nullable(),
  })
  .partial()
  .strict();

export const ControlsPatchSchema = z
  .object({
    featureAccess: FeatureAccessSchema,
    defaultModelId: ModelIdSchema.nullable(),
    maxReasoningEffort: z.enum(WORKSPACE_REASONING_EFFORTS).nullable(),
    allowedCountries: z
      .array(z.string().regex(/^[A-Za-z]{2}$/, 'Use two-letter country codes'))
      .max(MAX_ALLOWED_COUNTRIES),
    allowedSurfaces: z
      .array(z.enum(['web', 'desktop', 'mobile', 'cli', 'vscode', 'chrome']))
      .min(1)
      .max(6)
      .nullable(),
    inference: InferenceControlsPatchSchema.nullable(),
  })
  .partial()
  .strict();

/**
 * An override layer, not the workspace controls: `WorkspaceControlsLayer` is
 * the only shape that carries `code`. `ControlsPatchSchema` stays without it
 * because the policy route's `mergeControls` rebuilds the controls object field
 * by field and would drop a `code` key rather than refuse it.
 */
export const OverrideLayerPatchSchema = ControlsPatchSchema.extend({
  code: CodeControlsPatchSchema.optional(),
}).strict();
