import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(resolve(import.meta.dirname, file), 'utf8');
const migration = read('0474_stripe_event_utc_and_unprocessable.sql');
const reversal = read('down/0474_stripe_event_utc_and_unprocessable.down.sql');
const code = (sql: string) => sql.replace(/--[^\n]*/g, '');

describe('stripe event idempotency migration (D-16, D-18)', () => {
  it('writes real instants, never UTC wall time, into timestamptz columns', () => {
    expect(code(migration)).not.toContain('timezone(');
    expect(code(migration)).toContain('v_now timestamptz := now()');
    expect(code(read('0020_functions.sql'))).toContain("timezone('utc'::text, now())");
  });

  it('adds the unprocessable status with an audit writer', () => {
    expect(migration).toContain("'unprocessable'::text");
    expect(migration).toContain('function public.mark_stripe_event_unprocessable(');
  });

  it('lets a resent unprocessable event be taken again; only succeeded is final', () => {
    const body = code(migration);
    const idempotent = body.slice(
      body.indexOf('function public.process_stripe_event_idempotent('),
      body.indexOf('function public.check_idempotent_stripe_event('),
    );
    expect(idempotent).toContain("if v_status = 'succeeded' then");
    expect(idempotent).not.toContain("'unprocessable'");
    expect(idempotent).toContain('attempts = coalesce(attempts, 0) + 1');
  });

  it('is reversed by restoring the 0020 behaviour and retracting the ledger row', () => {
    expect(code(reversal)).toContain("timezone('utc'::text, now())");
    expect(code(reversal)).toContain(
      'drop function if exists public.mark_stripe_event_unprocessable',
    );
    expect(reversal).toContain(
      "delete from public.schema_migrations where filename = '0474_stripe_event_utc_and_unprocessable.sql'",
    );
  });
});
