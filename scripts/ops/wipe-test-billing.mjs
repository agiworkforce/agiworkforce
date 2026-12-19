#!/usr/bin/env node
// One-time launch operation: permanently delete the test billing history of
// every account (docs/decisions/2026-11-28-global-usd-catalog.md, "Test billing
// history wiped at launch"). Every subscription before launch belongs to the
// owner's own accounts, so there is no customer record to keep. User accounts,
// conversations, content, settings and every audit or compliance record stay,
// and Stripe's own records are untouched.
//
// It is deliberately not a migration: the append-only chain re-runs on every
// new database and replayed branch, and this must run once, on production, on
// the founder's command. Procedure: docs/runbooks/billing-catalog-migration.md §6.
//
//   node scripts/ops/wipe-test-billing.mjs --database NAME
//       dry run (the default): prints row counts per table, changes nothing.
//   node scripts/ops/wipe-test-billing.mjs --execute --database NAME \
//       --backup-branch BRANCH --target production --confirm-production
//       deletes, in one transaction, in foreign-key-safe order.
//
// Connection precedence: AGI_DATABASE_URL, DATABASE_URL, NEON_DATABASE_URL.
// The connection string is never printed.
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

export class WipeContractError extends Error {
  constructor(message) {
    super(message);
    this.name = 'WipeContractError';
  }
}

/**
 * Deleted in this order, so a table comes before every listed table it
 * references: credit_transactions before token_credits, token_credits before
 * subscriptions, expiring_credit_purchases before credit_transactions,
 * payment records before invoices, contracts before agreements, request
 * extensions before managed usage requests. The foreign keys are read from the
 * schema the migration chain builds; the scratch test checks the order.
 */
export const WIPE_TABLES = Object.freeze([
  { table: 'credit_settlement_jobs', why: 'queued and settled credit charges' },
  { table: 'credit_idempotency_keys', why: 'replay keys of credit charges' },
  { table: 'expiring_credit_purchases', why: 'prepaid top-up balances and their expiry' },
  {
    table: 'credit_transactions',
    why: 'the credit ledger: grants, purchases, deductions, refunds',
  },
  { table: 'bonus_credit_grants', why: 'bonus and referral credit grants' },
  { table: 'token_credits', why: 'credit accounts and prepaid balances' },
  { table: 'subscriptions', why: 'subscriptions and the plan entitlement they carry' },
  {
    table: 'organization_subscription_state_transitions',
    why: 'history of workspace subscription states',
  },
  { table: 'enterprise_offline_payment_records', why: 'offline payments against invoices' },
  { table: 'organization_billing_invoices', why: 'workspace invoices' },
  { table: 'organization_billing_contracts', why: 'workspace billing contracts and entitlements' },
  { table: 'organization_commercial_agreements', why: 'enterprise order forms' },
  { table: 'billing_refund_requests', why: 'refund requests' },
  { table: 'billing_disputes', why: 'payment disputes' },
  { table: 'mobile_iap_transactions', why: 'App Store and Google Play purchases' },
  { table: 'mobile_iap_notification_receipts', why: 'store purchase notifications received' },
  { table: 'usage_limit_promotion_grants', why: 'usage-limit resets and uplifts granted' },
  { table: 'managed_usage_request_extensions', why: 'managed usage: per-request extensions' },
  { table: 'managed_usage_requests', why: 'managed usage: each metered request' },
  { table: 'usage_events', why: 'metered usage events' },
  { table: 'organization_usage_ledger', why: 'workspace usage and margin ledger' },
  { table: 'free_daily_usage_reservations', why: 'Free plan daily usage' },
  { table: 'website_auto_economy_trial_usage', why: 'website trial usage' },
  { table: 'free_usage_external_spend', why: 'Free spend with no reservation row (live voice)' },
  { table: 'free_usage_budget_alerts', why: 'Free budget threshold crossings per period' },
  {
    table: 'free_usage_budget_counters',
    why: 'Free budget holds and spend per line and period',
  },
  { table: 'managed_usage_plan_breaker_holds', why: 'plan breaker: what each request admitted' },
  {
    table: 'managed_usage_plan_daily_accounts',
    why: 'plan breaker: accounts that reserved per plan and day',
  },
  {
    table: 'managed_usage_plan_daily_spend',
    why: 'plan breaker: committed spend per plan and day',
  },
  {
    table: 'managed_usage_plan_daily_spend_changes',
    why: 'plan breaker: settlement changes not yet folded into the plan-day spend',
  },
  { table: 'managed_usage_plan_breaker_alerts', why: 'plan breaker: alerts and trips per day' },
  { table: 'organization_spend_alerts', why: 'spend alert state per period' },
  {
    table: 'organization_spend_ceiling_alerts',
    why: 'organization spend ceiling threshold crossings per month',
  },
  { table: 'provider_cost_events', why: 'cost of goods: provider spend per request' },
  {
    table: 'provider_cost_reconciliation_days',
    why: 'cost of goods: provider-reported daily cost',
  },
  { table: 'cogs_adjustments', why: 'cost of goods: fees, refunds, chargebacks, tax' },
]);

