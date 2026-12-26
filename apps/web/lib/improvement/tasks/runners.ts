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
