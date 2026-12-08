import 'dotenv/config';

if (!process.env['NODE_ENV']) {
  process.stderr.write(
    '[signaling-server] WARN: NODE_ENV is not set, defaulting to "development"\n',
  );
  process.env['NODE_ENV'] = 'development';
}

import cors from 'cors';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { createServer, type Server } from 'http';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import { z } from 'zod';
import {
  authorizePairTokenClaim,
  issuePairToken as mintPairToken,
  pairingAccountId,
  verifyPairToken as checkPairToken,
  freshPairCredential,
  pairCredential,
  withPairCredential,
  type PairCredential,
} from './pair-token.js';
import {
  rotatePairCredential,
  deleteSessionByCode,
  deleteExpiredSessions,
  deleteSessionsForDevice,
  getSessionByCode,
  extendSessionExpiry,
  insertSession,
  listStoredSessionCodes,
  probeDatabase,
  observeDatabaseFailures,
} from './db.js';
import {
  deviceIdSchema,
  pairingDeviceId,
  pairingDeviceIds,
  withPairingDevice,
} from './pairing-device.js';
import {
  clientKey,
  forwardedChain,
  isProxyTrusted,
  resolveClientKey,
  resolveTrustedProxyHops,
  undeclaredProxyTrustProblem,
} from './client-ip.js';
import { weakInternalSecretProblem } from './internal-secret.js';
import { logger, generateCorrelationId, logUnhandledRejection } from './logger.js';
import {
  DEVICE_REVOKED_REASON,
  WS_REGISTER_DEADLINE_MS,
  closeCodeBucket,
  connectionManager,
} from './connection-manager.js';
import { metrics } from './metrics.js';
import { buildInfoMetric, canonicalEndpoint, releaseIdentity } from './release.js';
import { buildConfigBackup, persistConfigBackup } from './config-backup.js';
import { shutdownOtel, spanTraceparent, startOtel, startSpan } from './otel.js';
import { TRACEPARENT_HEADER, parseTraceparent } from './trace-context.js';
import {
  securityHeadersMiddleware,
  disablePoweredBy,
  adminAuthMiddleware,
  isServedAdminCaller,
  isAdminEnabled,
  createCredentialLockout,
  refuseLockedOut,
  cleanupAuthFailures,
  wsRateLimiter,
} from './middleware/index.js';
import {
  DEFAULT_PAIRING_TTL_SECONDS,
  DEFAULT_HOST,
  DEFAULT_PORT,
  DEFAULT_WS_PATH,
  MAX_MESSAGE_SIZE_CHARS,
  MAX_SOCKET_BUFFERED_BYTES,
  WS_MAX_PAYLOAD_BYTES,
  REHYDRATION_TIMEOUT_MS,
  DB_CHECK_TTL_MS,
  DB_IDLE_CHECK_TTL_MS,
  DB_STARTUP_RETRY_BASE_MS,
  DB_STARTUP_RETRY_MAX_MS,
  MAX_SDP_SIZE,
  MAX_ICE_CANDIDATE_SIZE,
  MAX_SDP_MID_SIZE,
  MAX_SDP_MLINE_INDEX,
  MAX_USERNAME_FRAGMENT_SIZE,
  PAIRING_CODE_LENGTH,
  CODE_GENERATION_MAX_ATTEMPTS,
  SESSION_CLEANUP_INTERVAL_MS,
  MAX_PENDING_REHYDRATIONS,
  PENDING_REHYDRATION_TTL_MS,
  RATE_LIMIT_WINDOW_MS,
  RATE_LIMIT_RETRY_AFTER_SECONDS,
  RATE_LIMIT_PAIRING_CREATE,
  RATE_LIMIT_PAIRING_CLAIM,
  RATE_LIMIT_PAIRING_LOOKUP,
  RATE_LIMIT_PAIRING_DELETE,
  RATE_LIMIT_DEVICE_REVOKE,
  RATE_LIMIT_HEALTH_CHECK,
  RATE_LIMIT_METRICS,
  RATE_LIMIT_ADMIN,
  DEFAULT_ALLOWED_ORIGINS,
  DB_ERROR_CODES,
  GRACEFUL_SHUTDOWN_TIMEOUT_MS,
  SHUTDOWN_DRAIN_TIMEOUT_MS,
  PAIRING_CODE_PATTERN,
  MAX_METADATA_SIZE_BYTES,
  MAX_METADATA_KEYS,
  MAX_JSON_NESTING_DEPTH,
  SESSION_LONG_TTL_MS,
  STALE_SESSION_HEARTBEAT_THRESHOLD_MS,
  MAX_PENDING_APPROVALS_PER_SESSION,
  PENDING_APPROVAL_TTL_MS,
  PAIRING_MAX_LIFETIME_MS_DEFAULT,
  PAIRING_STANDING_BATCH_SIZE,
  PAIRING_STANDING_COALESCE_MS,
  PAIRING_STANDING_CONCURRENCY,
  PAIRING_STANDING_FAILURE_LOG_INTERVAL_MS,
  PAIRING_STANDING_JITTER_MS,
  PAIRING_EXPIRY_WRITES_PER_SWEEP,
  WS_PARTICIPANT_MIN_PAUSE_MS,
  WS_PARTICIPANT_THROTTLE_LOG_INTERVAL_MS,
  EXPIRED_PAIRING_PRUNE_BATCH,
  EXPIRED_PAIRING_PRUNE_GRACE_MS,
  EXPIRED_PAIRING_PRUNE_INTERVAL_MS,
} from './constants.js';
import { exceedsJsonDepth, withinJsonBounds } from './bounded-json.js';
import { controlPayloadSchema } from './control-payload.js';
import { envPositiveInteger, envText } from './env.js';
import { createDatabaseCheck, registerProbeRoutes } from './probes.js';
import { createBatchQueue } from './batch-queue.js';
import { createExpiredPairingPruner } from './expired-pairings.js';
import { lookupSession } from './rehydration.js';
import {
  fetchPairingStanding,
  pairingReference,
  pairingWorkspaceSelector,
  standingConfig,
  type StandingAnswer,
  type StandingFailureReason,
  type StandingQuery,
} from './standing.js';

const startProblems = [
  undeclaredProxyTrustProblem(process.env),
  weakInternalSecretProblem(process.env),
].filter((problem): problem is string => problem !== null);
if (startProblems.length > 0) {
  for (const problem of startProblems) {
    process.stderr.write(`[signaling-server] FATAL: ${problem}\n`);
  }
  process.exit(1);
}

type Role = 'desktop' | 'mobile';

interface Participant {
  socket: WebSocket;
  role: Role;
  connectedAt: number;
  metadata: Record<string, unknown> | null;
}

interface PairingStandingState {
  checkedAt: number;
  confirmedAt: number;
  holdSince: number;
  pending: Promise<void> | null;
}

interface Session {
  code: string;
  createdAt: number;
  expiresAt: number;
  persistedExpiresAt: number;
  expiryWrite: Promise<boolean> | null;
  participants: Partial<Record<Role, Participant>>;
  metadata: Record<string, unknown> | null;
  lastHeartbeatAt: number;
  standing: PairingStandingState;
  previousCredentials: Partial<Record<Role, PairCredential>>;
  ended: boolean;
}

interface PendingApproval {
  id: string;
  payload: Record<string, unknown>;
  queuedAt: number;
}

interface ConnectedClient {
  code: string;
  role: Role;
}

let isShuttingDown = false;
let isReady = false;

const SIGNALING_SECRET = process.env['SIGNALING_INTERNAL_SECRET'];

// GET /pairings/:code answers only the internal caller unless a deployment
// opts back in: no client of this service reads it without the secret.
const PUBLIC_PAIRING_LOOKUP = process.env['SIGNALING_PUBLIC_PAIRING_LOOKUP'] === 'true';

const COMPARE_KEY = randomBytes(32);

function constantTimeCompare(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ha = createHmac('sha256', COMPARE_KEY).update(a).digest();
  const hb = createHmac('sha256', COMPARE_KEY).update(b).digest();
  return timingSafeEqual(ha, hb);
}

function presentedInternalSecret(req: Request): string | undefined {
  return req.headers.authorization?.replace('Bearer ', '') || undefined;
}

function presentsInternalSecret(req: Request): boolean {
  const token = presentedInternalSecret(req);
  return Boolean(SIGNALING_SECRET && token && constantTimeCompare(token, SIGNALING_SECRET));
}

const internalLockout = createCredentialLockout('signaling_internal_secret');
const verifiedInternalCallers = new WeakSet<Request>();

/**
 * Runs first on every route that takes the internal secret and compares it
 * once: the body parser, the limiter key and the handler only read the stored
 * answer. A wrong secret counts against the address and a locked address
 * refuses further guesses; a missing bearer is not a guess and is never counted.
 */
function internalCallerGuard(req: Request, res: Response, next: NextFunction): void {
  // The correct secret passes a locked address: the oracle this creates is moot against a secret of at least 256 bits.
  if (presentsInternalSecret(req)) {
    verifiedInternalCallers.add(req);
    next();
    return;
  }
  const address = resolveClientKey(req);
  if (address !== null) {
    const lockout = internalLockout.status(address);
    if (lockout.locked) {
      refuseLockedOut(res, lockout);
      return;
    }
    if (presentedInternalSecret(req)) internalLockout.recordFailure(address);
  }
  next();
}

function isInternalCaller(req: Request): boolean {
  return verifiedInternalCallers.has(req);
}

const MAX_RATE_LIMIT_SUBJECT_LENGTH = 200;

function internalCallerKey(subjectOf: (req: Request) => unknown) {
  return (req: Request): string => {
    const subject = isInternalCaller(req) ? subjectOf(req) : null;
    if (
      typeof subject === 'string' &&
      subject.length > 0 &&
      subject.length <= MAX_RATE_LIMIT_SUBJECT_LENGTH
    ) {
      return `subject:${subject}`;
    }
    return `ip:${ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? 'unknown')}`;
  };
}

function adminCallerKey(req: Request): string {
  if (isServedAdminCaller(req)) return 'admin';
  return `ip:${ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? 'unknown')}`;
}

function buildPairTokenSecret(): string {
  return SIGNALING_SECRET ?? COMPARE_KEY.toString('hex');
}

function issuePairToken(
  code: string,
  role: Role,
  createdAt: number,
  accountId: string,
  credential: PairCredential,
): string {
  return mintPairToken(buildPairTokenSecret(), { code, role, createdAt, accountId, ...credential });
}

function verifyPairToken(
  presented: string | undefined,
  code: string,
  role: Role,
  createdAt: number,
  accountId: string | null,
  credential: PairCredential | null,
): boolean {
  if (!accountId || !credential) return false;
  return checkPairToken(buildPairTokenSecret(), presented, {
    code,
    role,
    createdAt,
    accountId,
    ...credential,
  });
}

