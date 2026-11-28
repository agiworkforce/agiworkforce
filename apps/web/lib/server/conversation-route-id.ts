import { notFound } from 'next/navigation';
import { createError } from '@/lib/errors';
import { isUuid } from '@/lib/uuid';

export function requireConversationRouteId(id: string): string {
  if (!isUuid(id)) throw createError.notFound('Conversation not found');
  return id;
}

export function requireMessageRouteId(id: string): string {
  if (!isUuid(id)) throw createError.notFound('Message not found');
  return id;
}

export async function requireConversationPageId(
  params: Promise<{ sessionId: string }>,
): Promise<string> {
  const { sessionId } = await params;
  if (!isUuid(sessionId)) notFound();
  return sessionId;
}
