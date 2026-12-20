import { ProtocolError, type Client, type RequestOptions } from '@modelcontextprotocol/client';
import {
  CancelTaskResultV2Schema,
  CreateTaskResultV2Schema,
  GetTaskResultV2Schema,
  hasTaskServerCapabilityV2,
  TASKS_EXTENSION_ID_V2,
  UpdateTaskResultV2Schema,
  type CancelTaskResultV2,
  type CreateTaskResultV2,
  type GetTaskResultV2,
  type UpdateTaskResultV2,
} from '@modelcontextprotocol/ext-tasks/core/v2';

export const MCP_TASKS_EXTENSION_ID = TASKS_EXTENSION_ID_V2;

export function parseCreateTaskResult(value: unknown): CreateTaskResultV2 | undefined {
  const parsed = CreateTaskResultV2Schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

export function serverSupportsTasks(capabilities: Record<string, unknown>): boolean {
  return hasTaskServerCapabilityV2(capabilities);
}

/**
 * The SDK's 2026-07-28 codec accepts a `complete` result and hands the request
 * its body with `resultType` removed, while the ext-tasks V2 schemas require
 * `resultType: "complete"`. Every task result reached through the SDK client
 * is therefore complete by the time it is read: the marker is put back before
 * the V2 schema checks the rest.
 */
function decodedByCodec<T>(schema: {
  safeParse(value: unknown): { success: true; data: T } | { success: false; error: unknown };
}) {
  return {
    '~standard': {
      version: 1 as const,
      vendor: 'agiworkforce-mcp',
      types: undefined as unknown as { input: unknown; output: T },
      validate(value: unknown) {
        const body =
          value !== null && typeof value === 'object' && !Array.isArray(value)
            ? { resultType: 'complete', ...(value as Record<string, unknown>) }
            : value;
        const parsed = schema.safeParse(body);
        return parsed.success
          ? { value: parsed.data }
          : { issues: [{ message: String(parsed.error) }] };
      },
    },
  };
}

export async function getTask(
  client: Client,
  taskId: string,
  options?: RequestOptions,
): Promise<GetTaskResultV2> {
  return client.request(
    { method: 'tasks/get', params: { taskId } },
    decodedByCodec<GetTaskResultV2>(GetTaskResultV2Schema),
    options,
  );
}

export async function updateTask(
  client: Client,
  taskId: string,
  inputResponses: Record<string, unknown>,
  options?: RequestOptions,
): Promise<UpdateTaskResultV2> {
  return client.request(
    { method: 'tasks/update', params: { taskId, inputResponses } },
    decodedByCodec<UpdateTaskResultV2>(UpdateTaskResultV2Schema),
    options,
  );
}

export async function cancelTask(
  client: Client,
  taskId: string,
  options?: RequestOptions,
): Promise<CancelTaskResultV2> {
  return client.request(
    { method: 'tasks/cancel', params: { taskId } },
    decodedByCodec<CancelTaskResultV2>(CancelTaskResultV2Schema),
    options,
  );
}

export type {
  CancelTaskResultV2 as McpCancelTaskResult,
  CreateTaskResultV2 as McpCreateTaskResult,
  GetTaskResultV2 as McpGetTaskResult,
  UpdateTaskResultV2 as McpUpdateTaskResult,
};

const PROTOCOL_VERSION_META = 'io.modelcontextprotocol/protocolVersion';
const CLIENT_INFO_META = 'io.modelcontextprotocol/clientInfo';
const CLIENT_CAPABILITIES_META = 'io.modelcontextprotocol/clientCapabilities';
const TASK_CALL_TIMEOUT_MS = 60_000;

interface JsonRpcReply {
  jsonrpc: '2.0';
  id: string;
  result?: Record<string, unknown>;
  error?: { code: number; message: string; data?: unknown };
}

/**
 * The host-owned request path the Tasks extension needs. The SDK client's
 * 2026-07-28 codec accepts only `complete` and `input_required` results, so a
 * tools/call a server answers with `resultType: "task"` is refused there and
 * the task would be lost. ext-tasks leaves this to the host ("Host-owned
 * request coordinator used when SDK wire codecs reject V2 task traffic"): the
 * call goes out on the SDK's own transport (its auth, headers and stream
 * parsing) with the per-request envelope, and its reply is taken before the
 * SDK's router sees it. The raw result is returned as the server sent it.
 */
export function createTaskAwareToolCaller(
  client: Client,
  identity: {
    clientInfo: { name: string; version: string };
    clientCapabilities: Record<string, unknown>;
  },
): (
  params: { name: string; arguments: Record<string, unknown> },
  options?: { signal?: AbortSignal },
) => Promise<Record<string, unknown>> {
  const pending = new Map<
    string,
    { resolve: (reply: JsonRpcReply) => void; reject: (error: unknown) => void }
  >();
  let routed = false;
  let sequence = 0;

  function route(): void {
    if (routed) return;
    const transport = client.transport;
    if (!transport) throw new Error('The MCP client is not connected.');
    const sdkOnMessage = transport.onmessage;
    transport.onmessage = (message, extra) => {
      const reply = message as Partial<JsonRpcReply>;
      if (
        typeof reply.id === 'string' &&
        pending.has(reply.id) &&
        ('result' in reply || 'error' in reply)
      ) {
        const waiter = pending.get(reply.id)!;
        pending.delete(reply.id);
        waiter.resolve(reply as JsonRpcReply);
        return;
      }
      sdkOnMessage?.call(transport, message, extra);
    };
    routed = true;
  }

  return async (params, options) => {
    route();
    const transport = client.transport!;
    sequence += 1;
    const id = `agi-task-call-${sequence}-${Date.now()}`;
    const protocolVersion = client.getNegotiatedProtocolVersion();
    if (!protocolVersion) throw new Error('The MCP client has no negotiated protocol version.');
    const reply = await new Promise<JsonRpcReply>((resolve, reject) => {
      const signal = options?.signal;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(
          new Error(`The MCP server did not answer tools/call within ${TASK_CALL_TIMEOUT_MS} ms.`),
        );
      }, TASK_CALL_TIMEOUT_MS);
      const settle = {
        resolve: (value: JsonRpcReply) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error: unknown) => {
          clearTimeout(timer);
          reject(error);
        },
      };
      if (signal?.aborted) {
        settle.reject(signal.reason);
        return;
      }
      signal?.addEventListener(
        'abort',
        () => {
          pending.delete(id);
          settle.reject(signal.reason);
        },
        { once: true },
      );
      pending.set(id, settle);
      transport
        .send({
          jsonrpc: '2.0',
          id,
          method: 'tools/call',
          params: {
            ...params,
            _meta: {
              [PROTOCOL_VERSION_META]: protocolVersion,
              [CLIENT_INFO_META]: identity.clientInfo,
              [CLIENT_CAPABILITIES_META]: identity.clientCapabilities,
            },
          },
        } as never)
        .catch((error: unknown) => {
          pending.delete(id);
          settle.reject(error);
        });
    });
    if (reply.error) {
      throw new ProtocolError(reply.error.code, reply.error.message, reply.error.data);
    }
    return reply.result ?? {};
  };
}
