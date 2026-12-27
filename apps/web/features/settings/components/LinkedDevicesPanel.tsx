'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, RefreshCw } from 'lucide-react';
import type {
  DeviceCapabilities,
  DevicePresence,
  DeviceSurface,
} from '@agiworkforce/cloud-contracts';
import { DEVICE_INSTALL_ID_HEADER, DEVICE_NAME_MAX_LENGTH } from '@agiworkforce/cloud-contracts';
import { getHostBridge } from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES, remoteControlReleased } from '@agiworkforce/types';
import { useConfirmAction } from '@agiworkforce/ui';
import { readDesktopProfile } from '@/features/desktop-host/lib/device-heartbeat';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { toUserMessage } from '@/lib/user-error-message';
import { ENGLISH_ONLY } from '@shared/lib/english-only';
import { formatDaysAgo, formatRelativeTime } from '@agiworkforce/utils/format';
import { SettingName } from '@/features/settings/components/SettingName';

export interface LinkedDevice {
  id: string;
  kind: DeviceSurface;
  name: string | null;
  platform: string | null;
  version: string | null;
  lastSeenAt: string | null;
  registeredAt: string | null;
  hasLiveCredential: boolean | null;
  osVersion?: string | null;
  architecture?: string | null;
  shell?: string | null;
  workspaceId?: string | null;
  presence?: DevicePresence | null;
  capabilities?: DeviceCapabilities | null;
  isCurrent?: boolean;
  isThisInstall?: boolean;
}

/** The device this page runs on: by its sign-in, or in the desktop app by the app itself. */
function isThisDevice(device: LinkedDevice): boolean {
  return device.isCurrent === true || device.isThisInstall === true;
}

/** Inside the desktop app the list can name the app's own row even while another sign-in holds it. */
async function installHeaders(): Promise<Record<string, string>> {
  if (!getHostBridge()) return {};
  const profile = await readDesktopProfile();
  return profile ? { [DEVICE_INSTALL_ID_HEADER]: profile.installId } : {};
}

const RATE_LIMITED_STATUS = 429;
const NOT_FOUND_STATUS = 404;
const DEFAULT_RATE_LIMIT_WAIT_MS = 60_000;
const MAX_RATE_LIMIT_WAIT_MS = 120_000;
const MAX_RATE_LIMIT_WAITS = 8;

class RateLimitedError extends Error {
  constructor(readonly waitMs: number) {
    super('Too many requests.');
  }
}

/** The device was already gone when asked to unlink: the result a bulk run wanted. */
class DeviceGoneError extends Error {}

interface BulkUnlinkResult {
  total: number;
  unlinked: number;
  notUnlinkedIds: string[];
}

function retryAfterMs(response: Response): number {
  const seconds = Number(response.headers?.get?.('Retry-After'));
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds * 1000, MAX_RATE_LIMIT_WAIT_MS)
    : DEFAULT_RATE_LIMIT_WAIT_MS;
}

const PLATFORM_LABELS: Record<string, string> = {
  macos: 'macOS',
  windows: 'Windows',
  linux: 'Linux',
  ios: 'iOS',
  android: 'Android',
  chromeos: 'ChromeOS',
};

const SURFACE_LABELS: Record<DeviceSurface, string> = {
  desktop: `${PRODUCT_NAMES.desktop} app`,
  cli: PRODUCT_NAMES.cli,
  vscode: 'VS Code extension',
  chrome: 'Chrome extension',
  mobile: `${PRODUCT_NAMES.mobile} app`,
};

const PRESENCE_LABELS: Record<DevicePresence, string> = {
  online: 'Online',
  sleeping: 'Sleeping',
  offline: 'Offline',
};

const CAPABILITY_LABELS: Array<[keyof DeviceCapabilities, string]> = [
  ['browser', 'Browser'],
  ['computerUse', 'Computer use'],
  ['localModels', 'Local models'],
  ['localMcp', 'Local MCP'],
  ['remoteControl', 'Remote Control'],
];

function describe(device: LinkedDevice): string {
  const platform = device.platform ? (PLATFORM_LABELS[device.platform] ?? device.platform) : null;
  return device.name?.trim() || platform || SURFACE_LABELS[device.kind] || 'Linked app';
}

function describeTarget(device: LinkedDevice): string {
  const surface = SURFACE_LABELS[device.kind] ?? 'Linked app';
  const name = describe(device);
  return name === surface ? surface : `the ${surface} on ${name}`;
}

