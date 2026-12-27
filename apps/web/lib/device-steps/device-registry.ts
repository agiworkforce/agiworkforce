import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  isIdentityRequestRejected,
  subjectIsStoredUserId,
  type IdentityProvider,
} from '@agiworkforce/identity';
import {
  DEVICE_HEARTBEAT_INTERVAL_MS,
  advertisedDeviceCapability,
  devicePresence,
  type DeviceCapabilities,
  type DevicePresence,
  type DeviceSurface,
} from '@agiworkforce/cloud-contracts';
import {
  deviceStepCapability,
  deviceStepScope,
  offeredDeviceStepTools,
  type DesktopHostDeclaration,
  type DeviceStepCapability,
} from '@agiworkforce/local-runtime-contract';
import type { PlatformCapability } from '@agiworkforce/types';
import { enqueueJob } from '@/lib/jobs/job-service';
import { logger } from '@/lib/logger';
import { getIdentityProvider } from '@/lib/server/identity';
import { SESSION_STATUS_ACTIVE } from '@/lib/server/session-status';
import type { DeviceStepOrigin } from './device-step-origin';

/**
 * What the device registry says about the machine a step would be sent to.
 *
 * The declaration a client sends names a device; only the registry can say
 * whether that device is this account's, awake, still holding a live
 * credential, and still willing to accept remote work.
 */

export interface RegisteredDevice {
  id: string;
  surface: DeviceSurface;
  name: string | null;
  lastSeenAt: string;
  presence: DevicePresence;
  remoteEnabled: boolean;
  capabilities: DeviceCapabilities;
  authenticated: boolean;
}

interface RegistrationRow {
  device_id: string;
  surface: DeviceSurface;
  name: string | null;
  last_seen_at: string;
  remote_enabled: boolean;
  browser_available: boolean;
  computer_use_available: boolean;
  local_models_available: boolean;
  local_mcp_available: boolean;
  credential_family_id: string | null;
  identity_session_id: string | null;
  live_credential: boolean | null;
}

const LIVE_CREDENTIAL = `
         case
           when r.credential_family_id is null then null
           else exists (
             select 1 from device_refresh_tokens t
              where t.user_id = r.user_id
                and t.family_id::text = r.credential_family_id
                and t.revoked_at is null
                and t.used_at is null
                and t.expires_at > now()
           )
         end as live_credential`;

const BY_INSTALL = `
  select r.id::text as device_id, r.surface, r.name, r.last_seen_at, r.remote_enabled,
         r.browser_available, r.computer_use_available, r.local_models_available,
         r.local_mcp_available, r.credential_family_id, r.identity_session_id,${LIVE_CREDENTIAL}
    from device_registrations r
   where r.user_id = $1
     and ($2::text is null or r.surface = $2)
     and r.install_id = $3
   order by r.last_seen_at desc
   limit 1`;

type CredentialEvidence = Pick<
  RegistrationRow,
  'credential_family_id' | 'identity_session_id' | 'live_credential'
>;

/**
 * Whether an identity session is still live and still this account's. A
 * recorded session id proves only that the device once signed in: revoking the
 * session, signing out everywhere and a compromise response all end it at the
 * provider without touching the registry, and a session the provider no longer
 * holds has ended too. A provider that cannot be read rejects, which callers
 * hold as unknown rather than as signed out.
 */
export type IdentitySessionCheck = (userId: string, sessionId: string) => Promise<boolean>;

/**
 * One provider read per account and session for the life of the check, so a
 * batch of pairings naming the same phone asks once. The answer is never kept
 * beyond the check: a session revoked a minute later must read as revoked.
 */
