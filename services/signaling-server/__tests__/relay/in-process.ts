import { vi } from 'vitest';
import WebSocket from 'ws';

import * as db from '../../src/db.js';
import type { SignalingSession } from '../../src/db.js';
import {
  pairingDeviceId,
  pairingDeviceIds,
  pairingDeviceKey,
  withPairingDevice,
} from '../../src/pairing-device.js';
import { pairCredentialKey, withPairCredential } from '../../src/pair-token.js';
import { freePort } from '../websocket/harness.js';

export const INTERNAL_SECRET = 'in-process-internal-secret';
export const ALLOWED_ORIGIN = 'http://localhost:3000';

type Frame = Record<string, unknown>;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export class FakeStore {
  readonly rows = new Map<string, SignalingSession>();
  failing = false;
  stalled = false;

  private answer<T>(value: T): Promise<T> {
    return this.stalled ? new Promise<T>(() => undefined) : Promise.resolve(value);
  }

  install(): void {
    const down = { message: 'store unavailable', code: '08006' };
    vi.mocked(db.getSessionByCode).mockImplementation((code) => {
      if (this.failing) return this.answer({ data: null, error: down });
      const row = this.rows.get(code);
      return this.answer({ data: row ? clone(row) : null, error: null });
    });
    vi.mocked(db.insertSession).mockImplementation((code, createdAt, expiresAt, metadata) => {
      if (this.failing) return this.answer({ error: down });
      this.rows.set(code, {
        code,
        created_at: createdAt,
        expires_at: expiresAt,
        metadata: clone(metadata),
      });
      return this.answer({ error: null });
    });
    vi.mocked(db.deleteSessionByCode).mockImplementation((code) => {
      this.rows.delete(code);
      return this.answer({ error: null });
    });
    vi.mocked(db.rotatePairCredential).mockImplementation(
      (session, role, accountId, previous, replacement, deviceId) => {
        if (this.failing) return this.answer({ data: null, error: down });
        const row = this.rows.get(session.code);
        const rawBound = row?.metadata?.[pairingDeviceKey(role)];
        const bound = rawBound === null || rawBound === undefined ? null : String(rawBound);
        const key = pairCredentialKey(role);
        const credentialMatches =
          previous === null
            ? !Object.prototype.hasOwnProperty.call(row?.metadata ?? {}, key)
            : JSON.stringify(row?.metadata?.[key]) === JSON.stringify(previous);
        if (
          !row ||
          row.created_at !== session.created_at ||
          row.expires_at <= Date.now() ||
          row.metadata?.['userId'] !== accountId ||
          !credentialMatches ||
          (bound !== null && bound !== deviceId)
        ) {
          return this.answer({ data: null, error: null });
        }
        row.metadata = withPairCredential(row.metadata, role, replacement);
        if (deviceId !== null) row.metadata = withPairingDevice(row.metadata, role, deviceId);
        return this.answer({ data: { metadata: clone(row.metadata) }, error: null });
      },
    );
    vi.mocked(db.deleteSessionsForDevice).mockImplementation((deviceId) => {
      const removed: string[] = [];
      for (const [code, row] of this.rows) {
        if (!pairingDeviceIds(row.metadata).includes(deviceId)) continue;
        this.rows.delete(code);
        removed.push(code);
      }
      return this.answer({ data: removed, error: null });
    });
    vi.mocked(db.deleteExpiredSessions).mockImplementation((expiredBefore, limit, liveCodes) => {
      const live = new Set(liveCodes);
      const expired = [...this.rows.values()]
        .filter((row) => row.expires_at < expiredBefore && !live.has(row.code))
        .sort((a, b) => a.expires_at - b.expires_at)
        .slice(0, limit);
      for (const row of expired) this.rows.delete(row.code);
      return this.answer({ data: expired.length, error: null });
    });
    vi.mocked(db.extendSessionExpiry).mockImplementation((code, expiresAt) => {
      const row = this.rows.get(code);
      if (row && row.expires_at < expiresAt) row.expires_at = expiresAt;
      return this.answer({ error: null });
    });
    vi.mocked(db.listStoredSessionCodes).mockImplementation((codes) =>
      this.answer({ data: codes.filter((code) => this.rows.has(code)), error: null }),
    );
    vi.mocked(db.probeDatabase).mockImplementation(() =>
      Promise.resolve(this.failing ? { ok: false, reason: '08006' } : { ok: true, latencyMs: 1 }),
    );
  }
}