/** Kept, though the name looks like billing. A table this list and WIPE_TABLES both miss blocks the wipe. */
export const KEPT_TABLES = Object.freeze([
  {
    table: 'processed_stripe_events',
    why: 'webhook replay guard; keeping it stops an old event re-provisioning a wiped subscription',
  },
  {
    table: 'stripe_cogs_import_coverage',
    why: 'import cursor; resetting it would re-import the Stripe fees just wiped',
  },
  {
    table: 'infrastructure_vendor_bills',
    why: "the company's real vendor invoices, not customer billing",
  },
  {
    table: 'mobile_iap_accounts',
    why: 'the account token StoreKit and Play bind purchases to; an identity link',
  },
  { table: 'mobile_app_transactions', why: 'Apple app-attest sign-in records, not purchases' },
  { table: 'auto_reload_settings', why: 'a user setting, not history' },
  { table: 'personal_spend_limits', why: 'a user setting, not history' },
  { table: 'organization_spend_limits', why: 'a workspace setting, not history' },
  {
    table: 'organization_spend_policy',
    why: 'operator defaults for organization spend ceilings, not history',
  },
  { table: 'free_usage_budget_lines', why: 'operator Free budget configuration, not history' },
  { table: 'free_usage_controls', why: 'operator Free usage switches, not history' },
  { table: 'managed_usage_plan_breakers', why: 'operator plan breaker multiples, not history' },
  { table: 'usage_limit_promotions', why: 'promotion configuration, not a grant' },
  { table: 'referral_codes', why: 'referral identity; its credit grants are wiped' },
  { table: 'referrals', why: 'who referred whom; the credit link is nulled by its foreign key' },
  {
    table: 'cloud_agent_run_budgets',
    why: 'run state of cloud agent runs, which are user content',
  },
  { table: 'web_push_subscriptions', why: 'push notification endpoints, not billing' },
  { table: 'connector_oauth_grants', why: 'connector authorisations, not credit' },
  { table: 'connector_tool_session_grants', why: 'connector permissions, not credit' },
  { table: 'desktop_sign_in_grants', why: 'sign-in handoff, not credit' },
  { table: 'support_access_grants', why: 'support access consent, an audit record' },
  { table: 'erasure_ledger_replays', why: 'privacy erasure compliance record' },
  { table: 'plan_key_migration_0446_backup', why: 'migration 0442 reversal record' },
  { table: 'plan_key_migration_0474_backup', why: 'migration 0474 reversal record' },
]);

/** Billing-looking names a person must classify before the wipe may run. */
const BILLING_LIKE =
  /(credit|billing|subscription|invoice|payment|refund|dispute|usage|cogs|cost|iap|purchase|ledger|grant|spend|stripe|promotion|referral|vendor_bill|top_?up|entitlement)/u;

/** Workspace columns that carry the entitlement; stripe_customer_id stays, as Stripe does. */
export const ORGANIZATION_RESET = Object.freeze({
  billing_plan_tier: null,
  stripe_subscription_id: null,
  licensed_premium_seats: 0,
  seat_billing_updated_at: null,
});

