import { app } from 'electron';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { isValidExtensionId } from '@agiworkforce/types';
import { replaceStoreFile, StoreWriteError } from '../runtime/atomicStoreFile';

export interface PairingRecord {
  extensionId: string;
  pairToken: string;
  fingerprint: string;
  pairedAtMs: number;
}

interface StoredState {
  pairing: PairingRecord | null;
  bridgeToken: string;
  hostToken: string;
}

const PAIRING_NOT_SAVED =
  'The pairing could not be saved on this computer, so this browser is not paired. Try pairing again.';
const UNPAIR_NOT_SAVED =
  'The change could not be saved on this computer, so it is still paired. Try again.';

let state: StoredState | null = null;

function storePath(): string {
  return path.join(app.getPath('userData'), 'browser-pairing.json');
}

function isPairingRecord(value: unknown): value is PairingRecord {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PairingRecord>;
  return (
    isValidExtensionId(candidate.extensionId) &&
    typeof candidate.pairToken === 'string' &&
    typeof candidate.fingerprint === 'string' &&
    typeof candidate.pairedAtMs === 'number'
  );
}

function load(): StoredState {
  if (state) return state;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(storePath(), 'utf8'));
  } catch {
    parsed = null;
  }
  const record = parsed as Partial<StoredState> | null;
  state = {
    pairing: isPairingRecord(record?.pairing) ? record.pairing : null,
    bridgeToken: typeof record?.bridgeToken === 'string' ? record.bridgeToken : randomHex(32),
    hostToken: typeof record?.hostToken === 'string' ? record.hostToken : randomHex(32),
  };
  if (!record?.bridgeToken || !record?.hostToken) {
    // New tokens grant nothing until a pairing is saved, and that save carries them.
    try {
      write(state);
    } catch (error) {
      console.warn('[browser-bridge] could not save new bridge tokens:', error);
    }
  }
  return state;
}

function write(next: StoredState): void {
  replaceStoreFile(storePath(), `${JSON.stringify(next, null, 2)}\n`);
}

/** Who is paired is what the file says, so nothing changes here until it is written. */
function replacePairing(pairing: PairingRecord | null, notSaved: string): void {
  const next = { ...load(), pairing };
  try {
    write(next);
  } catch (error) {
    throw new StoreWriteError(notSaved, { cause: error });
  }
  state = next;
}

export function randomHex(byteLength: number): string {
  return randomBytes(byteLength).toString('hex');
}

export function readPairing(): PairingRecord | null {
  return load().pairing;
}

export function bridgeToken(): string {
  return load().bridgeToken;
}

export function hostToken(): string {
  return load().hostToken;
}

export function savePairing(extensionId: string): PairingRecord {
  const pairToken = randomHex(32);
  const pairing: PairingRecord = {
    extensionId,
    pairToken,
    fingerprint: pairToken.slice(0, 8),
    pairedAtMs: Date.now(),
  };
  replacePairing(pairing, PAIRING_NOT_SAVED);
  return pairing;
}

export function clearPairing(): void {
  replacePairing(null, UNPAIR_NOT_SAVED);
}

export function resetPairingCacheForTests(): void {
  state = null;
}
