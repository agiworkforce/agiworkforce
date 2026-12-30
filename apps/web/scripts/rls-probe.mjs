#!/usr/bin/env node

import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { Client } from 'pg';

export async function probeMembershipAuthorization(client) {
  const organizationId = randomUUID();
  const userId = `membership-probe-${randomUUID()}`;
  const results = [];
  await client.query('BEGIN');
  try {
    await client.query(
      'insert into public.organizations (id, name, slug, created_by) values ($1, $2, $3, $4)',
      [organizationId, 'Membership authorization probe', `probe-${organizationId}`, userId],
    );
    await client.query(
      "insert into public.organization_members (organization_id, user_id, role) values ($1, $2, 'owner')",
      [organizationId, userId],
    );
    await client.query(
      "select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.org_id', $2, true)",
      [userId, organizationId],
    );
    for (const status of ['active', 'suspended', 'deprovisioned']) {
      await client.query(
        'update public.organization_members set status = $3 where organization_id = $1 and user_id = $2',
        [organizationId, userId, status],
      );
      const {
        rows: [row],
      } = await client.query(
        `select public.organization_member_permissions($1, $2) as permissions,
                public.current_app_org_role() as role,
                public.app_row_is_visible($2, $1) as visible,
                public.app_row_is_writable($2, $1) as writable`,
        [organizationId, userId],
      );
      assert.equal(row.permissions.length > 0, status === 'active', `${status} permissions`);
      assert.equal(row.role !== null, status === 'active', `${status} role`);
      assert.equal(row.visible, status === 'active', `${status} read access`);
      assert.equal(row.writable, status === 'active', `${status} write access`);
      results.push({
        status,
        permissionCount: row.permissions.length,
        visible: row.visible,
        writable: row.writable,
      });
    }
    return results;
  } finally {
    await client.query('ROLLBACK');
  }
}

const INSUFFICIENT_PRIVILEGE = '42501';

/** The SQLSTATE a statement is refused with, or null when it runs. The transaction goes on. */
async function refusalOf(client, sql, params = []) {
  await client.query('SAVEPOINT attempt');
  try {
    await client.query(sql, params);
    await client.query('RELEASE SAVEPOINT attempt');
    return null;
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT attempt');
    return error.code;
  }
}

/**
 * The customer role reads and adds its own provider cost rows, changes none and
 * never reaches the adjustments (migration 0519).
 */
export async function probeCostLedgerIsolation(client) {
  const [mine, theirs] = [randomUUID(), randomUUID()].map((id) => `cost-probe-${id}`);
  const insert = `insert into public.provider_cost_events
       (user_id, capability, provider, unit_basis, units, provider_cost_cents, source_ref)
     values ($1, 'chat', 'rls-probe', 'token', 1, 1, $2)
     on conflict (source_ref) do nothing`;
  await client.query('BEGIN');
  try {
    await client.query(insert, [theirs, `${theirs}:seed`]);
    await client.query('SET LOCAL ROLE app_rls');
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [mine]);
    assert.equal(await refusalOf(client, insert, [mine, `${mine}:own`]), null, 'own cost row');
    const { rows } = await client.query('select distinct user_id from public.provider_cost_events');
    assert.deepEqual(rows, [{ user_id: mine }], 'cost rows of its own account only');
    for (const [statement, params] of [
      [insert, [theirs, `${mine}:other`]],
      ["update public.provider_cost_events set metadata = '{}'::jsonb"],
      ['delete from public.provider_cost_events'],
      ['select 1 from public.cogs_adjustments'],
      ['delete from public.cogs_adjustments'],
    ]) {
      assert.equal(await refusalOf(client, statement, params), INSUFFICIENT_PRIVILEGE, statement);
    }
  } finally {
    await client.query('ROLLBACK');
  }
}

