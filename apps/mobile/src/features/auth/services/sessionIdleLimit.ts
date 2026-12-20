import {
  SESSION_HEARTBEAT_INTERVAL_MS,
  SESSION_HEARTBEAT_PATH,
  SESSION_TIMEOUT_OFF,
} from '@agiworkforce/cloud-contracts/account-security';
import { storage } from '@/lib/mmkv';
import { api } from '@/services/api';
import type { CloudAccountEpoch } from './cloudAccountSession';

const MINUTE_MS = 60_000;
const LAST_ACTIVE_KEY_PREFIX = 'session.last-active:';
/** How often a touch is written to storage; a closed app is measured from the last write. */
export const ACTIVITY_WRITE_INTERVAL_MS = 5_000;

function lastActiveKey(ownerId: string): string {
  return `${LAST_ACTIVE_KEY_PREFIX}${encodeURIComponent(ownerId)}`;
}

export function isPastIdleLimit(
  lastActiveAt: number | null,
  limitMinutes: number,
  now: number,
): boolean {
  if (limitMinutes <= SESSION_TIMEOUT_OFF || lastActiveAt === null || lastActiveAt > now) {
    return false;
  }
  return now - lastActiveAt >= limitMinutes * MINUTE_MS;
}

export function readLastActive(ownerId: string): number | null {
  try {
    const raw = storage.getString(lastActiveKey(ownerId));
    const value = raw === undefined ? NaN : Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeLastActive(ownerId: string, at: number): void {
  try {
    storage.set(lastActiveKey(ownerId), String(at));
  } catch (error) {
    console.warn('[session] could not record activity:', error);
  }
}

export function forgetLastActive(ownerId: string): void {
  try {
    storage.delete(lastActiveKey(ownerId));
  } catch {
    // Nothing to measure once the account has left.
  }
}

/**
 * Tells the server this phone's session is in use, as the web page does, so
 * the server's own idle check, which ends sessions whose app is gone, never
 * ends one that someone is using.
 */
export async function postSessionHeartbeat(account: CloudAccountEpoch): Promise<void> {
  await api.post<unknown>(SESSION_HEARTBEAT_PATH, undefined, { accountEpoch: account });
}

export { SESSION_HEARTBEAT_INTERVAL_MS };