const DEFAULT_TTL_SECONDS = envPositiveInteger(
  'SIGNALING_PAIRING_TTL',
  DEFAULT_PAIRING_TTL_SECONDS,
);
const host = envText('SIGNALING_HOST') ?? DEFAULT_HOST;
const port = envPositiveInteger('PORT', envPositiveInteger('SIGNALING_PORT', DEFAULT_PORT));
const wsPath = envText('SIGNALING_WS_PATH') ?? DEFAULT_WS_PATH;
const publicHttpUrl = envText('SIGNALING_HTTP_URL') ?? `http://${host}:${port}`;
const publicWsUrl =
  envText('SIGNALING_WS_URL') ??
  `${publicHttpUrl.startsWith('https') ? 'wss' : 'ws'}://${host}:${port}${wsPath}`;
const requestedPairingLifetimeMs = envPositiveInteger(
  'SIGNALING_PAIRING_MAX_LIFETIME_MS',
  PAIRING_MAX_LIFETIME_MS_DEFAULT,
);
const pairingMaxLifetimeMs = Math.min(requestedPairingLifetimeMs, PAIRING_MAX_LIFETIME_MS_DEFAULT);
if (requestedPairingLifetimeMs > PAIRING_MAX_LIFETIME_MS_DEFAULT) {
  logger.warn(
    { requestedMs: requestedPairingLifetimeMs, maximumMs: PAIRING_MAX_LIFETIME_MS_DEFAULT },
    'SIGNALING_PAIRING_MAX_LIFETIME_MS may only shorten the pairing lifetime; the larger value was ignored',
  );
}
const standing = standingConfig();
const processStartedAt = Date.now();
const release = releaseIdentity();
const canonicalUrl = canonicalEndpoint();

const app = express();

if (isProxyTrusted()) {
  app.set('trust proxy', resolveTrustedProxyHops());
}

disablePoweredBy(app);

app.use(securityHeadersMiddleware);

app.use((req: Request, _res: Response, next: NextFunction) => {
  (req as Request & { correlationId?: string }).correlationId =
    (req.headers['x-correlation-id'] as string) ?? generateCorrelationId();
  next();
});

const SERVER_ERROR_STATUS = 500;
const NORMAL_WS_CLOSE_CODE = 1000;

startOtel(process.env);

app.use((req: Request, res: Response, next: NextFunction) => {
  const parent = parseTraceparent(req.headers[TRACEPARENT_HEADER] as string | undefined);
  const span = startSpan(`${req.method} ${req.path}`, 'server', parent);
  span.setAttributes({
    'http.request.method': req.method,
    'url.path': req.path,
    'agi.correlation.id': (req as Request & { correlationId?: string }).correlationId,
  });
  const outbound = spanTraceparent(span);
  if (outbound) res.setHeader(TRACEPARENT_HEADER, outbound);
  res.on('finish', () => {
    span.setAttributes({ 'http.response.status_code': res.statusCode });
    span.end(res.statusCode >= SERVER_ERROR_STATUS ? 'error' : 'ok');
  });
  next();
});

export function resolveAllowedOrigins(env: NodeJS.ProcessEnv): string[] {
  const configured = env['ALLOWED_ORIGINS'];
  if (configured) {
    return configured
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
  }

  if (env['NODE_ENV'] === 'production') {
    return [];
  }

  return [...DEFAULT_ALLOWED_ORIGINS];
}

const allowedOrigins = resolveAllowedOrigins(process.env);

if (allowedOrigins.length === 0) {
  logger.error(
    'ALLOWED_ORIGINS resolved to an empty allow-list (unset in production, or set to no usable ' +
      'value). Every WebSocket connection presenting an Origin header is rejected, and only ' +
      'clients presenting a valid x-signaling-internal-secret can connect, until it is configured.',
  );
}

if (standing.mode === 'unconfigured') {
  logger.error(
    'SIGNALING_STANDING_URL is unset or not an https URL in production. The relay cannot ask ' +
      'whether a pairing is still allowed, so every pairing registration is refused until it is ' +
      'configured.',
  );
}

export type WsHandshakeDecision = { allowed: true } | { allowed: false; reason: string };

/**
 * The refusal for an Origin outside the allow-list, or null when the Origin is
 * allowed or absent. A browser always sends its page's Origin, so a refusal
 * here is never charged to the address: a hostile page could otherwise get its
 * visitor's address blacklisted.
 */
export function foreignOriginRefusal(
  origin: unknown,
  allowedOrigins: readonly string[],
): string | null {
  if (typeof origin !== 'string' || origin.length === 0) return null;
  if (allowedOrigins.includes(origin)) return null;
  return allowedOrigins.length === 0 ? 'origin_not_configured' : 'forbidden_origin';
}

export function evaluateWsHandshake(params: {
  origin: unknown;
  internalSecret: unknown;
  allowedOrigins: readonly string[];
  internalSecretExpected: string | undefined;
}): WsHandshakeDecision {
  const { origin, internalSecret, internalSecretExpected } = params;

  if (typeof origin === 'string' && origin.length > 0) {
    const refusal = foreignOriginRefusal(origin, params.allowedOrigins);
    return refusal === null ? { allowed: true } : { allowed: false, reason: refusal };
  }

  if (
    !internalSecretExpected ||
    typeof internalSecret !== 'string' ||
    !constantTimeCompare(internalSecret, internalSecretExpected)
  ) {
    return { allowed: false, reason: 'origin_required' };
  }

  return { allowed: true };
}

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key', 'X-Correlation-ID'],
    maxAge: 86400, // 24 hours - cache preflight requests
  }),
);

const jsonBody = express.json({ limit: '16kb' });

// A body is parsed only once the caller has shown its credential, so an
// anonymous request never costs a parse. It runs ahead of the limiters on these
// routes because their key functions read the authenticated caller's body.
function internalJsonBody(req: Request, res: Response, next: NextFunction): void {
  if (!isInternalCaller(req)) {
    next();
    return;
  }
  jsonBody(req, res, next);
}

const pairingCreateLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_PAIRING_CREATE,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: internalCallerKey((req) =>
    pairingAccountId((req.body as { metadata?: Record<string, unknown> } | undefined)?.metadata),
  ),
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: `Too many pairing requests. Please try again after ${RATE_LIMIT_RETRY_AFTER_SECONDS} seconds.`,
    retryAfter: RATE_LIMIT_RETRY_AFTER_SECONDS,
  },
});

const pairingLookupLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_PAIRING_LOOKUP,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: `Too many lookup requests. Please try again after ${RATE_LIMIT_RETRY_AFTER_SECONDS} seconds.`,
    retryAfter: RATE_LIMIT_RETRY_AFTER_SECONDS,
  },
});

const pairingClaimLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_PAIRING_CLAIM,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: internalCallerKey(
    (req) => (req.body as { accountId?: unknown } | undefined)?.accountId,
  ),
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: `Too many claim requests. Please try again after ${RATE_LIMIT_RETRY_AFTER_SECONDS} seconds.`,
    retryAfter: RATE_LIMIT_RETRY_AFTER_SECONDS,
  },
});

const pairingDeleteLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_PAIRING_DELETE,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: internalCallerKey((req) => req.params['code']),
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: `Too many delete requests. Please try again after ${RATE_LIMIT_RETRY_AFTER_SECONDS} seconds.`,
    retryAfter: RATE_LIMIT_RETRY_AFTER_SECONDS,
  },
});

const deviceRevokeLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_DEVICE_REVOKE,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: internalCallerKey((req) => req.params['deviceId']),
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: `Too many revocation requests. Please try again after ${RATE_LIMIT_RETRY_AFTER_SECONDS} seconds.`,
    retryAfter: RATE_LIMIT_RETRY_AFTER_SECONDS,
  },
});

const healthLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_HEALTH_CHECK,
  standardHeaders: true,
  legacyHeaders: false,
});

const metricsLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_METRICS,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: adminCallerKey,
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: `Too many metrics requests. Please try again after ${RATE_LIMIT_RETRY_AFTER_SECONDS} seconds.`,
    retryAfter: RATE_LIMIT_RETRY_AFTER_SECONDS,
  },
});

const adminLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_ADMIN,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: adminCallerKey,
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: `Too many admin requests. Please try again after ${RATE_LIMIT_RETRY_AFTER_SECONDS} seconds.`,
    retryAfter: RATE_LIMIT_RETRY_AFTER_SECONDS,
  },
});

const server: Server = createServer(app);
const wss = new WebSocketServer({ server, path: wsPath, maxPayload: WS_MAX_PAYLOAD_BYTES });

const activeSessions = new Map<string, Session>();
const clients = new WeakMap<WebSocket, ConnectedClient>();
const registeringClients = new WeakSet<WebSocket>();

const pendingApprovals = new Map<string, PendingApproval[]>();

type RehydrationOutcome =
  | { kind: 'session'; session: Session }
  | { kind: 'missing' }
  | { kind: 'expired' }
  | { kind: 'unavailable'; reason: 'timeout' | 'db_error' };

const pendingRehydrations = new Map<
  string,
  {
    promise: Promise<RehydrationOutcome>;
    createdAt: number;
    state: { valid: boolean; revoking?: boolean };
  }
>();
const pendingDeletions = new Map<string, ReturnType<typeof deleteSessionByCode>>();
type CredentialClaimState = { valid: boolean; deviceIds: readonly string[] };
const pendingCredentialClaims = new Map<string, Set<CredentialClaimState>>();
const credentialAdmissions = new Set<string>();

metrics.setConnectionCountCallback(() => connectionManager.getConnectionCount());
metrics.setSessionCountCallback(() => activeSessions.size);

const metadataSchema = z
  .record(z.string().max(100), z.unknown())
  .refine((obj) => Object.keys(obj).length <= MAX_METADATA_KEYS, {
    message: `Metadata cannot have more than ${MAX_METADATA_KEYS} keys`,
  })
  .refine((obj) => withinJsonBounds(obj, MAX_METADATA_SIZE_BYTES, MAX_JSON_NESTING_DEPTH), {
    message: `Metadata size exceeds ${MAX_METADATA_SIZE_BYTES} bytes`,
  })
  .optional();

const pairingRoleSchema = z.enum(['desktop', 'mobile']);

const pairingRequestSchema = z.object({
  initiator: pairingRoleSchema.default('desktop'),
  ttlSeconds: z.number().min(30).max(900).optional(),
  metadata: metadataSchema,
  device: z.object({ role: pairingRoleSchema, id: deviceIdSchema }).strict().optional(),
});

const manualPairingClaimSchema = z
  .object({
    role: z.literal('mobile'),
    accountId: z.string().min(1).max(200),
    deviceId: deviceIdSchema.optional(),
  })
  .strict();

