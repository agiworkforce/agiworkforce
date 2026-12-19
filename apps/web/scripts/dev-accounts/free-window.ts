export type FreeWindowHold<Reservation> =
  { ok: true; reservation: Reservation; reservedMicrousd: number } | { ok: false };

/** The Free-trial meter, reduced to the two calls a turn makes: hold, then settle in full. */
export interface FreeWindowMeter<Reservation> {
  budgetMicrousd: number;
  begin(requestId: string, estimatedMicrousd: number): Promise<FreeWindowHold<Reservation>>;
  settleInFull(reservation: Reservation): Promise<void>;
}

export interface FreeWindowFill {
  spentMicrousd: number;
  /** True once the meter refused a further hold, which is what a Free turn meets at the cap. */
  atCap: boolean;
}

const PERCENT = 100;

/**
 * Spends a Free account's usage window the way its turns do: each step holds what is left (the
 * meter caps one hold) and settles that hold in full. Below 100 percent it stops at the target;
 * at 100 it goes on until the meter refuses, so the account sits exactly at its cap.
 */
export async function fillFreeWindow<Reservation>(
  percent: number,
  requestIdPrefix: string,
  meter: FreeWindowMeter<Reservation>,
  maxSteps = 500,
): Promise<FreeWindowFill> {
  const toCap = percent >= PERCENT;
  const target = toCap
    ? meter.budgetMicrousd
    : Math.floor((meter.budgetMicrousd * percent) / PERCENT);
  let spentMicrousd = 0;
  for (let step = 0; step < maxSteps; step += 1) {
    if (!toCap && spentMicrousd >= target) return { spentMicrousd, atCap: false };
    const hold = await meter.begin(
      `${requestIdPrefix}:${step}`,
      Math.max(1, target - spentMicrousd),
    );
    if (!hold.ok) {
      if (toCap) return { spentMicrousd, atCap: true };
      throw new Error(
        `The Free window refused a hold at ${spentMicrousd} of ${target} microdollars, below its target`,
      );
    }
    if (hold.reservedMicrousd <= 0) {
      throw new Error('The Free window granted an empty hold, so it cannot be filled');
    }
    await meter.settleInFull(hold.reservation);
    spentMicrousd += hold.reservedMicrousd;
  }
  throw new Error(`The Free window was not filled within ${maxSteps} holds`);
}