/** Audit rows change only inside the retention and erasure purges, for the owner too (0520). */
export async function probeAuditTrailIsAppendOnly(client) {
  const subject = `audit-probe-${randomUUID()}`;
  const rowsLeft = async () => {
    const { rows } = await client.query(
      'select severity from public.security_audit_logs where user_id = $1',
      [subject],
    );
    return rows.map((row) => row.severity);
  };
  await client.query('BEGIN');
  try {
    const insert = `insert into public.security_audit_logs (user_id, event_type, severity, created_at)
      values ($1, 'audit_probe', 'info', $2)`;
    await client.query(insert, [subject, new Date()]);
    for (const change of [
      `update public.security_audit_logs set severity = 'error' where event_type = 'audit_probe'`,
      `delete from public.security_audit_logs where event_type = 'audit_probe'`,
      'truncate public.security_audit_logs',
    ]) {
      assert.equal(await refusalOf(client, change), INSUFFICIENT_PRIVILEGE, change);
    }
    assert.deepEqual(await rowsLeft(), ['info'], 'the refused statements changed nothing');

    await client.query('select public.delete_user_data($1)', [subject]);
    assert.deepEqual(await rowsLeft(), [], 'erasure still removes its rows');
    await client.query(insert, [subject, new Date(0)]);
    await client.query('select public.cleanup_old_security_logs()');
    assert.deepEqual(await rowsLeft(), [], 'retention still removes old rows');
    await client.query(insert, [subject, new Date()]);
    assert.equal(
      await refusalOf(client, 'delete from public.security_audit_logs where user_id = $1', [
        subject,
      ]),
      INSUFFICIENT_PRIVILEGE,
      'the setting ends with the purge that carried it',
    );
  } finally {
    await client.query('ROLLBACK');
  }
}

const RLS_TABLES = [
  'sso_connections',
  'directory_sync_connections',
  'organization_admin_policies',
  'enterprise_audit_events',
  'organization_usage_ledger',
  'support_cases',
  'conversations',
  'messages',
  'chat_messages',
  'device_pairings',
  'agent_approval_requests',
  'web_conversations',
  'web_artifacts',
  'user_memories',
  'media_assets',
  'user_projects',
  'scheduled_tasks',
  'cloud_agent_runs',
  'user_connectors',
  'user_custom_connectors',
  'api_keys',
  'managed_usage_requests',
  'usage_events',
  'user_two_factor',
  'account_sessions',
  'notifications',
  'chat_folders',
  'conversation_tags',
  'message_bookmarks',
  'message_reactions',
  'user_shortcuts',
  'email_preferences',
  'search_history',
  'mcp_background_tasks',
  'councils',
  'council_agents',
  'council_tasks',
  'council_messages',
  'council_artifacts',
  'council_presets',
];

function parseTarget(argv) {
  let target = process.env.AGI_RLS_PROBE_TARGET;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--') continue;
    if (argv[index] === '--target') {
      target = argv[++index];
      continue;
    }
    throw new Error(`Unknown argument: ${argv[index]}`);
  }
  if (!['local', 'ci', 'branch'].includes(target)) {
    throw new Error('RLS probe requires --target local|ci|branch');
  }
  return target;
}

function databaseUrl() {
  return process.env.AGI_DATABASE_URL ?? process.env.DATABASE_URL ?? process.env.NEON_DATABASE_URL;
}

