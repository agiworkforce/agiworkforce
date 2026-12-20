/**
 * Whether an MCP server that failed discovery is down for a moment or has answered, for good,
 * that it will not speak the protocol at the address we call. Only the second needs a change on
 * our side (a moved or retired endpoint), so only the second may stop telling the person to try
 * again.
 *
 * The verdict reads the shapes the MCP client SDK throws, never the server's prose: an HTTP
 * status, or a JSON-RPC error code the server sent. Anything this cannot read stays temporary,
 * so an unfamiliar failure is never presented as broken for good.
 */

/** The `details.reason` the capabilities route sends, and the Settings panels read. */
export const CONNECTOR_NEEDS_UPDATE_REASON = 'connector_needs_update';

/** The one wording of this state, sent by the route and shown by every panel. */
export const CONNECTOR_NEEDS_UPDATE_COPY =
  'This connector needs an update from us. It will work again once that is done, with no need to retry.';

export type McpEndpointFailure =
  { kind: 'temporary' } | { kind: 'permanent'; httpStatus?: number; rpcCode?: number };

export type PermanentMcpEndpointFailure = Extract<McpEndpointFailure, { kind: 'permanent' }>;

const TEMPORARY: McpEndpointFailure = { kind: 'temporary' };

/** The address answers, and says nothing lives there any more. */
const PERMANENT_HTTP_STATUSES: ReadonlySet<number> = new Set([404, 410]);

/**
 * JSON-RPC codes that describe the server failing inside or running out of time, which a later
 * attempt can get past. Every other code the server sends is a refusal of the request itself.
 * -32000 (implementation-defined server error) is deliberately not here: a retired endpoint
 * answers with it.
 */
const TEMPORARY_RPC_CODES: ReadonlySet<number> = new Set([
  -32603, // Internal error
  -32001, // Request timed out, as servers built on the 2025 SDKs send it
]);

/** Answered by the authorization path, which owns reconnect prompts. */
const AUTH_HTTP_STATUSES: ReadonlySet<number> = new Set([401, 403]);

/** Statuses that say "later", whatever JSON-RPC body comes with them. */
const RETRY_LATER_HTTP_STATUSES: ReadonlySet<number> = new Set([408, 425, 429]);

/** The SSE transport's POST failure is a plain Error; this prefix is SDK-authored. */
const SSE_POST_FAILURE = /^Error POSTing to endpoint \(HTTP (\d{3})\)/;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function isHttpStatus(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 599;
}

function httpVerdict(status: number): McpEndpointFailure {
  return PERMANENT_HTTP_STATUSES.has(status)
    ? { kind: 'permanent', httpStatus: status }
    : TEMPORARY;
}

function rpcVerdict(code: number, httpStatus?: number): McpEndpointFailure {
  if (TEMPORARY_RPC_CODES.has(code)) return TEMPORARY;
  return { kind: 'permanent', rpcCode: code, ...(httpStatus === undefined ? {} : { httpStatus }) };
}

/** The `error.code` of a JSON-RPC error response body, read as structure only. */
function jsonRpcErrorCode(body: unknown): number | null {
  if (typeof body !== 'string' || body.length === 0) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  const code = asRecord(asRecord(parsed)?.['error'])?.['code'];
  return typeof code === 'number' && Number.isInteger(code) && code < 0 ? code : null;
}

export function classifyMcpEndpointFailure(error: unknown): McpEndpointFailure {
  const record = asRecord(error);
  if (!record) return TEMPORARY;

  // A negative code is a JSON-RPC error the server sent (the SDK's ProtocolError); a positive
  // one is the HTTP status the SSE transport carries on its SseError.
  const code = record['code'];
  if (typeof code === 'number' && Number.isInteger(code)) {
    if (code < 0) return rpcVerdict(code);
    return isHttpStatus(code) ? httpVerdict(code) : TEMPORARY;
  }

  // The Streamable HTTP transport's SdkHttpError carries the status in `data`, with the body
  // beside it; a legacy server can refuse `initialize` with a 4xx whose body is a JSON-RPC error.
  const data = asRecord(record['data']);
  const status = data?.['status'];
  if (isHttpStatus(status)) {
    if (PERMANENT_HTTP_STATUSES.has(status)) return httpVerdict(status);
    if (status < 400 || status >= 500) return TEMPORARY;
    if (AUTH_HTTP_STATUSES.has(status) || RETRY_LATER_HTTP_STATUSES.has(status)) return TEMPORARY;
    const rpcCode = jsonRpcErrorCode(data?.['text']);
    return rpcCode === null ? TEMPORARY : rpcVerdict(rpcCode, status);
  }

  const message = record['message'];
  if (typeof message === 'string') {
    const match = SSE_POST_FAILURE.exec(message);
    if (match) return httpVerdict(Number(match[1]));
  }
  return TEMPORARY;
}

const permanentDiscoveryFailures = new WeakMap<object, PermanentMcpEndpointFailure>();

/**
 * Keeps a permanent discovery failure with the catalog that carries it, so a request served from
 * the catalog cache gets the same answer as the one that built it.
 */
export function noteMcpDiscoveryFailure(catalog: object, connectionError: unknown): void {
  if (connectionError === undefined) return;
  const failure = classifyMcpEndpointFailure(connectionError);
  if (failure.kind === 'permanent') permanentDiscoveryFailures.set(catalog, failure);
}

export function permanentMcpDiscoveryFailure(catalog: object): PermanentMcpEndpointFailure | null {
  return permanentDiscoveryFailures.get(catalog) ?? null;
}

/**
 * The server at an address we supplied answered and refused the protocol for good; see the
 * module comment.
 */
export class ConnectorNeedsUpdateError extends Error {
  constructor(readonly failure: PermanentMcpEndpointFailure) {
    super(CONNECTOR_NEEDS_UPDATE_COPY);
    this.name = 'ConnectorNeedsUpdateError';
  }
}
