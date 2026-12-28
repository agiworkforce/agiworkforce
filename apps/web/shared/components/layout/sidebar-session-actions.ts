/**
 * Confirmation copy and row actions for the sidebar's sessions and projects,
 * shared by WebChatPage and WebAppShell, which each mount their own Sidebar.
 */

import { toast } from 'sonner';

export interface DestructiveConfirmCopy {
  title: string;
  description: string;
  confirmLabel: string;
}

/**
 * The row menu closes the instant an item is chosen, so a mutation that fails
 * after that point leaves the user looking at an unchanged row with nothing to
 * read. `useConversations` reports every one of these as `false`, so the
 * failure is a toast, as it is for projects (`sidebar-project-actions.ts`).
 */
export type SessionRowAction =
  'rename' | 'pin' | 'unpin' | 'archive' | 'restore' | 'moveToProject' | 'delete';

const SESSION_ROW_ACTION_FAILURE: Record<SessionRowAction, string> = {
  rename: 'Could not rename this conversation',
  pin: 'Could not pin this conversation',
  unpin: 'Could not unpin this conversation',
  archive: 'Could not archive this conversation',
  restore: 'Could not restore this conversation',
  moveToProject: 'Could not move this conversation',
  delete: 'Could not delete this conversation',
};

export function sessionRowActionFailureMessage(action: SessionRowAction): string {
  return SESSION_ROW_ACTION_FAILURE[action];
}

export async function runSessionRowAction(
  action: SessionRowAction,
  run: () => Promise<boolean>,
): Promise<boolean> {
  const succeeded = await run();
  if (!succeeded) toast.error(SESSION_ROW_ACTION_FAILURE[action]);
  return succeeded;
}

export async function loadMoreChats(
  load: () => Promise<boolean>,
  failureMessage: string,
): Promise<void> {
  if ((await load()) === false) toast.error(failureMessage);
}

/**
 * The server unpins a chat it archives, so Undo hands back the pin the chat had
 * along with the restore, as the phone does.
 */
export async function toggleConversationArchive(
  archived: boolean,
  setArchived: (archived: boolean, pinned?: boolean) => Promise<boolean>,
  openArchived: () => void,
  wasPinned = false,
): Promise<boolean> {
  const succeeded = await runSessionRowAction(archived ? 'restore' : 'archive', () =>
    setArchived(!archived),
  );
  if (succeeded && !archived) {
    toast('Chat archived', {
      action: {
        label: 'Undo',
        onClick: () =>
          void runSessionRowAction('restore', () =>
            wasPinned ? setArchived(false, true) : setArchived(false),
          ),
      },
      cancel: { label: 'View archived', onClick: openArchived },
    });
  }
  return succeeded;
}

export function conversationHref(conversationId: string): string {
  return `/chat/${encodeURIComponent(conversationId)}`;
}

export function conversationShareHref(conversationId: string): string {
  return `${conversationHref(conversationId)}?share=true`;
}

function quoted(label: string | null | undefined, fallback: string): string {
  return label?.trim() ? `“${label.trim()}”` : fallback;
}

/**
 * The copy names what survives, and every claim is checked against the server
 * rather than assumed.
 *
 * - DELETE /api/chat/conversations/[id] stamps `deleted_at` on the conversation
 *   only, so "removed from your chats" is the honest scope.
 * - `media_assets` is listed by owner with no join to conversations, and its
 *   `conversation_id` foreign key is ON DELETE SET NULL, so generated images and
 *   videos genuinely outlive the chat.
 * - The same transaction revokes the chat's share links
 *   (revokeSharesOfDeletedConversations) and a restore does not reissue them,
 *   so the copy says they stay off.
 * - It also deletes the rows of pages published from the chat
 *   (unpublishArtifactsForConversations), which a restore cannot bring back.
 * - A trigger on the conversation (0428) pauses the scheduled task that answers
 *   in it, and a restore does not resume it.
 */
export function conversationDeleteConfirm(title: string | null | undefined) {
  return {
    title: 'Delete chat?',
    description: `${quoted(title, 'This chat')} and its messages move to Recently deleted in Settings, where you can restore them for 30 days. Its share links stop working and stay off if you restore it. Pages published from it are deleted for good. A scheduled task that answers in it is paused. Images and videos made here stay in your library.`,
    confirmLabel: 'Delete chat',
  } satisfies DestructiveConfirmCopy;
}

/**
 * DELETE /api/projects/[id] stamps `deleted_at` on the project, moves
 * its conversations out, pauses its scheduled tasks, and soft-deletes its
 * knowledge files while erasing the stored source bytes, so the sources
 * genuinely go. The project's own text goes 30 days later and its emptied row
 * stays, so nothing here promises a purge.
 */
export function projectDeleteConfirm(name: string | null | undefined) {
  return {
    title: 'Delete project?',
    description: `${quoted(name, 'This project')}, its instructions and its memories will be removed from your workspace, and the files you added as project sources will be deleted. Chats in this project will move to “All Chats”, and its scheduled tasks will be paused. This can’t be undone.`,
    confirmLabel: 'Delete project',
  } satisfies DestructiveConfirmCopy;
}
