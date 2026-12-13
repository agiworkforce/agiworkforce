import { SERVER_OWNED_MESSAGE_METADATA_KEYS } from '@agiworkforce/cloud-contracts';

/**
 * A client save's metadata with the stored row's server-owned keys put back
 * (`SERVER_OWNED_MESSAGE_METADATA_KEYS`): a client replaces a row's metadata
 * whole, and these record what the server saw a turn read, which the
 * completions route's trust check relies on. `current` names the stored row.
 */
export function withServerOwnedMetadataKeptSql(current: string, incoming: string): string {
  const keys = SERVER_OWNED_MESSAGE_METADATA_KEYS.map((key) => `'${key}'`).join(', ');
  return `((${incoming}) || coalesce((
    select jsonb_object_agg(kept.key, kept.value)
      from jsonb_each(
        case when jsonb_typeof(${current}.metadata) = 'object'
          then ${current}.metadata else '{}'::jsonb end
      ) as kept
     where kept.key in (${keys})
  ), '{}'::jsonb))`;
}
