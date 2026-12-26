import { roleHasCapability, type StaffRole } from './staff-capabilities';

/** The page on which this viewer may look an account up. */
export interface AccountsPage {
  accountsPath: string;
  accountsHash: string;
}

export const CONSOLE_ACCOUNTS_PAGE: AccountsPage = {
  accountsPath: '/admin',
  accountsHash: '#accounts',
};

/** A role's own page, or null when the role may not look an account up. */
export function staffAccountsPage(role: StaffRole): AccountsPage | null {
  return roleHasCapability(role, 'account.lookup_billing')
    ? { accountsPath: `/admin/staff/${role}`, accountsHash: '' }
    : null;
}

export function accountHref(page: AccountsPage, userId: string): string {
  return `${page.accountsPath}?account=${encodeURIComponent(userId)}${page.accountsHash}`;
}
