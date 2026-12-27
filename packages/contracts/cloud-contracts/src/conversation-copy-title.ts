import { z } from 'zod';
import conversationContract from './conversation-contract.json' with { type: 'json' };

export const ConversationCopyKindSchema = z.enum(['copy', 'branch']);
export type ConversationCopyKind = z.infer<typeof ConversationCopyKindSchema>;

const COPY_MARKS = /(?:\s*\((?:copy|branch)(?: \d+)?\))+$/;
const UNTITLED = 'Untitled';
const LONGEST_MARK = ' (branch 9999)'.length;

function copyTitleBase(title: string | null | undefined): string {
  const base = (title ?? '').trim().replace(COPY_MARKS, '');
  return base.slice(0, conversationContract.titleMaxLength - LONGEST_MARK).trimEnd() || UNTITLED;
}

/** What every name counted for a copy of this chat starts with. */
export function copyTitlePrefix(
  title: string | null | undefined,
  kind: ConversationCopyKind,
): string {
  return `${copyTitleBase(title)} (${kind}`;
}

/** The name of a copy, counted up past the names already taken. A copy of a copy counts on. */
export function copyTitle(
  title: string | null | undefined,
  kind: ConversationCopyKind,
  taken: Iterable<string>,
): string {
  const prefix = copyTitlePrefix(title, kind);
  const names = new Set(taken);
  let name = `${prefix})`;
  for (let count = 2; names.has(name); count += 1) name = `${prefix} ${count})`;
  return name;
}
