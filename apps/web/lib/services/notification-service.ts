import 'server-only';

import { NOTIFICATION_FEED_MAX_LIMIT } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { logger } from '@/lib/logger';
import {
  MICROSECOND_SORT_KEY_FORMAT,
  buildPage,
  keysetSql,
  type KeysetCursor,
} from '@/lib/identity/pagination';
import {
  isNotificationCategory,
  isNotificationSeverity,
  notificationTargetHref,
  type NotificationCategory,
  type NotificationFeedItem,
  type NotificationSeverity,
  type NotificationTarget,
} from '@/features/notifications/lib/notification-target';

const MAX_TITLE_CHARS = 200;
const MAX_MESSAGE_CHARS = 1000;
const MAX_DEDUPE_KEY_CHARS = 200;
export const DEFAULT_FEED_LIMIT = 30;
export const MAX_FEED_LIMIT = NOTIFICATION_FEED_MAX_LIMIT;

export interface NotificationInput {
  userId: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  target?: NotificationTarget | null;
  dedupeKey?: string | null;
  /** The agent the notice is about, so the feed can group by agent. */
  agentId?: string | null;
}

interface NotificationRow {
  id: string;
  category: string | null;
  type: string;
  title: string;
  message: string;
  target_kind: string | null;
  target_id: string | null;
  /** The person's thread with the agent a `target_kind` of `agent` names, when it has one. */
  thread_conversation_id?: string | null;
  /** Null once the agent is deleted, which leaves a target that opens nothing. */
  agent_id?: string | null;
  is_read: boolean;
  created_at: string | Date;
  page_sort_key?: string;
}

function clamp(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

export type NotificationWrite = 'inserted' | 'duplicate' | 'invalid';

export async function insertNotification(
  db: DatabaseAdapter,
  input: NotificationInput,
): Promise<NotificationWrite> {
  const userId = input.userId?.trim();
  const title = clamp(input.title ?? '', MAX_TITLE_CHARS);
  const message = clamp(input.message ?? '', MAX_MESSAGE_CHARS);
  if (!userId || !title) return 'invalid';

  const target =
    input.target && notificationTargetHref(input.target.kind, input.target.id)
      ? input.target
      : null;
  const dedupeKey = input.dedupeKey?.trim().slice(0, MAX_DEDUPE_KEY_CHARS) || null;

  const rows = await db.query<{ id: string }>(
    `insert into public.notifications
       (user_id, category, type, title, message, target_kind, target_id, dedupe_key, agent_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9::uuid)
     on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing
     returning id`,
    [
      userId,
      input.category,
      input.severity,
      title,
      message,
      target?.kind ?? null,
      target?.id ?? null,
      dedupeKey,
      input.agentId ?? null,
    ],
  );
  return rows.length > 0 ? 'inserted' : 'duplicate';
}

export async function withdrawNotification(
  db: DatabaseAdapter,
  userId: string,
  dedupeKey: string,
): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `delete from public.notifications
      where user_id = $1 and dedupe_key = $2
      returning id`,
    [userId, dedupeKey],
  );
  return rows.length > 0;
}

export async function recordNotification(
  db: DatabaseAdapter,
  input: NotificationInput,
): Promise<{ recorded: boolean; failed: boolean }> {
  try {
    return { recorded: (await insertNotification(db, input)) === 'inserted', failed: false };
  } catch (error) {
    logger.warn(
      { error, userId: input.userId, category: input.category },
      '[notifications] in-app notification could not be recorded',
    );
    return { recorded: false, failed: true };
  }
}

function toIso(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString();
}

// An agent notice opens the person's thread with that agent, or the agent's
// own page while the thread is gone, and nothing once the agent itself is.
function feedHref(row: NotificationRow): string | null {
  if (row.target_kind !== 'agent') return notificationTargetHref(row.target_kind, row.target_id);
  if (row.thread_conversation_id) return `/chat/${encodeURIComponent(row.thread_conversation_id)}`;
  return row.agent_id ? notificationTargetHref(row.target_kind, row.target_id) : null;
}