function isLocalUrl(connectionString) {
  const hostname = new URL(connectionString).hostname;
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

function assertTarget(target, connectionString) {
  if ((target === 'local' || target === 'ci') && !isLocalUrl(connectionString)) {
    throw new Error(`--target ${target} refuses a non-local database host`);
  }
}

function reportCheck(failures, condition, message) {
  if (condition) {
    console.log(`PASS ${message}`);
  } else {
    failures.push(message);
    console.error(`FAIL ${message}`);
  }
}

async function count(client, table) {
  const result = await client.query(`select count(*)::int as count from public.${table}`);
  return result.rows[0]?.count ?? 0;
}

async function expectRlsRejection(client, statement, values) {
  await client.query('SAVEPOINT expected_rls_rejection');
  try {
    await client.query(statement, values);
    await client.query('ROLLBACK TO SAVEPOINT expected_rls_rejection');
    return false;
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT expected_rls_rejection');
    return error?.code === '42501';
  }
}

async function cleanup(client, fixture) {
  await client.query('delete from public.agent_approval_requests where user_id = any($1)', [
    fixture.users,
  ]);
  await client.query('delete from public.device_pairings where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.chat_messages where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.conversations where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.conversation_tags where user_id = any($1)', [
    fixture.users,
  ]);
  await client.query('delete from public.message_bookmarks where user_id = any($1)', [
    fixture.users,
  ]);
  await client.query('delete from public.message_reactions where user_id = any($1)', [
    fixture.users,
  ]);
  await client.query('delete from public.web_artifacts where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.web_messages where conversation_id = any($1::uuid[])', [
    fixture.webConversations,
  ]);
  await client.query('delete from public.web_conversations where id = any($1::uuid[])', [
    fixture.webConversations,
  ]);
  await client.query('delete from public.user_memories where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.media_assets where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.user_projects where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.scheduled_tasks where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.mcp_background_tasks where user_id = any($1)', [
    fixture.users,
  ]);
  await client.query('delete from public.cloud_agent_runs where user_id = any($1)', [
    fixture.users,
  ]);
  await client.query('delete from public.user_connectors where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.user_custom_connectors where user_id = any($1)', [
    fixture.users,
  ]);
  await client.query('delete from public.api_keys where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.managed_usage_requests where user_id = any($1)', [
    fixture.users,
  ]);
  await client.query('delete from public.usage_events where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.user_two_factor where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.account_sessions where user_id = any($1)', [
    fixture.users,
  ]);
  await client.query('delete from public.notifications where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.chat_folders where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.user_shortcuts where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.email_preferences where user_id = any($1)', [
    fixture.users,
  ]);
  await client.query('delete from public.search_history where user_id = any($1)', [fixture.users]);
  await client.query('delete from public.profiles where id = any($1)', [fixture.users]);
  await client.query('delete from public.organizations where id = any($1::uuid[])', [
    fixture.organizations,
  ]);
}

/** Its rows go with the run and the account, so `cleanup` names none of these tables. */
async function seedCouncil(client, userId, runId) {
  await client.query(
    `insert into public.councils (run_id, user_id, launch_id, objective, config, spend_limit_microusd)
     values ($1, $2, $3, 'RLS probe', '{}'::jsonb, 1)`,
    [runId, userId, randomUUID()],
  );
  const {
    rows: [agent],
  } = await client.query(
    `insert into public.council_agents
       (run_id, user_id, agent_key, position, function, role, name, model)
     values ($1, $2, 'lead', 0, 'architect', 'lead', 'RLS probe', 'probe-model')
     returning id`,
    [runId, userId],
  );
  const {
    rows: [task],
  } = await client.query(
    `insert into public.council_tasks (run_id, user_id, agent_id, task_key, kind, stage, title)
     values ($1, $2, $3, 'plan', 'plan', 'plan', 'RLS probe')
     returning id`,
    [runId, userId, agent.id],
  );
  await client.query(
    `insert into public.council_messages (run_id, user_id, kind, author, body)
     values ($1, $2, 'instruction', 'person', 'RLS probe')`,
    [runId, userId],
  );
  await client.query(
    `insert into public.council_artifacts
       (run_id, user_id, agent_id, task_id, name, version, content)
     values ($1, $2, $3, $4, 'RLS probe', 1, 'RLS probe')`,
    [runId, userId, agent.id, task.id],
  );
  await client.query(
    `insert into public.council_presets (user_id, name, config) values ($1, 'RLS probe', '{}'::jsonb)`,
    [userId],
  );
}

async function seed(client, fixture) {
  for (let index = 0; index < fixture.users.length; index += 1) {
    const userId = fixture.users[index];
    const organizationId = fixture.organizations[index];
    const conversationId = fixture.conversations[index];
    const suffix = fixture.suffixes[index];

    await client.query(
      `insert into public.organizations (id, name, slug, created_by)
       values ($1, $2, $3, $4)`,
      [organizationId, `RLS Probe ${suffix}`, `rls-probe-${suffix}`, userId],
    );
    await client.query(
      `insert into public.organization_members (organization_id, user_id, role)
       values ($1, $2, 'owner')`,
      [organizationId, userId],
    );
    await client.query(
      `insert into public.sso_connections
         (organization_id, provider_type, domain, metadata_url, created_by)
       values ($1, 'saml', $2, $3, $4)`,
      [
        organizationId,
        `${suffix}.rls-probe.invalid`,
        `https://${suffix}.rls-probe.invalid/metadata`,
        userId,
      ],
    );
    await client.query(
      `insert into public.directory_sync_connections
         (organization_id, provider, directory_id, display_name)
       values ($1, 'generic_scim', $2, $3)`,
      [organizationId, `directory-${suffix}`, `RLS Probe ${suffix}`],
    );
    await client.query(
      'insert into public.organization_admin_policies (organization_id) values ($1)',
      [organizationId],
    );
    await client.query(
      `insert into public.enterprise_audit_events
         (organization_id, actor_user_id, surface, action, resource_type, outcome, severity)
       values ($1, $2, 'web', 'policy.updated', 'policy', 'success', 'info')`,
      [organizationId, userId],
    );
    await client.query(
      `insert into public.organization_usage_ledger
         (organization_id, user_id, privacy_mode, provider, model,
          provider_cost_usd, charged_amount_usd, gross_margin_usd, gross_margin_pct)
       values ($1, $2, 'managed', 'probe', 'probe-model', 0.10, 0.20, 0.10, 0.50)`,
      [organizationId, userId],
    );
    await client.query(
      `insert into public.support_cases
         (organization_id, requester_user_id, subject, description)
       values ($1, $2, 'RLS probe', 'Tenant-isolation fixture')`,
      [organizationId, userId],
    );
    await client.query(
      `insert into public.conversations (id, user_id, title)
       values ($1, $2, 'RLS probe')`,
      [conversationId, userId],
    );
    await client.query(
      `insert into public.messages (conversation_id, role, content)
       values ($1, 'user', 'RLS probe')`,
      [conversationId],
    );
    await client.query(
      `insert into public.chat_messages
         (user_id, conversation_id, role, content)
       values ($1, $2, 'user', 'RLS probe')`,
      [userId, conversationId],
    );
    await client.query(
      `insert into public.device_pairings (user_id, device_id)
       values ($1, $2)`,
      [userId, `device-${suffix}`],
    );
    await client.query(
      `insert into public.agent_approval_requests
         (user_id, desktop_id, agent_id, tool_name, tool_args)
       values ($1, $2, 'probe-agent', 'probe-tool', '{}'::jsonb)`,
      [userId, randomUUID()],
    );

    const webConversationId = fixture.webConversations[index];
    const webMessageId = fixture.webMessages[index];
    const requestHash = '0'.repeat(64);

    await client.query(`insert into public.profiles (id, email) values ($1, $2)`, [
      userId,
      `${suffix}@rls-probe.invalid`,
    ]);
    await client.query(
      `insert into public.web_conversations (id, user_id, title) values ($1, $2, 'RLS probe')`,
      [webConversationId, userId],
    );
    await client.query(
      `insert into public.web_messages (id, conversation_id, role, content)
       values ($1, $2, 'user', 'RLS probe')`,
      [webMessageId, webConversationId],
    );
    await client.query(
      `insert into public.web_artifacts
         (id, user_id, conversation_id, artifact_type, content)
       values ($1, $2, $3, 'code', 'RLS probe')`,
      [randomUUID(), userId, webConversationId],
    );
    await client.query(
      `insert into public.user_memories (user_id, content) values ($1, 'RLS probe')`,
      [userId],
    );
    await client.query(
      `insert into public.media_assets (user_id, kind, mime_type, storage_url)
       values ($1, 'image', 'image/png', 'https://rls-probe.invalid/asset.png')`,
      [userId],
    );
    await client.query(
      `insert into public.user_projects (user_id, name) values ($1, 'RLS probe')`,
      [userId],
    );
    await client.query(
      `insert into public.scheduled_tasks (user_id, name, schedule_type, action_type)
       values ($1, 'RLS probe', 'once', 'notification')`,
      [userId],
    );
    const {
      rows: [run],
    } = await client.query(
      `insert into public.cloud_agent_runs
         (user_id, request_id, origin_surface, work_mode, provider, model)
       values ($1, $2, 'web', 'chat', 'probe', 'probe-model')
       returning id`,
      [userId, `rls-probe-${suffix}`],
    );
    await seedCouncil(client, userId, run.id);
    await client.query(
      `insert into public.mcp_background_tasks
         (user_id, turn_id, tool_call_id, connector_id, tool_name, task_id, status)
       values ($1, 'rls-probe', 'rls-probe', 'rls-probe', 'rls-probe', $2, 'completed')`,
      [userId, `rls-probe-${suffix}`],
    );
    await client.query(
      `insert into public.user_connectors (user_id, connector_id, auth_type)
       values ($1, 'rls-probe-connector', 'api_key')`,
      [userId],
    );
    await client.query(
      `insert into public.user_custom_connectors (user_id, name, url, transport, short_id)
       values ($1, 'RLS probe', 'https://rls-probe.invalid/mcp', 'sse', $2)`,
      [userId, suffix],
    );
    await client.query(
      `insert into public.api_keys (user_id, name, key_hash, key_prefix)
       values ($1, 'RLS probe', 'rls-probe-hash', 'rlsp')`,
      [userId],
    );
    await client.query(
      `insert into public.managed_usage_requests
         (user_id, idempotency_key, request_hash, provider, model,
          estimated_cost_cents, lease_token, lease_expires_at)
       values ($1, $2, $3, 'probe', 'probe-model', 10, 'rls-probe-lease', now() + interval '1 hour')`,
      [userId, `rls-probe-${suffix}`, requestHash],
    );
    await client.query(
      `insert into public.usage_events (user_id, event_type) values ($1, 'rls_probe')`,
      [userId],
    );
    await client.query(
      `insert into public.user_two_factor (user_id, totp_secret_enc) values ($1, 'rls-probe-secret')`,
      [userId],
    );
    await client.query(`insert into public.account_sessions (user_id) values ($1)`, [userId]);
    await client.query(
      `insert into public.notifications (user_id, title, message)
       values ($1, 'RLS probe', 'RLS probe fixture')`,
      [userId],
    );
    await client.query(`insert into public.chat_folders (user_id, name) values ($1, 'RLS probe')`, [
      userId,
    ]);
    await client.query(
      `insert into public.conversation_tags (conversation_id, user_id, tag)
       values ($1, $2, 'rls-probe')`,
      [webConversationId, userId],
    );
    await client.query(
      `insert into public.message_bookmarks (message_id, user_id) values ($1, $2)`,
      [webMessageId, userId],
    );
    await client.query(
      `insert into public.message_reactions (message_id, user_id, emoji) values ($1, $2, '👍')`,
      [webMessageId, userId],
    );
    await client.query(
      `insert into public.user_shortcuts (user_id, title, content)
       values ($1, 'RLS probe', 'RLS probe fixture')`,
      [userId],
    );
    await client.query(`insert into public.email_preferences (user_id, email) values ($1, $2)`, [
      userId,
      `rls-probe-${suffix}@rls-probe.invalid`,
    ]);
    await client.query(`insert into public.search_history (user_id, query) values ($1, $2)`, [
      userId,
      'rls probe query',
    ]);
  }
}

async function runProbe(client, fixture, failures) {
  const flags = await client.query(
    `select relname, relrowsecurity, relforcerowsecurity
       from pg_class
      where relnamespace = 'public'::regnamespace
        and relname = any($1)`,
    [RLS_TABLES],
  );
  const flagsByTable = new Map(flags.rows.map((row) => [row.relname, row]));
  for (const table of RLS_TABLES) {
    const row = flagsByTable.get(table);
    reportCheck(
      failures,
      row?.relrowsecurity === true && row?.relforcerowsecurity === true,
      `${table} has ENABLE + FORCE RLS`,
    );
  }

  const role = await client.query("select rolbypassrls from pg_roles where rolname = 'app_rls'");
  reportCheck(
    failures,
    role.rows.length === 1 && role.rows[0]?.rolbypassrls === false,
    'app_rls exists without BYPASSRLS',
  );

  await client.query('BEGIN');
  try {
    await client.query('SET LOCAL ROLE app_rls');
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [fixture.users[0]]);
    await client.query("select set_config('request.jwt.claim.org_id', '', true)");

    for (const table of RLS_TABLES) {
      reportCheck(
        failures,
        (await count(client, table)) === 1,
        `${table} exposes only tenant A's seeded row`,
      );
    }

    const crossTenantUpdate = await client.query(
      "update public.conversations set title = 'cross-tenant' where user_id = $1",
      [fixture.users[1]],
    );
    reportCheck(
      failures,
      crossTenantUpdate.rowCount === 0,
      "tenant A cannot update tenant B's conversation",
    );

    reportCheck(
      failures,
      await expectRlsRejection(
        client,
        `insert into public.chat_messages (user_id, role, content)
         values ($1, 'user', 'cross-tenant')`,
        [fixture.users[1]],
      ),
      "tenant A cannot insert tenant B's chat message",
    );

    reportCheck(
      failures,
      await expectRlsRejection(
        client,
        `insert into public.sso_connections
           (organization_id, provider_type, domain, metadata_url, created_by)
         values ($1, 'saml', $2, $3, $4)`,
        [
          fixture.organizations[1],
          `cross-${fixture.suffixes[0]}.rls-probe.invalid`,
          'https://rls-probe.invalid/metadata',
          fixture.users[0],
        ],
      ),
      "tenant A cannot insert an SSO connection into tenant B's organization",
    );
  } finally {
    await client.query('ROLLBACK');
  }
}

