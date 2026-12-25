import { ADULT_ELIGIBILITY_ERROR_CODES } from '@agiworkforce/cloud-contracts';
import { z } from 'zod';

export const GUEST_CHAT_PATH = '/api/llm/v1/chat/completions/guest';

export const GUEST_CHAT_REMAINING_HEADER = 'x-guest-messages-remaining';
export const GUEST_CHAT_LIMIT_HEADER = 'x-guest-messages-limit';
export const GUEST_CHAT_RESET_HEADER = 'x-guest-messages-reset';

export const GUEST_CHAT_ERROR_CODES = {
  unavailable: 'guest_chat_unavailable',
  limitReached: 'guest_limit_reached',
  capacityReached: 'guest_capacity_reached',
  admissionUnavailable: 'guest_admission_unavailable',
  textOnly: 'guest_text_only',
  contentPolicy: 'content_policy_violation',
  upstream: 'guest_upstream_error',
  ageConfirmationRequired: ADULT_ELIGIBILITY_ERROR_CODES.confirmationRequired,
} as const;

export type GuestChatErrorCode =
  (typeof GUEST_CHAT_ERROR_CODES)[keyof typeof GUEST_CHAT_ERROR_CODES];

interface GuestChatTextLimits {
  maxMessages: number;
  maxMessageChars: number;
  maxHistoryChars: number;
}

function newestWithinHistory<T extends { role: string; content: string }>(
  messages: T[],
  maxChars: number,
): T[] {
  let start = messages.length - 1;
  let total = messages[start]?.content.length ?? 0;
  while (start > 0 && total + messages[start - 1]!.content.length <= maxChars) {
    start -= 1;
    total += messages[start]!.content.length;
  }
  while (start < messages.length - 1 && messages[start]!.role !== 'user') start += 1;
  return messages.slice(start);
}

export function guestChatRequestSchema(limits: GuestChatTextLimits) {
  const replyChars = Math.max(limits.maxMessageChars, limits.maxHistoryChars);
  return z
    .object({
      messages: z
        .array(
          z
            .object({
              role: z.enum(['user', 'assistant']),
              content: z.string().trim().min(1).max(replyChars),
            })
            .strict()
            .refine(
              (message) =>
                message.role !== 'user' || message.content.length <= limits.maxMessageChars,
              { message: 'A visitor’s message is too long.' },
            ),
        )
        .min(1)
        .max(limits.maxMessages)
        .refine((messages) => messages.at(-1)?.role === 'user', {
          message: 'The last message must be the visitor’s.',
        })
        // The accepted body is bounded here; what reaches the model is bounded by the trim below.
        .refine(
          (messages) =>
            messages.reduce((total, message) => total + message.content.length, 0) <=
            limits.maxMessages * limits.maxMessageChars,
          { message: 'The conversation is too long.' },
        )
        .transform((messages) => newestWithinHistory(messages, limits.maxHistoryChars)),
      ageCheckedAgainst: z.number().optional().catch(undefined),
    })
    .strict();
}

export type GuestChatRequest = z.infer<ReturnType<typeof guestChatRequestSchema>>;

export interface GuestChatStatus {
  available: boolean;
  dailyLimit: number;
  remaining: number | null;
  resetAt: string | null;
  signInPath: string;
  signUpPath: string;
}

export interface GuestChatErrorBody {
  error: {
    code: GuestChatErrorCode;
    message: string;
    dailyLimit?: number;
    resetAt?: string;
    signInPath?: string;
  };
}
