import 'server-only';

import { MICROUSD_PER_CREDIT } from '@agiworkforce/types';

const API_KEY_SETTING = 'agi.developer_api_key_id';
const PARENT_REQUEST_SETTING = 'agi.managed_usage_parent_key';
const MICROUSD_PER_CREDIT_SETTING = 'agi.microusd_per_credit';

const USER_ID_ARGUMENT = '$1::text';

/**
 * Tells admission (0495) whose request this is, transaction-local and in the
 * statement that reserves: the API key that sent it, whose project limit then
 * applies, or the request it runs inside, whose key it takes over. The limit
 * was applied when that request was admitted, so it does not stop what the
 * request starts. The function's first argument is made to depend on the
 * settings, so Postgres evaluates them before the function runs.
 */
export function withDeveloperKey(
  sql: string,
  params: readonly unknown[],
  request: { apiKeyId?: string | undefined; parentIdempotencyKey?: string | undefined },
): { sql: string; params: unknown[] } {
  const { apiKeyId, parentIdempotencyKey } = request;
  if (!apiKeyId && !parentIdempotencyKey) return { sql, params: [...params] };
  if (!sql.includes(USER_ID_ARGUMENT)) {
    throw new Error('A reservation statement must take the user id as $1::text');
  }
  const settings = [
    [API_KEY_SETTING, parentIdempotencyKey ? '' : (apiKeyId ?? '')],
    [PARENT_REQUEST_SETTING, parentIdempotencyKey ?? ''],
    [MICROUSD_PER_CREDIT_SETTING, String(MICROUSD_PER_CREDIT)],
  ] as const;
  const applied = settings
    .map(([name], index) => `set_config('${name}', $${params.length + index + 1}::text, true)`)
    .join(' || ');
  const dependent = sql.replace(
    USER_ID_ARGUMENT,
    () => `case when developer_key.applied is not null then ${USER_ID_ARGUMENT} end`,
  );
  return {
    sql: `select reserved.*
            from (select ${applied} as applied) developer_key
            cross join lateral (${dependent}) reserved`,
    params: [...params, ...settings.map(([, value]) => value)],
  };
}
