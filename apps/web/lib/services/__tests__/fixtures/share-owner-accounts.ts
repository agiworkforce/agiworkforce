import { ownerMayRunUnattendedSql } from '@/lib/auth/account-lifecycle';

/**
 * The owner side of `profiles` and `erasure_tombstones` as the service-role adapter sees
 * it. `answer` reads a statement only when it carries the owner predicate for the column it
 * names, with the denied statuses in the parameter that predicate cites, so a reader that
 * drops the predicate gets every row back and its test fails.
 */
export interface ShareOwnerAccounts {
  status: Map<string, string>;
  erased: Set<string>;
  eligible(ownerUserId: string, deniedStatuses: unknown): boolean;
  answerEligibility(sql: string, params: readonly unknown[]): Array<{ id: string }>;
}

export function createShareOwnerAccounts(): ShareOwnerAccounts {
  const status = new Map<string, string>();
  const erased = new Set<string>();
  const eligible = (ownerUserId: string, deniedStatuses: unknown): boolean => {
    if (!Array.isArray(deniedStatuses)) return true;
    if (erased.has(ownerUserId)) return false;
    const current = status.get(ownerUserId);
    return current === undefined || !deniedStatuses.includes(current);
  };
  return {
    status,
    erased,
    eligible,
    answerEligibility(sql, params) {
      const ids = Array.isArray(params[0]) ? (params[0] as string[]) : [];
      if (!sql.includes(ownerMayRunUnattendedSql('owner.id', 2))) {
        return ids.map((id) => ({ id }));
      }
      return ids.filter((id) => eligible(id, params[1])).map((id) => ({ id }));
    },
  };
}