export interface InProcessRelay {
  http: string;
  ws: string;
}

export const RELAY_DEFAULTS: Readonly<Record<string, string | undefined>> = {
  TRUST_PROXY: undefined,
  WS_MAX_CONNECTIONS: undefined,
  WS_REGISTER_DEADLINE_MS: undefined,
  WS_CONNECTION_LIMIT: undefined,
  WS_MESSAGE_LIMIT: undefined,
  WS_PARTICIPANT_MESSAGES_PER_SECOND: undefined,
  WS_PARTICIPANT_MESSAGE_BURST: undefined,
  SIGNALING_STANDING_URL: undefined,
  SIGNALING_STANDING_RECHECK_MS: undefined,
  SIGNALING_STANDING_MAX_STALE_MS: undefined,
  SIGNALING_PAIRING_MAX_LIFETIME_MS: undefined,
};

export const RAISED_LIMITS: Readonly<Record<string, string | undefined>> = {
  ...RELAY_DEFAULTS,
  WS_CONNECTION_LIMIT: '10000',
  WS_MESSAGE_LIMIT: '10000',
};

export async function startInProcessRelay(
  store: FakeStore,
  env: Readonly<Record<string, string | undefined>> = RAISED_LIMITS,
): Promise<InProcessRelay> {
  store.install();
  const port = await freePort();
  Object.assign(process.env, {
    PORT: String(port),
    SIGNALING_PORT: String(port),
    SIGNALING_HOST: '127.0.0.1',
    SIGNALING_INTERNAL_SECRET: INTERNAL_SECRET,
  });
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  await import('../../src/index.js');
  const http = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 10_000;
  for (;;) {
    try {
      if ((await fetch(`${http}/ready`)).status === 200) break;
    } catch {
      if (Date.now() > deadline) throw new Error('in-process relay never became ready');
    }
    if (Date.now() > deadline) throw new Error('in-process relay never became ready');
    await new Promise((r) => setTimeout(r, 50));
  }
  return { http, ws: `ws://127.0.0.1:${port}/ws` };
}

export class RelayClient {
  readonly frames: Frame[] = [];
  closed: { code: number; reason: string } | null = null;
  private waiters: Array<() => void> = [];

  private constructor(readonly socket: WebSocket) {
    socket.on('message', (raw) => {
      this.frames.push(JSON.parse(raw.toString()) as Frame);
      this.wake();
    });
    socket.on('close', (code, reason) => {
      this.closed = { code, reason: String(reason) };
      this.wake();
    });
    socket.on('error', () => undefined);
  }

  static connect(url: string): Promise<RelayClient> {
    const socket = new WebSocket(url, { headers: { origin: ALLOWED_ORIGIN } });
    const client = new RelayClient(socket);
    return new Promise((resolveClient, reject) => {
      socket.once('open', () => resolveClient(client));
      socket.once('unexpected-response', () => reject(new Error('upgrade refused')));
    });
  }

  send(frame: Frame): void {
    this.socket.send(JSON.stringify(frame));
  }

  private wake(): void {
    const waiters = this.waiters;
    this.waiters = [];
    for (const waiter of waiters) waiter();
  }

  private async until<T>(read: () => T | undefined, timeoutMs: number, what: string): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const value = read();
      if (value !== undefined) return value;
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(`timed out waiting for ${what}`);
      await new Promise<void>((resolveWait) => {
        const timer = setTimeout(resolveWait, remaining);
        this.waiters.push(() => {
          clearTimeout(timer);
          resolveWait();
        });
      });
    }
  }

  frame(type: string, timeoutMs = 3_000): Promise<Frame> {
    return this.until(
      () => this.frames.find((frame) => frame['type'] === type),
      timeoutMs,
      `a ${type} frame`,
    );
  }

  closure(timeoutMs = 3_000): Promise<{ code: number; reason: string }> {
    return this.until(() => this.closed ?? undefined, timeoutMs, 'the socket to close');
  }

  close(): void {
    this.socket.terminate();
  }
}

export async function createPairing(
  relay: InProcessRelay,
  body: Record<string, unknown>,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const response = await fetch(`${relay.http}/pairings`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${INTERNAL_SECRET}` },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: (await response.json()) as Record<string, unknown> };
}
