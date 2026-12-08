import type { WebSocket } from 'ws';
import { envPositiveInteger } from './env.js';
import { logger } from './logger.js';
import {
  MAX_CONNECTIONS_PER_IP,
  CLOSE_ALL_TIMEOUT_MS,
  CONNECTION_IDLE_TIMEOUT_MS,
  SESSION_LONG_TTL_MS,
  STALE_CONNECTION_CHECK_INTERVAL_MS,
  WS_MAX_CONNECTIONS_DEFAULT,
  WS_MISSED_PONGS_BEFORE_TERMINATE,
  WS_PING_INTERVAL_MS_DEFAULT,
  WS_REGISTER_DEADLINE_MS_DEFAULT,
} from './constants.js';

export const WS_PING_INTERVAL_MS = envPositiveInteger(
  'WS_PING_INTERVAL_MS',
  WS_PING_INTERVAL_MS_DEFAULT,
);

export const WS_MAX_CONNECTIONS = envPositiveInteger(
  'WS_MAX_CONNECTIONS',
  WS_MAX_CONNECTIONS_DEFAULT,
);

export const WS_REGISTER_DEADLINE_MS = envPositiveInteger(
  'WS_REGISTER_DEADLINE_MS',
  WS_REGISTER_DEADLINE_MS_DEFAULT,
);

/**
 * The close codes RFC 6455 and the IANA registry define. A peer may send any
 * code from 3000 to 4999, so every other code shares one bucket: a metric or
 * map key named after a peer's choice grows with every value it picks.
 */
const REGISTERED_CLOSE_CODES = new Set([
  1000, 1001, 1002, 1003, 1005, 1006, 1007, 1008, 1009, 1010, 1011, 1012, 1013, 1014, 1015,
]);

export function closeCodeBucket(code: number | undefined): string {
  if (code === undefined) return 'unknown';
  return REGISTERED_CLOSE_CODES.has(code) ? String(code) : 'other';
}

interface ConnectionInfo {
  socket: WebSocket;
  ip: string;
  connectedAt: number;
  lastActivity: number;
  correlationId: string;
  deviceId?: string;
  unansweredPings: number;
}

interface RemoveConnectionMetadata {
  trigger?:
    | 'socket_close'
    | 'server_cleanup'
    | 'server_shutdown'
    | 'error'
    | 'device_revoked'
    | 'ping_timeout';
  closeCode?: number;
  /** Server-chosen text only: it becomes a key of the close-reason counts. */
  closeReason?: string;
}

export const DEVICE_REVOKED_CLOSE_CODE = 1008;
export const DEVICE_REVOKED_REASON = 'device_revoked';

/**
 * How long a bound device may go quiet before the relay stops calling it
 * online. Shorter than the idle timeout on purpose: a device is stale well
 * before its socket is closed, and a caller must see that gap rather than
 * discover it by sending into a dead connection.
 */
export const DEVICE_STALE_AFTER_MS = 60_000;

export const DEVICE_FRESHNESS = ['online', 'stale', 'offline'] as const;

export type DeviceFreshness = (typeof DEVICE_FRESHNESS)[number];

class ConnectionManager {
  private connections = new Map<WebSocket, ConnectionInfo>();
  private ipConnectionCounts = new Map<string, number>();
  private closeReasonCounts = new Map<string, number>();
  private deviceSockets = new Map<string, Set<WebSocket>>();
  private revokedDevices = new Map<string, number>();
  private cleanupInterval: ReturnType<typeof setInterval> | null = null;
  private pingInterval: ReturnType<typeof setInterval> | null = null;

  start(pingIntervalMs: number = WS_PING_INTERVAL_MS): void {
    if (this.cleanupInterval) {
      return;
    }

    this.cleanupInterval = setInterval(() => {
      this.cleanupIdleConnections();
      this.forgetLapsedRevocations();
    }, STALE_CONNECTION_CHECK_INTERVAL_MS);
    this.pingInterval = setInterval(() => this.pingConnections(), pingIntervalMs);

    logger.info('Connection manager started');
  }

