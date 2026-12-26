import {
  BILLING_INTERVALS,
  BILLING_PLAN_PRICING,
  SELF_SERVE_PAID_PLAN_TIERS,
  type BillingPlanTier,
} from '@agiworkforce/types';

/** The plan a customer names in their own words, longest label first ("Max 20x" before "Max"). */
export function namedPaidPlan(question: string): BillingPlanTier | null {
  const text = ` ${question.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  const matches = (SELF_SERVE_PAID_PLAN_TIERS as readonly BillingPlanTier[])
    .map((tier) => ({
      tier,
      label: BILLING_PLAN_PRICING[tier].label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim(),
    }))
    .filter(({ label }) => label && text.includes(` ${label} `))
    .sort((a, b) => b.label.length - a.label.length);
  // "From Premium to Max" names two; the one they want is the one they are going to.
  const target = matches.find(({ label }) => text.includes(` to ${label} `));
  return (target ?? matches[0])?.tier ?? null;
}

export function namedInterval(question: string): string | null {
  const text = question.toLowerCase();
  if (/\b(yearly|annual|annually|per year|a year)\b/.test(text)) return 'yearly';
  if (/\b(monthly|per month|a month)\b/.test(text)) return 'monthly';
  return null;
}

export function knownInterval(value: unknown): string | null {
  return typeof value === 'string' && (BILLING_INTERVALS as readonly string[]).includes(value)
    ? value
    : null;
}

/** The first of these messages that names one; callers pass the newest first. */
export function firstNamed<T>(
  messages: readonly string[],
  read: (message: string) => T | null,
): T | null {
  for (const message of messages) {
    const named = read(message);
    if (named !== null) return named;
  }
  return null;
}
