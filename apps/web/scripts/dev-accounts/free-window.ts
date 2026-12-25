import type { DatabaseAdapter } from '@agiworkforce/data-layer';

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
      toCap ? target : Math.max(1, target - spentMicrousd),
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

export type FreeLongWindow = 'week' | 'month';

/** A Free account's life, as filling its week or its month needs it. */
export interface FreeAccountDays {
  /** Uses what the short window has left today. */
  spendToday(day: number): Promise<void>;
  /** Whether the week or the month is used up. */
  isFull(): Promise<boolean>;
  /** Makes everything the account did one short window older. */
  passOneDay(): Promise<void>;
}

/** An account month is 28 days at the shortest, and every day spent has to stay inside it. */
const MAX_FREE_FILL_DAYS = 26;

/**
 * Uses up a Free account's week or month the way a person does, one short window at a time, and
 * ends a day later, so that the short window is open again and the long one alone refuses.
 */
export async function fillFreeLongWindow(
  account: FreeAccountDays,
  maxDays = MAX_FREE_FILL_DAYS,
): Promise<{ days: number }> {
  for (let day = 0; day < maxDays; day += 1) {
    await account.spendToday(day);
    const full = await account.isFull();
    await account.passOneDay();
    if (full && (await account.isFull())) return { days: day + 1 };
  }
  throw new Error(`The long Free window was not filled within ${maxDays} days`);
}

/** The account's month begins now, so the days it is about to live all fall in one month. */
export async function beginFreeMonthNow(db: DatabaseAdapter, userId: string): Promise<void> {
  await db.execute('update public.profiles set created_at = now() where id = $1', [userId]);
}

export async function ageFreeAccount(
  db: DatabaseAdapter,
  userId: string,
  minutes: number,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(
      `update public.free_daily_usage_reservations
          set created_at = created_at - make_interval(mins => $2),
              window_started_at = window_started_at - make_interval(mins => $2),
              settled_at = settled_at - make_interval(mins => $2)
        where user_id = $1`,
      [userId, minutes],
    );
    await tx.execute(
      'update public.profiles set created_at = created_at - make_interval(mins => $2) where id = $1',
      [userId, minutes],
    );
  });
}
