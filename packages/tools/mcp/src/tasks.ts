import type { Client, RequestOptions } from '@modelcontextprotocol/client';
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

/**
 * Lets a task reply to tools/call through the SDK client. Its 2026-07-28
 * codec accepts only `complete` and `input_required` results, so a server that
 * answers the declared Tasks extension with `resultType: "task"` would have
 * the call rejected and the task orphaned at the server. ext-tasks leaves this
 * to the host. The bridge watches the SDK's own transport: a task reply to a
 * tools/call the SDK sent is handed on as an empty complete result carrying
 * the task under a key made for this connection, which a server cannot guess
 * or forge. Everything else (timeouts, cancellation, input_required
 * fulfilment, result validation) stays the SDK's.
 *
 * Returns the reader for a call's result, or undefined when the client has
 * no transport to watch.
 */
const ABANDONED_CALLS_KEPT = 64;

export function bridgeTaskResults(
  client: Client,
): ((result: unknown) => CreateTaskResultV2 | undefined) | undefined {
  const transport = client.transport;
  if (!transport) return undefined;
  const key = `agiworkforce/task-${crypto.randomUUID()}`;
  const toolCalls = new Set<string | number>();
  // Calls given up on before a reply: a late task reply to one of these is
  // cancelled at the server. Capped (oldest dropped) because only a reply that
  // trails its abort closely is worth catching, and only ids this bridge sent.
  const abandoned = new Set<string | number>();
  const abandon = (id: string | number) => {
    if (!toolCalls.delete(id)) return;
    abandoned.add(id);
    if (abandoned.size > ABANDONED_CALLS_KEPT) {
      abandoned.delete(abandoned.values().next().value as string | number);
    }
  };
  const send = transport.send.bind(transport);
  transport.send = (message, options) => {
    const request = message as {
      id?: string | number;
      method?: unknown;
      params?: { requestId?: string | number };
    };
    if (request.method === 'notifications/cancelled' && request.params?.requestId !== undefined) {
      abandon(request.params.requestId);
    }
    if (request.id === undefined || request.method !== 'tools/call') return send(message, options);
    // A call that ends without a reply (abort, timeout, failed send) is
    // forgotten, so the set holds only calls still waiting.
    const id = request.id;
    toolCalls.add(id);
    options?.requestSignal?.addEventListener('abort', () => abandon(id), { once: true });
    return send(message, options).catch((error: unknown) => {
      abandon(id);
      throw error;
    });
  };
  const sdkOnClose = transport.onclose;
  transport.onclose = () => {
    toolCalls.clear();
    abandoned.clear();
    sdkOnClose?.call(transport);
  };
  const sdkOnMessage = transport.onmessage;
  transport.onmessage = (message, extra) => {
    const reply = message as { id?: string | number; method?: unknown; result?: unknown };
    // Only a response (no method) answers a call; a server request reusing
    // a pending id must not take the call's place.
    if (reply.method === undefined && reply.id !== undefined && toolCalls.delete(reply.id)) {
      const task = parseCreateTaskResult(reply.result);
      if (task) {
        sdkOnMessage?.call(
          transport,
          {
            jsonrpc: '2.0',
            id: reply.id,
            // A carrier, never shown: connect.ts reads the task by key before
            // anything else. isError keeps the SDK from applying a tool's
            // output schema to it (Client.callTool skips the check for errors).
            result: { resultType: 'complete', content: [], isError: true, _meta: { [key]: task } },
          } as unknown as typeof message,
          extra,
        );
        return;
      }
    }
    if (reply.method === undefined && reply.id !== undefined && abandoned.delete(reply.id)) {
      const task = parseCreateTaskResult(reply.result);
      // Best effort and not awaited: the reply below must reach the SDK
      // whatever happens to the cancel.
      if (task) {
        try {
          cancelTask(client, task.taskId).catch(() => undefined);
        } catch {
          // The client could not even start the request; the server's TTL ends the task.
        }
      }
    }
    sdkOnMessage?.call(transport, message, extra);
  };
  return (result) => {
    const meta = (result as { _meta?: Record<string, unknown> } | null)?._meta;
    return meta && Object.hasOwn(meta, key) ? parseCreateTaskResult(meta[key]) : undefined;
  };
}
