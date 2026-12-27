import type { DestructiveConfirmCopy } from '@shared/components/layout/sidebar-session-actions';

/**
 * Confirmation copy for deleting one version of a response, or of the reader's
 * own message, among its siblings.
 *
 * Every claim is checked against the route this action calls, DELETE
 * `/api/chat/conversations/[id]/messages/[messageId]?subtree=true`:
 *
 * - It collects the message and every row descended from it, so the count of
 *   what follows has to be named rather than left to the reader to guess.
 * - It is `delete from web_messages`, not a soft delete like the conversation
 *   route, so "cannot be undone" is literal.
 * - It repoints the reader at the newest surviving sibling's own tail, which is
 *   the same variant the pager shows by default, so the copy can promise where
 *   they land.
 */
function deleted(subject: string, followerCount: number): string {
  if (followerCount < 1) return `${subject} is deleted`;
  if (followerCount === 1) return `${subject} and the message that follows it are deleted`;
  return `${subject} and the ${followerCount} messages that follow it are deleted`;
}

function surviving(siblings: { one: string; other: string }, siblingCount: number): string {
  if (siblingCount === 1) return `The other ${siblings.one} stays, and you are moved to it`;
  return `The other ${siblingCount} ${siblings.other} stay, and you are moved to the newest`;
}

const VERSION_COPY = {
  assistant: {
    title: 'Delete this response?',
    subject: 'This response',
    siblings: { one: 'answer to this message', other: 'answers to this message' },
    confirmLabel: 'Delete response',
  },
  user: {
    title: 'Delete this version of your message?',
    subject: 'This version',
    siblings: { one: 'version', other: 'versions' },
    confirmLabel: 'Delete version',
  },
} as const;

export function variantDeleteConfirm(options: {
  role: keyof typeof VERSION_COPY;
  /** Rows descended from this version, which go with it. */
  followerCount: number;
  /** Siblings left once this version is gone, never zero, or there is no variant to delete. */
  siblingCount: number;
}) {
  const copy = VERSION_COPY[options.role];
  return {
    title: copy.title,
    description: `${deleted(copy.subject, options.followerCount)}. ${surviving(copy.siblings, options.siblingCount)}. This cannot be undone.`,
    confirmLabel: copy.confirmLabel,
  } satisfies DestructiveConfirmCopy;
}