export function identitySessionCheck(
  identity?: Pick<IdentityProvider, 'name' | 'getSession'>,
): IdentitySessionCheck {
  const answers = new Map<string, Promise<boolean>>();
  return (userId, sessionId) => {
    const key = JSON.stringify([userId, sessionId]);
    let answer = answers.get(key);
    if (!answer) {
      const provider = identity ?? getIdentityProvider();
      // Only a provider whose subject is the stored user id can be compared
      // here; any other ends the pairing rather than guess at its owner.
      answer = subjectIsStoredUserId(provider.name)
        ? provider.getSession(sessionId).then(
            (session) =>
              session !== null &&
              session.id === sessionId &&
              session.userId === userId &&
              session.status === SESSION_STATUS_ACTIVE,
            (error: unknown) => {
              if (isIdentityRequestRejected(error) && error.absent) return false;
              throw error;
            },
          )
        : Promise.resolve(false);
      answers.set(key, answer);
    }
    return answer;
  };
}

/**
 * What the row alone settles: a device with no credential family and no
 * identity session never proved which sign-in it holds, and a family is live
 * or not in the row itself. Only a session-only device needs the provider.
 */
function settledByRow(row: CredentialEvidence): boolean | null {
  if (row.credential_family_id !== null) return row.live_credential === true;
  if (row.identity_session_id === null) return false;
  return null;
}

const RECORDED_SIGN_IN = `
  select r.credential_family_id, r.identity_session_id,${LIVE_CREDENTIAL}
    from device_registrations r
   where r.user_id = $1
     and r.surface = $2
     and r.install_id = $3
   limit 1`;

export interface RecordedSignIn {
  credentialFamilyId: string | null;
  identitySessionId: string | null;
  live: boolean;
}

/** The sign-in an install is registered with, and whether it is still live. */
export async function readRecordedSignIn(
  db: DatabaseAdapter,
  install: { userId: string; surface: DeviceSurface; installId: string },
  sessions: IdentitySessionCheck = identitySessionCheck(),
): Promise<RecordedSignIn | null> {
  const [row] = await db.query<CredentialEvidence>(RECORDED_SIGN_IN, [
    install.userId,
    install.surface,
    install.installId,
  ]);
  if (!row) return null;
  return {
    credentialFamilyId: row.credential_family_id,
    identitySessionId: row.identity_session_id,
    live: await isAuthenticated(row, install.userId, sessions),
  };
}

async function isAuthenticated(
  row: CredentialEvidence,
  userId: string,
  sessions: IdentitySessionCheck,
): Promise<boolean> {
  return settledByRow(row) ?? sessions(userId, row.identity_session_id!);
}

export async function readRegisteredDevice(
  db: DatabaseAdapter,
  params: { userId: string; surface?: DeviceSurface | null; installId: string; now?: number },
  sessions: IdentitySessionCheck = identitySessionCheck(),
): Promise<RegisteredDevice | null> {
  const rows = await db.query<RegistrationRow>(BY_INSTALL, [
    params.userId,
    params.surface ?? null,
    params.installId,
  ]);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.device_id,
    surface: row.surface,
    name: row.name,
    lastSeenAt: row.last_seen_at,
    presence: devicePresence(row.last_seen_at, params.now ?? Date.now(), row.surface),
    remoteEnabled: row.remote_enabled,
    capabilities: {
      browser: row.browser_available,
      computerUse: row.computer_use_available,
      localModels: row.local_models_available,
      localMcp: row.local_mcp_available,
      remoteControl: row.remote_enabled,
    },
    authenticated: await isAuthenticated(row, params.userId, sessions),
  };
}

const PAIRED_DEVICES = `
  select r.id::text as device_id, r.credential_family_id, r.identity_session_id,${LIVE_CREDENTIAL}
    from device_registrations r
   where r.user_id = $1
     and r.id::text = any($2::text[])`;

/**
 * Whether every device a pairing names is still this account's and still
 * signed in. Unlinking a device deletes its registration; signing out
 * everywhere ends every device credential and every identity session, so
 * either ends a pairing that names the device. Every answer the rows settle is
 * taken before the provider is asked, so one unreadable session never turns a
 * pairing that has already ended into an unknown one.
 */
