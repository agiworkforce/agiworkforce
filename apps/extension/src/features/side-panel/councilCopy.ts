import type {
  CouncilAmount,
  CouncilEstimateReply,
  CouncilOutcome,
  CouncilSpendLimit,
  CouncilStage,
} from '@agiworkforce/cloud-contracts';
import { t, tPlural } from '../../i18n';

const STAGE_TEXT: Readonly<Record<CouncilStage, () => string>> = {
  plan: () => t('spCouncilStagePlan'),
  challenge: () => t('spCouncilStageChallenge'),
  work: () => t('spCouncilStageWork'),
  respond: () => t('spCouncilStageRespond'),
  review: () => t('spCouncilStageReview'),
  revise: () => t('spCouncilStageRevise'),
  decide: () => t('spCouncilStageDecide'),
  verify: () => t('spCouncilStageVerify'),
  done: () => t('spCouncilStageDone'),
};

const OUTCOME_TEXT: Readonly<Record<CouncilOutcome, () => string>> = {
  completed: () => t('spCouncilReportCompleted'),
  partial: () => t('spCouncilPartial'),
  failed: () => t('spCouncilFailed'),
  cancelled: () => t('spCouncilStopped'),
};

export function councilStageText(stage: CouncilStage): string {
  return STAGE_TEXT[stage]();
}

export function councilOutcomeText(outcome: CouncilOutcome): string {
  return OUTCOME_TEXT[outcome]();
}

export function councilPercent(value: number): string {
  return (Math.max(0, value) / 100).toLocaleString(chrome.i18n.getUILanguage(), {
    style: 'percent',
    maximumFractionDigits: 0,
  });
}

/**
 * An amount in its payer's unit: credits only where bought credits pay, and
 * otherwise a share of the plan's week. Null when the account states neither.
 */
export function councilAmountText(amount: CouncilAmount | null | undefined): string | null {
  if (!amount) return null;
  if (amount.credits !== null) {
    const { credits } = amount;
    return tPlural('spCouncilCredits', credits, [
      credits.toLocaleString(chrome.i18n.getUILanguage(), {
        maximumFractionDigits: credits < 10 && !Number.isInteger(credits) ? 2 : 0,
      }),
    ]);
  }
  if (amount.planPercent === null) return null;
  const whole = Math.floor(amount.planPercent);
  return whole < 1 ? t('spCouncilWeekUnderOne') : t('spCouncilWeek', [councilPercent(whole)]);
}

function limitAmount(limit: CouncilSpendLimit | null): CouncilAmount | null {
  if (!limit) return null;
  return limit.unit === 'credits'
    ? { credits: limit.value, planPercent: null }
    : { credits: null, planPercent: limit.value };
}

export interface CouncilEstimateText {
  usually: string;
  most: string;
  /** Where the council stops, when that is below the most it could use. */
  limit: string | null;
}

/** Null when the account states no figure, so none is shown in its place. */
export function councilEstimateText(reply: CouncilEstimateReply): CouncilEstimateText | null {
  const { estimate, config } = reply;
  if (!estimate.priced) return null;
  const usually = councilAmountText(estimate.typical);
  const most = councilAmountText(estimate.ceiling);
  if (!usually || !most) return null;
  const limit = councilAmountText(
    limitAmount(config.limits.spend ?? estimate.suggestedLimit) ?? estimate.ceiling,
  );
  return { usually, most, limit: limit === most ? null : limit };
}

/** How long the council worked, in the shortest words that are still true. */
export function councilDuration(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  if (whole < 60) return t('spCouncilSeconds', [String(whole)]);
  const minutes = Math.round(whole / 60);
  if (minutes < 60) return t('spCouncilMinutes', [String(minutes)]);
  return t('spCouncilHours', [String(Math.floor(minutes / 60)), String(minutes % 60)]);
}
