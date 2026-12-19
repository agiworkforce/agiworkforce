import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { emailBlockedOnThisDeployment } from '@/lib/support/handoff/resend-client';
import { getHandoffConfig, isValidEmail } from '@/lib/support/handoff/config';

type Db = Pick<DatabaseAdapter, 'query'>;

/**
 * Where a customer's support emails go: the contact address given on the
 * conversation, else the signed-in account's address. Resolved at send time and
 * never stored on the outbox row.
 */
export async function resolveCustomerEmail(db: Db, conversationId: string): Promise<string | null> {
  const rows = await db.query<{ contact_email: string | null; profile_email: string | null }>(
    `select s.contact_email, p.email as profile_email
       from public.support_handoff_sessions s
       left join public.profiles p on p.id = s.owner_user_id
      where s.id = $1`,
    [conversationId],
  );
  const row = rows[0];
  if (!row) return null;
  for (const candidate of [row.contact_email, row.profile_email]) {
    if (isValidEmail(candidate)) return candidate.trim();
  }
  return null;
}

/** Whether this deployment can send support email at all. */
export function supportEmailDeliverable(): boolean {
  return getHandoffConfig().emailConfigured && !emailBlockedOnThisDeployment();
}

/**
 * Whether an update email can reach this customer, so the response commitment
 * promises one only when it can.
 */
export async function canNotifyCustomerByEmail(db: Db, conversationId: string): Promise<boolean> {
  if (!supportEmailDeliverable()) return false;
  return (await resolveCustomerEmail(db, conversationId)) !== null;
}
