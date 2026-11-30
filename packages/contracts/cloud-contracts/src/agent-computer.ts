import { z } from 'zod';

/**
 * What a client sends to an agent's cloud computer and to its memory, and what
 * the live view returns. The routes validate with these and the apps parse
 * with them, so the two sides cannot drift.
 */

// Recreate throws away the home: open tabs, sign-ins and every file in it. The
// page names that loss and the person confirms it before this is sent.
export const AgentComputerActionRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('wake') }).strict(),
  z.object({ action: z.literal('sleep') }).strict(),
  z.object({ action: z.literal('recreate'), confirmLoss: z.literal(true) }).strict(),
]);
export type AgentComputerActionRequest = z.infer<typeof AgentComputerActionRequestSchema>;

/**
 * While the person holds the cloud computer the page sends `wake` on this
 * interval, and each one renews a lease of this length. A lease that lapses
 * (a closed tab, a crash, a lost network) returns control to the agent on the
 * server's next sweep, so the agent is never left waiting on a person who has
 * gone. The window holds three beats, and sits inside the five idle minutes
 * after which the computer pauses.
 */
export const AGENT_COMPUTER_WAKE_INTERVAL_MS = 30_000;
export const AGENT_COMPUTER_CONTROL_LEASE_MS = 3 * AGENT_COMPUTER_WAKE_INTERVAL_MS;

export const AgentComputerControlRequestSchema = z
  .object({ action: z.enum(['take', 'return']) })
  .strict();
export type AgentComputerControlRequest = z.infer<typeof AgentComputerControlRequestSchema>;

export const AgentComputerControlSchema = z.object({
  holder: z.enum(['agent', 'person']),
  epoch: z.number().int(),
});
export type AgentComputerControl = z.infer<typeof AgentComputerControlSchema>;

export const AgentComputerStreamSchema = z.object({
  websocketUrl: z.string(),
  password: z.string(),
  viewOnly: z.boolean(),
});
export type AgentComputerStream = z.infer<typeof AgentComputerStreamSchema>;

/**
 * What the server did about the run waiting for control to come back, in the
 * answer to a return: `started` and `resuming` mean the agent is carrying on,
 * `not-started` that it is not and the person must write to it, `none` that
 * nothing was owed (control was not taken, or the turn already started).
 */
export const AgentComputerContinuationSchema = z.enum([
  'none',
  'started',
  'resuming',
  'not-started',
]);
export type AgentComputerContinuation = z.infer<typeof AgentComputerContinuationSchema>;

/** The answer to opening the live view, and to taking or returning control. */
export const AgentComputerViewResponseSchema = z.object({
  control: AgentComputerControlSchema,
  stream: AgentComputerStreamSchema,
  continuation: AgentComputerContinuationSchema.optional(),
});
export type AgentComputerViewResponse = z.infer<typeof AgentComputerViewResponseSchema>;

export const AGENT_MEMORY_MAX_PAGE_SIZE = 100;

export const AgentMemoryListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(AGENT_MEMORY_MAX_PAGE_SIZE).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});
export type AgentMemoryListQuery = z.infer<typeof AgentMemoryListQuerySchema>;

export const AGENT_MEMORY_DELETE_MESSAGE =
  'Name one memory with id, or every memory with all=true.';

export const AgentMemoryDeleteQuerySchema = z
  .object({
    id: z.string().uuid().optional(),
    all: z.literal('true').optional(),
  })
  .refine((query) => (query.id === undefined) !== (query.all === undefined), {
    message: AGENT_MEMORY_DELETE_MESSAGE,
  });
export type AgentMemoryDeleteQuery = z.infer<typeof AgentMemoryDeleteQuerySchema>;

export const AgentMemoryEntrySchema = z.object({
  id: z.string().uuid(),
  content: z.string(),
  category: z.string().nullable(),
  source: z.string().nullable(),
  pinned: z.boolean(),
  sourceConversationId: z.string().nullable(),
  sourceConversationTitle: z.string().nullable(),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AgentMemoryEntry = z.infer<typeof AgentMemoryEntrySchema>;

/** One page of an agent's memory with the person's two switches for that agent. */
export const AgentMemoryListResponseSchema = z.object({
  memories: z.array(AgentMemoryEntrySchema),
  hasMore: z.boolean(),
  memoryEnabled: z.boolean(),
  usesAccountMemory: z.boolean(),
});
export type AgentMemoryListResponse = z.infer<typeof AgentMemoryListResponseSchema>;

export const AgentMemoryDeleteResultSchema = z.object({ deleted: z.number().int().min(0) });
export type AgentMemoryDeleteResult = z.infer<typeof AgentMemoryDeleteResultSchema>;
