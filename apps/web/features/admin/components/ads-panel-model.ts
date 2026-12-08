import type {
  AdArmCohort,
  AdMetricsReport,
  AdsAudienceCount,
  AdsSwitchState,
  HouseCreative,
} from '@/lib/ads/operator';
import type { AdsConfigEntry } from '@/lib/ads/config';
import type { LastAuditedChange } from '@/lib/server/audit-last-change';

/** The routes the ads panel talks to. */
export const ADS_ENDPOINT = '/api/admin/ads';
export const ADS_CREATIVES_ENDPOINT = '/api/admin/ads/creatives';

/** The id of the flag editor's heading, which the panel scrolls to instead of changing the tab hash. */
export const FLAG_EDITOR_ANCHOR_ID = 'feature-flags-title';

export interface AdsOverview {
  switches: AdsSwitchState[];
  holdout: { registered: boolean; runningNow: boolean };
  overrideServed: AdsAudienceCount;
  masterKey: string;
  killSwitchLastChange: LastAuditedChange | null;
  killSwitchPhrase: string;
  allowlist: { surfaces: string[]; plans: string[] };
  caps: AdsConfigEntry[];
  range: { from: string; to: string };
  totals: AdMetricsReport | null;
}

export type CatalogueCreative = HouseCreative & { lastChange: LastAuditedChange | null };

/** The overview as the route answers it, or null when the answer is not that shape. */
export function readOverview(body: unknown): AdsOverview | null {
  if (typeof body !== 'object' || body === null) return null;
  const candidate = body as Partial<AdsOverview>;
  if (
    !Array.isArray(candidate.switches) ||
    !Array.isArray(candidate.caps) ||
    !Array.isArray(candidate.allowlist?.surfaces) ||
    typeof candidate.holdout?.registered !== 'boolean' ||
    typeof candidate.overrideServed?.accounts !== 'number' ||
    typeof candidate.overrideServed.workspaces !== 'number' ||
    typeof candidate.masterKey !== 'string' ||
    typeof candidate.killSwitchPhrase !== 'string' ||
    typeof candidate.range?.from !== 'string'
  ) {
    return null;
  }
  return candidate as AdsOverview;
}

export interface CatalogueRead {
  creatives: CatalogueCreative[];
  /** The signed-in admin's own account id, so "you" can be told from someone else. */
  viewer: string | null;
}

export function readCreatives(body: unknown): CatalogueRead | null {
  if (typeof body !== 'object' || body === null) return null;
  const { creatives, viewer } = body as { creatives?: unknown; viewer?: unknown };
  if (!Array.isArray(creatives)) return null;
  return {
    creatives: creatives as CatalogueCreative[],
    viewer: typeof viewer === 'string' ? viewer : null,
  };
}

const SHORT_ID_CHARS = 12;

/** A reviewer for a person to read: "you", or the start of the account id. */
export function reviewerLabel(reviewedBy: string, viewer: string | null): string {
  if (viewer !== null && reviewedBy === viewer) return 'you';
  return reviewedBy.length > SHORT_ID_CHARS
    ? `${reviewedBy.slice(0, SHORT_ID_CHARS)}…`
    : reviewedBy;
}

/** What the last-change line calls a change's status. */
export function changeStatusLabel(status: string | null): string {
  if (status === 'not_applied') return 'attempted, not applied';
  return status ?? 'changed';
}

export const SWITCH_LABEL: Readonly<Record<string, string>> = {
  'ads.serving': 'Master switch',
  'ads.surface': 'Surfaces',
  'ads.region': 'Regions',
  'ads.provider.house': 'House ads',
};

export interface AdsStatus {
  tone: 'off' | 'stopped' | 'limited';
  headline: string;
  detail: string;
}

