import { describe, expect, it } from 'vitest';

import { isMissingRelation } from '../missing-relation';

const undefinedTable = (relation?: string, code = '42P01') =>
  Object.assign(
    new Error(relation === undefined ? 'boom' : `relation "${relation}" does not exist`),
    { code },
  );

describe('isMissingRelation', () => {
  it.each(['ad_events', 'ad_decisions'])(
    'reads the undefined-table error for %s as missing',
    (table) => {
      expect(isMissingRelation(undefinedTable(table), table)).toBe(true);
      expect(isMissingRelation(undefinedTable(`public.${table}`), table)).toBe(true);
    },
  );

  it('reads the code alone as missing when the error names no relation', () => {
    expect(isMissingRelation(undefinedTable(), 'ad_events')).toBe(true);
  });

  it('finds the code on the cause of a wrapped error', () => {
    expect(
      isMissingRelation(new Error('wrapped', { cause: undefinedTable('ad_events') }), 'ad_events'),
    ).toBe(true);
  });

  it.each([
    ['another database error', undefinedTable('ad_events', '42501'), 'ad_events'],
    ['a deadlock', Object.assign(new Error('deadlock detected'), { code: '40P01' }), 'ad_events'],
    ['a plain error', new Error('relation "ad_events" does not exist'), 'ad_events'],
    ['a different relation than the one named', undefinedTable('profiles'), 'ad_events'],
    ['a different relation, schema-qualified', undefinedTable('public.usage_events'), 'ad_events'],
    ['no table to ask about', undefinedTable('ad_events'), ''],
    ['nothing', undefined, 'ad_events'],
    ['a string', 'relation "ad_events" does not exist', 'ad_events'],
  ])('does not read %s as missing', (_label, error, table) => {
    expect(isMissingRelation(error, table)).toBe(false);
  });
});
