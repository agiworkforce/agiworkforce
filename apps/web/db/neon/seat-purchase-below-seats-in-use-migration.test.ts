import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const name = '0467_seat_purchase_below_seats_in_use';
const sql = readFileSync(join(__dirname, `${name}.sql`), 'utf8');
const down = readFileSync(join(__dirname, 'down', `${name}.down.sql`), 'utf8');
const lifecycle = readFileSync(join(__dirname, '0085_organization_seats_lifecycle.sql'), 'utf8');

function executableOf(text: string): string {
  return text
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');
}

const executable = executableOf(sql);
const downExecutable = executableOf(down);

const FUNCTIONS = [
  'sync_organization_membership_state',
  'sync_organization_invitation_seats',
] as const;

function definitionOf(text: string, fn: string): string {
  const start = text.indexOf(`create or replace function public.${fn}()`);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = text.indexOf('\n$$;', start);
  expect(end).toBeGreaterThan(start);
  return text.slice(start, end + '\n$$;'.length);
}

function withoutCeilingBlock(definition: string): string {
  return definition.replace(
    /\n {2}if (tg_op = 'INSERT'|seat_delta > 0) and exists \([\s\S]*?\n {2}end if;\n/,
    '',
  );
}

function ceilingBlockOf(definition: string): string {
  const block =
    /\n {2}if (?:tg_op = 'INSERT'|seat_delta > 0) and exists \([\s\S]*?\n {2}end if;\n/.exec(
      definition,
    );
  expect(block).not.toBeNull();
  return block![0];
}

describe('0467 seat purchase below the seats in use', () => {
  it('drops the seat ceiling CHECK and declares the drop destructive', () => {
    expect(executable).toMatch(
      /alter table public\.organizations\s+drop constraint if exists organizations_seats_within_license;/,
    );
    expect(executable).not.toMatch(/add constraint organizations_seats_within_license/);
    expect(sql).toMatch(/^-- destructive: \S/m);
  });

  it('keeps each trigger function exactly as 0085 wrote it apart from the added refusal', () => {
    for (const fn of FUNCTIONS) {
      expect(withoutCeilingBlock(definitionOf(executable, fn))).toBe(definitionOf(lifecycle, fn));
    }
  });

  it('refuses a new member past the licence under the constraint name the application maps', () => {
    const block = ceilingBlockOf(definitionOf(executable, 'sync_organization_membership_state'));
    expect(block).toMatch(/^\n {2}if tg_op = 'INSERT' and exists \(/);
    expect(block).toMatch(/o\.seats_consumed > o\.licensed_seats/);
    expect(block).toMatch(/errcode = 'check_violation'/);
    expect(block).toMatch(/constraint = 'organizations_seats_within_license'/);
    expect(block).toMatch(/raise exception '[^']*\(organizations_seats_within_license\)'/);
  });

  it('refuses an invitation that takes a seat past the licence, never one that releases a seat', () => {
    const block = ceilingBlockOf(definitionOf(executable, 'sync_organization_invitation_seats'));
    expect(block).toMatch(/^\n {2}if seat_delta > 0 and exists \(/);
    expect(block).toMatch(/o\.seats_consumed > o\.licensed_seats/);
    expect(block).toMatch(/errcode = 'check_violation'/);
    expect(block).toMatch(/constraint = 'organizations_seats_within_license'/);
    expect(block).toMatch(/raise exception '[^']*\(organizations_seats_within_license\)'/);
  });

  it('checks the counter only after the update that takes the organization row lock', () => {
    for (const fn of FUNCTIONS) {
      const definition = definitionOf(executable, fn);
      expect(definition.indexOf('update public.organizations as o')).toBeLessThan(
        definition.indexOf('o.seats_consumed > o.licensed_seats'),
      );
    }
  });

  it('keeps security definer, the pinned search_path and the revoke from public', () => {
    for (const fn of FUNCTIONS) {
      const definition = definitionOf(executable, fn);
      expect(definition).toMatch(
        /language plpgsql\nsecurity definer\nset search_path = public, pg_temp\nas \$\$/,
      );
      expect(executable).toContain(`revoke all on function public.${fn}() from public;`);
    }
    expect(executable).not.toMatch(/\bgrant\b|\balter function\b|owner to/i);
  });

  it('runs in one transaction', () => {
    expect(executable.trim()).toMatch(/^begin;/);
    expect(executable.trim()).toMatch(/commit;$/);
  });

  it('reverses to the 0085 bodies and a validated CHECK, and retracts its ledger row', () => {
    for (const fn of FUNCTIONS) {
      expect(definitionOf(downExecutable, fn)).toBe(definitionOf(lifecycle, fn));
      expect(downExecutable).toContain(`comment on function public.${fn}() is null;`);
    }
    expect(downExecutable).toMatch(
      /add constraint organizations_seats_within_license check \(seats_consumed <= licensed_seats\);/,
    );
    expect(downExecutable).not.toMatch(/not valid/);
    expect(downExecutable).toContain(`filename = '${name}.sql'`);
    expect(downExecutable.trim()).toMatch(/^begin;/);
    expect(downExecutable.trim()).toMatch(/commit;$/);
  });
});