/** A switch admits somebody only when it exists, its kill switch is not engaged, and it serves on or has a rule. */
function switchCanAdmit(entry: AdsSwitchState): boolean {
  return (
    entry.present && !entry.killSwitch && (entry.defaultVariant === 'on' || entry.rules.length > 0)
  );
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The standing overrides that serve ads while the defaults and rules do not, in words. */
function overrideAudience({ accounts, workspaces }: AdsAudienceCount): string | null {
  const parts = [
    accounts > 0 ? plural(accounts, 'override account', 'override accounts') : null,
    workspaces > 0 ? plural(workspaces, 'override workspace', 'override workspaces') : null,
  ].filter((part) => part !== null);
  return parts.length > 0 ? parts.join(' and ') : null;
}

/** One sentence on whether ads can be served at all, from what the switches say. */
export function adsStatus(overview: AdsOverview): AdsStatus {
  const master = overview.switches.find((entry) => entry.key === overview.masterKey);
  if (!master?.present) {
    return {
      tone: 'off',
      headline: 'Ads are off. Nothing is served.',
      detail:
        'No ads switch is defined yet, and an absent switch reads closed. You can still prepare the house-ad catalogue below.',
    };
  }
  if (master.killSwitch) {
    return {
      tone: 'stopped',
      headline: 'Ads are stopped by the kill switch.',
      detail: 'Nothing is served to anyone until the kill switch is released.',
    };
  }
  const closed = overview.switches
    .filter((entry) => !switchCanAdmit(entry))
    .map((entry) => SWITCH_LABEL[entry.key] ?? entry.key);
  const overridden = overrideAudience(overview.overrideServed);
  if (overridden !== null && overview.holdout.registered && overview.holdout.runningNow) {
    return {
      tone: 'limited',
      headline: `Ads are off for everyone except ${overridden}.`,
      detail:
        'Standing per-account and per-workspace overrides open the switches for them. Each one also needs a place in the holdout and an approved house ad inside its dates. Overrides are listed in the flag editor.',
    };
  }
  if (overridden !== null) {
    return {
      tone: 'off',
      headline: 'Ads are off. Nothing is served.',
      detail: overview.holdout.registered
        ? `Overrides open the switches for ${overridden}, but the holdout experiment is not running now, and with no running experiment nobody is shown an ad.`
        : `Overrides open the switches for ${overridden}, but no holdout experiment is registered, and with no running experiment nobody is shown an ad.`,
    };
  }
  if (closed.length > 0) {
    return {
      tone: 'off',
      headline: 'Ads are off. Nothing is served.',
      detail: `Every ads switch has to admit someone, and ${closed.join(', ')} ${closed.length === 1 ? 'does' : 'do'} not: ${closed.length === 1 ? 'it is' : 'each is'} missing, switched off, or serving off with no rule.`,
    };
  }
  if (!overview.holdout.registered || !overview.holdout.runningNow) {
    return {
      tone: 'off',
      headline: 'Ads are off. Nothing is served.',
      detail: overview.holdout.registered
        ? 'The holdout experiment is registered but not running now, and with no running experiment nobody is shown an ad.'
        : 'No holdout experiment is registered, and with no running experiment nobody is shown an ad.',
    };
  }
  return {
    tone: 'limited',
    headline: 'Ads can be served to the accounts the switches admit.',
    detail: 'Each one also needs a place in the holdout and an approved house ad inside its dates.',
  };
}

/** The targeting of one rule, as short facts, with nothing the rule could name a person by. */
export function ruleFacts(rule: AdsSwitchState['rules'][number]): string[] {
  const facts: string[] = [];
  if (rule.plans.length > 0) facts.push(`Plans: ${rule.plans.join(', ')}`);
  if (rule.surfaces.length > 0) facts.push(`Surfaces: ${rule.surfaces.join(', ')}`);
  if (rule.countries.length > 0) facts.push(`Countries: ${rule.countries.join(', ')}`);
  if (rule.regions.length > 0) facts.push(`Regions: ${rule.regions.join(', ')}`);
  if (rule.roles.length > 0) facts.push(`Roles: ${rule.roles.join(', ')}`);
  if (rule.internalStaffOnly) facts.push('Staff only');
  if (rule.namedAccounts > 0) {
    facts.push(`${rule.namedAccounts} named ${rule.namedAccounts === 1 ? 'account' : 'accounts'}`);
  }
  if (rule.rollout?.kind === 'percentage') facts.push(`Rollout: ${rule.rollout.percentage}%`);
  if (rule.rollout?.kind === 'ramp') {
    facts.push(`Rollout: ${rule.rollout.fromPercentage}% to ${rule.rollout.toPercentage}%`);
  }
  if (facts.length === 0) facts.push('Everyone');
  return facts;
}

export const CAP_LABEL: Readonly<Record<AdsConfigEntry['key'], { label: string; unit: string }>> = {
  maxAdsPerDay: { label: 'Ads per person per day', unit: '' },
  maxAdsPerConversation: { label: 'Ads per conversation', unit: '' },
  minAnswersBetweenAds: { label: 'Answers between two ads', unit: '' },
  decisionFreshnessMs: { label: 'How long an answer can still get an ad', unit: 'ms' },
  decisionDeadlineMs: { label: 'Server deadline for one decision', unit: 'ms' },
  classifierInputChars: { label: 'Characters the classifier reads', unit: '' },
  maxClassifierCallsPerUserPerDay: { label: 'Topic checks per person per day', unit: '' },
  maxClassifierCallsPerDay: { label: 'Topic checks per day, everyone', unit: '' },
  sensitiveScreenMessages: { label: 'Earlier messages screened for sensitive topics', unit: '' },
  sensitiveScreenChars: { label: 'Characters screened per earlier message', unit: '' },
};

export function capSource(entry: AdsConfigEntry): string {
  switch (entry.source) {
    case 'environment':
      return `Deployment setting ${entry.envKey}`;
    case 'environment_rejected':
      return `${entry.envKey} is set but out of bounds, so the default applies`;
    default:
      return 'Built-in default';
  }
}

export const ARM_LABEL: Readonly<Record<string, string>> = {
  control: 'Without ads (holdout)',
  ads: 'With ads',
};

export function cohortLabel(cohort: AdArmCohort): string {
  return `${cohort.windowDays}-day`;
}

export const STATUS_LABEL: Readonly<Record<HouseCreative['status'], string>> = {
  draft: 'Draft',
  approved: 'Approved',
  paused: 'Paused',
};

/** Date and time an input of type datetime-local shows for an instant, in the browser's zone. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The instant, as UTC, a datetime-local value names, or null when it is blank or not a date. */
export function fromLocalInput(value: string): string | null {
  if (!value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
