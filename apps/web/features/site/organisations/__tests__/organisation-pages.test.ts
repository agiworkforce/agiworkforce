import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ledgerRows } from '../../../../../../scripts/check-trust-claims.mjs';
import { AUDIT_ROWS } from '../AuditConsole';
import { readLanes } from '../BoundaryLanes';
import { readClaim } from '../claims';
import { POLICY_SWITCHES, PRIVACY_MODES, SECRET_MODES } from '../PolicyConsole';
import { EMPTY_ANSWERS, salesLetter } from '../sales-letter';

const ROOT = path.resolve(__dirname, '../../../../../..');
const source = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');
const rowsOf = (page: string): { ledger: string; label: string; value: string }[] =>
  ledgerRows(source(`apps/web/app/${page}/page.tsx`));

describe('a dated claim is read into columns without losing any of it', () => {
  const claims = rowsOf('trust').filter(({ ledger }) => ledger !== 'EVIDENCE');

  it('reads every published row', () => {
    expect(claims.length).toBeGreaterThan(25);
  });

  it.each(claims.map((row) => [row.label, row] as const))('%s', (_, row) => {
    const claim = readClaim(row);
    const checked = claim.checked ? ` As of ${claim.checked}.` : '';
    const detail = claim.detail ? ` ${claim.detail}` : '';
    expect(`${claim.state}.${detail}${checked}`).toBe(row.value);
    if (/^(?:Not|Partial)/u.test(row.value)) expect(claim.kind).not.toBe('done');
    if (/exemption|gap|as a role/u.test(claim.state)) expect(claim.kind).toBe('part');
  });

  it('gives every row an address of its own', () => {
    const ids = claims.map((row) => readClaim(row).id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('the boundary table', () => {
  it('finds three answers in every kind of data /security lists', () => {
    const rows = rowsOf('security').filter(({ ledger }) => ledger === 'DATA_ROWS');
    expect(rows.length).toBeGreaterThan(5);
    for (const row of rows) {
      const lanes = readLanes(row.value);
      expect(lanes, row.label).toHaveLength(3);
      expect(`Local: ${lanes[0]} BYOK: ${lanes[1]} Cloud: ${lanes[2]}`).toBe(row.value);
    }
  });
});

describe('the working console says what the product says', () => {
  const policy = source('apps/web/features/settings/sections/WorkspacePolicySection.tsx');

  it('uses the policy page’s own titles and notes, on and off', () => {
    for (const { title, on, off } of POLICY_SWITCHES) {
      expect(policy).toContain(`title="${title}"`);
      expect(policy).toContain(on);
      expect(policy).toContain(off);
    }
    for (const [value, { label, hint }] of Object.entries(SECRET_MODES)) {
      expect(policy).toMatch(new RegExp(`value: '${value}',\\s*label: '${label}',`, 'u'));
      expect(policy).toContain(hint);
    }
    for (const label of Object.values(PRIVACY_MODES)) expect(policy).toContain(`label: '${label}'`);
  });

  it('lists only events the audit trail records', () => {
    const events = source('apps/web/lib/security-audit.ts');
    for (const [, , action] of AUDIT_ROWS) expect(events).toContain(`'${action}'`);
  });

  it('invites with the roles and words of the team page', () => {
    const team =
      source('apps/web/features/settings/sections/TeamSection.tsx') +
      source('apps/web/features/settings/lib/settings-rows.ts');
    const invite = source('apps/web/features/site/organisations/InviteConsole.tsx');
    for (const words of [
      'Invite teammate',
      'Invitations expire after 7 days.',
      'Create invitation',
      'No pending invitations.',
      'Revoke invitation for ',
    ]) {
      expect(team).toContain(words);
      expect(invite).toContain(words);
    }
    expect(team).toContain('Active members and pending invitations each reserve one seat.');
  });
});

describe('the commands /integrations hands out', () => {
  it('are ones the CLI parses', () => {
    const cli = source('apps/cli/src/lib.rs');
    expect(cli).toMatch(/"agi", "mcp", "add", "srv", "--url", "https:\/\/example\.test"/u);
    expect(source('apps/web/app/get-started/page.tsx')).toContain(
      'agi --provider ollama --model <model>',
    );
    expect(source('apps/web/content/docs/get-started/cli.md')).toContain('agi login <provider>');
  });
});

describe('the sales message', () => {
  it('asks every question, and answers the ones that were answered', () => {
    expect(salesLetter(EMPTY_ANSWERS).split('\n')).toHaveLength(6);
    expect(
      salesLetter({ ...EMPTY_ANSWERS, size: ' 40 ', controls: ['Audit export', 'Single sign-on'] }),
    ).toContain('Controls that matter first: Audit export, Single sign-on');
    expect(salesLetter({ ...EMPTY_ANSWERS, size: ' 40 ' })).toMatch(/^Team size: 40\n/u);
  });
});
