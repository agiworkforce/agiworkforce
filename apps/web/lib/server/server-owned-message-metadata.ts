import {
  KEPT_WHEN_UNNAMED_MESSAGE_METADATA_KEYS,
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
    || ${storedKeysSql(current, SERVER_OWNED_MESSAGE_METADATA_KEYS)})`;
}
