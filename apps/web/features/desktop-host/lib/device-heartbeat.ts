'use client';

import {
  DEVICE_HEARTBEAT_PATH,
  DeviceHeartbeatRequestSchema,
  deviceArchitecture,
  deviceOperatingSystem,
  type DeviceHeartbeatRequest,
} from '@agiworkforce/cloud-contracts';
import {
  getHostBridge,
  type DeviceRegistryProfile,
  type HostBridge,
} from '@agiworkforce/local-runtime-contract';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { readDeviceHostDeclaration } from './device-steps';
import { readDeviceRegistryProfile } from './runtime-client';

export async function readDesktopProfile(): Promise<DeviceRegistryProfile | null> {
  try {
    return await readDeviceRegistryProfile();
  } catch {
    const declaration = await readDeviceHostDeclaration();
    if (!declaration) return null;
    return {
      installId: declaration.deviceId,
      name: declaration.deviceName,
      platform: declaration.platform,
      osVersion: '',
      architecture: '',
      appVersion: declaration.appVersion,
      capabilities: {
        browser: false,
        computerUse: false,
        localModels: false,
        localMcp: false,
        remoteControl: false,
      },
    };
  }
}

export function buildDesktopHeartbeat(
  host: Pick<HostBridge, 'shell' | 'platform' | 'appVersion'>,
  profile: DeviceRegistryProfile,
): DeviceHeartbeatRequest | null {
  const candidate = {
    surface: 'desktop',
    installId: profile.installId,
    ...(profile.name.trim() ? { name: profile.name.trim().slice(0, 120) } : {}),
    os: deviceOperatingSystem(profile.platform || host.platform),
    ...(profile.osVersion ? { osVersion: profile.osVersion.slice(0, 64) } : {}),
    ...(profile.architecture ? { architecture: deviceArchitecture(profile.architecture) } : {}),
    ...(profile.appVersion || host.appVersion
      ? { appVersion: (profile.appVersion || host.appVersion).slice(0, 64) }
      : {}),
    ...(host.shell ? { shell: host.shell } : {}),
    capabilities: profile.capabilities,
  };
  const parsed = DeviceHeartbeatRequestSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

/** Whether the server has this computer under the current sign-in, as far as this page knows. */
let registered = false;
let beating: Promise<boolean> | null = null;
let signInCount = 0;

/** A new sign-in, or none: what the server confirmed for the last one no longer counts. */
export function forgetDesktopRegistration(): void {
  signInCount += 1;
  registered = false;
  beating = null;
}

/** One heartbeat at a time; a caller that finds one under way shares its answer. */
export function beatDesktopHeart(
  host: Pick<HostBridge, 'shell' | 'platform' | 'appVersion'>,
): Promise<boolean> {
  if (beating) return beating;
  const signIn = signInCount;
  const beat = sendDesktopHeartbeat(host)
    .catch(() => false)
    .then((accepted) => {
      if (signIn === signInCount) {
        registered ||= accepted;
        beating = null;
      }
      return accepted;
    });
  beating = beat;
  return beat;
}

const REGISTRATION_WAIT_MS = 3_000;

/**
 * Waits, briefly, until the server knows this computer under the current
 * sign-in. A chat that arrives before that is not recognised as asked for here,
 * and its steps are refused. A server that does not answer holds no chat up.
 */
export async function waitForDesktopRegistration(): Promise<void> {
  const host = getHostBridge();
  if (!host || registered) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    beatDesktopHeart(host),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, REGISTRATION_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
}

export async function sendDesktopHeartbeat(
  host: Pick<HostBridge, 'shell' | 'platform' | 'appVersion'>,
): Promise<boolean> {
  const profile = await readDesktopProfile();
  if (!profile) return false;
  const heartbeat = buildDesktopHeartbeat(host, profile);
  if (!heartbeat) return false;
  const response = await fetch(DEVICE_HEARTBEAT_PATH, {
    method: 'POST',
    credentials: 'same-origin',
    headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(heartbeat),
  });
  return response.ok;
}