export async function pairedDevicesSignedIn(
  db: DatabaseAdapter,
  userId: string,
  deviceIds: readonly string[],
  sessions: IdentitySessionCheck = identitySessionCheck(),
): Promise<boolean> {
  if (deviceIds.length === 0) return true;
  const named = [...new Set(deviceIds)];
  const rows = await db.query<CredentialEvidence & { device_id: string }>(PAIRED_DEVICES, [
    userId,
    named,
  ]);
  const byId = new Map(rows.map((row) => [row.device_id, row]));
  const sessionOnly: string[] = [];
  for (const deviceId of named) {
    const row = byId.get(deviceId);
    if (!row) return false;
    const settled = settledByRow(row);
    if (settled === false) return false;
    if (settled === null) sessionOnly.push(row.identity_session_id!);
  }
  const answers = await Promise.allSettled(
    sessionOnly.map((sessionId) => sessions(userId, sessionId)),
  );
  if (answers.some((answer) => answer.status === 'fulfilled' && !answer.value)) return false;
  const unread = answers.find((answer) => answer.status === 'rejected');
  if (unread) throw unread.reason;
  return true;
}

/**
 * Stops remote work on one device now, without unlinking it.
 *
 * Unlinking is the other control and it is a bigger one: it ends the
 * credential, so the device has to be paired again. This leaves the device
 * signed in and merely withdrawn from remote work, which every durable run
 * re-reads before each invocation, so a run another device asked for loses the
 * device's tools at its next step rather than finishing the work. A run the
 * person started in the device's own window is not remote work and carries on;
 * cancelling that run or unlinking the device is what stops it.
 */
export async function stopRemoteWorkOnDevice(
  db: DatabaseAdapter,
  params: { userId: string; deviceId: string },
): Promise<boolean> {
  const affected = await db.execute(
    `update device_registrations
        set remote_enabled = false, updated_at = now()
      where id = $1 and user_id = $2 and remote_enabled`,
    [params.deviceId, params.userId],
  );
  return affected > 0;
}

export const DEVICE_REVOCATION_REASONS = ['unlinked', 'lost', 'remote_work_stopped'] as const;

export type DeviceRevocationReason = (typeof DEVICE_REVOCATION_REASONS)[number];

export interface DeviceRevocation {
  readonly userId: string;
  readonly deviceId: string;
  readonly reason: DeviceRevocationReason;
}

export interface DeviceRevocationDelivery {
  readonly remoteWorkStopped: boolean;
  readonly liveSessionsDropped: number | null;
  readonly signalingReachable: boolean;
}

const SIGNALING_TIMEOUT_MS = 5_000;

/**
 * Carries a revocation to everywhere the device could still be reached from.
 *
 * The registry flip is what every durable run re-reads, so it is done first and
 * is never conditional on the relay: a signaling server that is down delays the
 * socket close, it does not leave the device cleared for the next step.
 */
export async function propagateDeviceRevocation(
  db: DatabaseAdapter,
  revocation: DeviceRevocation,
): Promise<DeviceRevocationDelivery> {
  const remoteWorkStopped = await stopRemoteWorkOnDevice(db, {
    userId: revocation.userId,
    deviceId: revocation.deviceId,
  });

  const relay = await sendRelayRevocation(revocation.deviceId, revocation.reason);
  if (relay.reachable) {
    return {
      remoteWorkStopped,
      liveSessionsDropped: relay.closed,
      signalingReachable: true,
    };
  }
  if (relay.configured) {
    const revokedAt = new Date().toISOString();
    // A relay that is down keeps the device's live socket open, so the revoke
    // is queued and retried until the relay takes it.
    await enqueueJob(db, {
      kind: DEVICE_REVOCATION_JOB_KIND,
      userId: revocation.userId,
      payload: { deviceId: revocation.deviceId, reason: revocation.reason, revokedAt },
      // One job per revocation: a device re-paired and revoked again later is a
      // new revocation, and its revoke must not dedupe into the finished one.
      idempotencyKey: `device-revoke:${revocation.deviceId}:${revocation.reason}:${revokedAt}`,
    }).catch((error: unknown) => {
      logger.error(
        { error, deviceId: revocation.deviceId, reason: revocation.reason },
        '[device-registry] revocation retry could not be queued; the live socket stays open until the relay is reached',
      );
    });
  }
  return { remoteWorkStopped, liveSessionsDropped: null, signalingReachable: false };
}

