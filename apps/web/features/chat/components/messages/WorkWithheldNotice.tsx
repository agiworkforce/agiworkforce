'use client';

import { singleAnswerPlanNotice } from '@agiworkforce/types';
import { agiWorkLowestPlan, agiWorkUpgradeReason } from '@features/chat/lib/agiwork-access';
import { openUpgrade } from '@shared/lib/app-commands';

export function WorkWithheldNotice() {
  const reason = agiWorkUpgradeReason();
  const targetTier = agiWorkLowestPlan();
  return (
    <p
      role="status"
      data-testid="work-withheld-notice"
      className="mt-1.5 text-caption leading-4 text-[var(--chat-text-muted)]"
    >
      {singleAnswerPlanNotice()}{' '}
      <button
        type="button"
        onClick={() =>
          openUpgrade((href) => window.location.assign(href), {
            reason,
            ...(targetTier ? { targetTier } : {}),
          })
        }
        className="rounded-compact font-medium text-[var(--chat-text-primary)] underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
      >
        Upgrade
      </button>
    </p>
  );
}
