import 'server-only';

import { notFound } from 'next/navigation';

import { roleHasCapability, type Capability } from '@/features/admin/lib/staff-capabilities';
import type { ImprovementViewer } from '@/features/improvement/lib/viewer';
import { getRequestIdentity } from '@/lib/server/identity';
import { resolveStaffContext } from '@/lib/server/staff-access';

const CONSOLE_PATH = '/admin';

/**
 * The console admits the CEO and a staff role that may read product problems; anyone else
 * gets the page that does not exist. Every route the page calls checks the capability again,
 * so this gate decides only what renders.
 */
export async function requireImprovementPage(): Promise<ImprovementViewer> {
  const { subject: userId } = await getRequestIdentity();
  if (!userId) notFound();
  const context = await resolveStaffContext(userId, userId);
  if (!context) notFound();
  const holds = (capability: Capability) =>
    context.kind === 'platform_admin' || roleHasCapability(context.role, capability);
  if (!holds('improvement.read')) notFound();

  const ceo = context.kind === 'platform_admin';
  const homeHref = ceo ? CONSOLE_PATH : `${CONSOLE_PATH}/staff/${context.role}`;
  // The CEO's console opens a tab by its hash; a role's own page lists its panels one under
  // the other.
  const tab = (name: string) => (ceo ? `${homeHref}#${name}` : homeHref);
  return {
    userId,
    mayReadReports: holds('feedback.read'),
    mayTriage: holds('improvement.triage'),
    mayEngineer: holds('improvement.engineer'),
    mayApprove: holds('improvement.approve'),
    mayApproveHigh: holds('improvement.approve_high'),
    mayConfigure: holds('improvement.configure'),
    homeHref: tab('improvement'),
    switchHref: holds('levers.manage') ? tab('features') : null,
    // The settings page lists the improvement limits only for those who may read them.
    settingsHref:
      holds('settings.view') && holds('improvement.engineer') ? tab('operations') : null,
    feedbackHref: holds('feedback.read') ? tab('feedback') : null,
  };
}