export const DEVICE_REVOCATION_JOB_KIND = 'webhooks.signaling-device-revoke';

export interface RegistrationSinceRevocation {
  readonly remote_enabled: boolean;
  readonly last_seen_at: string | null;
}

/**
 * Whether a queued revoke still describes the device. It is stale once the user
 * took remote work back on, and, for an unlinked or lost device, once the
 * device reported in again after the revocation, which only a fresh sign-in
 * can do. A device whose remote work was stopped keeps reporting in while it
 * stays signed in, so for that reason only a re-enable makes the revoke stale.
 */
export function revocationIsStale(
  reason: DeviceRevocationReason,
  revokedAt: string,
  registration: RegistrationSinceRevocation | null,
): boolean {
  if (!registration) return false;
  if (registration.remote_enabled) return true;
  if (reason === 'remote_work_stopped' || !registration.last_seen_at) return false;
  return Date.parse(registration.last_seen_at) > Date.parse(revokedAt);
}

export interface RelayRevocation {
  readonly configured: boolean;
  readonly reachable: boolean;
  readonly closed: number | null;
}

/** Tells the signaling relay to close the device's sockets and refuse it. */
export async function sendRelayRevocation(
  deviceId: string,
  reason: DeviceRevocationReason,
): Promise<RelayRevocation> {
  const url = process.env['SIGNALING_HTTP_URL'];
  const secret = process.env['SIGNALING_INTERNAL_SECRET'];
  if (!url || !secret) return { configured: false, reachable: false, closed: null };
  try {
    const response = await fetch(
      `${url.replace(/\/+$/, '')}/devices/${encodeURIComponent(deviceId)}/revoke`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
        body: JSON.stringify({ reason }),
        signal: AbortSignal.timeout(SIGNALING_TIMEOUT_MS),
      },
    );
    if (!response.ok) return { configured: true, reachable: false, closed: null };
    const payload: unknown = await response.json().catch(() => null);
    const closed = (payload as { closed?: unknown } | null)?.closed;
    return {
      configured: true,
      reachable: true,
      closed: typeof closed === 'number' ? closed : null,
    };
  } catch {
    return { configured: true, reachable: false, closed: null };
  }
}

/**
 * Where the answer about one capability came from: the device's own heartbeat,
 * or the surface the request arrived on, which is a guess the registry replaces
 * as soon as the device starts sending the field.
 */
export type DeviceCapabilitySource = 'advertised' | 'inferred';

export type DeviceStepClearance =
  | { decision: 'ready'; deviceId: string; capabilitySource: DeviceCapabilitySource }
  | { decision: 'wait'; reason: string; retryInMs: number; presence: DevicePresence }
  | {
      decision: 'withdrawn';
      reason: string;
      capabilitySource?: DeviceCapabilitySource;
    };

export const DEVICE_PRESENCE_RETRY_MS = DEVICE_HEARTBEAT_INTERVAL_MS;

/** Which advertised capability answers for a step's local-runtime permission. */
export const STEP_CAPABILITY_ADVERTISEMENTS: Readonly<
  Partial<Record<DeviceStepCapability, PlatformCapability>>
> = Object.freeze({
  'filesystem.read': 'canUseFileSystem',
  'filesystem.write': 'canUseFileSystem',
  'shell.execute': 'canUseTerminal',
  'computer.use': 'canUseDesktopAutomation',
  'clipboard.read': 'canUseClipboard',
  'local.inference': 'canUseLocalModels',
  'browser.site': 'canUseBrowserAutomation',
  'browser.cdp': 'canUseBrowserAutomation',
});

const STEP_CAPABILITY_LABELS: Readonly<Partial<Record<DeviceStepCapability, string>>> =
  Object.freeze({
    'filesystem.read': 'access to its files',
    'filesystem.write': 'permission to write its files',
    'shell.execute': 'a terminal',
    'computer.use': 'screen control',
    'clipboard.read': 'access to its clipboard',
    'local.inference': 'its local models',
    'browser.site': 'browser control',
    'browser.cdp': "its browser's console and network activity",
  });

