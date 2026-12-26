import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { RunnerHistoryEntry } from '@agiworkforce/cloud-contracts/improvement';

import { safeText } from '../tasks/safe-text';

const TITLE_MAX = 300;
const BODY_MAX = 2_000;
const REF_MAX = 120;

/**
 * Stores repository records that reports are matched against: known flaws, issues, pull
 * requests, commits and release notes. The runner sends the same ones again on every run,
 * so a row is written only when something in it changed.
 */
export async function storeHistory(
  db: DatabaseAdapter,
  entries: readonly RunnerHistoryEntry[],
): Promise<{ changed: number }> {
  const rows = new Map<string, Record<string, unknown>>();
  for (const entry of entries) {
    const ref = safeText(entry.ref, REF_MAX);
    const title = safeText(entry.title, TITLE_MAX);
    if (!ref || !title) continue;
    rows.set(`${entry.kind}:${ref}`, {
      kind: entry.kind,
      ref,
      title,
      body: safeText(entry.body ?? '', BODY_MAX),
      state: entry.state,
      commit_sha: entry.commitSha ?? null,
      dated_at: entry.occurredAt ?? null,
      released_on: [...new Set(entry.releasedOn ?? [])].sort(),
    });
  }
  if (rows.size === 0) return { changed: 0 };
  const changed = await db.execute(
    `insert into public.improvement_history as h
       (kind, ref, title, body, state, commit_sha, dated_at, released_on)
     select kind, ref, title, body, state, commit_sha, dated_at, released_on
       from jsonb_to_recordset($1::jsonb) as entry(
         kind text, ref text, title text, body text, state text, commit_sha text,
         dated_at timestamptz, released_on text[])
     on conflict (kind, ref) do update
        set title = excluded.title, body = excluded.body, state = excluded.state,
            commit_sha = excluded.commit_sha, dated_at = excluded.dated_at,
            released_on = excluded.released_on
      where (h.title, h.body, h.state, h.commit_sha, h.dated_at, h.released_on)
            is distinct from
            (excluded.title, excluded.body, excluded.state, excluded.commit_sha,
             excluded.dated_at, excluded.released_on)`,
    [JSON.stringify([...rows.values()])],
  );
  return { changed };
}
