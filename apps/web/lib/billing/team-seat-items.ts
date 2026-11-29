import {
  MAX_PURCHASABLE_SEATS,
  teamSeatTypeOfPlan,
  type TeamSeatQuantities,
  type TeamSeatType,
} from '@agiworkforce/types';
import { getPricePointForPriceId } from '@/lib/pricing';
import { resolveStripePrice, type StripePriceLike } from '@/lib/stripe-price-registry';

export interface SeatLineItem {
  price?: string | ({ id?: string | null } & Partial<Omit<StripePriceLike, 'id'>>) | null;
  quantity?: number | null;
}

function priceIdOf(item: SeatLineItem): string | null {
  if (typeof item.price === 'string') return item.price;
  return item.price?.id ?? null;
}

function seatQuantityOf(item: SeatLineItem): number {
  const quantity = item.quantity;
  if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 0) return 0;
  return Math.min(quantity, MAX_PURCHASABLE_SEATS);
}

/**
 * The seat type a line bills. A line that carries its price object resolves
 * from that price's own AGI metadata; a bare price id is looked up in the
 * account's price registry.
 */
export function seatTypeOfLineItem(item: SeatLineItem): TeamSeatType | null {
  const price = item.price;
  if (price && typeof price === 'object' && price.id && price.metadata) {
    const own = resolveStripePrice({ ...price, id: price.id });
    if (own) return teamSeatTypeOfPlan(own.plan);
  }
  const priceId = priceIdOf(item);
  const point = priceId ? getPricePointForPriceId(priceId.trim()) : null;
  return point ? teamSeatTypeOfPlan(point.plan) : null;
}

export function resolveSeatQuantities(
  items: readonly SeatLineItem[] | null | undefined,
): TeamSeatQuantities | null {
  let matched = false;
  const quantities: TeamSeatQuantities = { standard: 0, premium: 0 };
  for (const item of items ?? []) {
    const seatType = seatTypeOfLineItem(item);
    if (!seatType) continue;
    matched = true;
    quantities[seatType] += seatQuantityOf(item);
  }
  return matched ? quantities : null;
}

export function primarySeatLineItem<T extends SeatLineItem>(
  items: readonly T[] | null | undefined,
): T | null {
  const list = items ?? [];
  return list.find((item) => seatTypeOfLineItem(item) !== 'premium') ?? list[0] ?? null;
}

export function seatLineItemOfType<T extends SeatLineItem>(
  items: readonly T[] | null | undefined,
  seatType: TeamSeatType,
): T | null {
  return (items ?? []).find((item) => seatTypeOfLineItem(item) === seatType) ?? null;
}
