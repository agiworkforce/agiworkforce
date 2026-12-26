import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const name = '0502_governance_reads_ask_for_permissions';
const sql = readFileSync(join(__dirname, `${name}.sql`), 'utf8');
const down = readFileSync(join(__dirname, 'down', `${name}.down.sql`), 'utf8');

const POLICIES = [
  ['legal_holds', 'legal_holds_admin_read', 'content.govern'],
  ['legal_hold_custodians', 'legal_hold_custodians_admin_read', 'content.govern'],
  ['organization_retention_sweeps', 'retention_sweeps_admin_read', 'content.govern'],
  ['ediscovery_exports', 'ediscovery_exports_admin_read', 'content.govern'],
  ['organization_audit_destinations', 'audit_destinations_admin_read', 'policy.manage'],
  ['organization_encryption_keys', 'organization_encryption_keys_admin_read', 'admin.policy.view'],
  ['organization_key_rewrap_runs', 'organization_key_rewrap_runs_admin_read', 'admin.policy.view'],
] as const;

describe('0502 the governance reads ask for a permission', () => {
  it.each(POLICIES)('%s stays a read for app_rls, on %s with %s', (table, policy, permission) => {
    const statement = new RegExp(
      `create policy ${policy}\\s+on public\\.${table} for select to app_rls\\s+using \\(([^;]*)\\);`,
    ).exec(sql);
    expect(statement?.[1]).toContain(`'${permission}'`);
    expect(statement?.[1]).not.toMatch(/'owner'|'admin'/);
    expect(down).toMatch(new RegExp(`create policy ${policy}\\s+on public\\.${table} for select`));
  });

  it('changes nothing else, and its down file forgets the applied row', () => {
    expect(sql.match(/^create policy/gm)).toHaveLength(POLICIES.length);
    expect(sql).not.toMatch(/^\s*(grant|revoke|alter|update|insert|delete)\b/im);
    expect(down).toContain(`'${name}.sql'`);
  });
});