  stop(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    logger.info('Connection manager stopped');
  }

  /**
   * A socket whose peer vanished without a FIN never closes on its own, and it
   * holds its role in the pairing until it does. Each tick pings every socket;
   * one that has left the last pings unanswered is terminated, which fires its
   * close handler and releases the role.
   */
  pingConnections(): number {
    let terminated = 0;
    for (const [socket, info] of this.connections.entries()) {
      if (info.unansweredPings >= WS_MISSED_PONGS_BEFORE_TERMINATE) {
        logger.debug(
          { ip: info.ip, correlationId: info.correlationId, unanswered: info.unansweredPings },
          'Terminating a connection that stopped answering pings',
        );
        this.removeConnection(socket, {
          trigger: 'ping_timeout',
          closeCode: 1006,
          closeReason: 'ping_timeout',
        });
        try {
          socket.terminate();
        } catch {
          // A socket that cannot be terminated is already gone; its bookkeeping is released.
        }
        terminated++;
        continue;
      }
      info.unansweredPings += 1;
      try {
        socket.ping();
      } catch {
        // A ping that cannot be written counts as unanswered; the next tick terminates it.
      }
    }
    if (terminated > 0) logger.info({ terminated }, 'Terminated unresponsive connections');
    return terminated;
  }

  hasCapacity(): boolean {
    return this.connections.size < WS_MAX_CONNECTIONS;
  }

  canConnect(ip: string): boolean {
    const currentCount = this.ipConnectionCounts.get(ip) ?? 0;
    return currentCount < MAX_CONNECTIONS_PER_IP;
  }

  addConnection(socket: WebSocket, ip: string, correlationId: string): void {
    const now = Date.now();
    const info: ConnectionInfo = {
      socket,
      ip,
      connectedAt: now,
      lastActivity: now,
      correlationId,
      unansweredPings: 0,
    };

    this.connections.set(socket, info);

    const currentCount = this.ipConnectionCounts.get(ip) ?? 0;
    this.ipConnectionCounts.set(ip, currentCount + 1);

    logger.debug(
      {
        ip,
        correlationId,
        totalConnections: this.connections.size,
        ipConnections: currentCount + 1,
      },
      'Connection added',
    );
  }

  removeConnection(socket: WebSocket, metadata: RemoveConnectionMetadata = {}): void {
    const info = this.connections.get(socket);
    if (!info) {
      return;
    }

    this.connections.delete(socket);
    this.forgetDeviceSocket(socket, info.deviceId);

    const currentCount = this.ipConnectionCounts.get(info.ip) ?? 1;
    if (currentCount <= 1) {
      this.ipConnectionCounts.delete(info.ip);
    } else {
      this.ipConnectionCounts.set(info.ip, currentCount - 1);
    }

    const idleDuration = Date.now() - info.lastActivity;
    const closeReasonKey = metadata.closeReason || `code_${closeCodeBucket(metadata.closeCode)}`;
    const currentCloseReasonCount = this.closeReasonCounts.get(closeReasonKey) ?? 0;
    this.closeReasonCounts.set(closeReasonKey, currentCloseReasonCount + 1);

    logger.debug(
      {
        ip: info.ip,
        correlationId: info.correlationId,
        totalConnections: this.connections.size,
        connectionDuration: Date.now() - info.connectedAt,
        idleDuration,
        trigger: metadata.trigger ?? 'socket_close',
        closeCode: metadata.closeCode,
        closeReason: metadata.closeReason,
      },
      'Connection removed',
    );
  }

