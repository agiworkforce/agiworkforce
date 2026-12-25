import { connectorsAvailabilityNote, connectorsReleased } from '@agiworkforce/types';

import { hasDescription } from '@/lib/connectors/directory/snapshot-view';
import type {
  DirectoryAuthMode,
  DirectoryBadge,
  DirectoryRecord,
  DirectorySource,
} from '@/lib/connectors/directory/types';

export const BASE_PATH = '/connectors/mcp-directory';
export const SIGN_IN_HREF = '/login?redirectTo=%2Fconnectors';
export const CONNECTORS_RELEASED = connectorsReleased();
export const CONNECT_LABEL = CONNECTORS_RELEASED
  ? 'Sign in to connect'
  : 'Sign in to see connectors';
export const OPEN_CONNECTORS_HREF = '/connectors';
export const OPEN_CONNECTORS_LABEL = 'Open your connectors';
export const INDEX_BUILDING_COUNT_COPY = 'The directory index is still being built.';

/** The call to action for a visitor: signed in, the way back to their connectors. */
export function connectCta(signedIn: boolean): { href: string; label: string } {
  return signedIn
    ? { href: OPEN_CONNECTORS_HREF, label: OPEN_CONNECTORS_LABEL }
    : { href: SIGN_IN_HREF, label: CONNECT_LABEL };
}

export const CONNECTORS_RELEASE_NOTE = connectorsAvailabilityNote();
export const NOT_PROVIDED = 'Not provided';

export const BADGE_LABELS = {
  'first-party': 'First-party',
  official: 'Official',
  verified: 'Verified',
  registry: 'Community',
  community: 'Community',
} as const satisfies Record<DirectoryBadge, string>;

export const VIEW_PARAM = 'view';
export const COMMUNITY_VIEW = 'community';
export const SHORT_LIST_NOTICE =
  'This list is short because only connectors we have checked by hand are listed by default.';
export const SHORT_LIST_COMMUNITY_LINK_LABEL = 'Show Community listings';
export const COMMUNITY_VIEW_NOTICE =
  'Community listings have passed automated checks only. Servers that need an API key and unchecked payment or trading connectors are not listed.';
export const DEFAULT_VIEW_LINK_LABEL = 'Back to checked connectors';

export const BADGE_NOTE =
  'We do not sign or vouch for a community server; the badge on each entry says who published it and nothing more.';

export const AUTH_MODE_LABELS = {
  oauth: 'OAuth sign-in with the provider',
  'api-key': 'An API key you supply',
  none: 'None',
  unknown: 'Not checked yet',
} as const satisfies Record<DirectoryAuthMode, string>;

export const SOURCE_LABELS = {
  internal: 'AGI vendor directory',
  'mcp-registry': 'Official MCP registry',
} as const satisfies Record<DirectorySource, string>;

export function directoryRecordPath(id: string): string {
  return `${BASE_PATH}/${id.split('/').map(encodeURIComponent).join('/')}`;
}

/** A listing's icon through our own address, so opening the directory asks no other company for it. */
export function directoryIconHref(record: DirectoryRecord): string | null {
  return record.iconUrl
    ? `/api/connectors/directory/icon?id=${encodeURIComponent(record.id)}`
    : null;
}

export function directoryRecordIdCandidates(segments: readonly string[]): string[] {
  const raw = segments.join('/');
  try {
    const decoded = segments.map(decodeURIComponent).join('/');
    return decoded === raw ? [raw] : [raw, decoded];
  } catch {
    return [raw];
  }
}

export function safeExternalUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

export function isIndexableDirectoryRecord(record: DirectoryRecord): boolean {
  return (
    hasDescription(record) &&
    [record.documentationUrl, record.websiteUrl, record.repositoryUrl].some(safeExternalUrl)
  );
}
