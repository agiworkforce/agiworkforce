import { stripTrailingSlashes } from '@agiworkforce/types';
import { z } from 'zod';

/**
 * A connector tool call that the remote MCP server chose to run as a task
 * (extension `io.modelcontextprotocol/tasks`, specification 2026-07-28), as the
 * host tracks it until its result reaches the conversation.
 *
 * The first five statuses are the server's own. `expired` is a task whose TTL
 * passed or that the server no longer knows (`-32602`); `lost` is one the host
 * stopped tracking after repeated poll failures. Both are terminal on the host.
 */
export const MCP_BACKGROUND_TASK_STATUSES = [
  'working',
  'input_required',
  'completed',
  'failed',
  'cancelled',
  'expired',
  'lost',
] as const;
export type McpBackgroundTaskStatus = (typeof MCP_BACKGROUND_TASK_STATUSES)[number];

export const MCP_BACKGROUND_TASK_TERMINAL_STATUSES: readonly McpBackgroundTaskStatus[] = [
  'completed',
  'failed',
  'cancelled',
  'expired',
  'lost',
];

export function isTerminalMcpBackgroundTaskStatus(status: McpBackgroundTaskStatus): boolean {
  return MCP_BACKGROUND_TASK_TERMINAL_STATUSES.includes(status);
}

export const McpBackgroundTaskSchema = z.object({
  id: z.string().uuid(),
  conversationId: z.string().nullable(),
  toolCallId: z.string(),
  connectorId: z.string(),
  toolName: z.string(),
  status: z.enum(MCP_BACKGROUND_TASK_STATUSES),
  /** Written by the remote server: show it as the server's words, never as ours. */
  statusMessage: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** When the result was handed to a model turn; null while it waits for one. */
  deliveredAt: z.string().nullable(),
  cancelRequestedAt: z.string().nullable(),
});
export type McpBackgroundTask = z.infer<typeof McpBackgroundTaskSchema>;

export const ListMcpBackgroundTasksResponseSchema = z.object({
  tasks: z.array(McpBackgroundTaskSchema),
});
export type ListMcpBackgroundTasksResponse = z.infer<typeof ListMcpBackgroundTasksResponseSchema>;

export const CancelMcpBackgroundTaskResponseSchema = z.object({
  task: McpBackgroundTaskSchema,
});
export type CancelMcpBackgroundTaskResponse = z.infer<typeof CancelMcpBackgroundTaskResponseSchema>;

export const MCP_BACKGROUND_TASKS_PATH = '/api/llm/v1/mcp-tasks';

export function mcpBackgroundTasksPath(conversationId: string): string {
  return `${MCP_BACKGROUND_TASKS_PATH}?${new URLSearchParams({ conversationId }).toString()}`;
}

export function mcpBackgroundTaskCancelPath(taskId: string): string {
  return `${MCP_BACKGROUND_TASKS_PATH}/${encodeURIComponent(taskId)}/cancel`;
}

/**
 * The progress row a turn's event stream carries for one background task, so
 * every client that renders `progress-update` shows it without a new event type.
 */
export function mcpBackgroundTaskProgressId(taskId: string): string {
  return `${MCP_BACKGROUND_TASK_PROGRESS_PREFIX}${taskId}`;
}

export const MCP_BACKGROUND_TASK_PROGRESS_PREFIX = 'mcp-task:';

/** The background task a progress row names, or null for any other row. */
export function parseMcpBackgroundTaskProgressId(progressId: string): string | null {
  if (!progressId.startsWith(MCP_BACKGROUND_TASK_PROGRESS_PREFIX)) return null;
  const parsed = z
    .string()
    .uuid()
    .safeParse(progressId.slice(MCP_BACKGROUND_TASK_PROGRESS_PREFIX.length));
  return parsed.success ? parsed.data : null;
}

/** The host's own words for a task's state; the server's status message is shown apart. */
export const MCP_BACKGROUND_TASK_STATUS_LABELS: Readonly<Record<McpBackgroundTaskStatus, string>> =
  {
    working: 'Running in the background',
    input_required: 'Waiting at the connector for input',
    completed: 'Finished',
    failed: 'Failed',
    cancelled: 'Cancelled',
    expired: 'Expired before it finished',
    lost: 'Stopped: the connector stopped answering',
  };

export type McpBackgroundTasksFetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface McpBackgroundTasksClientOptions {
  fetch: McpBackgroundTasksFetch;
  /** Prepended to the path; empty for a same-origin page. */
  baseUrl?: string;
  /** Authentication and anti-forgery headers for a write, as the surface sends them. */
  headers?: () => Record<string, string> | Promise<Record<string, string>>;
}

export interface McpBackgroundTasksClient {
  list(conversationId: string, signal?: AbortSignal): Promise<McpBackgroundTask[]>;
  cancel(taskId: string): Promise<McpBackgroundTask>;
}

/** The status list and cancel for any surface that shows the hosted chat. */
export function createMcpBackgroundTasksClient(
  options: McpBackgroundTasksClientOptions,
): McpBackgroundTasksClient {
  const base = stripTrailingSlashes(options.baseUrl ?? '');
  const headers = async () => (options.headers ? await options.headers() : {});
  return {
    async list(conversationId, signal) {
      const response = await options.fetch(`${base}${mcpBackgroundTasksPath(conversationId)}`, {
        credentials: 'include',
        cache: 'no-store',
        headers: await headers(),
        ...(signal ? { signal } : {}),
      });
      if (!response.ok) throw new Error(`Background tasks could not be read (${response.status})`);
      return ListMcpBackgroundTasksResponseSchema.parse(await response.json()).tasks;
    },
    async cancel(taskId) {
      const response = await options.fetch(`${base}${mcpBackgroundTaskCancelPath(taskId)}`, {
        method: 'POST',
        credentials: 'include',
        headers: await headers(),
      });
      if (!response.ok)
        throw new Error(`The background task was not cancelled (${response.status})`);
      return CancelMcpBackgroundTaskResponseSchema.parse(await response.json()).task;
    },
  };
}
