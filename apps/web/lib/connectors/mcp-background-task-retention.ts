// How long the host follows and keeps a connector background task. Read by the
// poller and prune (lib/connectors/mcp-background-task-jobs.ts) and published
// in the retention matrix (lib/services/deletion-manifest.ts).

/** The longest the host follows one task, whatever TTL its server sets. */
export const MCP_TASK_HOST_MAX_LIFETIME_DAYS = 7;
/** A finished task is kept this long after its result reached a model turn. */
export const MCP_TASK_DELIVERED_RETENTION_DAYS = 14;
/** No task row, delivered or not, outlives this many days from creation. */
export const MCP_TASK_MAXIMUM_AGE_DAYS = 37;
