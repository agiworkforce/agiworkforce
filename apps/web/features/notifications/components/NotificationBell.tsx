'use client';

import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, Check, CircleAlert } from '@agiworkforce/icons';
import {
  DropdownMenuItem,
  Popover,
  PopoverAnchor,
  PopoverContent,
  Spinner,
  translateDaysAgo,
  useUiTranslation,
} from '@agiworkforce/ui';
import { useSession } from '@/lib/identity/client';
import { useNotificationFeed } from '../hooks/use-notification-feed';
import type { NotificationFeedItem } from '../lib/notification-target';

const PANEL_TITLE = 'Notifications';
const MAX_SHOWN_COUNT = 99;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function formatNotificationTime(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const elapsed = Math.max(0, now - then);
  const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (elapsed < MINUTE_MS) return relative.format(0, 'minute');
  if (elapsed < HOUR_MS) return relative.format(-Math.floor(elapsed / MINUTE_MS), 'minute');
  if (elapsed < DAY_MS) return relative.format(-Math.floor(elapsed / HOUR_MS), 'hour');
  return translateDaysAgo(then, now);
}

interface NotificationRowProps {
  item: NotificationFeedItem;
  onOpen: (item: NotificationFeedItem) => void;
}

function NotificationRow({ item, onOpen }: NotificationRowProps) {
  const isError = item.severity === 'error';
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(item)}
        data-unread={item.read ? undefined : ''}
        className="flex w-full items-start rounded-lg px-3 py-2.5 text-start outline-none transition-colors hover:bg-[var(--chat-surface-hover)] focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-1.5">
            {isError && (
              <CircleAlert
                className="h-3.5 w-3.5 shrink-0 text-[var(--chat-destructive-text)]"
                aria-hidden
              />
            )}
            <span
              className={`truncate text-sm text-[var(--chat-text-primary)] ${item.read ? 'font-normal' : 'font-semibold'}`}
            >
              {item.title}
            </span>
          </span>
          {item.message && (
            <span className="line-clamp-2 text-[13px] leading-snug text-[var(--chat-text-secondary)]">
              {item.message}
            </span>
          )}
          <span className="text-xs text-[var(--chat-text-muted)]">
            {formatNotificationTime(item.createdAt)}
            {!item.read && <span className="sr-only">, unread</span>}
          </span>
        </span>
      </button>
    </li>
  );
}

export interface AccountNotifications {
  unreadCount: number;
  /** Asked for from the menu; the list opens once the menu has closed. */
  ask: () => void;
  openIfAsked: () => boolean;
}

const AccountNotificationsContext = createContext<AccountNotifications | null>(null);

/** Null for a visitor who is not signed in. */
export function useAccountNotifications(): AccountNotifications | null {
  return useContext(AccountNotificationsContext);
}

interface AccountNotificationsProviderProps {
  children: ReactNode;
  /** Where the focus goes when the list closes: the button of the menu it was opened from. */
  returnFocus: () => void;
}

/**
 * `children` hold the button of the person's menu, which can be open before the sign-in client has
 * said who is here. They keep their place in the tree through that, or the menu would close. Only
 * another account starts it all again.
 */
export function AccountNotificationsProvider(props: AccountNotificationsProviderProps) {
  const { isLoaded, isSignedIn, userId } = useSession();
  const accountId = isLoaded && isSignedIn ? userId : null;
  const [list, setList] = useState({ of: accountId, number: 0 });
  if (accountId !== null && accountId !== list.of) {
    setList({ of: accountId, number: list.of === null ? list.number : list.number + 1 });
  }
  return <AccountNotificationList key={list.number} signedIn={accountId !== null} {...props} />;
}

/** The row of the person's menu that opens the list, with how many are new. */
export function NotificationsMenuItem() {
  const { t } = useUiTranslation('common');
  const notifications = useAccountNotifications();
  if (!notifications) return null;
  const { unreadCount, ask } = notifications;
  const label = t('navNotifications', 'Notifications');
  return (
    <DropdownMenuItem
      onSelect={ask}
      aria-label={
        unreadCount > 0
          ? t('navNotificationsNew', 'Notifications, {{number}} new', { number: unreadCount })
          : undefined
      }
    >
      <Bell className="me-2 h-4 w-4" aria-hidden="true" />
      {label}
      {unreadCount > 0 && (
        <span className="ms-auto ps-3 tabular-nums text-muted-foreground">
          {unreadCount > MAX_SHOWN_COUNT ? `${MAX_SHOWN_COUNT}+` : unreadCount}
        </span>
      )}
    </DropdownMenuItem>
  );
}

function AccountNotificationList({
  signedIn,
  children,
  returnFocus,
}: AccountNotificationsProviderProps & { signedIn: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [markAllError, setMarkAllError] = useState(false);
  const feed = useNotificationFeed(signedIn);

  const openItem = (item: NotificationFeedItem) => {
    feed.markRead(item.id);
    if (!item.href) return;
    setOpen(false);
    router.push(item.href);
  };

  const markAll = async () => {
    setMarkAllError(false);
    const ok = await feed.markAllRead();
    if (!ok) setMarkAllError(true);
  };

  const { unreadCount, refresh } = feed;
  const asked = useRef(false);
  const notifications = useMemo<AccountNotifications>(
    () => ({
      unreadCount,
      ask: () => {
        asked.current = true;
      },
      openIfAsked: () => {
        if (!asked.current) return false;
        asked.current = false;
        setOpen(true);
        void refresh();
        return true;
      },
    }),
    [refresh, unreadCount],
  );

  return (
    <Popover open={open && signedIn} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className="flex min-w-0 flex-1">
          <AccountNotificationsContext.Provider value={signedIn ? notifications : null}>
            {children}
          </AccountNotificationsContext.Provider>
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        side="top"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
        }}
        aria-label={PANEL_TITLE}
        data-testid="notification-panel"
        className="w-[min(22rem,calc(100vw-2rem))] p-0"
      >
        <div className="flex items-center justify-between border-b border-[var(--chat-border-subtle)] px-3 py-2">
          <h2 className="text-h5 text-[var(--chat-text-primary)]">{PANEL_TITLE}</h2>
          {feed.unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAll()}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-[var(--chat-text-secondary)] outline-none transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11"
            >
              <Check className="h-3.5 w-3.5" aria-hidden />
              Mark all as read
            </button>
          )}
        </div>
        {markAllError && (
          <p role="alert" className="px-3 pt-2 text-xs text-[var(--chat-destructive-text)]">
            Those notifications could not be marked as read. Try again.
          </p>
        )}
        <div className="max-h-[min(28rem,70vh)] overflow-y-auto p-1.5">
          {feed.status === 'loading' || feed.status === 'idle' ? (
            <div className="flex justify-center py-8">
              <Spinner size="sm" aria-label="Loading notifications" />
            </div>
          ) : feed.status === 'error' ? (
            <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
              <p className="text-sm text-[var(--chat-text-secondary)]">
                Notifications could not be loaded.
              </p>
              <button
                type="button"
                onClick={() => void feed.refresh()}
                className="rounded-md px-3 py-1.5 text-sm font-medium text-[var(--chat-text-primary)] outline-none transition-colors hover:bg-[var(--chat-surface-hover)] focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11"
              >
                Try again
              </button>
            </div>
          ) : feed.notifications.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-[var(--chat-text-secondary)]">
              When a run finishes, a report is ready or something needs you, it shows up here.
            </p>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {feed.notifications.map((item) => (
                <NotificationRow key={item.id} item={item} onOpen={openItem} />
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
