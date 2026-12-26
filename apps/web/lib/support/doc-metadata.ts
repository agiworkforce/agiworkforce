import {
  BILLING_PLAN_PRICING,
  billingPlanCapabilityWireTiers,
  getTierPolicy,
  isByokPlanTier,
  isContractPricedPlan,
  isFreeBillingPlanTier,
  isLocalOnlyPlanTier,
  isTeamPlanTier,
  isTeamSeatUpgradeTier,
  connectorsReleased,
  hasReleasedConnectors,
  type BillingPlanTier,
} from '@agiworkforce/types';

import { MANAGED_CLOUD_STATUS } from '@/lib/legal-constants';
import { AVAILABLE_NOW_LABEL, COMING_SOON_LABEL, SURFACE_STATUS } from '@/lib/surface-status';

export const DOC_MATURITIES = ['ga', 'beta', 'alpha'] as const;
export type DocMaturity = (typeof DOC_MATURITIES)[number];

export const DOC_AUDIENCES = ['user', 'admin', 'developer'] as const;
export type DocAudience = (typeof DOC_AUDIENCES)[number];

export const DOC_SEGMENTS = ['consumer', 'business', 'enterprise'] as const;
export type DocSegment = (typeof DOC_SEGMENTS)[number];

export type DocPlatform = keyof typeof SURFACE_STATUS;

export const DOC_MATURITY_LABELS: Readonly<Record<DocMaturity, string>> = Object.freeze({
  ga: 'GA',
  beta: 'Beta',
  alpha: 'Alpha',
});

export const DOC_AUDIENCE_LABELS: Readonly<Record<DocAudience, string>> = Object.freeze({
  user: 'Everyone',
  admin: 'Workspace admins',
  developer: 'Developers',
});

export const DOC_SEGMENT_LABELS: Readonly<Record<DocSegment, string>> = Object.freeze({
  consumer: 'Individual',
  business: 'Business',
  enterprise: 'Enterprise',
});

export const DOC_PLATFORM_LABELS: Readonly<Record<DocPlatform, string>> = Object.freeze({
  web: 'Web',
  desktop: 'Desktop',
  cli: 'CLI',
  mobile: 'Mobile',
  vscode: 'VS Code',
  chrome: 'Chrome',
});

export const ALL_DOC_PLATFORMS = Object.freeze(
  Object.keys(SURFACE_STATUS) as DocPlatform[],
) as readonly DocPlatform[];

export const RELEASED_DOC_PLATFORMS = Object.freeze(
  ALL_DOC_PLATFORMS.filter((platform) => SURFACE_STATUS[platform] === AVAILABLE_NOW_LABEL),
) as readonly DocPlatform[];

const MATURITY_BY_MANAGED_CLOUD_STATUS = {
  'public alpha': 'alpha',
} as const satisfies Record<typeof MANAGED_CLOUD_STATUS, DocMaturity>;

export const MANAGED_CLOUD_MATURITY: DocMaturity =
  MATURITY_BY_MANAGED_CLOUD_STATUS[MANAGED_CLOUD_STATUS];

export const MANAGED_CLOUD_ONLY_PLATFORMS: readonly DocPlatform[] = Object.freeze([
  'web',
  'desktop',
  'mobile',
  'chrome',
]);

// A capability reached only through managed cloud is no more mature than managed
// cloud itself: on a released platform that has no other way to run, or, when the
// plans are known, on any platform when every plan it applies to is a cloud plan.
export function publishedMaturity(
  maturity: DocMaturity,
  platforms: readonly DocPlatform[],
  plans?: readonly BillingPlanTier[],
): DocMaturity {
  const released = platforms.filter((platform) => RELEASED_DOC_PLATFORMS.includes(platform));
  const cloudPlansOnly =
    plans !== undefined &&
    plans.length > 0 &&
    plans.every((plan) => CLOUD_DOC_PLANS.includes(plan));
  const managedCloudOnly =
    released.length > 0 &&
    (cloudPlansOnly ||
      released.every((platform) => MANAGED_CLOUD_ONLY_PLATFORMS.includes(platform)));
  return managedCloudOnly ? withinManagedCloudMaturity(maturity) : maturity;
}

