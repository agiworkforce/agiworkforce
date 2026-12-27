import {
  KEPT_WHEN_UNNAMED_MESSAGE_METADATA_KEYS,
  RESEARCH_PLAN_CANCELLED_METADATA_KEY,
  SERVER_OWNED_MESSAGE_METADATA_KEYS,
} from '@agiworkforce/cloud-contracts';

function storedKeysSql(current: string, names: readonly string[]): string {
  const keys = names.map((key) => `'${key}'`).join(', ');
  return `coalesce((
    select jsonb_object_agg(kept.key, kept.value)
      from jsonb_each(
        case when jsonb_typeof(${current}.metadata) = 'object'
          then ${current}.metadata else '{}'::jsonb end
      ) as kept
     where kept.key in (${keys})
  ), '{}'::jsonb)`;
}

/**
 * The stored plan of a message whose plan was cancelled, for a save to lay over what it brings: a
 * page or a run that still has the plan as it was proposed must not offer it again.
 * `current` names the stored row.
 */
export function cancelledResearchPlanKeptSql(current: string): string {
  return `(case when jsonb_typeof(${current}.metadata) = 'object'
             and ${current}.metadata ? '${RESEARCH_PLAN_CANCELLED_METADATA_KEY}'
        then jsonb_build_object('research', ${current}.metadata -> 'research')
        else '{}'::jsonb end)`;
}

/**
 * A client save's metadata with the stored row's server-owned keys put back
 * (`SERVER_OWNED_MESSAGE_METADATA_KEYS`): a client replaces a row's metadata
 * whole, and these record what the server saw a turn read, which the
 * completions route's trust check relies on. A key the client may write but
 * left out (`KEPT_WHEN_UNNAMED_MESSAGE_METADATA_KEYS`) keeps its stored value.
 * `current` names the stored row.
 */
export function withServerOwnedMetadataKeptSql(current: string, incoming: string): string {
  return `(${storedKeysSql(current, KEPT_WHEN_UNNAMED_MESSAGE_METADATA_KEYS)}
    || (${incoming})
    || ${storedKeysSql(current, SERVER_OWNED_MESSAGE_METADATA_KEYS)}
    || ${cancelledResearchPlanKeptSql(current)})`;
}