// A browser extension reads no operating-system version, and builds before the
// fix sent the browser's version in that field, so a Chrome row names it as the
// browser the extension runs in and never as the operating system's.
function describeSystem(device: LinkedDevice): string {
  const parts = [SURFACE_LABELS[device.kind] ?? device.kind];
  if (device.version) parts.push(device.version);
  const isBrowserHost = device.kind === 'chrome';
  if (isBrowserHost && device.osVersion) parts.push(`Chrome ${device.osVersion}`);
  const platform = device.platform ? (PLATFORM_LABELS[device.platform] ?? device.platform) : null;
  if (platform) {
    parts.push(
      [platform, isBrowserHost ? null : device.osVersion, device.architecture]
        .filter((part) => Boolean(part))
        .join(' '),
    );
  }
  if (device.workspaceId !== undefined) {
    parts.push(device.workspaceId ? 'Workspace sign-in' : 'Personal sign-in');
  }
  return parts.join(', ');
}

/**
 * Another sign-in holds this computer's entry and has not ended, as far as the list can tell. A
 * computer set up from a copy of this one carries the same install, so the entry can be that one's.
 */
function describeOtherHolder(device: LinkedDevice): string | null {
  if (device.isCurrent === true || device.isThisInstall !== true) return null;
  if (device.hasLiveCredential === false) return null;
  const state = device.hasLiveCredential === null ? 'may still be active' : 'is still active';
  return `This computer’s entry is held by another sign-in that ${state}, which can be another computer set up from a copy of this one.`;
}

function unlinkConsequence(device: LinkedDevice): string {
  if (device.isCurrent === true) {
    return 'This is the device you are using now. You will be signed out here and have to sign in again.';
  }
  const otherHolder = describeOtherHolder(device);
  if (otherHolder) {
    return `${otherHolder} That sign-in ends and you stay signed in here. The app links this computer again by itself, without any name you gave it.`;
  }
  if (device.isThisInstall === true) {
    return 'This is the computer you are using now, linked through another sign-in. That sign-in ends and you stay signed in here. The app links this computer again by itself, without any name you gave it.';
  }
  return 'That device is signed out and its stored credentials are revoked. It has to be linked again from the device itself to regain access.';
}

function describeState(device: LinkedDevice): string {
  const parts = device.presence ? [PRESENCE_LABELS[device.presence]] : [];
  if (device.hasLiveCredential !== null) {
    parts.push(device.hasLiveCredential ? 'Signed in' : 'Signed out');
  }
  if (device.lastSeenAt) parts.push(`Last seen ${formatRelativeTime(device.lastSeenAt)}`);
  if (device.registeredAt) parts.push(`Linked ${formatDaysAgo(device.registeredAt)}`);
  return parts.join(', ');
}

function describeCapabilities(device: LinkedDevice): string | null {
  if (!device.capabilities) return null;
  const available = CAPABILITY_LABELS.filter(
    ([key]) => device.capabilities?.[key] && (key !== 'remoteControl' || remoteControlReleased()),
  ).map(([, label]) => label);
  // A device reports only these, so without one there is nothing to say: a computer on which chats run
  // commands and read files reports neither.
  return available.length > 0 ? `Can use ${available.join(', ')}` : null;
}

function readApiError(data: unknown, fallback: string): string {
  if (data === null || typeof data !== 'object' || !('error' in data)) return fallback;
  const error = (data as { error?: unknown }).error;
  // The server's words reach the screen, so they pass the same filter the rest
  // of the product uses: a sentence a person wrote survives, a trace id does
  // not. Measured with a 500 carrying "upstream exploded: trace 0xdeadbeef".
  const raw =
    typeof error === 'string' && error.trim()
      ? error
      : error !== null &&
          typeof error === 'object' &&
          'message' in error &&
          typeof (error as { message?: unknown }).message === 'string'
        ? ((error as { message: string }).message ?? '')
        : '';
  if (!raw.trim()) return fallback;
  return toUserMessage(new Error(raw), fallback);
}