/** What runs on Cloud is never labelled more mature than Cloud itself. */
export function withinManagedCloudMaturity(maturity: DocMaturity): DocMaturity {
  return DOC_MATURITIES.indexOf(maturity) < DOC_MATURITIES.indexOf(MANAGED_CLOUD_MATURITY)
    ? MANAGED_CLOUD_MATURITY
    : maturity;
}

export const ALL_DOC_PLANS = Object.freeze(
  (Object.keys(BILLING_PLAN_PRICING) as BillingPlanTier[]).filter(
    (plan) => !isTeamSeatUpgradeTier(plan),
  ),
) as readonly BillingPlanTier[];

export const WORKSPACE_DOC_PLANS = Object.freeze([
  'team',
  'enterprise',
]) as readonly BillingPlanTier[];

export const ENTERPRISE_DOC_PLANS = Object.freeze(['enterprise']) as readonly BillingPlanTier[];

export const CLOUD_DOC_PLANS = Object.freeze(
  ALL_DOC_PLANS.filter((plan) => !isLocalOnlyPlanTier(plan) && !isByokPlanTier(plan)),
) as readonly BillingPlanTier[];

export const PAID_CLOUD_DOC_PLANS = Object.freeze(
  CLOUD_DOC_PLANS.filter((plan) => !isFreeBillingPlanTier(plan)),
) as readonly BillingPlanTier[];

export const AGI_WORK_DOC_PLANS = Object.freeze(
  billingPlanCapabilityWireTiers('agi_work'),
) as readonly BillingPlanTier[];

export const VOICE_DOC_PLANS = Object.freeze(
  CLOUD_DOC_PLANS.filter((plan) => getTierPolicy(plan).allowVoice === true),
) as readonly BillingPlanTier[];

export const KEY_BEARING_DOC_PLANS = Object.freeze([
  'local-only',
  'byok',
]) as readonly BillingPlanTier[];

export interface DocApplicability {
  platforms: readonly DocPlatform[];
  plans: readonly BillingPlanTier[];
  apiVersions?: readonly string[];
}

export interface DocMetadata {
  maturity: DocMaturity;
  audience: DocAudience;
  applicability: DocApplicability;
  featureReleased?: boolean;
  /** Feature ids in knowledge-base/20-features/catalog.json this document describes. */
  featureIds?: readonly string[];
}

export function planLabel(plan: BillingPlanTier): string {
  return BILLING_PLAN_PRICING[plan].label;
}

/** Which commercial shape a document speaks to, read off the plans it applies to. */
export function segmentsForPlans(plans: readonly BillingPlanTier[]): readonly DocSegment[] {
  const segments: DocSegment[] = [];
  if (plans.some((plan) => !isTeamPlanTier(plan) && !isContractPricedPlan(plan))) {
    segments.push('consumer');
  }
  if (plans.some(isTeamPlanTier)) segments.push('business');
  if (plans.some(isContractPricedPlan)) segments.push('enterprise');
  return segments;
}

export function appliesToEveryPlatform(platforms: readonly DocPlatform[]): boolean {
  return ALL_DOC_PLATFORMS.every((platform) => platforms.includes(platform));
}

interface DocMetadataOptions {
  apiVersions?: readonly string[];
  featureReleased?: boolean;
  featureIds?: readonly string[];
}

function metadata(
  maturity: DocMaturity,
  audience: DocAudience,
  platforms: readonly DocPlatform[],
  plans: readonly BillingPlanTier[],
  { apiVersions, featureReleased, featureIds }: DocMetadataOptions = {},
): DocMetadata {
  return Object.freeze({
    maturity,
    audience,
    applicability: Object.freeze({
      platforms: Object.freeze([...platforms]),
      plans: Object.freeze([...plans]),
      ...(apiVersions ? { apiVersions: Object.freeze([...apiVersions]) } : {}),
    }),
    ...(featureReleased === undefined ? {} : { featureReleased }),
    ...(featureIds ? { featureIds: Object.freeze([...featureIds]) } : {}),
  });
}