const deviceRevocationSchema = z.object({
  reason: z
    .string()
    .regex(/^[a-z_]{1,64}$/)
    .optional(),
});

const pairingCodeSchema = z
  .string()
  .length(PAIRING_CODE_LENGTH)
  .refine((code) => PAIRING_CODE_PATTERN.test(code), {
    message: 'Invalid pairing code format',
  });

const registerMessageSchema = z.object({
  type: z.literal('register'),
  code: pairingCodeSchema,
  role: pairingRoleSchema,
  metadata: metadataSchema,
  pairToken: z.string().min(1).max(512).optional(),
});

const sdpPayloadSchema = z.object({
  type: z.enum(['offer', 'answer']),
  sdp: z.string().max(MAX_SDP_SIZE),
});

const icePayloadSchema = z.object({
  candidate: z.string().max(MAX_ICE_CANDIDATE_SIZE).nullable().optional(),
  sdpMid: z.string().max(MAX_SDP_MID_SIZE).nullable().optional(),
  sdpMLineIndex: z.number().int().min(0).max(MAX_SDP_MLINE_INDEX).nullable().optional(),
  usernameFragment: z.string().max(MAX_USERNAME_FRAGMENT_SIZE).nullable().optional(),
});

const signalMessageSchema = z.object({
  type: z.literal('signal'),
  kind: z.union([z.literal('offer'), z.literal('answer'), z.literal('ice'), z.literal('control')]),
  payload: z.unknown(),
});

const heartbeatMessageSchema = z.object({
  type: z.literal('heartbeat'),
});

const endPairingMessageSchema = z.object({
  type: z.literal('end_pairing'),
});

type RegisterMessage = z.infer<typeof registerMessageSchema>;
type SignalMessage = z.infer<typeof signalMessageSchema>;

const databaseCheck = createDatabaseCheck({
  probe: probeDatabase,
  ttlMs: DB_CHECK_TTL_MS,
  idleTtlMs: envPositiveInteger('SIGNALING_DB_IDLE_CHECK_MS', DB_IDLE_CHECK_TTL_MS),
  isActive: () => connectionManager.getConnectionCount() > 0 || activeSessions.size > 0,
});
observeDatabaseFailures(() => databaseCheck.invalidate());

registerProbeRoutes(app, {
  lifecycle: () => (isShuttingDown ? 'shutting_down' : isReady ? 'ready' : 'starting'),
  database: databaseCheck,
  healthLimiter,
  healthDetail: () => {
    const memUsage = process.memoryUsage();
    const stats = connectionManager.getStats();
    const topCloseReasons = Array.from(stats.closeReasons.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([reason, count]) => ({ reason, count }));
    return {
      uptime: metrics.getUptimeSeconds(),
      deployment: release,
      connections: {
        total: stats.totalConnections,
        uniqueIps: stats.uniqueIps,
        topCloseReasons,
      },
      sessions: {
        active: activeSessions.size,
      },
      memory: {
        heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
        heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
        rss: Math.round(memUsage.rss / 1024 / 1024),
        unit: 'MB',
      },
    };
  },
});

app.get('/metrics', metricsLimiter, adminAuthMiddleware, (_req, res) => {
  res.set('Content-Type', 'text/plain; version=0.0.4');
  res.send(
    [
      '# HELP signaling_build_info The deployment serving this process',
      '# TYPE signaling_build_info gauge',
      buildInfoMetric(release),
      metrics.toPrometheusFormat(),
    ].join('\n'),
  );
});

app.get('/admin/status', adminLimiter, adminAuthMiddleware, (_req, res) => {
  const wsStats = wsRateLimiter.getStats();

  res.json({
    adminEnabled: isAdminEnabled(),
    deployment: release,
    server: {
      host,
      port,
      wsPath,
      publicHttpUrl,
      publicWsUrl,
      canonicalUrl,
    },
    config: {
      defaultTtl: DEFAULT_TTL_SECONDS,
      maxMessageSize: MAX_MESSAGE_SIZE_CHARS,
      allowedOrigins,
    },
    security: {
      blacklistedIps: wsStats.blacklistedIps,
      topOffenders: wsStats.topOffenders,
    },
    timestamp: Date.now(),
  });
});

app.get('/admin/config-backup', adminLimiter, adminAuthMiddleware, (_req, res) => {
  res.json(buildConfigBackup());
});

const adminBlacklistSchema = z.object({
  ip: z.string().min(1, 'IP address required'),
  reason: z.string().min(1, 'Reason required'),
  durationMs: z.number().int().positive().optional(),
});

app.post('/admin/blacklist', adminLimiter, adminAuthMiddleware, jsonBody, (req, res) => {
  const parseResult = adminBlacklistSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res
      .status(400)
      .json({ error: 'INVALID_REQUEST', message: z.treeifyError(parseResult.error) });
  }

  const { ip, reason, durationMs } = parseResult.data;
  const key = clientKey(ip);
  if (key === null) {
    return res.status(400).json({ error: 'INVALID_REQUEST', message: 'ip is not an address' });
  }

  wsRateLimiter.blacklistIp(key, reason, durationMs);
  logger.warn({ ip: key, reason, durationMs }, 'Address manually blacklisted via admin endpoint');

  return res.json({ success: true, message: `${key} blacklisted`, key });
});

app.post(
  '/pairings',
  internalCallerGuard,
  internalJsonBody,
  pairingCreateLimiter,
  async (req, res) => {
    if (!isInternalCaller(req)) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const correlationId = (req as Request & { correlationId?: string }).correlationId;
    const parseResult = pairingRequestSchema.safeParse(req.body ?? {});

    if (!parseResult.success) {
      logger.warn(
        { correlationId, error: z.treeifyError(parseResult.error) },
        'Invalid pairing request',
      );
      metrics.recordError('invalid_pairing_request');
      return res.status(400).json({ error: z.treeifyError(parseResult.error) });
    }

    const { ttlSeconds = DEFAULT_TTL_SECONDS, metadata, device, initiator } = parseResult.data;

    if (device && device.role !== initiator) {
      return res.status(400).json({ error: 'initiator_device_mismatch' });
    }

    const accountId = pairingAccountId(metadata);
    if (!accountId) {
      logger.warn({ correlationId }, 'Pairing request names no account');
      metrics.recordError('pairing_without_account');
      return res.status(400).json({ error: 'account_required' });
    }

    logger.info({ correlationId, ttlSeconds }, 'Creating pairing session');

    const credential = freshPairCredential(device?.id ?? null);
    const result = await insertSessionWithRetry(
      ttlSeconds,
      withPairCredential(
        device ? withPairingDevice(metadata, device.role, device.id) : metadata,
        initiator,
        credential,
      ),
    );

    if ('error' in result) {
      logger.error({ correlationId, error: result.error }, 'Failed to create pairing session');
      metrics.recordPairingRequest(false);
      return res.status(500).json({ error: result.error });
    }

    if (device) connectionManager.reinstateDevice(device.id);

    const { code, createdAt, expiresAt } = result;

    logger.info({ correlationId, code, expiresAt }, 'Pairing session created');
    metrics.recordPairingRequest(true);

    const initiatorPairToken = issuePairToken(code, initiator, createdAt, accountId, credential);

    return res.json({
      code,
      expiresAt,
      expiresIn: ttlSeconds,
      httpUrl: publicHttpUrl,
      wsUrl: publicWsUrl,
      qrData: buildQrPayload(code),
      signaling: {
        httpUrl: publicHttpUrl,
        wsUrl: publicWsUrl,
      },
      pairTokens: { [initiator]: initiatorPairToken },
    });
  },
);