export function LinkedDevicesPanel() {
  const { confirm, dialog: confirmDialog } = useConfirmAction(ENGLISH_ONLY);
  const [devices, setDevices] = useState<LinkedDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);
  const [unlinkingAll, setUnlinkingAll] = useState(false);
  const [unlinkProgress, setUnlinkProgress] = useState({ done: 0, total: 0 });
  const [bulkResult, setBulkResult] = useState<BulkUnlinkResult | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [savingName, setSavingName] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch('/api/settings/devices', {
        credentials: 'same-origin',
        headers: await installHeaders(),
      });
      const data: unknown = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(readApiError(data, 'Unable to load linked devices.'));
      const payload = data as { devices?: LinkedDevice[] };
      setDevices(Array.isArray(payload.devices) ? payload.devices : []);
    } catch (error) {
      setLoadError(toUserMessage(error, 'Unable to load linked devices.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function requestUnlink(device: LinkedDevice) {
    const headers = await addCsrfHeaders();
    const response = await fetch(`/api/settings/devices/${encodeURIComponent(device.id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers,
    });
    if (response.status === RATE_LIMITED_STATUS) throw new RateLimitedError(retryAfterMs(response));
    const data: unknown = await response.json().catch(() => ({}));
    if (response.status === NOT_FOUND_STATUS) {
      throw new DeviceGoneError(readApiError(data, 'Unable to unlink this device.'));
    }
    if (!response.ok) throw new Error(readApiError(data, 'Unable to unlink this device.'));
    setDevices((current) => current.filter((row) => row.id !== device.id));
  }

  // Each unlink is the one-device request, which the server paces at ten a
  // minute, so a long list waits out the limit and carries on.
  async function requestUnlinkPaced(device: LinkedDevice) {
    for (let waits = 0; ; waits += 1) {
      try {
        await requestUnlink(device);
        return;
      } catch (error) {
        if (!(error instanceof RateLimitedError) || waits >= MAX_RATE_LIMIT_WAITS) throw error;
        await new Promise((resolve) => setTimeout(resolve, error.waitMs));
      }
    }
  }

  // One device failing never strands the rest: a device that is already gone
  // counts as unlinked, any other failure is listed and the run goes on.
  async function handleUnlinkAll() {
    setActionError(null);
    setBulkResult(null);
    setUnlinkingAll(true);
    const targets = devices.filter((device) => !isThisDevice(device));
    const total = targets.length;
    const notUnlinkedIds: string[] = [];
    let unlinked = 0;
    for (const device of targets) {
      setUnlinkProgress({ done: unlinked + notUnlinkedIds.length, total });
      try {
        await requestUnlinkPaced(device);
        unlinked += 1;
      } catch (error) {
        if (error instanceof DeviceGoneError) {
          setDevices((current) => current.filter((row) => row.id !== device.id));
          unlinked += 1;
        } else {
          notUnlinkedIds.push(device.id);
        }
      }
    }
    setBulkResult({ total, unlinked, notUnlinkedIds });
    setUnlinkingAll(false);
    setUnlinkProgress({ done: 0, total: 0 });
  }

  async function handleUnlink(device: LinkedDevice) {
    setActionError(null);
    setBulkResult(null);
    setUnlinkingId(device.id);
    try {
      await requestUnlink(device);
    } catch (error) {
      setActionError(toUserMessage(error, 'Unable to unlink this device.'));
    } finally {
      setUnlinkingId(null);
    }
  }

  function startRename(device: LinkedDevice) {
    setActionError(null);
    setRenamingId(device.id);
    setDraftName(device.name?.trim() || describe(device));
  }

  async function handleRename(device: LinkedDevice) {
    const name = draftName.trim();
    if (!name) {
      setActionError('Give the device a name.');
      return;
    }
    setActionError(null);
    setSavingName(true);
    try {
      const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
      const response = await fetch(`/api/settings/devices/${encodeURIComponent(device.id)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify({ name }),
      });
      const data: unknown = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(readApiError(data, 'Unable to rename this device.'));
      setDevices((current) =>
        current.map((row) => (row.id === device.id ? { ...row, name } : row)),
      );
      setRenamingId(null);
    } catch (error) {
      setActionError(toUserMessage(error, 'Unable to rename this device.'));
    } finally {
      setSavingName(false);
    }
  }

  const secondaryButtonStyle = {
    flexShrink: 0,
    padding: 'var(--space-2) var(--space-3)',
    minHeight: 32,
    fontSize: 12,
    fontWeight: 500,
    color: 'var(--text-1)',
    background: 'transparent',
    border: '1px solid var(--settings-border)',
    borderRadius: 'var(--radius-md)',
    cursor: 'pointer',
    whiteSpace: 'nowrap' as const,
  };

  // The bulk action must know which row carries this session, so it is offered
  // only when the server said so for every row.
  const knowsCurrentDevice = devices.every((device) => typeof device.isCurrent === 'boolean');
  const otherDevices = devices.filter((device) => !isThisDevice(device));
  const keptDeviceName = devices.some(isThisDevice) ? 'This device' : 'This browser';
  const otherHolder = devices.map(describeOtherHolder).find((holder) => holder !== null);
  const keptEntryNote = otherHolder ? ` ${otherHolder} Unlink it in its own row to end it.` : '';
  const signedIn = devices.filter((device) => device.hasLiveCredential !== false);
  const signedOut = devices.filter((device) => device.hasLiveCredential === false);

  const renderDevice = (device: LinkedDevice, index: number) => (
    <div
      key={device.id}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 'var(--space-4)',
        padding: 'var(--space-4) 0',
        borderTop: index === 0 ? 'none' : '1px solid var(--settings-border)',
        flexWrap: 'wrap',
      }}
    >
      <div style={{ minWidth: 0, flex: '1 1 240px' }}>
        {renamingId === device.id ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleRename(device);
            }}
            style={{
              display: 'flex',
              gap: 'var(--space-2)',
              flexWrap: 'wrap',
              alignItems: 'center',
            }}
          >
            <input
              aria-label={`New name for ${describe(device)}`}
              value={draftName}
              maxLength={DEVICE_NAME_MAX_LENGTH}
              autoFocus
              onChange={(event) => setDraftName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setRenamingId(null);
              }}
              style={{
                flex: '1 1 160px',
                minWidth: 0,
                minHeight: 32,
                padding: 'var(--space-2) var(--space-2)',
                fontSize: 14,
                color: 'var(--text-1)',
                background: 'transparent',
                border: '1px solid var(--settings-border)',
                borderRadius: 'var(--radius-md)',
              }}
            />
            <button type="submit" disabled={savingName} style={secondaryButtonStyle}>
              {savingName ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => setRenamingId(null)}
              disabled={savingName}
              style={secondaryButtonStyle}
            >
              Cancel
            </button>
          </form>
        ) : (
          <div style={{ fontSize: 14, color: 'var(--text-1)' }}>
            {describe(device)}
            {isThisDevice(device) ? (
              <span style={{ marginInlineStart: 'var(--space-2)', color: 'var(--text-3)' }}>
                This device
              </span>
            ) : null}
          </div>
        )}
        <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 'var(--space-1)' }}>
          {describeSystem(device)}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 'var(--space-1)' }}>
          {describeState(device)}
        </div>
        {bulkResult?.notUnlinkedIds.includes(device.id) ? (
          <div
            style={{
              fontSize: 12,
              color: 'var(--settings-destructive-text)',
              marginTop: 'var(--space-1)',
            }}
          >
            Could not be unlinked
          </div>
        ) : null}
        {describeCapabilities(device) ? (
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 'var(--space-1)' }}>
            {describeCapabilities(device)}
          </div>
        ) : null}
      </div>
      <div style={{ display: 'flex', gap: 'var(--space-2)', flexShrink: 0 }}>
        {renamingId === device.id ? null : (
          <button
            type="button"
            onClick={() => startRename(device)}
            disabled={unlinkingId !== null || unlinkingAll}
            aria-label={`Rename ${describeTarget(device)}`}
            style={secondaryButtonStyle}
          >
            Rename
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            confirm({
              title: `Unlink ${describeTarget(device)}?`,
              description: unlinkConsequence(device),
              confirmLabel: 'Unlink device',
              onConfirm: () => handleUnlink(device),
            })
          }
          disabled={unlinkingId !== null || unlinkingAll}
          aria-label={`Unlink ${describeTarget(device)}`}
          style={{
            flexShrink: 0,
            padding: 'var(--space-2) var(--space-3)',
            fontSize: 12,
            fontWeight: 500,
            color: 'var(--settings-destructive-text)',
            background: 'transparent',
            border: '1px solid var(--settings-border)',
            borderRadius: 'var(--radius-md)',
            cursor: unlinkingId !== null ? 'default' : 'pointer',
            opacity: unlinkingId !== null && unlinkingId !== device.id ? 0.5 : 1,
            whiteSpace: 'nowrap',
          }}
        >
          {unlinkingId === device.id ? 'Unlinking…' : 'Unlink'}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {confirmDialog}
      <div>
        <p
          style={{
            margin: '0 0 var(--space-1)',
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--text-2)',
          }}
        >
          <SettingName id="linkedDevices" />
        </p>
        <p style={{ margin: '0 0 var(--space-2)', fontSize: 12, color: 'var(--text-3)' }}>
          Unlinking revokes the device&apos;s credential. It signs out when it next connects.
        </p>
        {unlinkingAll || (knowsCurrentDevice && devices.length > 1 && otherDevices.length > 0) ? (
          <button
            type="button"
            onClick={() =>
              confirm({
                title: `Unlink ${otherDevices.length} other ${otherDevices.length === 1 ? 'device' : 'devices'}?`,
                description: `Those devices are signed out and their stored credentials are revoked. Each has to be linked again from the device itself to regain access. ${keptDeviceName} stays signed in.${keptEntryNote}`,
                confirmLabel: 'Unlink other devices',
                onConfirm: () => {
                  void handleUnlinkAll();
                },
              })
            }
            disabled={unlinkingId !== null || unlinkingAll}
            style={{
              ...secondaryButtonStyle,
              margin: '0 0 var(--space-2)',
              color: 'var(--settings-destructive-text)',
            }}
          >
            {unlinkingAll
              ? `Unlinking ${unlinkProgress.done + 1} of ${unlinkProgress.total}…`
              : 'Unlink all other devices'}
          </button>
        ) : null}

        {loading ? (
          <div aria-hidden="true" className="flex flex-col gap-2">
            {[0, 1].map((row) => (
              <div
                key={row}
                className="h-10 w-full animate-pulse rounded-compact bg-foreground/[0.07]"
              />
            ))}
          </div>
        ) : loadError ? (
          <div>
            <p
              role="alert"
              style={{
                margin: '0 0 var(--space-3)',
                fontSize: 13,
                color: 'var(--settings-destructive-text)',
              }}
            >
              {loadError}
            </p>
            <button
              type="button"
              onClick={() => void load()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 'var(--space-2)',
                padding: 'var(--space-2) var(--space-3)',
                fontSize: 12,
                fontWeight: 500,
                color: 'var(--text-1)',
                background: 'transparent',
                border: '1px solid var(--settings-border)',
                borderRadius: 'var(--radius-md)',
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={13} aria-hidden="true" />
              Try again
            </button>
          </div>
        ) : devices.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-3)' }}>
            No app is linked to this account.
          </p>
        ) : (
          <>
            {signedIn.map(renderDevice)}
            {signedOut.length > 0 ? (
              <details
                className="group"
                data-signed-out-devices=""
                style={{
                  borderTop: signedIn.length > 0 ? '1px solid var(--settings-border)' : 'none',
                  paddingTop: 'var(--space-3)',
                }}
              >
                <summary
                  className="list-none gap-1 [&::-webkit-details-marker]:hidden"
                  style={{
                    minHeight: 32,
                    display: 'flex',
                    alignItems: 'center',
                    fontSize: 13,
                    color: 'var(--text-2)',
                    cursor: 'pointer',
                  }}
                >
                  Signed out ({signedOut.length})
                  <ChevronRight
                    aria-hidden
                    className="h-3.5 w-3.5 group-open:rotate-90 rtl:rotate-180 rtl:group-open:rotate-90"
                  />
                </summary>
                {signedOut.map(renderDevice)}
              </details>
            ) : null}
          </>
        )}

        {bulkResult ? (
          <div
            role="status"
            style={{ margin: 'var(--space-2) 0 0', fontSize: 13, color: 'var(--text-2)' }}
          >
            {bulkResult.notUnlinkedIds.length === 0
              ? `Unlinked ${bulkResult.unlinked} ${bulkResult.unlinked === 1 ? 'device' : 'devices'}.`
              : bulkResult.unlinked === 0
                ? bulkResult.notUnlinkedIds.length === 1
                  ? 'The other device could not be unlinked.'
                  : `${bulkResult.notUnlinkedIds.length} devices could not be unlinked.`
                : `Unlinked ${bulkResult.unlinked} of ${bulkResult.total} devices. ${bulkResult.notUnlinkedIds.length} could not be unlinked.`}{' '}
            {bulkResult.notUnlinkedIds.length > 0 ? (
              <button
                type="button"
                onClick={() => void handleUnlinkAll()}
                disabled={unlinkingAll}
                style={secondaryButtonStyle}
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : null}

        {actionError ? (
          <p
            role="alert"
            style={{
              margin: 'var(--space-2) 0 0',
              fontSize: 12,
              color: 'var(--settings-destructive-text)',
            }}
          >
            {actionError}
          </p>
        ) : null}
      </div>
    </>
  );
}
