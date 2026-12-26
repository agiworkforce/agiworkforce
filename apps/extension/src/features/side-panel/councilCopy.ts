import type {
  CouncilAmount,
  CouncilEstimateReply,
  CouncilOutcome,
  CouncilRun,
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

/** What the person asked that waits for the running work. A stop shows on its own control. */
export function councilAskedText({ asked }: CouncilRun): string | null {
  if (asked === 'pause') return t('spCouncilAskedPause');
  return asked === 'finish' ? t('spCouncilAskedFinish') : null;
}

/**
 * An amount in its payers' units: a share of the plan's week, credits where
 * bought credits paid, both when a council used both. Null when the account
 * states neither.
 */
export function councilAmountText({ planPercent, credits }: CouncilAmount): string | null {
  const locale = chrome.i18n.getUILanguage();
  const parts: string[] = [];
  if (planPercent !== null) {
    const whole = Math.floor(planPercent);
    parts.push(
      whole < 1 ? t('spCouncilWeekUnderOne') : t('spCouncilWeek', [councilPercent(whole)]),
    );
  }
  if (credits !== null) {
    parts.push(
      tPlural('spCouncilCredits', credits, [
        credits.toLocaleString(locale, {
          maximumFractionDigits: credits < 10 && !Number.isInteger(credits) ? 2 : 0,
        }),
      ]),
    );
  }
  if (parts.length === 0) return null;
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(parts);
}

export interface CouncilEstimateText {
  usually: string;
  /** Where the council stops. */
  most: string;
}

/** Null when the account states no figure, so none is shown in its place. */
export function councilEstimateText({
  estimate,
}: CouncilEstimateReply): CouncilEstimateText | null {
  if (!estimate.priced) return null;
  const usually = councilAmountText(estimate.typical);
  const most = councilAmountText(estimate.ceiling);
  return usually && most ? { usually, most } : null;
}

/** How long the council worked, in the shortest words that are still true. */
export function councilDuration(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  if (whole < 60) return t('spCouncilSeconds', [String(whole)]);
  const minutes = Math.round(whole / 60);
  if (minutes < 60) return t('spCouncilMinutes', [String(minutes)]);
  return t('spCouncilHours', [String(Math.floor(minutes / 60)), String(minutes % 60)]);
}
