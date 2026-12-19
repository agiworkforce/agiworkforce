import { compareThreadOrder, resolveLeafForSibling } from '@agiworkforce/cloud-contracts';
import type { ChatMessage } from '@/types/chat';

type ThreadRow = Pick<ChatMessage, 'id' | 'role' | 'parentId' | 'createdAt'>;

/**
 * The leaf to restore when a chat's leaf sits on a question the server is not
 * answering while earlier answers to it still exist: what a regenerate refused
 * before any output used to leave behind. It is the end of the newest answer's
 * own tail, the thread the reader had before the refused regenerate. Null when
 * the leaf is not such a question.
 */
export function strandedLeafRecovery(
  rows: readonly ThreadRow[],
  leafId: string | null | undefined,
): string | null {
  if (!leafId) return null;
  const question = rows.find((row) => row.id === leafId);
  if (question?.role !== 'user') return null;
  const answers = rows
    .filter((row) => row.parentId === question.id && row.role === 'assistant')
    .sort(compareThreadOrder);
  const newest = answers[answers.length - 1];
  return newest ? resolveLeafForSibling(rows, newest.id) : null;
}