interface RefusedDeviceCapability {
  capability: DeviceStepCapability;
  label: string;
}

/**
 * The first offered step the device itself says it will not carry out.
 *
 * The heartbeat wins wherever the device sent the field; where it did not, the
 * declaration the request arrived with stands, which is what offered the step
 * in the first place. Silence is never read as consent.
 */
function refusedCapability(
  declaration: DesktopHostDeclaration,
  capabilities: DeviceCapabilities,
): RefusedDeviceCapability | null {
  for (const tool of offeredDeviceStepTools(declaration)) {
    const capability = deviceStepCapability(tool);
    const platform = STEP_CAPABILITY_ADVERTISEMENTS[capability];
    if (platform === undefined) continue;
    if (advertisedDeviceCapability(capabilities, platform) !== false) continue;
    return { capability, label: STEP_CAPABILITY_LABELS[capability] ?? capability };
  }
  return null;
}

function capabilitySourceFor(
  declaration: DesktopHostDeclaration,
  capabilities: DeviceCapabilities,
): DeviceCapabilitySource {
  const offered = offeredDeviceStepTools(declaration);
  if (offered.length === 0) return 'advertised';
  return offered.every((tool) => {
    const platform = STEP_CAPABILITY_ADVERTISEMENTS[deviceStepCapability(tool)];
    return (
      platform !== undefined && advertisedDeviceCapability(capabilities, platform) !== undefined
    );
  })
    ? 'advertised'
    : 'inferred';
}

function stepsStayOnThePhone(declaration: DesktopHostDeclaration): boolean {
  const offered = offeredDeviceStepTools(declaration);
  return offered.length > 0 && offered.every((tool) => deviceStepScope(tool) === 'phone');
}

/**
 * Whether a durable run may hand work to this device right now.
 *
 * `withdrawn` is for a device this account can no longer prove it owns or that
 * has switched remote work off; `wait` is for one that is merely asleep, which
 * is a pause, never a failure.
 *
 * Work asked for in the device's own window is not remote work, so the remote
 * work switch is left out for it. Everything else still holds. A request that
 * could not be matched to the device's sign-in gets no such pass, and is told
 * that reason instead of the switch.
 */
export function clearDeviceForSteps(
  declaration: DesktopHostDeclaration,
  device: RegisteredDevice | null,
  origin: DeviceStepOrigin = 'remote',
): DeviceStepClearance {
  if (!device) {
    return {
      decision: 'withdrawn',
      reason: `"${declaration.deviceName}" is not a device registered to this account, so no step was sent to it.`,
    };
  }
  if (!device.authenticated) {
    return {
      decision: 'withdrawn',
      reason: `The credential "${declaration.deviceName}" registered with has been revoked, so no step was sent to it.`,
    };
  }
  if (!device.remoteEnabled && origin !== 'this_device' && !stepsStayOnThePhone(declaration)) {
    return {
      decision: 'withdrawn',
      reason:
        origin === 'unconfirmed'
          ? `"${declaration.deviceName}" has not finished signing in, so no step was sent to it. Send the message again in a minute. If that does not help, unlink it under Devices in Settings, and it registers again.`
          : `"${declaration.deviceName}" has remote work switched off, so no step was sent to it.`,
    };
  }
  const refused = refusedCapability(declaration, device.capabilities);
  if (refused) {
    return {
      decision: 'withdrawn',
      reason: `"${declaration.deviceName}" no longer reports ${refused.label}, so no step was sent to it.`,
      capabilitySource: 'advertised',
    };
  }
  if (device.presence !== 'online') {
    return {
      decision: 'wait',
      reason: `"${declaration.deviceName}" is ${device.presence}; the run waits for it to report in.`,
      retryInMs: DEVICE_PRESENCE_RETRY_MS,
      presence: device.presence,
    };
  }
  return {
    decision: 'ready',
    deviceId: device.id,
    capabilitySource: capabilitySourceFor(declaration, device.capabilities),
  };
}
