import {
  agiCodeMinimumPlan,
  scheduledTasksMinimumPlan,
  BILLING_PLAN_CAPABILITY_TIERS,
  BILLING_PLAN_PRICING,
  COMPANY_SITE_NAME,
  billingPlanCapabilityPlanLabels,
  connectorsAvailabilityNote,
  enterpriseSsoAvailabilityNote,
  type BillingPlanCapability,
  type BillingPlanTier,
} from '@agiworkforce/types';
import { STATUTORY_RECORD_RETENTION_DAYS } from '@/lib/billing/financial-record-retention';
import { CATALOG_SCOPES } from '@/lib/catalog-scopes';
import { CONTACT_EMAIL } from '@/lib/legal-constants';
import {
  BYOK_SURFACES,
  CLI_AVAILABILITY_NOTE,
  MARKETING,
  POSITIONING,
  surfaceAvailabilitySummary,
} from '@/lib/marketing-constants';
import { SITE_URL } from '@/lib/seo/site';
import { mediaPlansSentence, readAloudNote } from '@/lib/served-capabilities';
import { SURFACE_IDS, SURFACE_NAMES, SURFACE_STATUS, joinSurfaceNames } from '@/lib/surface-status';
import type { CorpusChunk } from '../types';
import { buildStaticDataChunks } from './static-data-source';
import { corpusArtifactSchema, isPublicCorpusPath } from './schema';
import rawCorpus from '../corpus.generated.json';

const SURFACE_STATUS_TOKENS: Readonly<Record<string, string>> = Object.fromEntries(
  SURFACE_IDS.map((surface) => [`STATUS.${surface}`, SURFACE_STATUS[surface].toLowerCase()]),
);

const PLAN_LABEL_TOKENS: Readonly<Record<string, string>> = Object.fromEntries(
  (Object.keys(BILLING_PLAN_PRICING) as BillingPlanTier[]).map((plan) => [
    `PLAN.${plan.replace(/-/g, '_')}`,
    BILLING_PLAN_PRICING[plan].label,
  ]),
);

const CAPABILITY_PLAN_TOKENS: Readonly<Record<string, string>> = Object.fromEntries(
  (Object.keys(BILLING_PLAN_CAPABILITY_TIERS) as BillingPlanCapability[]).map((capability) => [
    `PLANS.${capability}`,
    billingPlanCapabilityPlanLabels(capability),
  ]),
);

const CODE_MINIMUM_PLAN = agiCodeMinimumPlan();
const SCHEDULES_MINIMUM_PLAN = scheduledTasksMinimumPlan();

const FACT_TOKENS: Readonly<Record<string, string>> = Object.freeze({
  ...SURFACE_STATUS_TOKENS,
  ...PLAN_LABEL_TOKENS,
  ...CAPABILITY_PLAN_TOKENS,
  'MARKETING.providers.display': String(CATALOG_SCOPES.byokProviders.value),
  'MARKETING.providers.count': String(CATALOG_SCOPES.byokProviders.value),
  'MARKETING.models.display': String(CATALOG_SCOPES.byokModelEntries.value),
  'MARKETING.models.count': String(CATALOG_SCOPES.byokModelEntries.value),
  'MARKETING.surfaces.display': MARKETING.surfaces.display,
  'POSITIONING.trustBoundary': POSITIONING.routeBoundary,
  'POSITIONING.wedge': POSITIONING.wedge,
  'AVAILABILITY.cli': CLI_AVAILABILITY_NOTE,
  'AVAILABILITY.summary': surfaceAvailabilitySummary(),
  'AVAILABILITY.connectors': connectorsAvailabilityNote(),
  'AVAILABILITY.connectorApps': connectorsAvailabilityNote(),
  'AVAILABILITY.single_sign_on': enterpriseSsoAvailabilityNote(),
  'AVAILABILITY.image_generation': mediaPlansSentence('image'),
  'AVAILABILITY.video_generation': mediaPlansSentence('video'),
  'AVAILABILITY.read_aloud': readAloudNote(),
  'SURFACES.names': joinSurfaceNames(SURFACE_IDS.map((surface) => SURFACE_NAMES[surface])),
  'CONTACT.email': CONTACT_EMAIL,
  'NAME.company': COMPANY_SITE_NAME,
  'BYOK.surfaces': BYOK_SURFACES.label,
  'BYOK.availability': BYOK_SURFACES.availability,
  ...(CODE_MINIMUM_PLAN
    ? { 'PLAN.code_minimum': BILLING_PLAN_PRICING[CODE_MINIMUM_PLAN].label }
    : {}),
  ...(SCHEDULES_MINIMUM_PLAN
    ? { 'PLAN.schedules_minimum': BILLING_PLAN_PRICING[SCHEDULES_MINIMUM_PLAN].label }
    : {}),
  'URL.site': SITE_URL,
  'URL.api': `${SITE_URL}/api`,
  'URL.gateway': `${SITE_URL}/api/llm/v1`,
  'RETENTION.statutoryRecordYears': String(Math.round(STATUTORY_RECORD_RETENTION_DAYS / 365.25)),
});