app.get('/pairings/:code', internalCallerGuard, pairingLookupLimiter, async (req, res) => {
  if (!PUBLIC_PAIRING_LOOKUP && !isInternalCaller(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const generic404 = { error: 'pairing_not_found' };
  const rawCode = req.params['code'];
  if (!rawCode) {
    return res.status(404).json(generic404);
  }

  const codeValidation = pairingCodeSchema.safeParse(rawCode);
  if (!codeValidation.success) {
    return res.status(404).json(generic404);
  }

  const code = codeValidation.data;

  const { data: sessionData, error: lookupError } = await getSessionByCode(code);

  if (lookupError) {
    logger.error({ code, error: lookupError }, 'Pairing lookup failed on the store');
    metrics.recordError('db_unavailable');
    return res.status(503).json({ error: 'persistence_unavailable' });
  }

  if (!sessionData) {
    return res.status(404).json(generic404);
  }

  const activeSession = activeSessions.get(code);

  if (sessionData.expires_at <= Date.now()) {
    return res.status(404).json(generic404);
  }

  return res.json({
    code: sessionData.code,
    expiresAt: sessionData.expires_at,
    roles: {
      desktop: Boolean(activeSession?.participants.desktop),
      mobile: Boolean(activeSession?.participants.mobile),
    },
  });
});

// Minting a pair token is minting the right to take part in someone's pairing,
// so the caller states which account it has authenticated and must be the one
// the session was created for. A code alone is not a credential.
app.post(
  '/pairings/:code/claim',
  internalCallerGuard,
  internalJsonBody,
  pairingClaimLimiter,
  async (req, res) => {
    if (!isInternalCaller(req)) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const generic404 = { error: 'pairing_not_found' };
    const parsedBody = manualPairingClaimSchema.safeParse(req.body ?? {});
    const codeValidation = pairingCodeSchema.safeParse(req.params['code']);
    if (!parsedBody.success || !codeValidation.success) {
      return res.status(404).json(generic404);
    }

    const code = codeValidation.data;
    const { data: sessionData, error: lookupError } = await getSessionByCode(code);
    if (lookupError) {
      logger.error({ code, error: lookupError }, 'Pairing claim lookup failed on the store');
      metrics.recordError('db_unavailable');
      return res.status(503).json({ error: 'persistence_unavailable' });
    }
    if (!sessionData || sessionData.expires_at <= Date.now()) {
      return res.status(404).json(generic404);
    }

    const claim = authorizePairTokenClaim(sessionData.metadata, parsedBody.data.accountId);
    if (!claim.ok) {
      logger.warn(
        { code, role: parsedBody.data.role, reason: claim.reason },
        'Pairing claim refused',
      );
      metrics.recordError('pairing_account_mismatch');
      return res.status(403).json({ error: claim.reason });
    }

    const releaseAdmission = admitCredentialMutation(code, parsedBody.data.role);
    if (!releaseAdmission) return res.status(409).json({ error: 'pairing_role_in_use' });
    try {
      const activeSession = activeSessions.get(code);
      if (activeSession?.participants.mobile) {
        return res.status(409).json({ error: 'pairing_role_in_use' });
      }

      const deviceId = parsedBody.data.deviceId ?? null;
      const heldBy = pairingDeviceId(sessionData.metadata, 'mobile');
      if (heldBy !== null && heldBy !== deviceId) {
        return res.status(409).json({ error: 'pairing_role_in_use' });
      }
      const previous = pairCredential(sessionData.metadata, 'mobile');
      if (
        previous !== null &&
        (heldBy === null || deviceId === null || previous.deviceId !== deviceId)
      ) {
        return res.status(409).json({ error: 'pairing_role_in_use' });
      }
      if (
        pairingDeviceIds(sessionData.metadata).some((id) =>
          connectionManager.isDeviceRevoked(id),
        ) ||
        (deviceId !== null && connectionManager.isDeviceRevoked(deviceId))
      ) {
        return res.status(403).json({ error: 'device_revoked' });
      }
      return await trackCredentialClaim(
        code,
        [...pairingDeviceIds(sessionData.metadata), ...(deviceId === null ? [] : [deviceId])],
        async (state) => {
          const credential = freshPairCredential(deviceId);
          invalidatePairingSnapshot(code);
          const rotated = await rotatePairCredential(
            sessionData,
            'mobile',
            claim.accountId,
            previous,
            credential,
            deviceId,
          );
          if (rotated.error) return res.status(503).json({ error: 'persistence_unavailable' });
          if (!rotated.data) return res.status(409).json({ error: 'pairing_role_in_use' });
          const live = activeSessions.get(code);
          if (
            !state.valid ||
            pendingDeletions.has(code) ||
            sessionData.expires_at <= Date.now() ||
            (activeSession !== undefined && live !== activeSession)
          ) {
            return res.status(404).json(generic404);
          }
          if (live?.participants.mobile)
            return res.status(409).json({ error: 'pairing_role_in_use' });
          if (
            pairingDeviceIds(rotated.data.metadata).some((id) =>
              connectionManager.isDeviceRevoked(id),
            )
          ) {
            return res.status(403).json({ error: 'device_revoked' });
          }
          if (live) {
            delete live.previousCredentials.mobile;
            live.metadata = withPairCredential(live.metadata, 'mobile', credential);
            if (deviceId !== null)
              live.metadata = withPairingDevice(live.metadata, 'mobile', deviceId);
          }

          return res.json({
            code,
            role: parsedBody.data.role,
            pairToken: issuePairToken(
              code,
              parsedBody.data.role,
              sessionData.created_at,
              claim.accountId,
              credential,
            ),
            expiresAt: sessionData.expires_at,
            wsUrl: publicWsUrl,
          });
        },
      );
    } finally {
      releaseAdmission();
    }
  },
);

app.delete('/pairings/:code', internalCallerGuard, pairingDeleteLimiter, async (req, res) => {
  if (!isInternalCaller(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const rawCode = req.params['code'];
  if (!rawCode) {
    return res.status(400).json({ error: 'missing_code' });
  }

  const codeValidation = pairingCodeSchema.safeParse(rawCode);
  if (!codeValidation.success) {
    return res.status(400).json({ error: 'invalid_code_format' });
  }

  const code = codeValidation.data;

  const { error } = await deleteStoredPairing(code);

  if (error) {
    logger.error({ code, error }, 'Failed to delete pairing session');
    return res.status(500).json({ error: 'db_delete_error' });
  }

  logger.info({ code }, 'Pairing session deleted');
  return res.json({ success: true });
});

app.post(
  '/devices/:deviceId/revoke',
  internalCallerGuard,
  internalJsonBody,
  deviceRevokeLimiter,
  async (req, res) => {
    if (!isInternalCaller(req)) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const deviceValidation = deviceIdSchema.safeParse(req.params['deviceId']);
    const bodyValidation = deviceRevocationSchema.safeParse(req.body ?? {});
    if (!deviceValidation.success || !bodyValidation.success) {
      return res.status(400).json({ error: 'invalid_revocation' });
    }

    const deviceId = deviceValidation.data;
    const reason = bodyValidation.data.reason ?? DEVICE_REVOKED_REASON;
    const closed = connectionManager.revokeDevice(deviceId, reason);
    const endedCodes = new Set(endPairingsNamingDevice(deviceId));
    for (const pending of pendingRehydrations.values()) {
      pending.state.valid = false;
      pending.state.revoking = true;
    }

    for (const claims of pendingCredentialClaims.values()) {
      for (const state of claims) {
        if (state.deviceIds.includes(deviceId)) state.valid = false;
      }
    }
    const { data: deletedCodes, error } = await deleteSessionsForDevice(deviceId);
    if (error) {
      logger.error({ deviceId, error }, 'Failed to delete the pairings of a revoked device');
      return res.status(500).json({ error: 'db_delete_error', closed });
    }
    for (const code of deletedCodes ?? []) {
      for (const state of pendingCredentialClaims.get(code) ?? []) state.valid = false;
      const pending = pendingRehydrations.get(code);
      if (pending) {
        pending.state.valid = false;
        pending.state.revoking = false;
      }
      const active = activeSessions.get(code);
      if (active) endPairing(active);
      endedCodes.add(code);
    }

    logger.info({ deviceId, reason, closed, pairingsEnded: endedCodes.size }, 'Device revoked');
    return res.json({ closed, pairingsEnded: endedCodes.size });
  },
);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'NOT_FOUND', message: 'Route not found' });
});

app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  const parserType = 'type' in err ? err.type : null;
  if (parserType === 'entity.parse.failed' || parserType === 'entity.too.large') {
    logger.warn({ path: req.path, method: req.method, parserType }, 'Request body rejected');
    res.status(parserType === 'entity.too.large' ? 413 : 400).json({
      error: parserType === 'entity.too.large' ? 'PAYLOAD_TOO_LARGE' : 'INVALID_JSON',
      message: parserType === 'entity.too.large' ? 'Request body too large' : 'Invalid JSON body',
    });
    return;
  }

  if (err instanceof z.ZodError) {
    logger.warn({ path: req.path, method: req.method }, 'Request validation failed');
    res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: z.treeifyError(err),
    });
    return;
  }

  logger.error({ error: err.message, path: req.path, method: req.method }, 'Unhandled error');
  res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Internal server error' });
});

