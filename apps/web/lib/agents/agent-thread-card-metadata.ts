import { AgentThreadCardSchema, type AgentThreadCard } from '@agiworkforce/cloud-contracts';

/**
 * The message metadata key a thread card is stored under: the message's
 * `metadata[AGENT_THREAD_CARD_METADATA_KEY]` is one `AgentThreadCard`. Writing
 * is `postAgentThreadCard`'s alone; a surface that renders the thread reads a
 * card back with `readAgentThreadCard`.
 */
export const AGENT_THREAD_CARD_METADATA_KEY = 'agentThreadCard';

/** The card a message carries, or null for any other message or a malformed card. */
export function readAgentThreadCard(metadata: unknown): AgentThreadCard | null {
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) return null;
  const parsed = AgentThreadCardSchema.safeParse(
    (metadata as Record<string, unknown>)[AGENT_THREAD_CARD_METADATA_KEY],
  );
  return parsed.success ? parsed.data : null;
}
