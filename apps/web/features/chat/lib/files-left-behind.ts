import type { SessionAuthority } from '@/lib/identity/request-authority';

interface LeftFiles {
  files: File[];
  session: SessionAuthority;
}

/** The files of messages whose page went away before they were sent, until their chat is opened. */
const leftFiles = new Map<string, LeftFiles>();

const boxKey = (conversationId: string | null): string => conversationId ?? '';

/** `conversationId` is null for the box of a new chat. */
export function leaveFilesFor(
  conversationId: string | null,
  files: readonly File[],
  session: SessionAuthority,
): void {
  if (files.length === 0) return;
  const key = boxKey(conversationId);
  const waiting = leftFiles.get(key);
  leftFiles.set(key, {
    files: [...(waiting?.session.isCurrent() ? waiting.files : []), ...files],
    session,
  });
}

/** Hands them over once, and only to the session that attached them. */
export function takeFilesLeftFor(conversationId: string | null): File[] {
  const key = boxKey(conversationId);
  const waiting = leftFiles.get(key);
  leftFiles.delete(key);
  return waiting?.session.isCurrent() ? waiting.files : [];
}
