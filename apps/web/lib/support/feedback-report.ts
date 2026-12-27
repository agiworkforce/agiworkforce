import {
  SUPPORT_REPORT_FIELDS,
  supportDiagnosticsSchema,
  type SupportDiagnostics,
  type SupportProductSurface,
  type SupportReportContext,
} from '@agiworkforce/cloud-contracts/support';
import { isFeedbackSource } from '@agiworkforce/cloud-contracts';

import { phoneSurface, productSurfaceOfDiagnostics } from './product-surface';

/**
 * Reads the metadata a report or rating was stored with, for the desk and for the
 * improvement engine. An app names itself at the top level and describes its build and
 * machine under `client`; phone builds from before 2026-12-26 state everything there.
 */

export type ReportMetadata = Record<string, unknown> | null;

const VALUE_MAX_CHARS = 200;
const PHONE_SYSTEM_LABEL = { ios: 'iOS', android: 'Android' } as const;

/** Over `public.feedback f`. */
export const FEEDBACK_IS_RATING_SQL = `(f.metadata->>'rating') is not null`;
export const FEEDBACK_IS_REPORT_SQL = `(f.metadata->>'rating') is null`;

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0
    ? value.slice(0, VALUE_MAX_CHARS)
    : undefined;
}

function clientOf(metadata: ReportMetadata): Record<string, unknown> {
  return objectOf(metadata?.['client']);
}

function phonePlatform(
  metadata: ReportMetadata,
  client: Record<string, unknown>,
): 'ios' | 'android' | null {
  return phoneSurface(
    text(client['os']) ?? text(client['platform']) ?? text(metadata?.['platform']),
  );
}

function platformOf(metadata: ReportMetadata, client: Record<string, unknown>): string | undefined {
  const phone = metadata?.['source'] === 'mobile' ? phonePlatform(metadata, client) : null;
  return phone ? PHONE_SYSTEM_LABEL[phone] : text(metadata?.['platform']);
}

function deviceOf(client: Record<string, unknown>): string | undefined {
  const parts = [text(client['deviceModel']), text(client['deviceClass'])].filter(
    (part) => part !== undefined,
  );
  return parts.length > 0 ? parts.join(', ') : undefined;
}

/** What clients send when they do not know their own version. */
const NOT_A_VERSION: ReadonlySet<string> = new Set([
  'unknown',
  'web',
  'dev',
  'development',
  'local',
  'null',
  'undefined',
]);
const VERSION_MAX_CHARS = 100;

/** A version as a client stated it, or null for a word that stands for having none. */
export function statedVersion(...candidates: readonly unknown[]): string | null {
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const value = candidate.replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
    if (value && !NOT_A_VERSION.has(value.toLowerCase())) return value.slice(0, VERSION_MAX_CHARS);
  }
  return null;
}

function objectOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** The version of the app a report came from: the one answer the desk and the engine both give. */
export function feedbackAppVersion(metadata: ReportMetadata): string | null {
  return statedVersion(
    clientOf(metadata)['appVersion'],
    metadata?.['version'],
    objectOf(metadata?.['diagnostics'])['appVersion'],
  );
}

export function feedbackReportContext(metadata: ReportMetadata): SupportReportContext {
  const client = clientOf(metadata);
  const described: SupportReportContext = {
    platform: platformOf(metadata, client),
    os: metadata?.['source'] === 'mobile' ? undefined : text(client['os']),
    os_version: text(client['osVersion']),
    arch: text(client['arch']),
    device: deviceOf(client),
    version:
      feedbackAppVersion(metadata) ?? text(feedbackDiagnostics(metadata)?.releaseSha) ?? undefined,
    build: text(client['appBuild']),
    app_mode: text(client['appMode']),
    component: text(client['component']),
  };
  const context: SupportReportContext = {};
  for (const field of SUPPORT_REPORT_FIELDS) {
    const value = field in described ? described[field] : text(metadata?.[field]);
    if (value) context[field] = value;
  }
  return context;
}

/** The bundle a report carried, or null when it carried none or one that does not validate. */
export function feedbackDiagnostics(metadata: ReportMetadata): SupportDiagnostics | null {
  const parsed = supportDiagnosticsSchema.safeParse(metadata?.['diagnostics']);
  return parsed.success ? parsed.data : null;
}

export function feedbackPagePath(metadata: ReportMetadata): string | null {
  const value = metadata?.['page_path'];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function feedbackScreenshotKey(metadata: ReportMetadata): string | null {
  const value = metadata?.['screenshot_key'];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** The app a report came from, or null when it does not say. */
export function feedbackProductSurface(metadata: ReportMetadata): SupportProductSurface | null {
  const source = text(metadata?.['source']);
  if (source === 'mobile') {
    return (
      phonePlatform(metadata, clientOf(metadata)) ??
      productSurfaceOfDiagnostics(feedbackDiagnostics(metadata))
    );
  }
  return isFeedbackSource(source) && source !== 'mobile' ? source : null;
}

/** Shorter than this is the time a report takes to arrive, not a report that waited. */
const SENT_AT_ONCE_MS = 60_000;

/**
 * When the person wrote a report that reached us later than that: it waited in their app or
 * browser, so what it describes is older than its place in the list. Null when sent at once.
 */
export function feedbackWrittenAt(row: {
  written_at: string | Date | null;
  created_at: string | Date;
}): string | null {
  if (!row.written_at) return null;
  const written = new Date(row.written_at);
  return new Date(row.created_at).getTime() - written.getTime() >= SENT_AT_ONCE_MS
    ? written.toISOString()
    : null;
}