wss.on('connection', (socket, request) => {
  const correlationId = generateCorrelationId();

  socket.on('error', (error) => {
    logger.error({ correlationId, error: error.message }, 'WebSocket error');
    metrics.recordError(
      'code' in error && error.code === 'WS_ERR_UNSUPPORTED_MESSAGE_LENGTH'
        ? 'message_too_large'
        : 'websocket_error',
    );

    const client = clients.get(socket);
    if (client) {
      const session = activeSessions.get(client.code);
      if (session && session.participants[client.role]?.socket === socket) {
        delete session.participants[client.role];
        notifyPeer(session, client.role, { type: 'peer_left', role: client.role, reason: 'error' });
      }
      clients.delete(socket);
    }
  });

  if (isShuttingDown) {
    socket.send(JSON.stringify({ type: 'error', error: 'server_shutting_down' }));
    socket.close(1001, 'server_shutting_down');
    return;
  }

  const resolvedKey = resolveClientKey(request);
  if (resolvedKey === null) {
    logger.warn(
      { forwardedEntries: forwardedChain(request).length, hops: resolveTrustedProxyHops() },
      'WebSocket connection refused: no trusted proxy recorded the client address',
    );
    metrics.recordError('client_address_unknown');
    socket.close(1008, 'client_address_unknown');
    return;
  }
  const ip = resolvedKey;

  const originRefusal = foreignOriginRefusal(request.headers['origin'], allowedOrigins);
  if (originRefusal !== null) {
    logger.warn(
      { ip, origin: request.headers['origin'], reason: originRefusal },
      'WebSocket connection rejected by origin policy',
    );
    metrics.recordError('ws_origin_rejected');
    socket.close(1008, originRefusal);
    return;
  }

  const blacklistStatus = wsRateLimiter.isBlacklisted(ip);
  if (blacklistStatus.blacklisted) {
    logger.warn({ ip, reason: blacklistStatus.reason }, 'Blacklisted IP attempted connection');
    metrics.recordError('blacklisted_ip_connection');
    socket.send(
      JSON.stringify({
        type: 'error',
        error: 'ip_blacklisted',
        retryAfter: blacklistStatus.retryAfter,
      }),
    );
    socket.close(1008, 'ip_blacklisted');
    return;
  }

  if (!connectionManager.hasCapacity()) {
    logger.warn({ ip }, 'Connection refused: the relay is at its connection limit');
    metrics.recordError('server_at_capacity');
    refuseRetryably(socket);
    return;
  }

  const connectionResult = wsRateLimiter.checkConnection(ip);
  if (!connectionResult.allowed) {
    logger.warn({ ip, reason: connectionResult.reason }, 'Connection rate limit exceeded');
    metrics.recordError('ws_connection_rate_limited');
    socket.send(
      JSON.stringify({
        type: 'error',
        error: 'rate_limit_exceeded',
        retryAfter: connectionResult.retryAfter,
      }),
    );
    socket.close(1008, 'rate_limit_exceeded');
    return;
  }

  const handshake = evaluateWsHandshake({
    origin: request.headers['origin'],
    internalSecret: request.headers['x-signaling-internal-secret'],
    allowedOrigins,
    internalSecretExpected: SIGNALING_SECRET,
  });
  const presentedWsSecret = request.headers['x-signaling-internal-secret'];
  if (
    !handshake.allowed &&
    handshake.reason === 'origin_required' &&
    typeof presentedWsSecret === 'string' &&
    presentedWsSecret.length > 0
  ) {
    const lockout = internalLockout.status(ip);
    internalLockout.recordFailure(ip);
    if (lockout.locked) {
      logger.warn({ ip }, 'WebSocket connection refused: too many wrong internal secrets');
      metrics.recordError('ws_internal_secret_locked');
      socket.close(1008, 'too_many_auth_failures');
      return;
    }
  }
  if (!handshake.allowed) {
    logger.warn(
      { ip, origin: request.headers['origin'], reason: handshake.reason },
      'WebSocket connection rejected by origin policy',
    );
    metrics.recordError('ws_origin_rejected');
    socket.close(1008, handshake.reason);
    return;
  }

  if (!connectionManager.canConnect(ip)) {
    logger.warn({ ip }, 'Connection limit exceeded for IP');
    metrics.recordError('connection_limit_exceeded');
    socket.send(JSON.stringify({ type: 'error', error: 'connection_limit_exceeded' }));
    socket.close(1008, 'connection_limit_exceeded');
    return;
  }

  connectionManager.addConnection(socket, ip, correlationId);

  // Pongs and stray frames keep a socket alive without ever naming a pairing,
  // so a socket must be registered, or registering, once the deadline passes.
  let registerDeadlinePassed = false;
  const closeIfUnregistered = (): void => {
    if (!registerDeadlinePassed || clients.has(socket) || registeringClients.has(socket)) return;
    if (socket.readyState !== WebSocket.OPEN) return;
    logger.debug({ correlationId }, 'Closing a socket that never registered');
    metrics.recordError('register_deadline_missed');
    socket.send(JSON.stringify({ type: 'error', error: 'registration_required' }));
    socket.close(1008, 'register_timeout');
  };
  const registerDeadline = setTimeout(() => {
    registerDeadlinePassed = true;
    closeIfUnregistered();
  }, WS_REGISTER_DEADLINE_MS);

  const connectionSpan = startSpan(
    'ws.connection',
    'server',
    parseTraceparent(request.headers[TRACEPARENT_HEADER] as string | undefined),
  );
  connectionSpan.setAttributes({ 'agi.correlation.id': correlationId });

  logger.debug({ ip, correlationId }, 'WebSocket connection established');
  metrics.recordMessage('connection');

  socket.on('pong', () => {
    connectionManager.updateActivity(socket);
    metrics.recordMessage('pong');
  });

  let resumeTimer: ReturnType<typeof setTimeout> | null = null;
  let throttleLoggedAt = Number.NEGATIVE_INFINITY;

  const holdBack = (sender: ConnectedClient, resumeAfterMs: number): void => {
    const now = Date.now();
    if (now - throttleLoggedAt >= WS_PARTICIPANT_THROTTLE_LOG_INTERVAL_MS) {
      throttleLoggedAt = now;
      logger.info(
        { correlationId, role: sender.role, resumeAfterMs },
        'Holding back a participant sending faster than its message budget',
      );
    }
    if (resumeTimer !== null) return;
    metrics.recordMessage('participant_throttled');
    socket.pause();
    resumeTimer = setTimeout(
      () => {
        resumeTimer = null;
        socket.resume();
      },
      Math.max(WS_PARTICIPANT_MIN_PAUSE_MS, resumeAfterMs),
    );
  };

  const handleFrame = (raw: RawData): void => {
    connectionManager.updateActivity(socket);
    if (socket.readyState !== WebSocket.OPEN) return;

    const sender = clients.get(socket);
    if (socket.bufferedAmount > MAX_SOCKET_BUFFERED_BYTES) {
      dropSlowConsumer(socket, sender?.role ?? null);
      return;
    }

    if (sender) {
      const charge = wsRateLimiter.chargeParticipantMessage(
        participantKey(sender.code, sender.role),
      );
      if (charge.kind === 'flooding') {
        logger.warn(
          { correlationId, role: sender.role },
          'Closing a participant that kept sending through backpressure',
        );
        metrics.recordError('ws_participant_flooding');
        if (resumeTimer !== null) {
          clearTimeout(resumeTimer);
          resumeTimer = null;
        }
        socket.resume();
        refuseRetryably(socket);
        return;
      }
      if (charge.kind === 'throttle') holdBack(sender, charge.resumeAfterMs);
    } else {
      const messageResult = wsRateLimiter.checkMessage(ip);
      if (!messageResult.allowed) {
        logger.warn(
          { ip, correlationId, reason: messageResult.reason },
          'Message rate limit exceeded',
        );
        metrics.recordError('ws_message_rate_limited');
        socket.send(
          JSON.stringify({
            type: 'error',
            error: 'rate_limit_exceeded',
            retryAfter: messageResult.retryAfter,
          }),
        );
        return;
      }
    }

    const rawStr = raw.toString();

    if (rawStr.length > MAX_MESSAGE_SIZE_CHARS) {
      logger.warn({ correlationId, size: rawStr.length }, 'Message too large');
      metrics.recordError('message_too_large');
      socket.send(JSON.stringify({ type: 'error', error: 'message_too_large' }));
      return;
    }

    let data: unknown;
    try {
      data = JSON.parse(rawStr);
    } catch {
      logger.warn({ correlationId }, 'Invalid JSON received');
      metrics.recordError('invalid_json');
      socket.send(JSON.stringify({ type: 'error', error: 'invalid_json' }));
      return;
    }

    if (exceedsJsonDepth(data, MAX_JSON_NESTING_DEPTH)) {
      rejectInvalidMessage(socket, correlationId);
      return;
    }

    if (!clients.has(socket)) {
      if (registeringClients.has(socket)) {
        socket.send(JSON.stringify({ type: 'error', error: 'registration_in_progress' }));
        return;
      }
      const parsed = registerMessageSchema.safeParse(data);
      if (!parsed.success) {
        socket.send(JSON.stringify({ type: 'error', error: 'registration_required' }));
        return;
      }
      registeringClients.add(socket);
      void handleRegister(socket, parsed.data, correlationId)
        .catch((error: unknown) => {
          logger.error({ correlationId, error }, 'Registration failed');
          metrics.recordError('register_failed');
          refuseRetryably(socket);
        })
        .finally(() => {
          registeringClients.delete(socket);
          closeIfUnregistered();
        });
      return;
    }

    const signalParsed = signalMessageSchema.safeParse(data);
    if (signalParsed.success) {
      const signalData = signalParsed.data;
      if (!validateSignalPayload(signalData.kind, signalData.payload)) {
        socket.send(JSON.stringify({ type: 'error', error: 'invalid_signal_payload' }));
        return;
      }
      handleSignal(socket, signalData, correlationId);
      return;
    }

    if (heartbeatMessageSchema.safeParse(data).success) {
      metrics.recordMessage('heartbeat');
      const heartbeatClient = clients.get(socket);
      if (heartbeatClient) {
        const heartbeatSession = activeSessions.get(heartbeatClient.code);
        if (heartbeatSession) {
          heartbeatSession.lastHeartbeatAt = Date.now();
        }
      }
      socket.send(JSON.stringify({ type: 'heartbeat_ack', timestamp: Date.now() }));
      return;
    }

    if (endPairingMessageSchema.safeParse(data).success) {
      void handleEndPairing(socket, correlationId).catch((error: unknown) => {
        logger.error({ correlationId, error }, 'Ending the pairing failed');
        metrics.recordError('end_pairing_failed');
      });
      return;
    }

    socket.send(JSON.stringify({ type: 'error', error: 'unsupported_message' }));
  };

  socket.on('message', (raw) => {
    try {
      handleFrame(raw);
    } catch (error) {
      logger.error({ correlationId, error }, 'Unexpected failure handling a WebSocket message');
      rejectInvalidMessage(socket, correlationId);
    }
  });

  // The close event's code and reason are the peer's, even when the server
  // closed first, so neither may name a metric or a map key as sent.
  socket.on('close', (code) => {
    clearTimeout(registerDeadline);
    if (resumeTimer !== null) {
      clearTimeout(resumeTimer);
      resumeTimer = null;
    }
    connectionManager.removeConnection(socket, { trigger: 'socket_close', closeCode: code });
    logger.debug({ correlationId, closeCode: code }, 'WebSocket connection closed');
    metrics.recordMessage('disconnection');
    if (code !== NORMAL_WS_CLOSE_CODE) {
      metrics.recordError(`ws_close_${closeCodeBucket(code)}`);
    }
    connectionSpan.setAttributes({ 'ws.close.code': code });
    connectionSpan.end(code === NORMAL_WS_CLOSE_CODE ? 'ok' : 'error');

    const client = clients.get(socket);
    if (!client) {
      return;
    }
    clients.delete(socket);

    const session = activeSessions.get(client.code);
    if (!session) {
      return;
    }

    if (session.participants[client.role]?.socket === socket) {
      delete session.participants[client.role];
      notifyPeer(session, client.role, { type: 'peer_left', role: client.role });
    }

    if (
      !session.participants.desktop &&
      !session.participants.mobile &&
      session.expiresAt <= Date.now()
    ) {
      activeSessions.delete(client.code);
    }
  });
});

const cleanupInterval = setInterval(() => {
  const now = Date.now();
  let expiredCount = 0;
  let staleCount = 0;

  for (const session of activeSessions.values()) {
    if (session.expiresAt <= now) {
      disconnectParticipants(session, 'session_expired');
      activeSessions.delete(session.code);
      pendingApprovals.delete(session.code);
      expiredCount++;
      continue;
    }

    const hasParticipants =
      Boolean(session.participants.desktop) || Boolean(session.participants.mobile);
    const heartbeatAge = now - session.lastHeartbeatAt;
    if (!hasParticipants && heartbeatAge > STALE_SESSION_HEARTBEAT_THRESHOLD_MS) {
      logger.info(
        { code: session.code, heartbeatAge },
        'Removing stale session (no heartbeat, no participants)',
      );
      activeSessions.delete(session.code);
      pendingApprovals.delete(session.code);
      staleCount++;
    }
  }

  for (const [code, approvals] of pendingApprovals.entries()) {
    const filtered = approvals.filter((a) => now - a.queuedAt < PENDING_APPROVAL_TTL_MS);
    if (filtered.length === 0) {
      pendingApprovals.delete(code);
    } else if (filtered.length < approvals.length) {
      pendingApprovals.set(code, filtered);
    }
  }

  cleanupAuthFailures();
  internalLockout.cleanup();
  void endPairingsDeletedElsewhere();
  recheckLiveStanding(now);
  saveUnsavedExpiries();
  void pruneExpiredPairings(now);

  if (expiredCount > 0 || staleCount > 0) {
    logger.info({ expiredCount, staleCount }, 'Cleaned up expired/stale sessions');
  }
}, SESSION_CLEANUP_INTERVAL_MS);

async function gracefulShutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    logger.warn({ signal }, 'Shutdown already in progress, ignoring signal');
    return;
  }

  isShuttingDown = true;
  isReady = false;

  logger.info({ signal }, 'Starting graceful shutdown');

  const shutdownTimeout = setTimeout(() => {
    logger.error('Graceful shutdown timeout exceeded, forcing exit');
    process.exit(1);
  }, GRACEFUL_SHUTDOWN_TIMEOUT_MS);

  try {
    clearInterval(cleanupInterval);
    connectionManager.stop();

    wsRateLimiter.shutdown();

    logger.info('Closing WebSocket connections');
    await connectionManager.closeAllConnections('server_shutdown');

    logger.info('Waiting for pending operations to complete');
    await new Promise((resolve) => setTimeout(resolve, SHUTDOWN_DRAIN_TIMEOUT_MS));

    await new Promise<void>((resolve, reject) => {
      wss.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    await new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    await shutdownOtel();

    clearTimeout(shutdownTimeout);
    logger.info('Graceful shutdown completed');
    process.exit(signal === 'SIGTERM' || signal === 'SIGINT' ? 0 : 1);
  } catch (error) {
    clearTimeout(shutdownTimeout);
    logger.error({ error }, 'Error during graceful shutdown');
    process.exit(1);
  }
}

process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => void gracefulShutdown('SIGINT'));

