import 'server-only';

import { CLIENT_VERSION_HEADER, ME_CLIENT_VERSION_PARAM } from '@agiworkforce/cloud-contracts';

import {
  PLATFORM_ADMIN_ENV_VAR,
  isPlatformAdmin,
} from '@/features/admin/lib/platform-admin-access';
import { managedCloudDataRegion } from '@/lib/server/data-region';
import { deriveAdvisoryRequestDimensions } from '@/lib/server/request-context-dimensions';

import { evaluateFlagsWithAdvisoryScope } from './advisory-flag-scope';
import type { FlagEvaluation, FlagSubject } from './evaluate-flags';
import {
  getActiveFlagDefinitions,
  getSubjectOverrides,
  type FlagStoreReadOptions,
} from './flag-store';

const COUNTRY_HEADER = 'x-vercel-ip-country';
const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const CLIENT_VERSION_PATTERN = /^\d{1,6}(\.\d{1,6}){0,2}/;

export interface FlagSubjectFacts {
  userId: string;
  workspaceId: string | null;
  role: string | null;
  plan: string | null;
  surface: string | null;
}

function headerCountry(request: Request): string | null {
  const country = request.headers.get(COUNTRY_HEADER)?.trim().toUpperCase() ?? '';
  return COUNTRY_PATTERN.test(country) ? country : null;
}

export function normalizeClientVersion(raw: string): string | null {
  return CLIENT_VERSION_PATTERN.exec(raw.trim())?.[0] ?? null;
}

function requestClientVersion(request: Request): string | null {
  return normalizeClientVersion(
    request.headers.get(CLIENT_VERSION_HEADER) ??
      new URL(request.url).searchParams.get(ME_CLIENT_VERSION_PARAM) ??
      '',
  );
}

/** Advisory only (D-2026-12-08-14): `evaluateFlagsWithAdvisoryScope` withholds these from owned flags. */
function advisoryFlagFacts(
  request: Request,
  surface: string | null,
): Pick<FlagSubject, 'deviceClass' | 'os'> {
  const { deviceClass, os } = deriveAdvisoryRequestDimensions(request.headers, surface);
  return { deviceClass, os };
}

export function buildFlagSubject(request: Request, facts: FlagSubjectFacts): FlagSubject {
  return {
    ...facts,
    region: managedCloudDataRegion(),
    country: headerCountry(request),
    clientVersion: requestClientVersion(request),
    ...advisoryFlagFacts(request, facts.surface),
    internalStaff: isPlatformAdmin(facts.userId, process.env[PLATFORM_ADMIN_ENV_VAR]),
  };
}

export async function evaluateFlagsForSubject(
  subject: FlagSubject,
  options: { keyPrefix?: string; keyPrefixes?: readonly string[] } & FlagStoreReadOptions = {},
  nowMs: number = Date.now(),
): Promise<Record<string, FlagEvaluation>> {
  const prefixes = [
    ...(options.keyPrefix === undefined ? [] : [options.keyPrefix]),
    ...(options.keyPrefixes ?? []),
  ];
  const definitions = (await getActiveFlagDefinitions(nowMs, options)).filter(
    (definition) =>
      prefixes.length === 0 ||
      prefixes.some((prefix) => definition.key === prefix || definition.key.startsWith(prefix)),
  );
  if (definitions.length === 0) return {};
  const overrides = await getSubjectOverrides(
    subject.userId,
    subject.workspaceId,
    definitions.map((definition) => definition.key),
    options,
  );
  if (
    options.failClosed &&
    overrides.some(
      (override) =>
        !definitions
          .find((definition) => definition.key === override.flagKey)
          ?.variants.includes(override.variant),
    )
  ) {
    throw new Error('Stored flag override does not name a declared variant');
  }
  return evaluateFlagsWithAdvisoryScope(definitions, subject, overrides, nowMs);
}