  /**
   * Names the device behind an already-open socket, which is the earliest the
   * server knows it: the identity arrives in the register message, not in the
   * handshake. Returns false when the device is already revoked, so the caller
   * refuses the registration instead of relaying for it.
   */
  bindDevice(socket: WebSocket, deviceId: string): boolean {
    const info = this.connections.get(socket);
    if (!info || !deviceId) return false;
    if (this.revokedDevices.has(deviceId)) {
      this.closeRevoked(socket, DEVICE_REVOKED_REASON);
      return false;
    }

    this.forgetDeviceSocket(socket, info.deviceId);
    info.deviceId = deviceId;
    const sockets = this.deviceSockets.get(deviceId) ?? new Set<WebSocket>();
    sockets.add(socket);
    this.deviceSockets.set(deviceId, sockets);
    return true;
  }

  /**
   * Drops every connection a revoked device holds, now. The device id is also
   * remembered so a reconnect that arrives a moment later is refused rather
   * than waiting for the next poll of whatever revoked it.
   */
  revokeDevice(deviceId: string, reason: string = DEVICE_REVOKED_REASON): number {
    if (!deviceId) return 0;
    this.revokedDevices.set(deviceId, Date.now());

    const sockets = this.deviceSockets.get(deviceId);
    if (!sockets || sockets.size === 0) {
      logger.info({ deviceId, closed: 0 }, 'Device revoked with no live connections');
      return 0;
    }

    let closed = 0;
    for (const socket of [...sockets]) {
      this.closeRevoked(socket, reason);
      this.removeConnection(socket, {
        trigger: 'device_revoked',
        closeCode: DEVICE_REVOKED_CLOSE_CODE,
        closeReason: reason,
      });
      closed++;
    }
    this.deviceSockets.delete(deviceId);

    logger.info({ deviceId, closed, reason }, 'Device revoked; connections dropped');
    return closed;
  }

  /** Undoes a revocation when the device is paired again. */
  reinstateDevice(deviceId: string): void {
    this.revokedDevices.delete(deviceId);
  }

  isDeviceRevoked(deviceId: string): boolean {
    return this.revokedDevices.has(deviceId);
  }

  getDeviceConnectionCount(deviceId: string): number {
    return this.deviceSockets.get(deviceId)?.size ?? 0;
  }

  /** The most recent activity across every socket this device holds. */
  getDeviceLastActivity(deviceId: string): number | null {
    const sockets = this.deviceSockets.get(deviceId);
    if (!sockets || sockets.size === 0) return null;

    let latest: number | null = null;
    for (const socket of sockets) {
      const info = this.connections.get(socket);
      if (!info) continue;
      if (latest === null || info.lastActivity > latest) latest = info.lastActivity;
    }
    return latest;
  }

  /**
   * What the relay may honestly say about a device. A revoked device is offline
   * whatever its sockets are doing, and a device that has gone quiet is stale
   * rather than online, so a caller refuses instead of sending into silence.
   */
  getDeviceFreshness(
    deviceId: string,
    now: number = Date.now(),
    staleAfterMs: number = DEVICE_STALE_AFTER_MS,
  ): DeviceFreshness {
    if (!deviceId || this.revokedDevices.has(deviceId)) return 'offline';
    const lastActivity = this.getDeviceLastActivity(deviceId);
    if (lastActivity === null) return 'offline';
    return now - lastActivity <= staleAfterMs ? 'online' : 'stale';
  }

  /** The device-status counts a metrics pipeline reads off the relay. */
  getDeviceStatusCounts(
    now: number = Date.now(),
    staleAfterMs: number = DEVICE_STALE_AFTER_MS,
  ): Record<DeviceFreshness, number> {
    const counts: Record<DeviceFreshness, number> = { online: 0, stale: 0, offline: 0 };
    for (const deviceId of this.deviceSockets.keys()) {
      counts[this.getDeviceFreshness(deviceId, now, staleAfterMs)] += 1;
    }
    return counts;
  }