function toFeedItem(row: NotificationRow): NotificationFeedItem {
  return {
    id: row.id,
    category: isNotificationCategory(row.category) ? row.category : 'general',
    severity: isNotificationSeverity(row.type) ? row.type : 'info',
    title: row.title,
    message: row.message,
    href: feedHref(row),
    read: row.is_read,
    createdAt: toIso(row.created_at),
  };
}

export async function listNotifications(
  db: DatabaseAdapter,
  userId: string,
  options: {
    limit?: number;
    cursor?: KeysetCursor | null;
    before?: string | null;
    unreadOnly?: boolean;
  } = {},
): Promise<{
  notifications: NotificationFeedItem[];
  unreadCount: number;
  nextCursor: string | null;
}> {
  const limit = Math.min(
    MAX_FEED_LIMIT,
    Math.max(1, Math.floor(options.limit ?? DEFAULT_FEED_LIMIT)),
  );
  const params: unknown[] = [userId];
  const clauses: string[] = [];
  const cursor = options.cursor ?? null;
  const keyset = keysetSql({
    sortColumn: 'created_at',
    idColumn: 'id',
    ...(cursor ? { cursor } : {}),
    firstParamIndex: params.length + 1,
  });
  if (keyset.where) {
    params.push(...keyset.params);
    clauses.push(`and ${keyset.where}`);
  } else if (options.before) {
    params.push(options.before);
    clauses.push(`and created_at < $${params.length}::timestamptz + interval '1 millisecond'`);
  }
  if (options.unreadOnly) clauses.push('and is_read = false');
  params.push(limit + 1);

  const [rows, counts] = await Promise.all([
    db.query<NotificationRow>(
      `select id, category, type, title, message, target_kind, target_id, agent_id, is_read, created_at,
              to_char(created_at at time zone 'utc', ${MICROSECOND_SORT_KEY_FORMAT}) as page_sort_key,
              (select thread.conversation_id
                 from public.user_agent_threads as thread
                 join public.user_agents as agent
                   on agent.id = thread.agent_id
                 join public.web_conversations as conversation
                   on conversation.id = thread.conversation_id
                  and conversation.organization_id is not distinct from agent.organization_id
                  and conversation.deleted_at is null
                where notifications.target_kind = 'agent'
                  and thread.agent_id::text = notifications.target_id
                  and thread.user_id = notifications.user_id) as thread_conversation_id
         from public.notifications
        where user_id = $1
          ${clauses.join('\n          ')}
        ${keyset.orderBy}
        limit $${params.length}`,
      params,
    ),
    db.query<{ unread: number | string }>(
      `select count(*) as unread
         from public.notifications
        where user_id = $1 and is_read = false`,
      [userId],
    ),
  ]);

  const page = buildPage(rows, limit, (row) => ({
    sortValue: row.page_sort_key ?? '',
    id: row.id,
  }));

  return {
    notifications: page.items.map(toFeedItem),
    unreadCount: Number(counts[0]?.unread ?? 0),
    nextCursor: page.nextCursor,
  };
}

export async function markNotificationsRead(
  db: DatabaseAdapter,
  userId: string,
  selection: { ids: readonly string[] } | { all: true },
): Promise<number> {
  if ('all' in selection) {
    const rows = await db.query<{ id: string }>(
      `update public.notifications
          set is_read = true, read_at = now()
        where user_id = $1 and is_read = false
        returning id`,
      [userId],
    );
    return rows.length;
  }
  if (selection.ids.length === 0) return 0;
  const rows = await db.query<{ id: string }>(
    `update public.notifications
        set is_read = true, read_at = now()
      where user_id = $1 and is_read = false and id = any($2::uuid[])
      returning id`,
    [userId, [...selection.ids]],
  );
  return rows.length;
}