/**
 * What the customer role can reach with no row-level security of its own: the
 * default grants of 0037 open every new table to it. A person's own request
 * uses these, so each needs a policy before its rights can shrink. A table or
 * view that is not named here fails the probe; one that was closed leaves the
 * list.
 */
export const OPEN_TO_CUSTOMER_ROLE = Object.freeze([
  'agent_tool_executions',
  'agent_tools',
  'beta_applications',
  'beta_invites',
  'cloud_code_agent_approvals',
  'cloud_code_agent_steps',
  'cloud_code_agent_turns',
  'cloud_managed_waitlist',
  'cloud_waitlist',
  'device_authorization_codes',
  'device_refresh_token_families',
  'device_refresh_tokens',
  'feature_flags',
  'messaging_connections',
  'plugin_package_scans',
  'shared_conversations',
  'support_ticket_replies',
  'support_tickets',
  'waitlist',
  'website_auto_economy_trial_usage',
]);

export async function probeRelationsWithoutRowSecurity(client) {
  const { rows } = await client.query(
    `select c.relname
       from pg_class c
      where c.relnamespace = 'public'::regnamespace
        and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and not c.relrowsecurity
        and coalesce(array_to_string(c.reloptions, ','), '') !~ 'security_invoker=(true|on|1)'
        and (has_table_privilege('app_rls', c.oid, 'select, insert, update, delete, truncate')
             or has_any_column_privilege('app_rls', c.oid, 'select, insert, update'))
      order by c.relname collate "C"`,
  );
  assert.deepEqual(
    rows.map((row) => row.relname),
    [...OPEN_TO_CUSTOMER_ROLE],
    'a table or view open to app_rls needs row-level security, or its rights revoked',
  );
}