process.on('uncaughtException', (error) => {
  logger.fatal({ error: error.message, stack: error.stack }, 'Uncaught exception');
  void gracefulShutdown('uncaughtException');
});

process.on('unhandledRejection', (reason) => {
  logUnhandledRejection(reason);
  void gracefulShutdown('unhandledRejection');
});

async function awaitDatabase(attempt = 0): Promise<void> {
  const state = await databaseCheck.refresh();
  if (isShuttingDown) return;
  if (state.status === 'ok') {
    isReady = true;
    logger.info({ latencyMs: state.latencyMs }, 'Pairing store reachable; relay ready');
    return;
  }
  const retryInMs = Math.min(DB_STARTUP_RETRY_BASE_MS * 2 ** attempt, DB_STARTUP_RETRY_MAX_MS);
  logger.error(
    { reason: state.reason, retryInMs },
    'Pairing store unreachable at startup; relay not ready',
  );
  metrics.recordError('db_unavailable');
  setTimeout(() => void awaitDatabase(attempt + 1), retryInMs);
}

server.listen(port, host, () => {
  connectionManager.start();
  void awaitDatabase();
  logger.info(
    {
      host,
      port,
      wsPath,
      publicHttpUrl,
      publicWsUrl,
      canonicalUrl,
      deployment: release,
      security: {
        adminEndpoints: isAdminEnabled() ? 'enabled' : 'disabled',
        pairingAuth: SIGNALING_SECRET ? 'enabled' : 'DISABLED_NO_SECRET',
        httpRateLimiting: 'enabled',
        wsRateLimiting: 'enabled',
        securityHeaders: 'enabled',
        inputValidation: 'enabled',
        ddosProtection: 'enabled',
      },
    },
    'Signaling server started with security features',
  );

  const backupDir = process.env['SIGNALING_CONFIG_BACKUP_DIR'];
  if (backupDir) {
    void persistConfigBackup(backupDir)
      .then(({ file, backup, drift }) => {
        logger.info(
          { file, drift, missingRequired: backup.missingRequired },
          'Deployed configuration backed up',
        );
      })
      .catch((error) => {
        logger.error({ error }, 'Failed to back up the deployed configuration');
      });
  }
});

function validateSignalPayload(kind: string, payload: unknown): boolean {
  switch (kind) {
    case 'offer':
    case 'answer':
      return sdpPayloadSchema.safeParse(payload).success;
    case 'ice':
      return icePayloadSchema.safeParse(payload).success;
    case 'control':
      return controlPayloadSchema.safeParse(payload).success;
    default:
      return false;
  }
}

function admitCredentialMutation(code: string, role: Role): (() => void) | null {
  const key = `${code}:${role}`;
  if (credentialAdmissions.has(key)) return null;
  credentialAdmissions.add(key);
  return () => credentialAdmissions.delete(key);
}

async function handleRegister(
  socket: WebSocket,
  message: RegisterMessage,
  correlationId: string,
): Promise<void> {
  metrics.recordMessage('register');

  let session = activeSessions.get(message.code);

  if (!session) {
    const rehydration = rehydrateSession(message.code);
    if (!rehydration) {
      logger.error({ correlationId }, 'Server overloaded with pending rehydrations');
      socket.send(JSON.stringify({ type: 'error', error: 'server_overloaded' }));
      socket.close();
      return;
    }

    const outcome = await rehydration;
    if (socket.readyState !== WebSocket.OPEN) return;
    if (outcome.kind === 'unavailable') {
      logger.error(
        { correlationId, code: message.code, reason: outcome.reason },
        'Pairing store unavailable during registration',
      );
      metrics.recordError('rehydration_unavailable');
      refuseRetryably(socket);
      return;
    }
    if (outcome.kind !== 'session') {
      const error = outcome.kind === 'expired' ? 'pairing_expired' : 'pairing_not_found';
      logger.warn({ correlationId, code: message.code }, `Registration refused: ${error}`);
      socket.send(JSON.stringify({ type: 'error', error }));
      socket.close();
      return;
    }
    session = outcome.session;
  }

  if (isSessionExpired(session)) {
    activeSessions.delete(message.code);
    socket.send(JSON.stringify({ type: 'error', error: 'pairing_expired' }));
    socket.close();
    return;
  }

  const presentedCurrent = verifyPairToken(
    message.pairToken,
    message.code,
    message.role,
    session.createdAt,
    pairingAccountId(session.metadata),
    pairCredential(session.metadata, message.role),
  );
  const presentedPrevious =
    !presentedCurrent &&
    verifyPairToken(
      message.pairToken,
      message.code,
      message.role,
      session.createdAt,
      pairingAccountId(session.metadata),
      session.previousCredentials[message.role] ?? null,
    );
  if (!presentedCurrent && !presentedPrevious) {
    logger.warn(
      {
        correlationId,
        code: message.code,
        role: message.role,
        hasToken: Boolean(message.pairToken),
      },
      'Pair token verification failed',
    );
    metrics.recordError('pair_token_invalid');
    socket.send(JSON.stringify({ type: 'error', error: 'pairing_not_found' }));
    socket.close();
    return;
  }

  // Taken in the tick the token verified, so a register without a valid token
  // never holds the slot a claim or the legitimate peer needs.
  const releaseAdmission = admitCredentialMutation(message.code, message.role);
  if (!releaseAdmission) {
    refuseRetryably(socket);
    return;
  }
  try {
    await registerWithCredential(socket, message, session, presentedCurrent, correlationId);
  } finally {
    releaseAdmission();
  }
}

async function registerWithCredential(
  socket: WebSocket,
  message: RegisterMessage,
  session: Session,
  presentedCurrent: boolean,
  correlationId: string,
): Promise<void> {
  const deviceId = pairingDeviceId(session.metadata, message.role);
  if (deviceId !== null && !connectionManager.bindDevice(socket, deviceId)) {
    if (connectionManager.isDeviceRevoked(deviceId)) {
      logger.warn(
        { correlationId, code: message.code, role: message.role },
        'Registration refused for a revoked device',
      );
      metrics.recordError('device_revoked');
      await endRevokedPairing(session);
    }
    return;
  }

  if (pairingDeviceIds(session.metadata).some((id) => connectionManager.isDeviceRevoked(id))) {
    logger.warn(
      { correlationId, code: message.code, role: message.role },
      'Registration refused for a pairing whose other device was revoked',
    );
    metrics.recordError('pairing_device_revoked');
    socket.send(JSON.stringify({ type: 'error', error: 'pairing_not_found' }));
    socket.close();
    await endRevokedPairing(session);
    return;
  }

  session.lastHeartbeatAt = Date.now();
  const admission = await admitStanding(session);
  if (socket.readyState !== WebSocket.OPEN) return;
  if (admission === 'unknown') {
    logger.warn(
      { correlationId, code: message.code, role: message.role },
      'Registration deferred: the pairing could not be confirmed as still allowed',
    );
    metrics.recordError('pairing_standing_unknown');
    refuseRetryably(socket);
    return;
  }
  if (admission === 'displaced') {
    logger.warn(
      { correlationId, code: message.code, role: message.role },
      'Registration deferred: the pairing session was replaced while it was being confirmed',
    );
    refuseRetryably(socket);
    return;
  }
  if (admission === 'ended') {
    socket.send(JSON.stringify({ type: 'error', error: 'pairing_not_found' }));
    socket.close();
    return;
  }

  const expirySaved = await saveExpiry(session);
  if (socket.readyState !== WebSocket.OPEN) return;
  if (!expirySaved) {
    logger.warn(
      { correlationId, code: message.code, role: message.role },
      'Registration deferred: the pairing expiry could not be saved',
    );
    refuseRetryably(socket);
    return;
  }

  const accountId = pairingAccountId(session.metadata);
  const current = pairCredential(session.metadata, message.role);
  if (!accountId || !current || (deviceId !== null && current.deviceId !== deviceId)) {
    socket.send(JSON.stringify({ type: 'error', error: 'pairing_not_found' }));
    socket.close();
    return;
  }
  const credential = freshPairCredential(current.deviceId);
  invalidatePairingSnapshot(message.code);
  const rotated = await rotatePairCredential(
    { code: session.code, created_at: session.createdAt },
    message.role,
    accountId,
    current,
    credential,
    deviceId,
  );
  const unrevealed = presentedCurrent ? current : session.previousCredentials[message.role];
  if (rotated.data) {
    session.metadata = withPairCredential(session.metadata, message.role, credential);
    if (unrevealed) session.previousCredentials[message.role] = unrevealed;
  }
  if (socket.readyState !== WebSocket.OPEN) return;
  if (rotated.error) {
    refuseRetryably(socket);
    return;
  }
  if (
    !rotated.data ||
    activeSessions.get(message.code) !== session ||
    pendingDeletions.has(message.code) ||
    isSessionExpired(session)
  ) {
    socket.send(JSON.stringify({ type: 'error', error: 'pairing_not_found' }));
    socket.close();
    return;
  }
  if (pairingDeviceIds(rotated.data.metadata).some((id) => connectionManager.isDeviceRevoked(id))) {
    socket.send(JSON.stringify({ type: 'error', error: 'pairing_not_found' }));
    socket.close();
    return;
  }
  const occupant = session.participants[message.role];
  if (occupant && occupant.socket !== socket) {
    displaceParticipant(session, occupant, correlationId);
  }
  if (deviceId !== null && !connectionManager.bindDevice(socket, deviceId)) return;

  const participant: Participant = {
    socket,
    role: message.role,
    connectedAt: Date.now(),
    metadata: message.metadata ?? null,
  };

  session.participants[message.role] = participant;
  clients.set(socket, { code: message.code, role: message.role });

  logger.info(
    { correlationId, code: message.code, role: message.role },
    'Client registered to session',
  );

  session.lastHeartbeatAt = Date.now();

  delete session.previousCredentials[message.role];
  socket.send(
    JSON.stringify({
      type: 'registered',
      pairToken: issuePairToken(
        message.code,
        message.role,
        session.createdAt,
        accountId,
        credential,
      ),
      role: message.role,
      code: message.code,
      expiresAt: session.expiresAt,
      peerConnected: Boolean(getPeer(session, message.role)),
    }),
    (error) => {
      if (!error || !unrevealed) return;
      const stored = pairCredential(session.metadata, message.role);
      if (stored?.generation === credential.generation) {
        session.previousCredentials[message.role] = unrevealed;
      }
    },
  );

  const peer = getPeer(session, message.role);
  if (peer) {
    const longExpiry = Math.min(
      Date.now() + SESSION_LONG_TTL_MS,
      session.createdAt + pairingMaxLifetimeMs,
    );
    if (session.expiresAt < longExpiry) {
      session.expiresAt = longExpiry;
      await saveExpiry(session);
      if (session.persistedExpiresAt < longExpiry) {
        logger.error(
          { code: message.code, newExpiresAt: longExpiry },
          'Session TTL extended in memory but not persisted; the sweep retries until it is',
        );
      } else {
        logger.info(
          { code: message.code, newExpiresAt: longExpiry },
          'Session TTL extended (both peers connected)',
        );
      }
    }

    notifyParticipant(participant, {
      type: 'peer_ready',
      role: peer.role,
      metadata: peer.metadata ?? null,
    });
    notifyParticipant(peer, {
      type: 'peer_ready',
      role: participant.role,
      metadata: participant.metadata ?? null,
    });
  }

  if (message.role === 'mobile') {
    deliverPendingApprovals(session.code, participant);
  }

  if (message.role === 'mobile' && peer) {
    notifyParticipant(peer, {
      type: 'sync_request',
      reason: 'mobile_reconnected',
      timestamp: Date.now(),
    });
  }
}

