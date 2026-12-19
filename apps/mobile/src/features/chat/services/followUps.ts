import { api } from '@/services/api';

export function followUpsPath(conversationId: string, messageId: string): string {
  return `/api/chat/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/follow-ups`;
}

export interface FetchedFollowUps {
  suggestions: string[];
  /** The server judged the answer to raise nothing to ask next: no stand-in either. */
  declined: boolean;
}

function readFollowUps(body: unknown): FetchedFollowUps {
  const fields = body as { suggestions?: unknown; declined?: unknown } | null;
  const raw = fields?.suggestions;
  const suggestions = Array.isArray(raw)
    ? raw.filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '')
    : [];
  return { suggestions, declined: suggestions.length === 0 && fields?.declined === true };
}

export async function fetchFollowUpSuggestions(
  conversationId: string,
  messageId: string,
  signal: AbortSignal,
): Promise<FetchedFollowUps> {
  return readFollowUps(
    await api.post<unknown>(followUpsPath(conversationId, messageId), undefined, { signal }),
  );
}
