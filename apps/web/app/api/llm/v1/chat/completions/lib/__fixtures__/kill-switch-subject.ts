import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';

/** Who a loop fixture's operator switches are read for; tests define no switch, so each reads open. */
export const TEST_KILL_SWITCH_SUBJECT: FlagSubject = {
  userId: 'user-1',
  workspaceId: null,
  role: null,
  plan: 'premium',
  region: null,
  country: null,
  surface: 'web',
  clientVersion: null,
};
