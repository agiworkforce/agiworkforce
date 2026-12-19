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
  return `mcp-task:${taskId}`;
}
