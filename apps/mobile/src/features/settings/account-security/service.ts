import {
  ACCOUNT_SECURITY_PATH,
  SESSION_TIMEOUT_OFF,
  accountSecurityCredentialPath,
  isSessionTimeoutMinutes,
  resolveSessionTimeout,
  sessionTimeoutSettingsPatch,
} from '@agiworkforce/cloud-contracts/account-security';
import type { CloudAccountEpoch } from '@/src/features/auth/services/cloudAccountSession';
import { api } from '@/services/api';
import {
  type PreferenceRequestOptions,
  fetchAccountSettings,
  fetchPreferenceNamespace,
  saveAccountSettings,
  savePreferenceNamespace,
} from '@/services/preferences';

export const WEB_SECURITY_PATH = '/settings/security';

export type SessionTimeoutMinutes = number;

export const DEFAULT_SESSION_TIMEOUT: SessionTimeoutMinutes = SESSION_TIMEOUT_OFF;

export interface AuditLogEntry {
  id: string;
  action: string;
  ipAddress: string | null;
  createdAt: string;
}

export interface GroupedAuditEntry {
  id: string;
  action: string;
  createdAt: string;
  repeats: number;
}

export function groupAuditEntries(entries: AuditLogEntry[]): GroupedAuditEntry[] {
  return entries.reduce<GroupedAuditEntry[]>((grouped, entry) => {
    const previous = grouped[grouped.length - 1];
    if (previous && previous.action === entry.action) {
      previous.repeats += 1;
      return grouped;
    }
    grouped.push({
      id: entry.id,
      action: entry.action,
      createdAt: entry.createdAt,
      repeats: 1,
    });
    return grouped;
  }, []);
}

