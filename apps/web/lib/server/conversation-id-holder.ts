import 'server-only';

import { getNeonDb } from '@/lib/server/neon-db';

/**
 * Whether the account already holds a conversation with this id, in any of its
 * workspaces and deleted or not. A client may mint a conversation id, so a
 * server step that pays for work before inserting under that id asks here
 * first. Row-level security shows a request only its active workspace, so the
 * probe runs on the service connection: it is keyed by the verified account,
 * and answers only yes or no, never a row.
 */
export async function accountHoldsConversationId(
  userId: string,
  conversationId: string,
): Promise<boolean> {
  const [row] = await getNeonDb().query<{ held: boolean }>(
    `select exists (
       select 1
         from web_conversations
        where id = $1
          and user_id = $2
     ) as held`,
    [conversationId, userId],
  );
  return row?.held === true;
}

/**
 * Whether an account other than this one holds a conversation with this id. A continuation pays
 * for its summary before it inserts under a client-minted id, and row-level security hides another
 * account's row from the request, so without this the insert would conflict only after the summary
 * was written and absorbed (CHAT-CONTINUATION-FOREIGN-ID-SPEND-01). Like the probe above it is
 * keyed by the verified account on the service connection and answers only yes or no, never a row.
 */
export async function anotherAccountHoldsConversationId(
  userId: string,
  conversationId: string,
): Promise<boolean> {
  const [row] = await getNeonDb().query<{ held: boolean }>(
    `select exists (
       select 1
         from web_conversations
        where id = $1
          and user_id <> $2
     ) as held`,
    [conversationId, userId],
  );
  return row?.held === true;
}