const TARGETS = new Set(['local', 'branch', 'production']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

export function parseArgs(argv) {
  const options = {
    execute: false,
    confirmProduction: false,
    target: undefined,
    database: undefined,
    backupBranch: undefined,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = () => {
      const next = argv[++index];
      if (next === undefined || next.startsWith('--')) {
        throw new WipeContractError(`${argument} needs a value`);
      }
      return next;
    };
    if (argument === '--') continue;
    else if (argument === '--dry-run') options.execute = false;
    else if (argument === '--execute') options.execute = true;
    else if (argument === '--confirm-production') options.confirmProduction = true;
    else if (argument === '--target') options.target = value();
    else if (argument === '--database') options.database = value();
    else if (argument === '--backup-branch') options.backupBranch = value();
    else if (argument === '--help' || argument === '-h') options.help = true;
    else throw new WipeContractError(`Unknown argument: ${argument}`);
  }
  return options;
}

export function connectionString(env) {
  const value = env.AGI_DATABASE_URL ?? env.DATABASE_URL ?? env.NEON_DATABASE_URL;
  if (!value) {
    throw new WipeContractError('Set AGI_DATABASE_URL (or DATABASE_URL) to the target database');
  }
  return value;
}

/** Refuses an execute that does not name its target, its database and its backup branch. */
export function assertExecutable(options, { host, database }) {
  if (!options.execute) return;
  const target = options.target ?? (LOCAL_HOSTS.has(host) ? 'local' : undefined);
  if (!target || !TARGETS.has(target)) {
    throw new WipeContractError('--execute requires --target local|branch|production');
  }
  if (target === 'local' && !LOCAL_HOSTS.has(host)) {
    throw new WipeContractError('--target local refuses a non-local database host');
  }
  if (target === 'production' && !options.confirmProduction) {
    throw new WipeContractError('Production mutation requires --confirm-production');
  }
  if (!options.database) {
    throw new WipeContractError('--execute requires --database, the name of the database it wipes');
  }
  if (options.database !== database) {
    throw new WipeContractError(
      `--database ${options.database} does not match the connected database ${database}; nothing was changed`,
    );
  }
  if (!options.backupBranch) {
    throw new WipeContractError(
      '--execute requires --backup-branch, the Neon branch of production made before the wipe; it is the only way back',
    );
  }
}

const quote = (identifier) => `"${identifier.replaceAll('"', '""')}"`;

async function existingTables(client) {
  const { rows } = await client.query(
    `select tablename from pg_tables where schemaname = 'public' order by tablename`,
  );
  return rows.map((row) => row.tablename);
}

/** What a wipe would do, read without changing anything. */
export async function survey(client) {
  const tables = new Set(await existingTables(client));
  const classified = new Set([...WIPE_TABLES, ...KEPT_TABLES].map((entry) => entry.table));
  const unclassified = [...tables].filter(
    (table) => BILLING_LIKE.test(table) && !classified.has(table),
  );
  const counts = [];
  for (const { table } of WIPE_TABLES) {
    if (!tables.has(table)) {
      counts.push({ table, rows: null });
      continue;
    }
    const { rows } = await client.query(`select count(*)::bigint as n from public.${quote(table)}`);
    counts.push({ table, rows: Number(rows[0].n) });
  }
  const columns = Object.keys(ORGANIZATION_RESET);
  const differs = columns
    .map((column) =>
      ORGANIZATION_RESET[column] === null
        ? `${quote(column)} is not null`
        : `${quote(column)} is distinct from ${Number(ORGANIZATION_RESET[column])}`,
    )
    .join(' or ');
  const { rows: organizations } = await client.query(
    `select count(*)::bigint as n from public.organizations where ${differs}`,
  );
  // Generated images and videos reference the usage row they were billed on:
  // image jobs cascade on delete, video jobs restrict it. They are user
  // content, so the wipe refuses rather than delete or block on them.
  const blockers = [];
  for (const job of ['image_generation_jobs', 'video_generation_jobs']) {
    if (!tables.has(job) || !tables.has('managed_usage_requests')) continue;
    const { rows } = await client.query(
      `select count(*)::bigint as n from public.${quote(job)} j
        where exists (select 1 from public.managed_usage_requests r
                       where r.user_id = j.user_id and r.idempotency_key = j.idempotency_key)`,
    );
    const n = Number(rows[0].n);
    if (n > 0) blockers.push({ table: job, rows: n });
  }
  return {
    counts,
    organizationsToReset: Number(organizations[0].n),
    unclassified,
    blockers,
  };
}

async function assertSeesEveryRow(client) {
  const { rows } = await client.query(
    `select rolsuper or rolbypassrls as bypasses from pg_roles where rolname = current_user`,
  );
  if (!rows[0]?.bypasses) {
    throw new WipeContractError(
      'The connected role is subject to row-level security, so it would count and delete only the rows it may see. Connect as the database owner.',
    );
  }
  // Without BYPASSRLS this raises instead of filtering rows out silently.
  await client.query('set row_security = off');
}

function totalOf(result) {
  return (
    result.counts.reduce((sum, entry) => sum + (entry.rows ?? 0), 0) + result.organizationsToReset
  );
}

/** Deletes the listed tables and resets workspace entitlements in one transaction. */
export async function wipe(client, options) {
  await client.query('begin');
  try {
    await client.query(`set local lock_timeout = '15s'`);
    const present = new Set(await existingTables(client));
    const locked = WIPE_TABLES.map((entry) => entry.table).filter((table) => present.has(table));
    // Writes wait until the wipe commits; reads go on.
    await client.query(
      `lock table ${[...locked, 'organizations'].map((t) => `public.${quote(t)}`).join(', ')} in share row exclusive mode`,
    );
    const before = await survey(client);
    if (before.unclassified.length > 0) {
      throw new WipeContractError(
        `Unclassified billing-like tables: ${before.unclassified.join(', ')}. Add each to WIPE_TABLES or KEPT_TABLES first.`,
      );
    }
    if (before.blockers.length > 0) {
      throw new WipeContractError(
        `Generated media references managed usage rows (${before.blockers
          .map((b) => `${b.table}: ${b.rows}`)
          .join(
            ', ',
          )}). Deleting those rows would delete or block user content; the owner decides first.`,
      );
    }
    if (totalOf(before) === 0) {
      await client.query('rollback');
      return { changed: false, before };
    }
    const deleted = [];
    for (const table of locked) {
      const result = await client.query(`delete from public.${quote(table)}`);
      deleted.push({ table, rows: result.rowCount });
    }
    const assignments = Object.keys(ORGANIZATION_RESET)
      .map((column, index) => `${quote(column)} = $${index + 1}`)
      .join(', ');
    const reset = await client.query(
      `update public.organizations set ${assignments}
        where billing_plan_tier is not null or stripe_subscription_id is not null
           or licensed_premium_seats is distinct from 0 or seat_billing_updated_at is not null`,
      Object.values(ORGANIZATION_RESET),
    );
    const after = await survey(client);
    const left = after.counts.filter((entry) => (entry.rows ?? 0) > 0);
    if (left.length > 0 || after.organizationsToReset > 0) {
      throw new WipeContractError(
        `Rows remain after the delete (${left.map((e) => `${e.table}: ${e.rows}`).join(', ')}); rolled back.`,
      );
    }
    await client.query(
      `insert into public.security_audit_logs (event_type, severity, endpoint, details)
       values ('billing.test_history_wiped', 'warning', 'scripts/ops/wipe-test-billing.mjs', $1::jsonb)`,
      [
        JSON.stringify({
          backup_branch: options.backupBranch,
          database: options.database,
          deleted,
          organizations_reset: reset.rowCount,
        }),
      ],
    );
    await client.query('commit');
    return { changed: true, before, deleted, organizationsReset: reset.rowCount };
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  }
}

function printSurvey(result, database) {
  console.log(`Database: ${database}`);
  for (const { table, rows } of result.counts) {
    console.log(`  ${table.padEnd(46)} ${rows === null ? 'absent' : rows}`);
  }
  console.log(
    `  ${'organizations (entitlement columns reset)'.padEnd(46)} ${result.organizationsToReset}`,
  );
  if (result.unclassified.length > 0) {
    console.log(
      `Unclassified billing-like tables, which block --execute: ${result.unclassified.join(', ')}`,
    );
  }
  for (const blocker of result.blockers) {
    console.log(`Blocked: ${blocker.rows} ${blocker.table} rows reference managed usage rows`);
  }
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const options = parseArgs(argv);
  if (options.help) {
    console.log(
      'Usage: node scripts/ops/wipe-test-billing.mjs [--dry-run] --database NAME\n' +
        '       node scripts/ops/wipe-test-billing.mjs --execute --database NAME --backup-branch BRANCH\n' +
        '            --target local|branch|production [--confirm-production]',
    );
    return 0;
  }
  const url = connectionString(env);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query('select current_database() as name');
    const database = rows[0].name;
    assertExecutable(options, { host: new URL(url).hostname, database });
    await assertSeesEveryRow(client);
    if (!options.execute) {
      printSurvey(await survey(client), database);
      console.log('Dry run: nothing was changed. Add --execute to wipe.');
      return 0;
    }
    const result = await wipe(client, options);
    printSurvey(result.before, database);
    if (!result.changed) {
      console.log('Nothing to wipe: every listed table is already empty.');
      return 0;
    }
    console.log(
      `Wiped ${result.deleted.reduce((sum, entry) => sum + entry.rows, 0)} rows and reset ${result.organizationsReset} workspaces. Backup branch: ${options.backupBranch}.`,
    );
    return 0;
  } finally {
    await client.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof WipeContractError ? error.message : error);
      process.exit(1);
    },
  );
}