// A connector article is released once any connector is, which is when its body
// says some apps connect today (connectorsAvailabilityNote), and it stays beta
// until every connector is released.
const CONNECTOR_DOC: DocMetadataOptions = Object.freeze({
  featureReleased: hasReleasedConnectors(),
});
const CONNECTOR_DOC_MATURITY: DocMaturity = connectorsReleased() ? 'ga' : 'beta';

/**
 * Applicability per help-centre document. Keyed by corpus document id, so a new
 * document without an entry fails doc-metadata.test.ts rather than rendering bare.
 */
export const SUPPORT_DOC_METADATA: Readonly<Record<string, DocMetadata>> = Object.freeze({
  'account-security': metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: ['F086-01', 'F086-02', 'F086-03', 'F086-04', 'F086-05', 'F086-09'],
  }),
  'accounts-and-sign-in': metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: ['F003-01', 'F072-10'],
  }),
  'agi-work': metadata('beta', 'user', ['web'], AGI_WORK_DOC_PLANS, {
    featureIds: ['F004-05', 'F069-01', 'F057-10'],
  }),
  artifacts: metadata('ga', 'user', ['web', 'desktop'], CLOUD_DOC_PLANS, {
    featureIds: ['F026-01', 'F033-01', 'F104-02'],
  }),
  'billing-and-plans': metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: [
      'F002-07',
      'F083-01',
      'F083-02',
      'F083-03',
      'F083-08',
      'F083-09',
      'F083-10',
      'F083-11',
    ],
  }),
  'byok-provider-keys': metadata('beta', 'developer', ['cli', 'vscode'], ALL_DOC_PLANS, {
    featureIds: ['F015-11', 'F072-10'],
  }),
  'chat-basics': metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: [
      'F004-01',
      'F004-02',
      'F014-01',
      'F015-09',
      'F016-05',
      'F016-07',
      'F017-06',
      'F040-02',
      'F084-01',
      'F084-05',
    ],
  }),
  'chrome-extension': metadata('beta', 'user', ['chrome'], CLOUD_DOC_PLANS, {
    featureIds: ['F057-04', 'F064-05', 'F102-09'],
  }),
  'computer-use': metadata('beta', 'user', ['desktop'], CLOUD_DOC_PLANS, {
    featureIds: ['F057-04', 'F070-05'],
  }),
  configuration: metadata('beta', 'developer', ['cli', 'vscode'], ALL_DOC_PLANS, {
    featureIds: ['F072-04', 'F072-10', 'F098-11'],
  }),
  'connectors-and-mcp': metadata(
    CONNECTOR_DOC_MATURITY,
    'user',
    ALL_DOC_PLATFORMS,
    CLOUD_DOC_PLANS,
    {
      ...CONNECTOR_DOC,
      featureIds: ['F055-03', 'F055-07', 'F055-08'],
    },
  ),
  'crisis-resources': metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS),
  'custom-instructions': metadata('beta', 'developer', ['cli', 'vscode'], ALL_DOC_PLANS, {
    featureIds: ['F040-06', 'F067-10'],
  }),
  'delete-your-account': metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: ['F085-01', 'F085-07'],
  }),
  'desktop-and-cli': metadata('beta', 'developer', ['desktop', 'cli'], ALL_DOC_PLANS, {
    featureIds: ['F002-03'],
  }),
  'enterprise-security': metadata('ga', 'admin', ALL_DOC_PLATFORMS, ENTERPRISE_DOC_PLANS, {
    featureIds: ['F087-09', 'F087-10', 'F087-12'],
  }),
  'export-your-data': metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: ['F085-09'],
  }),
  'files-and-attachments': metadata('ga', 'user', ['web', 'desktop', 'mobile'], CLOUD_DOC_PLANS, {
    featureIds: ['F014-01', 'F014-09', 'F014-11', 'F014-12', 'F095-03'],
  }),
  'getting-started': metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: ['F003-02', 'F004-01', 'F015-11'],
  }),
  glossary: metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS),
  'install-desktop-and-mobile': metadata('beta', 'user', ['desktop', 'mobile'], ALL_DOC_PLANS, {
    featureIds: ['F002-03', 'F002-04'],
  }),
  'install-the-cli': metadata('beta', 'developer', ['cli'], ALL_DOC_PLANS, {
    featureIds: ['F072-03', 'F072-07', 'F072-10', 'F072-11'],
  }),
  'keyboard-shortcuts': metadata('ga', 'user', ['web', 'desktop'], ALL_DOC_PLANS, {
    featureIds: ['F005-08', 'F084-07'],
  }),
  'known-limitations': metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: ['F002-03', 'F004-08', 'F035-01', 'F044-01', 'F046-01', 'F087-04'],
  }),
  library: metadata('ga', 'user', ['web'], CLOUD_DOC_PLANS, {
    featureIds: ['F004-09', 'F009-07', 'F024-01', 'F024-09'],
  }),
  'local-mode': metadata('beta', 'developer', ['cli'], KEY_BEARING_DOC_PLANS, {
    featureIds: ['F015-11'],
  }),
  'managed-cloud': metadata(
    MANAGED_CLOUD_MATURITY,
    'developer',
    ALL_DOC_PLATFORMS,
    CLOUD_DOC_PLANS,
    { apiVersions: ['v1'], featureIds: ['F076-13'] },
  ),
  'managed-settings': metadata('beta', 'admin', ['cli', 'vscode'], ALL_DOC_PLANS, {
    featureIds: ['F072-10', 'F087-09', 'F098-11'],
  }),
  'mcp-connections': metadata(
    CONNECTOR_DOC_MATURITY,
    'developer',
    ALL_DOC_PLATFORMS,
    CLOUD_DOC_PLANS,
    {
      ...CONNECTOR_DOC,
      featureIds: ['F058-01', 'F058-02', 'F058-04', 'F098-04', 'F098-05'],
    },
  ),
  personalization: metadata('ga', 'user', ['web', 'desktop'], ALL_DOC_PLANS, {
    featureIds: ['F085-02'],
  }),
  memory: metadata('ga', 'user', ['web', 'desktop'], CLOUD_DOC_PLANS, {
    featureIds: ['F039-01', 'F039-05', 'F039-08', 'F039-12', 'F085-04'],
  }),
  'mobile-on-device-model': metadata('beta', 'user', ['mobile'], ALL_DOC_PLANS, {
    featureIds: ['F071-09'],
  }),
  'models-and-reasoning': metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: [
      'F015-02',
      'F015-04',
      'F015-05',
      'F015-07',
      'F015-09',
      'F079-01',
      'F079-04',
      'F088-07',
    ],
  }),
  'privacy-controls': metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: ['F041-11', 'F085-10', 'F086-05'],
  }),
  projects: metadata('ga', 'user', ['web', 'desktop'], CLOUD_DOC_PLANS, {
    featureIds: ['F004-03', 'F023-01', 'F023-03', 'F023-04', 'F023-07', 'F023-08'],
  }),
  'providers-and-models': metadata('ga', 'developer', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: ['F079-01', 'F091-01', 'F091-02'],
  }),
  'report-a-problem': metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: ['F017-08', 'F088-03', 'F088-04'],
  }),
  'schedules-and-triggers': metadata('beta', 'user', ['web'], PAID_CLOUD_DOC_PLANS, {
    featureIds: ['F004-06', 'F063-05', 'F092-09'],
  }),
  search: metadata('ga', 'user', ALL_DOC_PLATFORMS, CLOUD_DOC_PLANS, {
    featureIds: ['F034-02', 'F057-01', 'F085-05', 'F088-01', 'F093-04', 'F093-07', 'F093-11'],
  }),
  'sharing-conversations': metadata('ga', 'user', ['web'], CLOUD_DOC_PLANS, {
    featureIds: ['F010-04', 'F085-08', 'F090-07'],
  }),
  'signing-up': metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: ['F003-02', 'F003-08'],
  }),
  skills: metadata('beta', 'user', ['web', 'desktop', 'mobile', 'cli', 'chrome'], ALL_DOC_PLANS, {
    featureIds: ['F053-03'],
  }),
  'sync-between-devices': metadata(
    'beta',
    'user',
    ['web', 'desktop', 'mobile', 'chrome'],
    CLOUD_DOC_PLANS,
    { featureIds: ['F090-10'] },
  ),
  'system-requirements': metadata('ga', 'user', ['web'], ALL_DOC_PLANS, {
    featureIds: ['F069-08', 'F069-09', 'F069-11'],
  }),
  'temporary-chats': metadata('ga', 'user', ['web', 'desktop'], CLOUD_DOC_PLANS, {
    featureIds: ['F012-08', 'F041-01', 'F041-03'],
  }),
  'tool-approvals': metadata('ga', 'user', ALL_DOC_PLATFORMS, CLOUD_DOC_PLANS, {
    featureIds: ['F055-08', 'F059-05', 'F092-05'],
  }),
  troubleshooting: metadata('ga', 'user', ALL_DOC_PLATFORMS, ALL_DOC_PLANS, {
    featureIds: ['F014-11', 'F082-09', 'F088-02'],
  }),
  'usage-and-credits': metadata('ga', 'user', ALL_DOC_PLATFORMS, CLOUD_DOC_PLANS, {
    featureIds: ['F078-04', 'F081-03', 'F082-06', 'F082-09', 'F082-10', 'F082-02'],
  }),
  voice: metadata('beta', 'user', ['web'], VOICE_DOC_PLANS, {
    featureIds: ['F048-01', 'F049-01'],
  }),
  'vscode-chat': metadata('beta', 'developer', ['vscode'], ALL_DOC_PLANS, {
    featureIds: ['F073-01'],
  }),
  'vscode-extension': metadata('beta', 'developer', ['vscode'], ALL_DOC_PLANS, {
    featureIds: ['F073-02', 'F073-08'],
  }),
  'workspace-administration': metadata('ga', 'admin', ['web'], WORKSPACE_DOC_PLANS, {
    featureIds: ['F087-01', 'F087-02', 'F087-10', 'F087-11', 'F089-06'],
  }),
  'workspace-policy': metadata('ga', 'admin', ['web'], WORKSPACE_DOC_PLANS, {
    featureIds: ['F087-06', 'F087-09', 'F087-12', 'F089-07'],
  }),
  'workspace-roles-and-groups': metadata('ga', 'admin', ['web'], WORKSPACE_DOC_PLANS, {
    featureIds: ['F087-02', 'F087-03', 'F087-04'],
  }),
});

