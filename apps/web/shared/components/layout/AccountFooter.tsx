'use client';

import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  useUiTranslation,
} from '@agiworkforce/ui';
import {
  AccountNotificationsProvider,
  useAccountNotifications,
} from '@/features/notifications/components/NotificationBell';

export interface AccountFooterProps {
  loading: boolean;
  displayName: string;
  initial: string;
  /** Null while the plan is not known. Naming none beats selling a subscriber an upgrade. */
  tierLabel: string | null;
  isFreeTier: boolean;
  menuItems: ReactNode;
  onFreePlanUpgrade: () => void;
}

/** Whose menu was open on the page that is being taken out. */
let openMenuOf: string | null = null;

/**
 * Every page draws a list of its own, and so does the one that stands in while a page loads. When one
 * takes the place of the other, an open menu goes with its button. The button that comes in the same
 * moment opens it again, as it was.
 */
function useMenuThatOutlivesThePage(displayName: string) {
  const [menu, setMenu] = useState({ open: false, takenOver: false });
  const openHereRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    openHereRef.current = menu.open ? displayName : null;
  }, [displayName, menu.open]);
  const nameRef = useRef(displayName);
  useLayoutEffect(() => {
    if (openMenuOf === nameRef.current) setMenu({ open: true, takenOver: true });
    return () => {
      openMenuOf = openHereRef.current;
      queueMicrotask(() => {
        openMenuOf = null;
      });
    };
  }, []);
  return { ...menu, onOpenChange: (open: boolean) => setMenu({ open, takenOver: false }) };
}

function AccountMenu({
  displayName,
  initial,
  tierLabel,
  menuItems,
  triggerRef,
}: Pick<AccountFooterProps, 'displayName' | 'initial' | 'tierLabel' | 'menuItems'> & {
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useUiTranslation('common');
  const notifications = useAccountNotifications();
  const unread = notifications?.unreadCount ?? 0;
  const nameAndPlan = tierLabel ? `${displayName}, ${tierLabel}` : displayName;
  const label = t('navAccountMenuFor', 'Account menu for {{name}}', { name: nameAndPlan });
  const { open, takenOver, onOpenChange } = useMenuThatOutlivesThePage(displayName);
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label={
            unread > 0
              ? `${label}, ${t('navNotificationsNew', 'Notifications, {{number}} new', { number: unread })}`
              : label
          }
          title={nameAndPlan}
          className="flex h-9 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 text-start text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-focus-ring data-[state=open]:bg-accent pointer-coarse:h-11"
        >
          <span
            aria-hidden="true"
            className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--chat-surface-selected)] text-xs font-semibold text-foreground"
          >
            {initial}
            {unread > 0 && (
              <span
                data-testid="account-news-dot"
                className="absolute end-0 top-0 h-1.5 w-1.5 rounded-full bg-foreground"
              />
            )}
          </span>
          {/* The plan gives way as a whole word where the name needs the room. */}
          <span className="flex h-5 min-w-0 flex-1 flex-wrap gap-x-2 overflow-hidden leading-5">
            <span className="max-w-full truncate text-foreground">{displayName}</span>
            {tierLabel && <span className="text-muted-foreground">{tierLabel}</span>}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        className="mb-1 w-60"
        // It was drawn already, so it does not come in a second time.
        style={takenOver ? { animation: 'none' } : undefined}
        onCloseAutoFocus={(event) => {
          if (notifications?.openIfAsked()) event.preventDefault();
        }}
      >
        {menuItems}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One row of one height, whether the account is there yet or not: the person, then one thing to do. */
export function AccountFooter({
  loading,
  isFreeTier,
  tierLabel,
  onFreePlanUpgrade,
  ...account
}: AccountFooterProps) {
  const { t } = useUiTranslation('common');
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex h-11 w-full items-center gap-0.5">
      <AccountNotificationsProvider returnFocus={() => triggerRef.current?.focus()}>
        {loading ? (
          <div
            role="status"
            aria-label="Loading account"
            className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5"
          >
            <span
              className="h-6 w-6 shrink-0 motion-safe:animate-pulse rounded-full bg-muted"
              aria-hidden
            />
            <span
              className="h-3 w-24 motion-safe:animate-pulse rounded-compact bg-muted"
              aria-hidden
            />
          </div>
        ) : (
          <AccountMenu {...account} tierLabel={tierLabel} triggerRef={triggerRef} />
        )}
      </AccountNotificationsProvider>
      {!loading && isFreeTier && tierLabel && (
        <button
          type="button"
          onClick={onFreePlanUpgrade}
          className="flex h-8 shrink-0 items-center rounded-md px-2 text-sm text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-focus-ring pointer-coarse:h-11"
        >
          {t('navUpgrade', 'Upgrade')}
        </button>
      )}
    </div>
  );
}

const AccountFooterContext = createContext<ReactNode>(null);

export function AccountFooterProvider({
  footer,
  children,
}: {
  footer: ReactNode;
  children: ReactNode;
}) {
  return <AccountFooterContext.Provider value={footer}>{children}</AccountFooterContext.Provider>;
}

export function useAccountFooter(): ReactNode {
  return useContext(AccountFooterContext);
}
