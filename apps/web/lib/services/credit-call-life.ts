import 'server-only';

import { hostname } from 'node:os';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';
import { isPlatformHosted } from '@/lib/server/hosting';

/**
 * The sign of life of a chat turn that runs on credits without a plan. Only a few
 * of those run at once (0488), so one whose process died must not keep its place
 * until its lease ends, which is hours for a turn with tools. The process that runs
 * a turn writes the time to its row while it runs, whatever the turn waits for.
 */

const SIGN_INTERVAL_MS = 60_000;
/** A turn that missed two signs is taken for lost. */
export const CREDIT_CALL_ALIVE_SECONDS = 180;

export interface CreditCall {
  db: DatabaseAdapter;
  userId: string;
  idempotencyKey: string;
}

type StopSigns = () => void;

const signing = new Map<string, Set<StopSigns>>();
const stopOf = new WeakMap<CreditCall, StopSigns>();

const callKey = (call: Pick<CreditCall, 'userId' | 'idempotencyKey'>): string =>
  `${call.userId}\n${call.idempotencyKey}`;

/** Which server signs, so that a restarted one can give back the places it held. */
export const creditCallServer = (): string => hostname();

async function sign(call: CreditCall): Promise<boolean> {
  const rows = await call.db.query<{ id: string }>(
    `update public.managed_usage_requests
        set credit_call_seen_at = now(), credit_call_server = $3
      where user_id = $1 and idempotency_key = $2
        and credit_call_seen_at is not null
        and status in ('reserving', 'reserved', 'provider_started')
      returning id`,
    [call.userId, call.idempotencyKey, creditCallServer()],
  );
  return rows.length > 0;
}

/** Signs for a turn this process runs, at once and every minute, until stopped or settled. */
export function keepCreditCallAlive(
  call: CreditCall,
  everyMs: number = SIGN_INTERVAL_MS,
): StopSigns {
  const key = callKey(call);
  const stop = () => {
    clearInterval(timer);
    const others = signing.get(key);
    others?.delete(stop);
    if (others?.size === 0) signing.delete(key);
  };
  const signOnce = () =>
    void sign(call).then(
      (running) => {
        if (!running) stop();
      },
      (error: unknown) =>
        logger.warn(
          { error, userId: call.userId },
          'A turn on credits could not sign that it runs',
        ),
    );
  const timer = setInterval(signOnce, everyMs);
  (timer as unknown as { unref?: () => void }).unref?.();
  signing.set(key, (signing.get(key) ?? new Set()).add(stop));
  stopOf.set(call, stop);
  signOnce();
  return stop;
}

/** Another process runs the turn from here on and signs for it. */
export function handOverCreditCall(call: CreditCall | null | undefined): void {
  if (call) stopOf.get(call)?.();
}

/** The turn is settled: nobody signs for it any more. */
export function endCreditCall(call: Pick<CreditCall, 'userId' | 'idempotencyKey'>): void {
  for (const stop of [...(signing.get(callKey(call)) ?? [])]) stop();
}

/**
 * Gives back the places of the turns this server ran before it was restarted. One
 * that goes on, because its workflow is resumed, signs again and takes its place
 * back. A platform's instances have no name that outlives them: their lost turns
 * end by the missing sign.
 */
export async function freeCreditCallsOfThisServer(
  db: DatabaseAdapter,
  startedSecondsAgo: number = process.uptime(),
): Promise<number> {
  if (isPlatformHosted()) return 0;
  const rows = await db.query<{ id: string }>(
    `update public.managed_usage_requests
        set credit_call_seen_at = to_timestamp(0)
      where credit_call_server = $1
        and credit_call_seen_at > to_timestamp(0)
        and credit_call_seen_at < now() - make_interval(secs => $2::double precision)
        and status in ('reserving', 'reserved', 'provider_started')
      returning id`,
    [creditCallServer(), startedSecondsAgo],
  );
  return rows.length;
}
