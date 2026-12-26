'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@agiworkforce/ui';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';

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

/** One row of one height, whether the account is there yet or not: person, name, plan, bell. */
export function AccountFooter({
  loading,
  displayName,
  initial,
  tierLabel,
  isFreeTier,
  menuItems,
  onFreePlanUpgrade,
}: AccountFooterProps) {
  const { t } = useTranslation('common');
  const nameAndPlan = tierLabel ? `${displayName}, ${tierLabel}` : displayName;
  return (
    <div className="flex h-12 w-full items-center gap-0.5 pointer-coarse:h-14">
      {loading ? (
        <div
          role="status"
          aria-label="Loading account"
          className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5"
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
        <>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Account menu for ${nameAndPlan}`}
                title={nameAndPlan}
                className="flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-md px-1.5 text-start text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-focus-ring data-[state=open]:bg-accent pointer-coarse:h-11"
              >
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
                >
                  {initial}
                </span>
                {/* The plan gives way as a whole word where the name needs the room. */}
                <span className="flex h-5 min-w-0 flex-1 flex-wrap gap-x-1.5 overflow-hidden leading-5">
                  <span className="max-w-full truncate text-foreground">{displayName}</span>
                  {tierLabel && <span className="text-muted-foreground">{tierLabel}</span>}
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="mb-1 w-56">
              {menuItems}
            </DropdownMenuContent>
          </DropdownMenu>
          {isFreeTier && tierLabel && (
            <button
              type="button"
              onClick={onFreePlanUpgrade}
              className="flex h-8 shrink-0 items-center rounded-md px-1.5 text-sm font-medium text-[var(--chat-accent-primary-text)] outline-none hover:underline focus-visible:ring-2 focus-visible:ring-focus-ring pointer-coarse:h-11"
            >
              {t('navUpgrade', { defaultValue: 'Upgrade' })}
            </button>
          )}
        </>
      )}
      <NotificationBell />
    </div>
  );
}

/** The same two in the folded list: the bell, then the person. */
export function AccountRail({
  loading,
  displayName,
  initial,
  menuItems,
}: Pick<AccountFooterProps, 'loading' | 'displayName' | 'initial' | 'menuItems'>) {
  return (
    <>
      <NotificationBell side="right" />
      <TooltipProvider>
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={`Account menu for ${displayName}`}
                  aria-busy={loading}
                  disabled={loading}
                  className="flex h-8 w-9 shrink-0 items-center justify-center rounded-md outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-focus-ring disabled:cursor-wait disabled:opacity-70 pointer-coarse:h-11 pointer-coarse:w-11"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                    {initial}
                  </span>
                </button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent side="right">{displayName}</TooltipContent>
          </Tooltip>
          <DropdownMenuContent side="right" align="end" className="mb-1 w-56">
            {menuItems}
          </DropdownMenuContent>
        </DropdownMenu>
      </TooltipProvider>
    </>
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
