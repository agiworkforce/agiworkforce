import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

/** Notes that a runner asked for work, which is how the console knows one is alive. */
export async function recordRunnerSeen(
  db: DatabaseAdapter,
  runner: { runnerId: string; engine: string },
): Promise<void> {
  await db.execute(
    `insert into public.improvement_runners (runner_id, engine) values ($1, $2)
     on conflict (runner_id) do update set engine = excluded.engine, last_seen_at = now()`,
    [runner.runnerId, runner.engine],
  );
}

/** Longer than one pass over everything there is to watch takes. */
const SEEN_MINUTES = 30;

export async function runnerSeenRecently(db: DatabaseAdapter, runnerId: string): Promise<boolean> {
  const rows = await db.query(
    `select 1 from public.improvement_runners
      where runner_id = $1 and last_seen_at > now() - make_interval(mins => $2)`,
    [runnerId, SEEN_MINUTES],
  );
  return rows.length > 0;
}
