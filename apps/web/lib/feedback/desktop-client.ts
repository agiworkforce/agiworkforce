'use client';

import {
  deviceArchitecture,
  deviceOperatingSystem,
  type FeedbackClient,
} from '@agiworkforce/cloud-contracts';
import type { DeviceRegistryProfile, HostBridge } from '@agiworkforce/local-runtime-contract';
import { readDesktopProfile } from '@/features/desktop-host/lib/device-heartbeat';

const UNKNOWN_FACT = 'other';
/** The shell answers in milliseconds; a report does not wait for one that does not. */
const DESKTOP_PROFILE_WAIT_MS = 1_500;

const known = (fact: string): string | undefined => (fact === UNKNOWN_FACT ? undefined : fact);

async function profileInTime(): Promise<DeviceRegistryProfile | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      readDesktopProfile(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), DESKTOP_PROFILE_WAIT_MS);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The shell names itself before the system it runs on: `electron-darwin`. */
const SHELL_PREFIX = /^electron-/;

/** The desktop app and the machine it runs on, from the shell that hosts this page. */
export async function describeDesktopClient(
  host: Pick<HostBridge, 'shell' | 'platform' | 'appVersion'>,
): Promise<FeedbackClient> {
  const profile = await profileInTime();
  const appVersion = profile?.appVersion || host.appVersion;
  const os = known(
    deviceOperatingSystem(profile?.platform || host.platform.replace(SHELL_PREFIX, '')),
  );
  const arch = profile?.architecture ? known(deviceArchitecture(profile.architecture)) : undefined;
  return {
    ...(appVersion ? { appVersion } : {}),
    ...(os ? { os } : {}),
    ...(profile?.osVersion ? { osVersion: profile.osVersion.slice(0, 100) } : {}),
    ...(arch ? { arch } : {}),
    shell: host.shell,
  };
}
