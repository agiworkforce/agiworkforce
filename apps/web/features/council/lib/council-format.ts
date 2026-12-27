import i18next from 'i18next';
import type { CouncilAmount } from '@agiworkforce/cloud-contracts';
import type { UiTranslation } from '@agiworkforce/ui';

function locale(): string | undefined {
  return i18next.language || undefined;
}

export function formatNumber(value: number): string {
  return value.toLocaleString(locale());
}

export function formatPercent(value: number): string {
  return (Math.max(0, value) / 100).toLocaleString(locale(), {
    style: 'percent',
    maximumFractionDigits: 0,
  });
}

/** A share too small to round to one percent is said, not shown as zero. */
export function formatShare(t: UiTranslation['t'], value: number): string {
  return value > 0 && value < 1
    ? t('council.amount.shareUnderOne', 'Under 1%')
    : formatPercent(Math.round(value));
}

export function formatTokens(value: number): string {
  return value.toLocaleString(locale(), {
    notation: value >= 10_000 ? 'compact' : 'standard',
    maximumFractionDigits: 1,
  });
}

function creditFigure(value: number): string {
  return value.toLocaleString(locale(), {
    maximumFractionDigits: value < 10 && !Number.isInteger(value) ? 2 : 0,
  });
}

/**
 * An amount in its payers' units: a share of the plan's week, credits where
 * bought credits paid, both when a council used both. Null when neither can be
 * stated.
 */
export function formatAmount(
  { t, plural }: UiTranslation,
  amount: CouncilAmount | null | undefined,
): string | null {
  if (!amount) return null;
  const parts: string[] = [];
  if (amount.planPercent !== null) {
    const whole = Math.floor(amount.planPercent);
    parts.push(
      whole < 1
        ? t('council.amount.weekUnderOne', 'under 1% of your week')
        : t('council.amount.week', '{{percent}} of your week', { percent: formatPercent(whole) }),
    );
  }
  if (amount.credits !== null) {
    parts.push(
      plural(
        'council.amount.credits',
        amount.credits,
        { one: '{{amount}} credit', other: '{{amount}} credits' },
        { amount: creditFigure(amount.credits) },
      ),
    );
  }
  if (parts.length === 0) return null;
  return new Intl.ListFormat(locale(), { type: 'conjunction' }).format(parts);
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/** How long the council has worked, in the shortest words that are still true. */
export function formatDuration(t: UiTranslation['t'], seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  if (whole < MINUTE) return t('council.time.seconds', '{{seconds}} sec', { seconds: whole });
  const inMinutes = Math.round(whole / MINUTE);
  if (inMinutes < HOUR / MINUTE) {
    return t('council.time.minutes', '{{minutes}} min', { minutes: inMinutes });
  }
  const hours = Math.floor(inMinutes / (HOUR / MINUTE));
  const minutes = inMinutes % (HOUR / MINUTE);
  return minutes === 0
    ? t('council.time.hours', '{{hours}} hr', { hours })
    : t('council.time.hoursMinutes', '{{hours}} hr {{minutes}} min', { hours, minutes });
}

/** The running clock beside a live stage. */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / HOUR);
  const minutes = Math.floor((whole % HOUR) / MINUTE);
  const rest = String(whole % MINUTE).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}
