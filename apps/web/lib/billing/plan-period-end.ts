/**
 * A plan's period end as the `/api/me` contract sends it: Unix seconds, or null
 * when the plan has no period. A missing stored date reaches the server as the
 * Unix epoch (`new Date(null)`), which a client would print as 1970, so any
 * instant at or before the epoch is no period at all.
 */
export function planPeriodEndSeconds(value: string | Date | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) && ms > 0 ? ms / 1000 : null;
}
