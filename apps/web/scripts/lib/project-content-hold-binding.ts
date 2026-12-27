import assert from 'node:assert/strict';
import { projectContentHoldFunctionSql } from '../../lib/services/legal-hold-gate';

type Query = (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

const CANONICAL_COPY = 'pg_temp.app_project_content_held';

function withoutName(definition: unknown): string {
  return String(definition).replace(/^(CREATE OR REPLACE FUNCTION )[^(]+\(/, '$1(');
}

/**
 * Asks the database which function answers for a legal hold on project content. A migration can
 * bind it from a do block or from text it puts together, so no reading of the files settles this.
 * Postgres prints the installed function and a temporary copy of the canonical one, and every
 * property it prints has to be the same: body, arguments, result, definer rights, search path.
 */
export async function assertProjectContentHoldBinding(query: Query): Promise<void> {
  const installed = await query(
    `select pg_get_functiondef(p.oid) as definition,
            has_function_privilege('app_rls', p.oid, 'EXECUTE') as member_may_ask,
            exists (select 1
                      from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) granted
                     where granted.grantee = 0
                       and granted.privilege_type = 'EXECUTE') as public_may_ask
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = 'app_project_content_held'`,
  );
  assert.equal(installed.length, 1, 'One function has to answer for holds on project content');
  const held = installed[0]!;

  await query(
    projectContentHoldFunctionSql().replace('public.app_project_content_held', CANONICAL_COPY),
  );
  const [canonical] = await query(
    `select pg_get_functiondef('${CANONICAL_COPY}(uuid,text)'::regprocedure) as definition`,
  );
  await query(`drop function ${CANONICAL_COPY}(uuid,text)`);

  assert.equal(
    withoutName(held['definition']),
    withoutName(canonical!['definition']),
    'The installed hold binding must be the one its canonical predicate generates',
  );
  assert.equal(held['member_may_ask'], true, 'app_rls must be able to ask for a hold');
  assert.equal(held['public_may_ask'], false, 'Only named roles may ask for a hold');
}
