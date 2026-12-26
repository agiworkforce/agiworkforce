import {
  SUPPORT_REPORT_FIELDS,
  supportDiagnosticsSchema,
  type SupportDiagnostics,
  type SupportProductSurface,
  type SupportReportContext,
  type SupportReportField,
} from '@agiworkforce/cloud-contracts/support';
import { FEEDBACK_SOURCES } from '@agiworkforce/cloud-contracts';

import { phoneSurface, productSurfaceOfDiagnostics } from './product-surface';

/**
 * Reads the metadata a report or rating was stored with. The web, Desktop and extension
 * apps keep their facts at the top level; the phone apps keep them under `client`.
 */

export type ReportMetadata = Record<string, unknown> | null;

const VALUE_MAX_CHARS = 200;
const PHONE_SYSTEM_LABEL = { ios: 'iOS', android: 'Android' } as const;

/** Over `public.feedback f`: the partial index of 0489 serves the reports predicate as written. */
export const FEEDBACK_IS_RATING_SQL = `(f.metadata->>'rating') is not null`;
export const FEEDBACK_IS_REPORT_SQL = `(f.metadata->>'rating') is null`;

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0
    ? value.slice(0, VALUE_MAX_CHARS)
    : undefined;
}

function clientOf(metadata: ReportMetadata): Record<string, unknown> {
  const client = metadata?.['client'];
  return client && typeof client === 'object' && !Array.isArray(client)
    ? (client as Record<string, unknown>)
    : {};
}

function phonePlatform(client: Record<string, unknown>): string | undefined {
  const surface = phoneSurface(text(client['platform']));
  return surface === 'ios' || surface === 'android' ? PHONE_SYSTEM_LABEL[surface] : undefined;
}

function deviceOf(client: Record<string, unknown>): string | undefined {
  const parts = [text(client['deviceModel']), text(client['deviceClass'])].filter(
    (part) => part !== undefined,
  );
  return parts.length > 0 ? parts.join(', ') : undefined;
}

/** What a browser build sends when it cannot state its own version. */
const UNSTATED_VERSION = 'unknown';

export function feedbackReportContext(metadata: ReportMetadata): SupportReportContext {
  const client = clientOf(metadata);
  const diagnostics = feedbackDiagnostics(metadata);
  const fromClient: SupportReportContext = {
    platform: phonePlatform(client),
    os_version: text(client['osVersion']),
    device: deviceOf(client),
    version:
      text(client['appVersion']) ?? text(diagnostics?.appVersion) ?? text(diagnostics?.releaseSha),
    build: text(client['appBuild']),
    app_mode: text(client['appMode']),
  };
  const context: SupportReportContext = {};
  for (const field of SUPPORT_REPORT_FIELDS) {
    const stated = text(metadata?.[field]);
    const value =
      stated && !(field === 'version' && stated === UNSTATED_VERSION)
        ? stated
        : fromClient[field as SupportReportField];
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
      phoneSurface(text(clientOf(metadata)['platform'])) ??
      productSurfaceOfDiagnostics(feedbackDiagnostics(metadata))
    );
  }
  const known = FEEDBACK_SOURCES.find((name) => name === source);
  return known && known !== 'mobile' ? known : null;
}