const TOKEN_PATTERN = /\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g;

export class CorpusUnavailableError extends Error {
  constructor(reason: string) {
    super(`Support corpus unavailable: ${reason}`);
    this.name = 'CorpusUnavailableError';
  }
}

export function interpolateFacts(text: string, source: string): string {
  return text.replace(TOKEN_PATTERN, (_match, token: string) => {
    const value = FACT_TOKENS[token];
    if (value === undefined) {
      throw new CorpusUnavailableError(`unknown fact token "${token}" in ${source}`);
    }
    return value;
  });
}

export type SupportCorpusView = 'web' | 'phone';

function buildMarkdownChunks(view: SupportCorpusView): CorpusChunk[] {
  const parsed = corpusArtifactSchema.safeParse(rawCorpus);
  if (!parsed.success) {
    throw new CorpusUnavailableError(
      `corpus.generated.json failed validation: ${parsed.error.issues
        .slice(0, 3)
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ')}`,
    );
  }

  const chunks: CorpusChunk[] = [];
  for (const document of parsed.data.documents) {
    if (!isPublicCorpusPath(document.path)) {
      throw new CorpusUnavailableError(
        `document "${document.id}" declares a non-public path "${document.path}"`,
      );
    }
    if (view === 'phone' && !document.onPhone) continue;
    for (const chunk of document.chunks) {
      const text = view === 'phone' && chunk.phoneText !== undefined ? chunk.phoneText : chunk.text;
      if (text === null) continue;
      chunks.push({
        id: chunk.id,
        docId: document.id,
        docTitle: document.title,
        path: document.path,
        category: document.category,
        tags: Object.freeze([...document.tags]),
        heading: chunk.heading,
        headingPath: interpolateFacts(chunk.headingPath, document.id),
        text: interpolateFacts(text, document.id),
        updated: document.updated,
        ...(document.description ? { description: document.description } : {}),
        origin: 'markdown',
      });
    }
  }
  return chunks;
}

export interface SupportCorpus {
  available: true;
  chunks: readonly CorpusChunk[];
  byId: ReadonlyMap<string, CorpusChunk>;
}

export interface UnavailableCorpus {
  available: false;
  reason: string;
}

export type CorpusLoadResult = SupportCorpus | UnavailableCorpus;

const cached = new Map<SupportCorpusView, CorpusLoadResult>();

function load(view: SupportCorpusView): CorpusLoadResult {
  try {
    const merged =
      view === 'phone'
        ? buildMarkdownChunks(view)
        : [...buildMarkdownChunks(view), ...buildStaticDataChunks()];

    const byId = new Map<string, CorpusChunk>();
    for (const chunk of merged) {
      if (byId.has(chunk.id)) {
        return { available: false, reason: `duplicate chunk id "${chunk.id}"` };
      }
      if (!isPublicCorpusPath(chunk.path)) {
        return { available: false, reason: `chunk "${chunk.id}" has non-public path` };
      }
      byId.set(chunk.id, Object.freeze(chunk));
    }
    if (byId.size === 0) return { available: false, reason: 'corpus is empty' };

    return { available: true, chunks: Object.freeze(merged), byId };
  } catch (error) {
    return {
      available: false,
      reason: error instanceof Error ? error.message : 'unknown corpus load failure',
    };
  }
}

export function getSupportCorpus(view: SupportCorpusView = 'web'): CorpusLoadResult {
  const existing = cached.get(view);
  if (existing) return existing;
  const loaded = load(view);
  cached.set(view, loaded);
  return loaded;
}