function handleSignal(socket: WebSocket, message: SignalMessage, correlationId: string): void {
  metrics.recordMessage(`signal_${message.kind}`);

  const client = clients.get(socket);
  if (!client) {
    socket.send(JSON.stringify({ type: 'error', error: 'registration_required' }));
    return;
  }

  const session = activeSessions.get(client.code);
  if (!session) {
    socket.send(JSON.stringify({ type: 'error', error: 'pairing_not_found' }));
    return;
  }

  maybeRecheckStanding(session);

  const peer = getPeer(session, client.role);

  if (!peer && message.kind === 'control' && client.role === 'desktop') {
    const controlPayload = controlPayloadSchema.safeParse(message.payload);
    if (controlPayload.success && controlPayload.data.action === 'approval_request') {
      queuePendingApproval(client.code, controlPayload.data);
      socket.send(JSON.stringify({ type: 'approval_queued', code: client.code }));
      logger.info({ correlationId, code: client.code }, 'Approval queued for disconnected mobile');
      return;
    }
  }

  if (!peer) {
    socket.send(JSON.stringify({ type: 'error', error: 'peer_not_connected' }));
    return;
  }

  logger.debug({ correlationId, kind: message.kind, from: client.role }, 'Forwarding signal');

  let payloadToForward: unknown = message.payload;
  if (message.kind === 'control') {
    const reparsed = controlPayloadSchema.safeParse(message.payload);
    if (!reparsed.success) {
      socket.send(JSON.stringify({ type: 'error', error: 'invalid_control_payload' }));
      logger.warn(
        { correlationId, issues: reparsed.error.issues },
        'Refusing to forward malformed control payload',
      );
      return;
    }
    payloadToForward = reparsed.data;
  }

  notifyParticipant(peer, {
    type: 'signal',
    from: client.role,
    kind: message.kind,
    payload: payloadToForward,
  });
}

async function trackCredentialClaim<T>(
  code: string,
  deviceIds: readonly string[],
  work: (state: CredentialClaimState) => Promise<T>,
): Promise<T> {
  const state: CredentialClaimState = { valid: true, deviceIds };
  const claims = pendingCredentialClaims.get(code) ?? new Set<CredentialClaimState>();
  claims.add(state);
  pendingCredentialClaims.set(code, claims);
  try {
    return await work(state);
  } finally {
    claims.delete(state);
    if (claims.size === 0) pendingCredentialClaims.delete(code);
  }
}

function invalidatePairingSnapshot(code: string): void {
  const pending = pendingRehydrations.get(code);
  if (pending) {
    pending.state.valid = false;
    pending.state.revoking = true;
  }
}

function rehydrateSession(code: string): Promise<RehydrationOutcome> | null {
  if (pendingDeletions.has(code)) {
    return Promise.resolve({ kind: 'unavailable', reason: 'db_error' });
  }
  const pending = pendingRehydrations.get(code);
  if (pending) return pending.promise;

  if (pendingRehydrations.size > MAX_PENDING_REHYDRATIONS) {
    const now = Date.now();
    for (const [pendingCode, entry] of pendingRehydrations.entries()) {
      if (now - entry.createdAt > PENDING_REHYDRATION_TTL_MS) {
        pendingRehydrations.delete(pendingCode);
      }
    }
    if (pendingRehydrations.size > MAX_PENDING_REHYDRATIONS) return null;
  }

  const state = { valid: true };
  const entry = { promise: loadSession(code, state), createdAt: Date.now(), state };
  pendingRehydrations.set(code, entry);
  const clear = () => {
    if (pendingRehydrations.get(code) === entry) pendingRehydrations.delete(code);
  };
  void entry.promise.then(clear, clear);
  return entry.promise;
}

async function loadSession(
  code: string,
  state: { valid: boolean; revoking?: boolean },
): Promise<RehydrationOutcome> {
  const existing = activeSessions.get(code);
  if (existing) return { kind: 'session', session: existing };

  const lookup = await lookupSession(() => getSessionByCode(code), REHYDRATION_TIMEOUT_MS);
  if (!state.valid) {
    return state.revoking ? { kind: 'unavailable', reason: 'db_error' } : { kind: 'missing' };
  }
  if (pendingDeletions.has(code)) return { kind: 'missing' };
  if (lookup.kind !== 'found') return lookup;
  if (lookup.row.expires_at <= Date.now()) return { kind: 'expired' };

  const live = activeSessions.get(code);
  if (live) return { kind: 'session', session: live };

  const session: Session = {
    code: lookup.row.code,
    createdAt: lookup.row.created_at,
    expiresAt: lookup.row.expires_at,
    persistedExpiresAt: lookup.row.expires_at,
    expiryWrite: null,
    participants: {},
    metadata: lookup.row.metadata,
    lastHeartbeatAt: Date.now(),
    standing: {
      checkedAt: lookup.row.created_at,
      confirmedAt: lookup.row.created_at,
      holdSince: Math.max(lookup.row.created_at, processStartedAt),
      pending: null,
    },
    previousCredentials: {},
    ended: false,
  };
  activeSessions.set(code, session);
  return { kind: 'session', session };
}

function rejectInvalidMessage(socket: WebSocket, correlationId: string): void {
  metrics.recordError('invalid_message');
  if (socket.readyState !== WebSocket.OPEN) return;
  try {
    socket.send(JSON.stringify({ type: 'error', error: 'invalid_message' }));
    socket.close(1008, 'invalid_message');
  } catch (error) {
    logger.warn({ correlationId, error }, 'Failed to close a socket after an invalid message');
    socket.terminate();
  }
}

function refuseRetryably(socket: WebSocket): void {
  if (socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ type: 'error', error: 'service_unavailable' }));
  socket.close(1013, 'try_again_later');
}

function getPeer(session: Session, role: Role): Participant | undefined {
  return role === 'desktop' ? session.participants.mobile : session.participants.desktop;
}

function dropSlowConsumer(socket: WebSocket, role: Role | null): void {
  logger.warn(
    { role, bufferedAmount: socket.bufferedAmount },
    'Dropping a participant that stopped reading',
  );
  metrics.recordError('slow_consumer_dropped');
  socket.terminate();
}

function notifyParticipant(participant: Participant, payload: Record<string, unknown>): void {
  const { socket } = participant;
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > MAX_SOCKET_BUFFERED_BYTES) {
    dropSlowConsumer(socket, participant.role);
    return;
  }
  try {
    socket.send(JSON.stringify(payload));
  } catch (error) {
    logger.warn({ error, role: participant.role }, 'Failed to send message to participant');
  }
}

function notifyPeer(session: Session, role: Role, payload: Record<string, unknown>): void {
  const peer = getPeer(session, role);
  if (peer) {
    notifyParticipant(peer, payload);
  }
}

function isSessionExpired(session: Session): boolean {
  return session.expiresAt <= Date.now();
}

function generateCode(): string {
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const len = charset.length;
  const limit = 256 - (256 % len);
  let code = '';
  while (code.length < PAIRING_CODE_LENGTH) {
    const bytes = randomBytes(PAIRING_CODE_LENGTH - code.length + 4);
    for (let i = 0; i < bytes.length && code.length < PAIRING_CODE_LENGTH; i++) {
      const byte = bytes.readUInt8(i);
      if (byte < limit) {
        code += charset[byte % len];
      }
    }
  }
  return code;
}

async function insertSessionWithRetry(
  ttlSeconds: number,
  metadata: Record<string, unknown> | undefined,
): Promise<{ code: string; createdAt: number; expiresAt: number } | { error: string }> {
  const now = Date.now();
  const expiresAt = now + ttlSeconds * 1000;

  for (let attempt = 0; attempt < CODE_GENERATION_MAX_ATTEMPTS; attempt++) {
    const code = generateCode();

    if (activeSessions.has(code)) {
      continue;
    }

    const { error } = await insertSession(code, now, expiresAt, metadata ?? {});

    if (!error) {
      return { code, createdAt: now, expiresAt };
    }

    if (error.code === DB_ERROR_CODES.UNIQUE_VIOLATION) {
      logger.debug({ attempt: attempt + 1 }, 'Code collision, retrying');
      continue;
    }

    logger.error({ error }, 'Database insert error');
    return { error: 'database_error' };
  }

  return { error: 'failed_to_generate_code' };
}

function disconnectParticipants(
  session: Session,
  reason: 'session_expired' | 'terminated' = 'terminated',
): void {
  for (const role of ['desktop', 'mobile'] as const) {
    const participant = session.participants[role];
    if (!participant) continue;
    try {
      notifyParticipant(participant, { type: reason });
      participant.socket.close();
    } catch (error) {
      logger.warn({ error, role }, 'Failed to close socket');
    }
  }
}

function endPairing(session: Session): void {
  session.ended = true;
  disconnectParticipants(session);
  activeSessions.delete(session.code);
  pendingApprovals.delete(session.code);
}

function deleteStoredPairing(code: string): ReturnType<typeof deleteSessionByCode> {
  for (const state of pendingCredentialClaims.get(code) ?? []) state.valid = false;
  const existing = pendingDeletions.get(code);
  if (existing) return existing;
  const pending = pendingRehydrations.get(code);
  if (pending) {
    pending.state.valid = false;
    pending.state.revoking = false;
  }
  const active = activeSessions.get(code);
  if (active) endPairing(active);
  const operation = deleteSessionByCode(code);
  pendingDeletions.set(code, operation);
  const clear = () => {
    if (pendingDeletions.get(code) === operation) pendingDeletions.delete(code);
  };
  void operation.then(clear, clear);
  return operation;
}

