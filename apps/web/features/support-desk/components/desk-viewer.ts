import { accountHref, type AccountsPage } from '@/features/admin/lib/account-links';

/**
 * Who is looking at the desk, as the page resolved it on the server. It decides only
 * what renders; every route the desk calls checks the capability again.
 */
export interface DeskViewerProps {
  userId: string;
  isPlatformAdmin: boolean;
  /** Where this viewer looks an account up; null when their role may not. */
  accounts: AccountsPage | null;
}

export interface DeskViewer extends DeskViewerProps {
  accountHref: (userId: string) => string | null;
}

export function toDeskViewer(props: DeskViewerProps): DeskViewer {
  const { accounts } = props;
  return {
    ...props,
    accountHref: (userId) => (accounts ? accountHref(accounts, userId) : null),
  };
}
