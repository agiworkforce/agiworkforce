import Link from 'next/link';
import {
  billingOwnerPlanActionHref,
  billingOwnerPlanActionLabel,
  billingOwnerPlanChangeMessage,
  type VisibleBillingOwnership,
} from '../lib/subscription-owner-presentation';

/** Who looks after a plan that cannot be changed here, and where to go to change it. */
export function PlanOwnerNotice({ plan }: { plan: VisibleBillingOwnership | null }) {
  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <p className="text-sm text-foreground">{billingOwnerPlanChangeMessage(plan)}</p>
      <Link
        href={billingOwnerPlanActionHref(plan)}
        className="mt-4 inline-flex h-10 items-center justify-center rounded-lg border border-border px-4 text-sm font-medium transition-colors hover:bg-muted pointer-coarse:h-11"
      >
        {billingOwnerPlanActionLabel(plan)}
      </Link>
    </section>
  );
}