  private closeRevoked(socket: WebSocket, reason: string): void {
    try {
      if (socket.readyState === 1) {
        socket.send(JSON.stringify({ type: DEVICE_REVOKED_REASON, reason }));
      }
      socket.close(DEVICE_REVOKED_CLOSE_CODE, reason);
    } catch {
      // A socket that cannot be closed is already gone; the binding is dropped either way.
    }
  }

  private forgetLapsedRevocations(now: number = Date.now()): void {
    for (const [deviceId, revokedAt] of this.revokedDevices) {
      if (now - revokedAt > SESSION_LONG_TTL_MS) this.revokedDevices.delete(deviceId);
    }
  }

  private forgetDeviceSocket(socket: WebSocket, deviceId: string | undefined): void {
    if (!deviceId) return;
    const sockets = this.deviceSockets.get(deviceId);
    if (!sockets) return;
    sockets.delete(socket);
    if (sockets.size === 0) this.deviceSockets.delete(deviceId);
  }

  updateActivity(socket: WebSocket): void {
    const info = this.connections.get(socket);
    if (info) {
      info.lastActivity = Date.now();
      info.unansweredPings = 0;
    }
  }

  getCorrelationId(socket: WebSocket): string | undefined {
    return this.connections.get(socket)?.correlationId;
  }

  getIp(socket: WebSocket): string | undefined {
    return this.connections.get(socket)?.ip;
  }

  getStats(): {
    totalConnections: number;
    uniqueIps: number;
    connectionsByIp: Map<string, number>;
    closeReasons: Map<string, number>;
  } {
    return {
      totalConnections: this.connections.size,
      uniqueIps: this.ipConnectionCounts.size,
      connectionsByIp: new Map(this.ipConnectionCounts),
      closeReasons: new Map(this.closeReasonCounts),
    };
  }

  getConnectionCount(): number {
    return this.connections.size;
  }

  /**
   * A shutdown that leaves its bookkeeping behind rejects the same client when
   * it reconnects: the per-IP count still holds the socket that the restart
   * closed, and no 'close' event is coming for a process that is going away.
   */
  closeAllConnections(reason: string = 'server_shutdown'): Promise<void> {
    return new Promise((resolve) => {
      const sockets = Array.from(this.connections.keys());

      if (sockets.length === 0) {
        resolve();
        return;
      }

      logger.info({ count: sockets.length }, 'Closing all connections');

      let closed = 0;
      let settled = false;
      const timer = setTimeout(() => {
        settled = true;
        resolve();
      }, CLOSE_ALL_TIMEOUT_MS);
      const checkDone = () => {
        closed++;
        if (closed >= sockets.length && !settled) {
          settled = true;
          clearTimeout(timer);
          resolve();
        }
      };

      for (const socket of sockets) {
        try {
          if (socket.readyState === 1) {
            socket.send(JSON.stringify({ type: 'server_shutdown', reason }));
          }
          socket.close(1001, reason);
        } catch {
          // A socket that cannot be closed is still gone with this process.
        } finally {
          this.removeConnection(socket, { trigger: 'server_shutdown', closeReason: reason });
          checkDone();
        }
      }
    });
  }

  private cleanupIdleConnections(): void {
    const now = Date.now();
    let closedCount = 0;

    for (const [socket, info] of this.connections.entries()) {
      const idleTime = now - info.lastActivity;
      if (idleTime > CONNECTION_IDLE_TIMEOUT_MS) {
        logger.debug(
          {
            ip: info.ip,
            correlationId: info.correlationId,
            idleTime,
          },
          'Closing idle connection',
        );

        try {
          if (socket.readyState === 1) {
            socket.send(JSON.stringify({ type: 'connection_timeout', reason: 'idle' }));
          }
          socket.close(1000, 'idle_timeout');
          closedCount++;
        } catch (error) {
          logger.warn({ error }, 'Error closing idle connection');
        }
      }
    }

    if (closedCount > 0) {
      logger.info({ closedCount }, 'Cleaned up idle connections');
    }
  }
}

export const connectionManager = new ConnectionManager();