async function handleEndPairing(socket: WebSocket, correlationId: string): Promise<void> {
  metrics.recordMessage('end_pairing');
  const client = clients.get(socket);
  if (!client) return;

  logger.info(
    { correlationId, code: client.code, role: client.role },
    'Pairing ended by a participant',
  );
  const session = activeSessions.get(client.code);
  if (session) endPairing(session);

  const { error } = await deleteStoredPairing(client.code);
  if (error) logger.error({ code: client.code, error }, 'Failed to delete an ended pairing');
}

async function endRevokedPairing(session: Session): Promise<void> {
  endPairing(session);
  const { error } = await deleteStoredPairing(session.code);
  if (error) logger.error({ code: session.code, error }, 'Failed to delete a revoked pairing');
}

function endPairingsNamingDevice(deviceId: string): string[] {
  const ended: string[] = [];
  for (const session of activeSessions.values()) {
    if (!pairingDeviceIds(session.metadata).includes(deviceId)) continue;
    endPairing(session);
    ended.push(session.code);
  }
  return ended;
}

async function endPairingsDeletedElsewhere(): Promise<void> {
  const codes = [...activeSessions.keys()];
  if (codes.length === 0) return;

  const { data: stored, error } = await listStoredSessionCodes(codes);
  if (error || !stored) {
    logger.warn({ error }, 'Failed to check live pairings against the store');
    return;
  }

  const kept = new Set(stored);
  let ended = 0;
  for (const code of codes) {
    const session = activeSessions.get(code);
    if (!session || kept.has(code)) continue;
    endPairing(session);
    ended++;
  }
  if (ended > 0) logger.info({ ended }, 'Ended live pairings deleted by another instance');
}

function participantKey(code: string, role: Role): string {
  return `${code}:${role}`;
}

function displaceParticipant(session: Session, occupant: Participant, correlationId: string): void {
  logger.info(
    { correlationId, code: session.code, role: occupant.role },
    'Registration with the current credential replaced the connection holding the role',
  );
  metrics.recordError('participant_replaced');
  clients.delete(occupant.socket);
  if (session.participants[occupant.role] === occupant) delete session.participants[occupant.role];
  try {
    occupant.socket.terminate();
  } catch (error) {
    logger.warn({ error, role: occupant.role }, 'Failed to terminate a replaced connection');
  }
}

type StandingAdmission = 'active' | 'ended' | 'displaced' | 'unknown';

async function admitStanding(session: Session): Promise<StandingAdmission> {
  if (standing.mode === 'disabled') return 'active';
  if (standing.mode === 'unconfigured') return 'unknown';
  if (Date.now() - session.standing.confirmedAt < standing.recheckMs) return 'active';
  await recheckStanding([session], { urgent: true });
  if (session.ended || pendingDeletions.has(session.code) || isSessionExpired(session)) {
    return 'ended';
  }
  if (activeSessions.get(session.code) !== session) return 'displaced';
  return Date.now() - session.standing.holdSince < standing.maxStaleMs ? 'active' : 'unknown';
}

function maybeRecheckStanding(session: Session): void {
  if (standing.mode !== 'enforced' || session.standing.pending) return;
  if (Date.now() - session.standing.checkedAt < standing.recheckMs) return;
  void recheckStanding([session]);
}

function recheckLiveStanding(now: number): void {
  if (standing.mode !== 'enforced') return;
  const due = [...activeSessions.values()].filter(
    (session) =>
      (session.participants.desktop || session.participants.mobile) &&
      !session.standing.pending &&
      now - session.standing.checkedAt >= standing.recheckMs,
  );
  if (due.length > 0) void recheckStanding(due);
}

const standingQueue = createBatchQueue<Session>({
  batchSize: PAIRING_STANDING_BATCH_SIZE,
  concurrency: PAIRING_STANDING_CONCURRENCY,
  delayMs: PAIRING_STANDING_COALESCE_MS,
  jitterMs: PAIRING_STANDING_JITTER_MS,
  run: applyStanding,
  onError: (error) => logger.error({ error }, 'Pairing standing check failed unexpectedly'),
});

async function recheckStanding(
  sessions: readonly Session[],
  { urgent = false }: { urgent?: boolean } = {},
): Promise<void> {
  await Promise.all(
    sessions.map((session) => {
      if (session.standing.pending) {
        if (urgent) standingQueue.prioritize(session);
        return session.standing.pending;
      }
      const pending = standingQueue.enqueue(session, { urgent });
      session.standing.pending = pending;
      return pending;
    }),
  );
}

const standingFailureLog = new Map<
  StandingFailureReason,
  { loggedAt: number; suppressed: number }
>();

function reportStandingFailure(
  failure: Extract<StandingAnswer, { kind: 'failed' }>,
  sessions: readonly Session[],
): void {
  metrics.recordError('pairing_standing_unavailable');
  metrics.recordError(`pairing_standing_${failure.reason}`);
  const now = Date.now();
  const previous = standingFailureLog.get(failure.reason);
  if (previous && now - previous.loggedAt < PAIRING_STANDING_FAILURE_LOG_INTERVAL_MS) {
    previous.suppressed += 1;
    return;
  }
  logger.warn(
    {
      reason: failure.reason,
      status: failure.status,
      pairings: sessions.map((session) => pairingReference(session.code)),
      suppressedSinceLastLog: previous?.suppressed ?? 0,
    },
    'Pairing standing check failed',
  );
  standingFailureLog.set(failure.reason, { loggedAt: now, suppressed: 0 });
}

async function applyStanding(sessions: readonly Session[]): Promise<void> {
  try {
    const live = sessions.filter((session) => activeSessions.get(session.code) === session);
    const askedAt = Date.now();
    const queries: StandingQuery[] = [];
    for (const session of live) {
      session.standing.checkedAt = askedAt;
      const userId = pairingAccountId(session.metadata);
      if (!userId) continue;
      queries.push({
        code: session.code,
        userId,
        deviceIds: pairingDeviceIds(session.metadata),
        workspace: pairingWorkspaceSelector(session.metadata),
      });
    }
    const answer = await fetchPairingStanding(standing, queries);
    if (answer.kind === 'failed') reportStandingFailure(answer, live);
    const verdicts = answer.kind === 'answered' ? answer.verdicts : null;

    const endings: Array<ReturnType<typeof deleteStoredPairing>> = [];
    for (const session of live) {
      if (activeSessions.get(session.code) !== session) continue;
      const verdict = pairingAccountId(session.metadata)
        ? (verdicts?.get(session.code) ?? 'unknown')
        : 'ended';
      if (verdict === 'active') {
        const confirmedAt = Date.now();
        session.standing.confirmedAt = confirmedAt;
        session.standing.holdSince = confirmedAt;
        continue;
      }
      if (verdict === 'ended') {
        logger.info({ code: session.code }, 'Pairing ended: it is no longer allowed');
        metrics.recordError('pairing_standing_ended');
        endings.push(deleteStoredPairing(session.code));
        continue;
      }
      if (Date.now() - session.standing.holdSince >= standing.maxStaleMs) {
        suspendParticipants(session);
      }
    }
    for (const { error } of await Promise.all(endings)) {
      if (error) logger.error({ error }, 'Failed to delete a pairing that is no longer allowed');
    }
  } finally {
    for (const session of sessions) session.standing.pending = null;
  }
}

function suspendParticipants(session: Session): void {
  logger.warn(
    { code: session.code },
    'Disconnecting a pairing whose standing could not be confirmed in time',
  );
  for (const role of ['desktop', 'mobile'] as const) {
    const participant = session.participants[role];
    if (participant) refuseRetryably(participant.socket);
  }
}

function saveExpiry(session: Session): Promise<boolean> {
  if (session.persistedExpiresAt >= session.expiresAt) return Promise.resolve(true);
  if (session.expiryWrite) return session.expiryWrite;
  const target = session.expiresAt;
  const write = extendSessionExpiry(session.code, target)
    .then(
      ({ error }) => error === null,
      () => false,
    )
    .then((saved) => {
      session.expiryWrite = null;
      if (saved) session.persistedExpiresAt = Math.max(session.persistedExpiresAt, target);
      else metrics.recordError('pairing_expiry_unsaved');
      return saved;
    });
  session.expiryWrite = write;
  return write;
}

function saveUnsavedExpiries(): void {
  const unsaved = [...activeSessions.values()]
    .filter((session) => session.persistedExpiresAt < session.expiresAt && !session.expiryWrite)
    .slice(0, PAIRING_EXPIRY_WRITES_PER_SWEEP);
  if (unsaved.length === 0) return;
  void Promise.all(unsaved.map(saveExpiry)).then((results) => {
    const failed = results.filter((saved) => !saved).length;
    if (failed > 0) {
      logger.warn(
        { failed, attempted: unsaved.length },
        'Pairing expiries still not saved; the next sweep retries them',
      );
    }
  });
}

const pruneExpired = createExpiredPairingPruner({
  prune: deleteExpiredSessions,
  live: () => [...activeSessions.keys()],
  intervalMs: EXPIRED_PAIRING_PRUNE_INTERVAL_MS,
  graceMs: EXPIRED_PAIRING_PRUNE_GRACE_MS,
  batch: EXPIRED_PAIRING_PRUNE_BATCH,
});

async function pruneExpiredPairings(now: number): Promise<void> {
  const outcome = await pruneExpired(now);
  if (outcome.kind === 'failed') {
    logger.warn({ error: outcome.error }, 'Failed to prune expired pairings');
  } else if (outcome.kind === 'pruned' && outcome.deleted > 0) {
    logger.info({ deleted: outcome.deleted }, 'Pruned expired pairings');
  }
}

function queuePendingApproval(code: string, payload: Record<string, unknown>): void {
  let queue = pendingApprovals.get(code);
  if (!queue) {
    queue = [];
    pendingApprovals.set(code, queue);
  }

  if (queue.length >= MAX_PENDING_APPROVALS_PER_SESSION) {
    queue.shift();
  }

  queue.push({
    id: `approval_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    payload,
    queuedAt: Date.now(),
  });
}

function deliverPendingApprovals(code: string, mobileParticipant: Participant): void {
  const queue = pendingApprovals.get(code);
  if (!queue || queue.length === 0) {
    return;
  }

  const now = Date.now();
  const validApprovals = queue.filter((a) => now - a.queuedAt < PENDING_APPROVAL_TTL_MS);

  if (validApprovals.length === 0) {
    pendingApprovals.delete(code);
    return;
  }

  logger.info(
    { code, count: validApprovals.length },
    'Delivering pending approvals to reconnected mobile',
  );

  for (const approval of validApprovals) {
    notifyParticipant(mobileParticipant, {
      type: 'signal',
      from: 'desktop',
      kind: 'control',
      payload: approval.payload,
    });
  }

  pendingApprovals.delete(code);
}

function buildQrPayload(code: string): string {
  return `agiw:${code}`;
}
