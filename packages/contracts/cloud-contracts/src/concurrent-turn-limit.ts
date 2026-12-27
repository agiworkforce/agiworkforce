import { z } from 'zod';

/** The plan's answers at a time are taken by other answers of the account. */
export const CONCURRENT_TURN_LIMIT_CODE = 'concurrent_turn_limit_reached';

/** `error.running_chat` of that refusal: a chat whose answer takes one, to open and stop it in. */
export const RunningChatWireSchema = z.object({
  conversation_id: z.string().uuid(),
  title: z.string().nullable(),
});
export type RunningChatWire = z.infer<typeof RunningChatWireSchema>;

export interface RunningChatReference {
  conversationId: string;
}

/** Reads it from the `error` object of a refusal. */
export function readRunningChat(error: unknown): RunningChatReference | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const parsed = RunningChatWireSchema.safeParse(
    (error as { running_chat?: unknown }).running_chat,
  );
  return parsed.success ? { conversationId: parsed.data.conversation_id } : undefined;
}
