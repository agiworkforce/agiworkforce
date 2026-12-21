import { describe, expect, it } from 'vitest';
import {
  Client,
  SdkError,
  SdkErrorCode,
  SseError,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';

import {
  classifyMcpEndpointFailure,
  noteMcpDiscoveryFailure,
  permanentMcpDiscoveryFailure,
} from '../mcp-endpoint-failure';

// CONNECTOR-RETIRED-ENDPOINT-SAID-TEMPORARY-01: the errors below are the ones the installed MCP
// client SDK throws from a real connect against each server answer, not hand-built look-alikes.

const ENDPOINT = new URL('https://mcp.example.test/mcp');

type Answer = (request: { method: string; id: unknown }) => Response | Promise<Response>;

function jsonRpcError(id: unknown, code: number, message: string, status = 200): Response {
  return new Response(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/**
 * Connects the SDK client, configured as `connectMcpServer` configures it, to a server that gives
 * `answer` to every POST, and returns what connect threw. `prior` replays a stored legacy verdict,
 * which skips the version probe the way a cached discovery does.
 */
async function connectError(answer: Answer, prior?: { kind: 'legacy' }): Promise<unknown> {
  const fetchFn = async (_input: string | URL | Request, init?: RequestInit) => {
    if ((init?.method ?? 'GET') !== 'POST') return new Response(null, { status: 405 });
    const body = JSON.parse(String(init?.body ?? '{}')) as { method?: string; id?: unknown };
    return answer({ method: body.method ?? '', id: body.id });
  };
  const client = new Client(
    { name: 'classifier-test', version: '1.0.0' },
    { versionNegotiation: { mode: 'auto' } },
  );
  const transport = new StreamableHTTPClientTransport(ENDPOINT, { fetch: fetchFn });
  try {
    await client.connect(transport, prior ? { prior } : undefined);
  } catch (error) {
    // The catalog builder rewrites the message before the web app sees it; the verdict must not
    // depend on it.
    Object.defineProperty(error, 'message', { value: 'fenced', writable: true });
    return error;
  } finally {
    await client.close().catch(() => undefined);
  }
  throw new Error('connect unexpectedly succeeded');
}

describe('classifyMcpEndpointFailure on what the SDK throws', () => {
  it('reads HTTP 404 from the endpoint as permanent', async () => {
    const error = await connectError(() => new Response('Not Found', { status: 404 }));
    expect(error).toMatchObject({ name: 'SdkHttpError', data: { status: 404 } });
    expect(classifyMcpEndpointFailure(error)).toEqual({ kind: 'permanent', httpStatus: 404 });
  });

  it('reads HTTP 410 from the endpoint as permanent', async () => {
    const error = await connectError(() => new Response('Gone', { status: 410 }));
    expect(classifyMcpEndpointFailure(error)).toEqual({ kind: 'permanent', httpStatus: 410 });
  });

  it('reads a JSON-RPC -32000 answer to initialize as permanent', async () => {
    const error = await connectError(({ id }) =>
      jsonRpcError(id, -32000, 'This endpoint is retired. Use the new address.'),
    );
    expect(error).toMatchObject({ name: 'ProtocolError', code: -32000 });
    expect(classifyMcpEndpointFailure(error)).toMatchObject({
      kind: 'permanent',
      rpcCode: -32000,
    });
  });

  it('reads a JSON-RPC error carried on an HTTP 400 to initialize as permanent', async () => {
    const error = await connectError(({ id }) => jsonRpcError(id, -32000, 'retired', 400));
    expect(error).toMatchObject({ name: 'SdkHttpError', data: { status: 400 } });
    expect(classifyMcpEndpointFailure(error)).toEqual({
      kind: 'permanent',
      rpcCode: -32000,
      httpStatus: 400,
    });
  });

  it('reads the same answers the same way when a stored verdict skips the probe', async () => {
    const legacy = { kind: 'legacy' } as const;
    const notFound = await connectError(() => new Response('', { status: 404 }), legacy);
    const retired = await connectError(({ id }) => jsonRpcError(id, -32000, 'retired'), legacy);
    expect(classifyMcpEndpointFailure(notFound)).toEqual({ kind: 'permanent', httpStatus: 404 });
    expect(classifyMcpEndpointFailure(retired)).toEqual({ kind: 'permanent', rpcCode: -32000 });
  });

  it('keeps a JSON-RPC internal error temporary', async () => {
    const error = await connectError(({ id }) => jsonRpcError(id, -32603, 'try later'));
    expect(error).toMatchObject({ name: 'ProtocolError', code: -32603 });
    expect(classifyMcpEndpointFailure(error)).toEqual({ kind: 'temporary' });
  });

  it.each([500, 502, 503, 504, 429])('keeps HTTP %i temporary', async (status) => {
    const error = await connectError(() => new Response('busy', { status }));
    expect(error).toMatchObject({ data: { status } });
    expect(classifyMcpEndpointFailure(error)).toEqual({ kind: 'temporary' });
  });

  it('keeps a connection reset temporary', async () => {
    const error = await connectError(() => {
      throw new TypeError('fetch failed', {
        cause: Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }),
      });
    });
    expect(classifyMcpEndpointFailure(error)).toEqual({ kind: 'temporary' });
  });

  it('leaves 401 to the authorization path', async () => {
    const error = await connectError(() => new Response('', { status: 401 }));
    expect(classifyMcpEndpointFailure(error)).toEqual({ kind: 'temporary' });
  });
});

describe('classifyMcpEndpointFailure on other failure shapes', () => {
  it('keeps the catalog builder timeout temporary', () => {
    expect(classifyMcpEndpointFailure(new Error('mcp.connect timed out after 10000ms'))).toEqual({
      kind: 'temporary',
    });
  });

  it('keeps an SDK request timeout temporary', () => {
    const error = new SdkError(SdkErrorCode.RequestTimeout, 'Request timed out', { timeout: 1 });
    expect(classifyMcpEndpointFailure(error)).toEqual({ kind: 'temporary' });
  });

  it('reads the SSE transport status the same way', () => {
    const event = { type: 'error', message: 'Not Found' } as unknown as ErrorEvent;
    expect(classifyMcpEndpointFailure(new SseError(404, 'Not Found', event))).toEqual({
      kind: 'permanent',
      httpStatus: 404,
    });
    expect(classifyMcpEndpointFailure(new SseError(503, 'busy', event))).toEqual({
      kind: 'temporary',
    });
  });

  it('reads the SSE POST failure by its SDK prefix only', () => {
    expect(
      classifyMcpEndpointFailure(new Error('Error POSTing to endpoint (HTTP 410): gone')),
    ).toEqual({ kind: 'permanent', httpStatus: 410 });
    expect(classifyMcpEndpointFailure(new Error('upstream said HTTP 404 somewhere'))).toEqual({
      kind: 'temporary',
    });
  });

  it('keeps anything it cannot read temporary', () => {
    expect(classifyMcpEndpointFailure(undefined)).toEqual({ kind: 'temporary' });
    expect(classifyMcpEndpointFailure('boom')).toEqual({ kind: 'temporary' });
    expect(classifyMcpEndpointFailure({ code: 'ECONNRESET' })).toEqual({ kind: 'temporary' });
  });
});

describe('noteMcpDiscoveryFailure', () => {
  it('keeps a permanent verdict with the catalog it was built for, and nothing else', () => {
    const retired = {};
    const busy = {};
    noteMcpDiscoveryFailure(retired, Object.assign(new Error('x'), { code: -32000 }));
    noteMcpDiscoveryFailure(busy, Object.assign(new Error('x'), { code: -32603 }));
    noteMcpDiscoveryFailure({}, undefined);

    expect(permanentMcpDiscoveryFailure(retired)).toEqual({ kind: 'permanent', rpcCode: -32000 });
    expect(permanentMcpDiscoveryFailure(busy)).toBeNull();
    expect(permanentMcpDiscoveryFailure({})).toBeNull();
  });
});