export function docMetadataFor(docId: string): DocMetadata | null {
  return SUPPORT_DOC_METADATA[docId] ?? null;
}

function sameSet<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((value) => b.includes(value));
}

const NAMED_PLAN_SETS: readonly { plans: readonly BillingPlanTier[]; label: string }[] = [
  { plans: ALL_DOC_PLANS, label: 'Every plan' },
  { plans: CLOUD_DOC_PLANS, label: 'Every managed cloud plan' },
  { plans: PAID_CLOUD_DOC_PLANS, label: 'Every paid plan' },
];

export function describePlans(plans: readonly BillingPlanTier[]): string {
  const named = NAMED_PLAN_SETS.find((set) => sameSet(set.plans, plans));
  if (named) return named.label;
  return plans.map(planLabel).join(', ');
}

export function hasReleasedPlatform(platforms: readonly DocPlatform[]): boolean {
  return platforms.some((platform) => RELEASED_DOC_PLATFORMS.includes(platform));
}

export function describeReleaseState(metadata: DocMetadata): string {
  const { platforms, plans } = metadata.applicability;
  if (metadata.featureReleased === false || !hasReleasedPlatform(platforms)) {
    return COMING_SOON_LABEL;
  }
  return DOC_MATURITY_LABELS[publishedMaturity(metadata.maturity, platforms, plans)];
}

export function describePlatforms(platforms: readonly DocPlatform[]): string {
  if (appliesToEveryPlatform(platforms)) return 'Every surface';
  return platforms.map((platform) => DOC_PLATFORM_LABELS[platform]).join(', ');
}

export function describeSegments(plans: readonly BillingPlanTier[]): string {
  return segmentsForPlans(plans)
    .map((segment) => DOC_SEGMENT_LABELS[segment])
    .join(', ');
}