export interface AccountSecurityStatus {
  twoFactorEnabled: boolean;
  backupCodesReady: boolean;
  enrollmentAvailable: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseAccountSecurityStatus(value: unknown): AccountSecurityStatus {
  if (!isRecord(value) || typeof value['enabled'] !== 'boolean') {
    throw new Error('Account security returned an invalid response.');
  }
  return {
    twoFactorEnabled: value['enabled'],
    backupCodesReady: value['backup_codes_ready'] === true,
    enrollmentAvailable: value['enrollment_available'] === true,
  };
}

export async function fetchWorkspaceMfaRequirement(signal?: AbortSignal): Promise<boolean> {
  const response = await api.get<{ required?: unknown }>('/api/settings/2fa/requirement', {
    signal,
  });
  return response?.required === true;
}

export async function fetchAccountSecurityStatus(
  signal?: AbortSignal,
): Promise<AccountSecurityStatus> {
  const response = await api.get<unknown>('/api/settings/2fa', { signal });
  return parseAccountSecurityStatus(response);
}

export async function fetchSessionTimeout(
  options?: PreferenceRequestOptions,
): Promise<SessionTimeoutMinutes> {
  const settings = await fetchAccountSettings({ ...options, strictSettings: true });
  const stored = settings['session_timeout'];
  if (stored !== undefined && !isSessionTimeoutMinutes(stored))
    throw new Error('Account security returned an invalid session timeout');
  return resolveSessionTimeout(settings);
}

export async function saveSessionTimeout(
  minutes: SessionTimeoutMinutes,
  options: PreferenceRequestOptions,
): Promise<void> {
  await saveAccountSettings(sessionTimeoutSettingsPatch(minutes), options);
}

export interface AccountSessionRow {
  id: string;
  device: string;
  browser: string | null;
  os?: string;
  surface?: string;
  location: string | null;
  lastActiveAt: string | null;
  isCurrent: boolean;
}

export interface AccountSessions {
  sessions: AccountSessionRow[];
  currentSessionKnown: boolean;
}

function optionalString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function parseAccountSessionRow(value: unknown): AccountSessionRow | null {
  if (!isRecord(value)) return null;
  const id = value['id'];
  if (typeof id !== 'string' || !id) return null;
  const device = value['device'];
  return {
    id,
    device: typeof device === 'string' && device ? device : 'Unknown device',
    browser: optionalString(value['browser']),
    os: optionalString(value['os']) ?? undefined,
    surface: optionalString(value['surface']) ?? undefined,
    location: optionalString(value['location']),
    lastActiveAt: optionalString(value['lastActiveAt']),
    isCurrent: value['isCurrent'] === true,
  };
}

export function parseAccountSessions(value: unknown): AccountSessions {
  const rows = isRecord(value) ? value['sessions'] : null;
  if (!Array.isArray(rows)) {
    throw new Error('Account sessions returned an invalid response.');
  }
  return {
    sessions: rows
      .map(parseAccountSessionRow)
      .filter((row): row is AccountSessionRow => row !== null),
    currentSessionKnown: isRecord(value) && value['currentSessionKnown'] === true,
  };
}

export async function fetchAccountSessions(
  signal?: AbortSignal,
  accountEpoch?: CloudAccountEpoch,
): Promise<AccountSessions> {
  const response = await api.get<unknown>(
    '/api/settings/sessions',
    accountEpoch ? { signal, accountEpoch } : signal ? { signal } : undefined,
  );
  return parseAccountSessions(response);
}

export async function revokeAccountSession(
  sessionId: string,
  accountEpoch: CloudAccountEpoch,
  signal?: AbortSignal,
): Promise<void> {
  await api.delete(`/api/settings/sessions/${encodeURIComponent(sessionId)}`, {
    accountEpoch,
    signal,
  });
}

/** Ends every session of the account. False when the server did not know, and left, this device's. */
export async function revokeAllAccountSessions(
  headers: Record<string, string>,
  accountEpoch: CloudAccountEpoch,
): Promise<boolean> {
  const answer = await api.delete<unknown>('/api/settings/sessions', { headers, accountEpoch });
  return !isRecord(answer) || answer['currentSessionRevoked'] !== false;
}

export interface PasswordChange {
  currentPassword: string | null;
  newPassword: string;
}

export async function changeAccountPassword(
  change: PasswordChange,
  headers: Record<string, string>,
  accountEpoch: CloudAccountEpoch,
): Promise<void> {
  await api.post(
    '/api/settings/password',
    {
      newPassword: change.newPassword,
      ...(change.currentPassword === null ? {} : { currentPassword: change.currentPassword }),
    },
    { headers, accountEpoch },
  );
}

export async function fetchAuditLog(limit = 20, signal?: AbortSignal): Promise<AuditLogEntry[]> {
  const response = await api.get<unknown>(
    `/api/settings/audit-logs?limit=${limit}`,
    signal ? { signal } : undefined,
  );
  if (!isRecord(response) || !Array.isArray(response['entries'])) {
    throw new Error('Account security returned an invalid activity history');
  }

  return response['entries'].flatMap((raw): AuditLogEntry[] => {
    if (!isRecord(raw)) return [];
    const id = raw['id'];
    const action = raw['action'];
    const createdAt = raw['createdAt'];
    if (typeof id !== 'string' || typeof action !== 'string' || typeof createdAt !== 'string') {
      return [];
    }
    return [
      {
        id,
        action,
        ipAddress: typeof raw['ipAddress'] === 'string' ? raw['ipAddress'] : null,
        createdAt,
      },
    ];
  });
}

const LOCKDOWN_PREFERENCE_NAMESPACE = 'lockdown';

export async function fetchLockdownMode(options?: PreferenceRequestOptions): Promise<boolean> {
  const settings = await fetchPreferenceNamespace(LOCKDOWN_PREFERENCE_NAMESPACE, {
    ...options,
    strictSettings: true,
  });
  const enabled = (settings as { enabled?: unknown }).enabled;
  if (enabled === undefined) return false;
  if (typeof enabled !== 'boolean')
    throw new Error('Account security returned an invalid lockdown setting');
  return enabled;
}

export async function saveLockdownMode(
  enabled: boolean,
  options: PreferenceRequestOptions,
): Promise<void> {
  await savePreferenceNamespace(LOCKDOWN_PREFERENCE_NAMESPACE, { enabled }, options);
}

export interface SignInIdentity {
  id: string;
  provider: string;
  lastAuthenticatedAt: string | null;
}

export interface SignInKey {
  id: string;
  name: string;
  kind: 'passkey' | 'security_key';
}

export type SignInKeys =
  | { state: 'listed'; items: SignInKey[] }
  | { state: 'verification_required' }
  | { state: 'unavailable' }
  | { state: 'failed' };

export interface SignInMethods {
  identities: SignInIdentity[];
  keys: SignInKeys;
}

function readIdentities(value: unknown): SignInIdentity[] {
  const identities = (value as { identities?: unknown } | null)?.identities;
  if (!Array.isArray(identities)) return [];
  return identities.flatMap((entry) => {
    const row = entry as Record<string, unknown>;
    return typeof row['id'] === 'string' && typeof row['provider'] === 'string'
      ? [
          {
            id: row['id'],
            provider: row['provider'],
            lastAuthenticatedAt:
              typeof row['lastAuthenticatedAt'] === 'string' ? row['lastAuthenticatedAt'] : null,
          },
        ]
      : [];
  });
}

function readKeys(value: unknown): SignInKeys {
  if (!isRecord(value)) return { state: 'failed' };
  if (value['state'] === 'unavailable') return { state: 'unavailable' };
  if (value['state'] === 'verification_required') return { state: 'verification_required' };
  const credentials = value['credentials'];
  if (!Array.isArray(credentials)) return { state: 'failed' };
  return {
    state: 'listed',
    items: credentials.flatMap((entry) => {
      const row = entry as Record<string, unknown>;
      const kind = row['kind'];
      return typeof row['id'] === 'string' &&
        typeof row['name'] === 'string' &&
        (kind === 'passkey' || kind === 'security_key')
        ? [{ id: row['id'], name: row['name'], kind }]
        : [];
    }),
  };
}

export async function fetchSignInKeys(signal?: AbortSignal): Promise<SignInKeys> {
  try {
    return readKeys(await api.get<unknown>(ACCOUNT_SECURITY_PATH, { signal }));
  } catch (error) {
    if (signal?.aborted) throw error;
    return { state: 'failed' };
  }
}

export async function fetchSignInMethods(signal?: AbortSignal): Promise<SignInMethods> {
  const [identities, keys] = await Promise.all([
    api.get<unknown>('/api/settings/identities', { signal }),
    fetchSignInKeys(signal),
  ]);
  return { identities: readIdentities(identities), keys };
}

export async function removeSignInKey(
  credentialId: string,
  headers: Record<string, string>,
  accountEpoch: CloudAccountEpoch,
): Promise<void> {
  await api.delete(accountSecurityCredentialPath(credentialId), { headers, accountEpoch });
}

function readBackupCodes(value: unknown): string[] {
  const codes = isRecord(value) ? value['backup_codes'] : null;
  if (!Array.isArray(codes) || !codes.every((code) => typeof code === 'string')) {
    throw new Error('Account security returned no backup codes.');
  }
  return codes;
}

export async function startAuthenticatorSetup(
  headers: Record<string, string>,
  accountEpoch: CloudAccountEpoch,
): Promise<{ secret: string; otpauthUrl: string }> {
  const response = await api.post<unknown>(
    '/api/settings/2fa/setup',
    {},
    { headers, accountEpoch },
  );
  const secret = isRecord(response) ? response['secret'] : null;
  const otpauthUrl = isRecord(response) ? response['otpauth_url'] : null;
  if (typeof secret !== 'string' || typeof otpauthUrl !== 'string') {
    throw new Error('Account security returned an invalid setup key.');
  }
  return { secret, otpauthUrl };
}

export async function verifyAuthenticatorCode(
  code: string,
  accountEpoch: CloudAccountEpoch,
): Promise<string[]> {
  return readBackupCodes(
    await api.post<unknown>('/api/settings/2fa/verify', { code }, { accountEpoch }),
  );
}

export async function regenerateBackupCodes(
  headers: Record<string, string>,
  accountEpoch: CloudAccountEpoch,
): Promise<string[]> {
  return readBackupCodes(
    await api.post<unknown>('/api/settings/2fa/backup-codes', {}, { headers, accountEpoch }),
  );
}

export async function turnOffTwoFactor(
  headers: Record<string, string>,
  accountEpoch: CloudAccountEpoch,
): Promise<void> {
  await api.delete('/api/settings/2fa', { headers, accountEpoch });
}
