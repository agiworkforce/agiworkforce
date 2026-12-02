import { describe, expect, it } from 'vitest';
import { classifyManagedQuotaErrorCode, paywallUpgradeLabel } from '@agiworkforce/types';

import { POSITIONING } from '@/lib/marketing-constants';

import { PAID_UPGRADE_ACCESS_NOTE } from './paid-upgrade-copy';

// Free is more generous than the entry plan until the plan numbers are
// revised, so nothing a Free account reads may sell a paid plan on usage or
// capacity; paid plans are sold on models and features (D-2026-12-02-05).
const USAGE_CLAIM =
  /\b(?:more|higher|extra|bigger|larger|expanded) (?:hosted )?(?:usage|capacity|limits?|allowance)\b|\bcarr(?:y|ies) more\b/i;

describe('upgrade copy a Free account reads', () => {
  it('sells paid plans on models and features in the note every refusal carries', () => {
    expect(PAID_UPGRADE_ACCESS_NOTE).toMatch(/^Paid plans add more models and features\./);
    expect(PAID_UPGRADE_ACCESS_NOTE).not.toMatch(USAGE_CLAIM);
  });

  it('never promises more usage for the Free limits or the upgrade label they show', () => {
    for (const code of [
      'free_trial_token_budget_reached',
      'free_trial_model_only',
      'free_trial_feature_unavailable',
    ]) {
      expect(classifyManagedQuotaErrorCode(code)?.reason).not.toMatch(USAGE_CLAIM);
    }
    expect(paywallUpgradeLabel('token_cap')).not.toMatch(/usage|capacity|limit/i);
  });

  it('keeps the Cloud invitation free of a capacity claim', () => {
    expect(POSITIONING.cloudInvite).not.toMatch(USAGE_CLAIM);
    expect(POSITIONING.cloudInvite).not.toMatch(/capacity/i);
  });
});
