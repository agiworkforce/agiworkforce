import {
  TEAM_SEAT_TYPE_LABELS,
  getPlanPriceCents,
  managedUsageMultiplier,
  teamSeatPlanTier,
  type BillingInterval,
  type TeamSeatType,
} from '@agiworkforce/types';
import { formatRecurringMoney } from '@/features/billing/lib/billing-format';

export interface SeatChangeQuestion {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
}

export interface SeatChangeContext {
  memberName: string;
  from: TeamSeatType;
  to: TeamSeatType;
  interval: BillingInterval;
  unassignedPremiumSeats: number;
  premiumPaidThrough: string | null;
}

export function seatPriceLabel(seatType: TeamSeatType, interval: BillingInterval): string {
  const cents = getPlanPriceCents(teamSeatPlanTier(seatType), interval);
  return cents === null ? '' : formatRecurringMoney(cents, 'usd', interval);
}

/** What each seat costs, for the card that buys and frees seats. */
export function seatPricesSentence(interval: BillingInterval): string {
  return `A Standard seat is ${seatPriceLabel('standard', interval)}, a Premium seat ${seatPriceLabel('premium', interval)}, plus tax.`;
}

/** Removing a member frees the seat and changes nothing at the payment provider. */
export function memberRemovalDescription(memberName: string, seatsAreBilled: boolean): string {
  const freed = `${memberName} loses access to this workspace now. Their seat is free for someone else`;
  return seatsAreBilled ? `${freed}, and you pay for it until you reduce your seats.` : `${freed}.`;
}

function premiumUsageClause(memberName: string): string {
  const multiple = managedUsageMultiplier(
    teamSeatPlanTier('premium'),
    teamSeatPlanTier('standard'),
  );
  return multiple === null
    ? `${memberName} gets the Premium usage allowance straight away.`
    : `${memberName} gets ${multiple}x the usage of a Standard seat straight away.`;
}

export function seatChangeQuestion(context: SeatChangeContext): SeatChangeQuestion {
  const { memberName, from, to, interval } = context;
  const standard = seatPriceLabel('standard', interval);
  const premium = seatPriceLabel('premium', interval);
  const labels = {
    title: `Move ${memberName} to a ${TEAM_SEAT_TYPE_LABELS[to]} seat?`,
    confirmLabel: `Move to ${TEAM_SEAT_TYPE_LABELS[to]}`,
    cancelLabel: `Keep ${TEAM_SEAT_TYPE_LABELS[from]} seat`,
  };

  if (to === 'standard') {
    return {
      ...labels,
      description: `From the next renewal this seat costs ${standard} instead of ${premium}. No refund for this period; ${memberName} keeps Premium until it ends.`,
    };
  }

  if (context.unassignedPremiumSeats > 0) {
    return {
      ...labels,
      description: `This workspace already pays for ${context.unassignedPremiumSeats} unassigned Premium ${context.unassignedPremiumSeats === 1 ? 'seat' : 'seats'}, so there's no extra charge. ${premiumUsageClause(memberName)}`,
    };
  }

  if (context.premiumPaidThrough) {
    return {
      ...labels,
      description: `Already paid for this billing period, so nothing is charged today. From the next renewal it costs ${premium} instead of ${standard}.`,
    };
  }

  return {
    ...labels,
    description: `This seat goes from ${standard} to ${premium}. The difference for this billing period is charged now, and renewals cost the Premium price. ${premiumUsageClause(memberName)}`,
  };
}
