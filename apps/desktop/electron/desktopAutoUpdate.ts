import { app, autoUpdater } from 'electron';
import type { HostUpdateAvailability } from '@agiworkforce/local-runtime-contract';
import {
  compareDesktopCloudVersions,
  desktopCloudUpdateFeedUrl,
  type DesktopCloudMacArchitecture,
} from './desktopCloudUpdate';
import { recordDesktopEvent } from './runtime/desktopTelemetryService';

const AUTO_UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60_000;
const WAITING_RETRY_MS = 30 * 60_000;

let started = false;
let feedConfigured = false;
let downloadedVersion: string | null = null;
let phase: NonNullable<HostUpdateAvailability['nativeUpdateState']> = 'idle';
let mustWait: (() => Promise<boolean>) | null = null;
let waiting = false;
let waitingRetry: ReturnType<typeof setTimeout> | null = null;

export function autoUpdateSupported(): boolean {
  return app.isPackaged && process.platform === 'darwin';
}

function mayCheck(): boolean {
  return feedConfigured && phase !== 'ready' && phase !== 'checking' && phase !== 'downloading';
}

/** Whether a download is held now, in which case it is asked again in a while. */
async function holdDownload(ask: () => Promise<boolean>): Promise<boolean> {
  waiting = await ask().catch(() => false);
  if (waitingRetry !== null) clearTimeout(waitingRetry);
  waitingRetry = null;
  if (waiting) {
    waitingRetry = setTimeout(() => void checkForAutoUpdate(), WAITING_RETRY_MS);
    waitingRetry.unref?.();
  }
  return waiting;
}

/** Electron downloads whatever its check finds, so a download that must wait is a check not made. */
export async function checkForAutoUpdate(): Promise<void> {
  if (!mayCheck()) return;
  if (mustWait !== null && ((await holdDownload(mustWait)) || !mayCheck())) return;
  phase = 'checking';
  try {
    autoUpdater.checkForUpdates();
  } catch (error) {
    if (downloadedUpdate() === null) phase = 'failed';
    console.warn('[auto-update] the check could not start:', error);
  }
}

/** macOS refused the downloaded app because its signature is not this app's. */
function signatureRefused(error: Error & { domain?: unknown }): boolean {
  return error.domain === 'SQRLCodeSignatureErrorDomain';
}

export function startAutoUpdate(
  architecture: DesktopCloudMacArchitecture,
  onReady: (version: string) => void,
  onError: () => void,
  waitForNetwork: (() => Promise<boolean>) | null = null,
): void {
  if (started || !autoUpdateSupported()) return;
  started = true;
  mustWait = waitForNetwork;
  autoUpdater.on('checking-for-update', () => {
    if (phase !== 'ready' && phase !== 'downloading') phase = 'checking';
  });
  autoUpdater.on('update-available', () => {
    if (phase !== 'ready') phase = 'downloading';
  });
  autoUpdater.on('update-not-available', () => {
    if (phase !== 'ready') phase = 'idle';
  });
  autoUpdater.on('update-downloaded', (_event, _notes, releaseName) => {
    if (phase === 'ready') return;
    phase = 'ready';
    try {
      downloadedVersion =
        typeof releaseName === 'string' &&
        compareDesktopCloudVersions(releaseName, app.getVersion()) > 0
          ? releaseName.trim()
          : null;
    } catch {
      downloadedVersion = null;
    }
    recordDesktopEvent({ domain: 'updater', outcome: 'ok' });
    onReady(downloadedVersion ?? '');
  });
  autoUpdater.on('error', (error) => {
    if (phase !== 'ready') phase = 'failed';
    recordDesktopEvent({
      domain: 'updater',
      outcome: 'failed',
      cause: signatureRefused(error) ? 'signature' : 'network',
    });
    console.warn('[auto-update] the update could not be downloaded or installed:', error);
    onError();
  });
  try {
    autoUpdater.setFeedURL({ url: desktopCloudUpdateFeedUrl(architecture, app.getVersion()) });
    feedConfigured = true;
    void checkForAutoUpdate();
  } catch (error) {
    phase = 'failed';
    console.warn('[auto-update] the update feed could not be configured:', error);
    return;
  }
  setInterval(() => void checkForAutoUpdate(), AUTO_UPDATE_CHECK_INTERVAL_MS).unref();
}

/** The last check was held back to spare the network. */
export function autoUpdateWaiting(): boolean {
  return waiting && phase !== 'ready';
}

/** The last attempt to download an update failed, so the installer is the way to update. */
export function autoUpdateDownloadFailed(): boolean {
  return phase === 'failed';
}

export function downloadedUpdate(): string | null {
  return phase === 'ready' ? (downloadedVersion ?? '') : null;
}

export function autoUpdateState(): NonNullable<HostUpdateAvailability['nativeUpdateState']> {
  return autoUpdateSupported() ? phase : 'unsupported';
}

export function installDownloadedUpdate(): boolean {
  if (phase !== 'ready') return false;
  autoUpdater.quitAndInstall();
  return true;
}