async function main() {
  const connectionString = databaseUrl();
  if (!connectionString) {
    throw new Error('AGI_DATABASE_URL, DATABASE_URL, or NEON_DATABASE_URL must be exported');
  }
  const target = parseTarget(process.argv.slice(2));
  assertTarget(target, connectionString);

  const runId = randomUUID().replaceAll('-', '').slice(0, 12);
  const fixture = {
    users: [`rls_probe_a_${runId}`, `rls_probe_b_${runId}`],
    organizations: [randomUUID(), randomUUID()],
    conversations: [randomUUID(), randomUUID()],
    webConversations: [randomUUID(), randomUUID()],
    webMessages: [randomUUID(), randomUUID()],
    suffixes: [`a-${runId}`, `b-${runId}`],
  };
  const failures = [];
  const client = new Client({
    connectionString,
    application_name: 'agiworkforce-rls-probe',
  });

  await client.connect();
  try {
    await probeMembershipAuthorization(client);
    await probeCostLedgerIsolation(client);
    await probeAuditTrailIsAppendOnly(client);
    await probeRelationsWithoutRowSecurity(client);
    await seed(client, fixture);
    await runProbe(client, fixture, failures);
  } finally {
    try {
      await client.query('ROLLBACK');
    } catch {
      // No active transaction is also safe.
    }
    await cleanup(client, fixture);
    await client.end();
  }

  if (failures.length > 0) {
    throw new Error(`RLS probe failed ${failures.length} check(s)`);
  }
  console.log(`RLS probe passed: ${RLS_TABLES.length} tables isolate two seeded tenants`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
