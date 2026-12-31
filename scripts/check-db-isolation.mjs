#!/usr/bin/env node
import fs from 'node:fs';
import { stripComments } from './lib/module-graph.mjs';
import { USER_OWNED_TABLES } from './lib/db-isolation-tables.mjs';
import { expandProjectReadScope } from './lib/project-scope-sql.mjs';
import { sourceLiterals, sqlLiterals } from './lib/source-sql-literals.mjs';
import {
  maskSqlText,
  sqlConstrainsColumn,
  sqlPredicateCalls,
  sqlPredicateRegions,
  sqlUnscopedRelations,
} from './lib/project-context-boundary.mjs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();

const SCOPE_TOKENS = [
  'user_id',
  'owner_user_id',
  'owner_id',
  'owner_session_key',
  'organization_id',
  'task_id',
  'project_id',
  'ticket_id',
  'installation_id',
  'device_id',
  'session_id',
];

// A scope column counts only where the statement evaluates it: a WHERE, JOIN
// ON or HAVING comparison, or the column list an INSERT writes. In a select
// list, a RETURNING list, a quoted value or a SQL comment it constrains nothing.
function constrainsByScope(sql, table) {
  if (sqlConstrainsColumn(sql, SCOPE_TOKENS)) return true;
  // web_messages has no owner column: its only owner path is its conversation,
  // the same path its row security policy takes. On any other table a
  // conversation id names a chat, not who may read the row.
  if (table === 'web_messages' && sqlConstrainsColumn(sql, ['conversation_id'])) return true;
  // Read from the regions the statement evaluates (WHERE, JOIN ON, HAVING) and
  // from the insert it writes, never from the raw text: a comment, a projection
  // or a SET list that names the column constrains no row.
  const conditions = sqlPredicateRegions(sql).join('\n');
  const code = maskSqlText(sql);
  if (
    SELF_ID_TABLES.has(table) &&
    (SELF_ID_PREDICATE_RE.test(conditions) || upsertsOwnRow(code, table))
  ) {
    return true;
  }
  const owner = TABLE_OWNER_COLUMNS.get(table);
  return Boolean(owner && (owner.predicate.test(conditions) || owner.insert?.test(code)));
}

// profiles has no user_id column, its primary key IS the tenant id
// (0037_rls_user_isolation.sql: `USING (id = public.current_app_user_id())`), so a bare
// `id` predicate is the correct scope token for it alone. Restricted to this table so `id`
// never silences a finding on a table where the row id is not the owner.
const SELF_ID_TABLES = new Set(['profiles']);
const SELF_ID_PREDICATE_RE = /\bid\s*(?:=|in\s*\()|\(\s*id\s*[,)]/i;

// An insert that writes the row's own id, or an upsert keyed on it, can only
// create or change the account whose id it names.
function upsertsOwnRow(code, table) {
  // Only an insert of literal values names the row it writes. `insert ... select
  // ... from profiles` copies or rewrites rows the caller never named.
  const writesId = new RegExp(
    `\\binsert\\s+into\\s+(?:public\\s*\\.\\s*)?${table}\\s*\\(\\s*(?:[^)]*,\\s*)?id\\s*(?:,[^)]*)?\\)\\s*values\\b`,
    'i',
  );
  const conflictsOnId = new RegExp(
    `\\binsert\\s+into\\s+(?:public\\s*\\.\\s*)?${table}\\b[^;]*?\\)\\s*values\\b(?:(?!\\binsert\\s+into\\b)[\\s\\S])*?\\bon\\s+conflict\\s*\\(\\s*id\\s*\\)\\s*do\\s+update\\b`,
    'i',
  );
  return writesId.test(code) || conflictsOnId.test(code);
}

// A referral row names two accounts, so either column is its owner, a Slack installation
// belongs to the person who installed it, and a site viewer grant belongs to the site owner
// who invited the address, which an insert writes (0372 lets only that owner insert it).
// A device installation belongs to the account that registered it, `account_id` (0234).
// Restricted to these tables:
// a column spelled like an owner elsewhere proves nothing about who owns the row.
const TABLE_OWNER_COLUMNS = new Map([
  ['referrals', { predicate: /\b(?:referrer_id|referred_user_id)\s*=/i }],
  ['slack_installations', { predicate: /\binstalled_by_user_id\s*=/i }],
  [
    'device_installations',
    {
      predicate: /\baccount_id\s*=/i,
      insert: /\binsert\s+into\s+(?:public\.)?device_installations\s*\([^)]*\baccount_id\b/i,
    },
  ],
  [
    'published_artifact_viewers',
    {
      predicate: /\binvited_by_user_id\s*=/i,
      insert:
        /\binsert\s+into\s+(?:public\.)?published_artifact_viewers\s*\([^)]*\binvited_by_user_id\b/i,
    },
  ],
]);

// 0110 made Personal (organization_id IS NULL) and each organization mutually
// exclusive scopes for these tables. The owner role has BYPASSRLS, so on the
// service connection `user_id = $1` alone reads BOTH scopes: personal chats and
// memories surface inside a work context, and the workspace selector is
// decorative for that statement.
const WORKSPACE_SCOPED_TABLES = new Set([
  'web_conversations',
  'user_projects',
  'web_artifacts',
  'user_memories',
  'scheduled_tasks',
  'cloud_agent_runs',
  'user_connectors',
  'user_custom_connectors',
  'search_history',
  'external_resource_references',
]);

function constrainsByWorkspace(sql) {
  return (
    sqlConstrainsColumn(sql, ['organization_id', 'org_id']) ||
    sqlPredicateCalls(sql, ['current_app_org_id'])
  );
}

// workspaceMemoryPredicate() in apps/web/lib/services/managed-memory-context-service.ts
// renders `organization_id is not distinct from $n::uuid`, and READABLE_PROJECT_SCOPE_SQL
// in apps/web/lib/server/project-read-access.ts binds the project to the admitted
// workspace $3, so a statement that interpolates either carries the predicate even
// though the text sits behind `${}`. The credit goes to the symbol of that module
// only: a file that defines a same-named local helper gets none. The test suite
// reads both modules and fails if either stops rendering that predicate.
const WORKSPACE_PREDICATE_HELPERS = [
  {
    symbol: 'workspaceMemoryPredicate',
    interpolation: /\$\{\s*workspaceMemoryPredicate\(/,
    module: '@/lib/services/managed-memory-context-service',
    definedIn: 'apps/web/lib/services/managed-memory-context-service.ts',
  },
  {
    symbol: 'READABLE_PROJECT_SCOPE_SQL',
    interpolation: /\$\{\s*READABLE_PROJECT_SCOPE_SQL\s*\}/,
    module: '@/lib/server/project-read-access',
    definedIn: 'apps/web/lib/server/project-read-access.ts',
  },
];

function importsSymbolFrom(source, symbol, moduleSpecifier) {
  const escaped = moduleSpecifier.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  return new RegExp(
    `import\\s+(?:type\\s+)?\\{[^}]*\\b${symbol}\\b[^}]*\\}\\s*from\\s*['"]${escaped}['"]`,
  ).test(source);
}

function carriesWorkspacePredicateHelper(sql, source, rel) {
  return WORKSPACE_PREDICATE_HELPERS.some(
    (helper) =>
      helper.interpolation.test(sql) &&
      (rel === helper.definedIn || importsSymbolFrom(source, helper.symbol, helper.module)),
  );
}

// Each entry names statements that read a workspace-scoped table WITHOUT the
// workspace predicate, and why reading every workspace at once is correct there.
const WORKSPACE_SCOPE_ALLOWLIST = [
  {
    match: /api\/cron\//,
    reason: 'cron sweeps run over every workspace by design',
  },

  {
    match: /lib\/services\/cloud-agent-budget\.ts$/,
    reason:
      'the spend guard reads one run by primary key and owner to price its receipts; a run ' +
      "belongs to exactly one workspace and the budget is that run's own, so a workspace " +
      'predicate cannot change which row answers',
  },
  {
    match: /lib\/services\/cloud-agent-run-task-grants\.ts$/,
    reason:
      "Allow for this task reads and writes one run's own grants by primary key and owner; a " +
      'run belongs to exactly one workspace and the grant ends with it, so a workspace ' +
      'predicate cannot change which row answers',
  },
  {
    match: /app\/api\/mobile\/feedback\/route\.ts$/,
    functions: ['ownedConversationId'],
    reason:
      'a feedback report keeps a reference to a conversation only after checking, by primary key ' +
      'and owner, that the sender owns it; a conversation belongs to exactly one workspace, so a ' +
      'workspace predicate cannot change which row answers, and nothing of the conversation is read',
  },
  {
    match: /lib\/device-steps\/cloud-host\.ts$/,
    reason:
      "the cloud computer lookup reads one of the person's own conversations by primary key and " +
      'owner to find the agent it belongs to; a conversation belongs to exactly one workspace ' +
      'and its agent travels with it, so a workspace predicate cannot change which row answers',
  },
  {
    match: /lib\/agents\/agent-stop\.ts$/,
    reason:
      'stopping a deleted agent must reach every run bound to it, whichever workspace the run ' +
      'was started in; a workspace predicate would leave a run in another workspace live with ' +
      'no agent to hold it to its approval level',
  },
  {
    match: /lib\/connectors\/google-disconnect-results\.ts$/,
    reason:
      'a Google connection belongs to the person and works in every workspace they use, so ending it ' +
      'has to reach what it returned in each of them; every statement names the owner, and a ' +
      'workspace predicate would leave the rest behind',
  },
  {
    match: /lib\/server\/account-erasure\.ts$/,
    reason:
      'erasure removes an account across every workspace it holds content in; a workspace ' +
      'predicate would leave the rest behind',
  },
  {
    match: /api\/user\/export\//,
    reason:
      'a data export is the account asking for everything it owns, in every workspace; scoping ' +
      'it to the active one would return an incomplete export',
  },
  {
    match: /lib\/services\/schedule-service\.ts$/,
    reason:
      'the scheduler worker writes back to the task id it claimed from the due-set; there is no ' +
      'request workspace to constrain by',
  },
  {
    match: /lib\/services\/schedule-service-plan-allowance\.ts$/,
    functions: ['scheduleRunOverPlanAllowance'],
    reason:
      'a plan allowance counts every schedule the account holds, in every workspace, the same ' +
      'measure countSchedules uses when one is added or resumed; the scheduler worker asks it ' +
      'for a task it already claimed and has no request workspace to constrain by',
  },
  {
    match: /lib\/connectors\/google-user-data\.ts$/,
    reason:
      'Google Limited Use routing reads whether Google user data can reach a turn: a connector ' +
      'grant is account-wide like the connector catalog it gates, and each statement is keyed ' +
      'by the account plus a conversation, project or connector id and returns only ids or a ' +
      'flag, so reading across workspaces can only add a restriction, never expose a row',
  },
  {
    match: /lib\/connectors\/google-user-data-runs\.ts$/,
    reason:
      'Google Limited Use routing for runs outside a chat and for retrieval embeddings: each ' +
      'statement is keyed by the account plus a source id and returns only a conversation id ' +
      'or a flag, so reading across workspaces can only add a restriction, never expose a row',
  },
  {
    match: /lib\/jobs\/google-user-data-jobs\.ts$/,
    reason:
      'the operator dead-jobs view already spans every tenant behind the break-glass gate; this ' +
      'reads only the connector list of the routines those jobs name, by id, to decide what to ' +
      'withhold, so it can only hide content, never expose a row',
  },
  {
    match: /features\/admin\/services\/product-metrics\.ts$/,
    reason:
      'platform product metrics count active accounts across every workspace by design; it is ' +
      'reached only from the admin product-metrics and operator routes, both behind ' +
      'requirePlatformAdmin, and from the product-metrics rollup cron, and it returns counts, ' +
      'never a row',
  },
  {
    match: /lib\/server\/conversation-id-holder\.ts$/,
    reason:
      'a conversation id is unique across every workspace, so whether the account already holds ' +
      'one is an account question: the continuation route asks it before paying for a summary ' +
      'it could not store. The one statement is keyed by user_id and the id and returns only ' +
      'a flag, never a row; the replay read that returns the chat stays workspace scoped',
  },
  {
    match: /lib\/services\/tier-unit-quota-service\.ts$/,
    reason:
      'a Free daily cap limits the account, not one workspace: it counts the messages and ' +
      'conversations the account wrote today in every workspace it holds, and each count is ' +
      'constrained by user_id and returns only a number',
  },
  {
    match: /app\/api\/llm\/v1\/chat\/completions\/lib\/conversation-turn-admission\.ts$/,
    reason:
      "the plan's concurrent-turn ceiling limits the account, not one workspace, like the " +
      'account-wide turn slot it backs: admission counts the chat runs the account still has ' +
      'running in every workspace, under a per-account lock; the count is constrained by ' +
      'user_id and returns only a number',
  },
  {
    match: /api\/artifacts\/publish\/\[token\]\/route\.ts$/,
    functions: ['readPublicationOrganizationIds'],
    reason:
      'reads the workspace the caller-owned conversation of a publication lives in (`id` and ' +
      '`user_id` bind it), so the sharing policy of that workspace can be applied to the ' +
      'publication; a predicate on the active workspace would be circular, because the workspace ' +
      'is the answer',
  },
  {
    match: /lib\/services\/published-artifact-publication-policy\.ts$/,
    functions: ['readPublicationOrganizationIds'],
    reason:
      'reads the workspace a conversation the caller owns lives in (`user_id` binds it) to apply ' +
      "that workspace's external-sharing policy to the publication; a predicate on the active " +
      'workspace would be circular, because the workspace is the answer',
  },
  {
    match: /api\/share\/route\.ts$/,
    functions: ['requireShareableConversation'],
    reason:
      'reads the workspace of the conversation the caller owns (`id` and `user_id` bind it), then ' +
      'requireSelectedWorkspace refuses the share unless the request selected that same ' +
      'workspace, so the workspace check follows the read in the same function',
  },
  {
    match: /lib\/services\/org-shared-session-service\.ts$/,
    functions: ['readSharedSessionScope'],
    reason:
      "reads the workspace of the conversation behind one of the caller's own shared sessions " +
      '(`token` and `owner_id` bind it, and the join requires the same owner) to decide which ' +
      'workspace the share may be audienced into; the workspace is the answer, so it cannot be a ' +
      'predicate',
  },
  {
    match: /lib\/server\/retention\/deleted-project-files\.ts$/,
    functions: ['workspacesOf'],
    reason:
      'the retention sweep reads the workspace of projects whose deleted files it has already ' +
      'selected as due, by project id, to purge and record per workspace; the ids come from its own ' +
      'candidate select and run only from api/cron/purge-deleted-media, and only a workspace id is ' +
      'returned',
  },
  {
    match: /lib\/services\/shared-session-revocation\.ts$/,
    functions: ['sweepExpiredSharedSessions'],
    reason:
      'the nightly sweep, reached only from api/cron/purge-temporary-chats, expires the live share ' +
      'links of chats in Recently deleted in every workspace at once; it joins each link to its ' +
      'own chat by id and owner and returns a count, so a workspace predicate would only leave ' +
      'some deleted chats still shared',
  },
  {
    match: /lib\/council\/sweep\.ts$/,
    functions: ['closeEndedCouncils'],
    reason:
      'the hourly sweep, reached only from api/cron/reap-agent-runs, finds councils whose run has ' +
      'ended and that nobody closed, in every workspace at once; it reads only the run, account and ' +
      'workspace ids, and each council is then closed on a connection claimed for exactly that ' +
      'account and workspace',
  },
  {
    match: /lib\/server\/retention\/deleted-projects\.ts$/,
    functions: ['clearDeletedProjects'],
    reason:
      'the retention sweep, reached only from api/cron/purge-deleted-media, picks the projects ' +
      'deleted longer ago than the recovery window in every workspace at once and reads only their ' +
      'id and workspace; each one is then cleared in clearBatch by the workspace it was read with',
  },
  {
    match: /lib\/server\/shared-content-handover\.ts$/,
    functions: ['handOverSharedProjects'],
    reason:
      'before an account is erased, its shared projects in every workspace go to somebody who ' +
      'stays there; a workspace predicate would leave the projects of the other workspaces to be ' +
      'erased with the account. The read is bound to the account by user_id, its only caller is ' +
      'account-erasure.ts, and the successor comes from the workspace each project is shared in',
  },
  {
    match: /lib\/services\/cloud-agent-run-service\.ts$/,
    functions: [
      'appendCloudAgentEvents',
      'appendCloudAgentEventsWithinTransaction',
      'transitionCloudAgentRun',
      'saveCloudAgentApprovalCheckpoint',
      'saveCloudAgentInputCheckpoint',
    ],
    reason:
      'journalling and state writes on one run, each keyed by its primary key and owner, so no other ' +
      "account's run can answer. They are not bound to the active workspace: an executor finishes " +
      'the run it holds, some on the owner connection, where no workspace is active and such a ' +
      "predicate would refuse every workspace's run. The user routes that archive, restore or " +
      'cancel pass a row-security handle bound to the active workspace',
  },
  {
    match: /lib\/agents\/agent-thread-cards\.ts$/,
    functions: ['postAgentThreadCard'],
    reason:
      "reads the workspace of the person's own agent thread (`id` and `user_id` bind it, the id " +
      'from getOrCreateAgentThread) and binds every later statement to it; the workspace is the ' +
      'answer, so it cannot be a predicate',
  },
  {
    match: /lib\/services\/retrieval-search-service\.ts$/,
    functions: ['readIndexedSourceText'],
    tables: ['web_artifacts', 'web_conversations'],
    reason:
      "the rows returned are chunks of the caller's own documents in the admitted workspace, or " +
      "of the chat's file scope, both bound inside the statement; the chat and health space joins " +
      'only take rows away, so a workspace predicate on them would let a deleted or temporary ' +
      "origin, or another health space's file, through",
  },
];

// An entry with `functions` covers only statements inside those functions; the same file's
// other statements stay policed. An entry without it covers the whole file, which is how the
// older entries above are written. With `tables`, only those relations go without a workspace;
// the others in the same statement must still name one.
function workspaceScopeExempt(relativePath, where, table) {
  return WORKSPACE_SCOPE_ALLOWLIST.some(
    (entry) =>
      entry.match.test(relativePath) &&
      (!entry.functions || (where !== null && entry.functions.includes(where))) &&
      (!entry.tables || entry.tables.includes(table)),
  );
}

/**
 * A ratchet, not an allowlist: these modules predate the rule and read Personal
 * and every organization at once. A file may only ever shrink its count, and a
 * file not listed here may not have any. The reasons are per-file in the
 * workspace-scope backlog; each one is a real leak until it reaches zero.
 */
const WORKSPACE_SCOPE_BASELINE = new Map([
  ['apps/web/lib/services/cloud-agent-run-service.ts', 21],
  ['apps/web/lib/connectors/mcp-custom-connections.ts', 5],
  ['apps/web/lib/user-connector-tools.ts', 4],
  ['apps/web/lib/server/video-generation-transcript.ts', 3],
  ['apps/web/app/api/llm/v1/chat/completions/lib/context-compaction.ts', 2],
  ['apps/web/lib/triggers/trigger-service.ts', 1],
  ['apps/web/lib/triggers/trigger-ingest.ts', 1],
  ['apps/web/lib/support/actions/executors/revoke-connector.ts', 1],
  ['apps/web/lib/support/account/context-resolver.ts', 1],
  ['apps/web/lib/services/published-artifact-service.ts', 1],
  ['apps/web/lib/services/plugin-marketplace-installation-service.ts', 1],
  ['apps/web/lib/services/plugin-installation-service.ts', 1],
  ['apps/web/lib/services/cloud-code-durable-run.ts', 1],
  ['apps/web/lib/services/cloud-agent-run-termination.ts', 1],
  ['apps/web/lib/services/cloud-agent-execution-service.ts', 1],
  ['apps/web/app/api/chat/conversations/[id]/messages/lib/generate-title.ts', 1],
]);

// A baseline file that is not on disk is out of scope for this run (the guard's
// own sandbox tests scan a tree of three files), not a fixed leak.
export function compareWorkspaceScopeToBaseline(
  countsByFile,
  baseline = WORKSPACE_SCOPE_BASELINE,
  fileExists = (file) => fs.existsSync(path.join(root, file)),
) {
  const regressions = [];
  const improvements = [];
  for (const [file, count] of countsByFile) {
    const allowed = baseline.get(file) ?? 0;
    if (count > allowed) regressions.push({ file, count, allowed });
  }
  for (const [file, allowed] of baseline) {
    const count = countsByFile.get(file) ?? 0;
    if (count < allowed && fileExists(file)) improvements.push({ file, count, allowed });
  }
  return { regressions, improvements };
}

const ALLOWLIST = [
  {
    match: /lib\/connectors\/oauth-store\.ts$/,
    tables: ['connector_oauth_grants'],
    functions: ['tallyConnectorAccountGrants'],
    reason:
      "Google's limit on users of an unverified OAuth app is counted across every account by " +
      'definition (lib/connectors/google-account-gate.ts). The statement returns a connector id, ' +
      'a digest of the account label and a count per group, never a label, token, user id or row, ' +
      'and its only caller caches the resulting number; every per-user statement in this file ' +
      'stays policed.',
  },
  {
    match: /lib\/connectors\/mcp-background-task-recovery\.ts$/,
    tables: ['mcp_background_tasks'],
    functions: ['recoverMcpBackgroundTasks'],
    reason:
      'Queue-drain recovery sweep only, called from the cron-authenticated drain route: it reads ' +
      'the id, owner, workspace and schedule columns of running tasks whose poll is overdue, and ' +
      'files one poll job per task, which then runs under createClaimedUserScopedDb for that ' +
      'owner; it releases unconfirmed claims and deletes rows past the published retention. No ' +
      'request path reaches it.',
  },
  {
    match: /lib\/server\/project-knowledge-lifecycle\.ts$/,
    tables: ['project_knowledge_objects'],
    functions: ['reconcileProjectKnowledgeObject'],
    reason:
      'System deletion worker only: the caller verifies the live job lease and original region before reconciliation and before each removal. The database claim enforces reference counts, legal holds and target identity. This fingerprint read returns state and receipt metadata, including anonymized deleted tombstones that have no subject to constrain by; no request-facing reader calls this function.',
  },
  {
    match: /lib\/ads\/house-provider\.ts$/,
    tables: ['ad_house_creatives'],
    reason:
      'The house-ad catalogue holds no user data and has no owner column. This provider runs on ' +
      "the person's own row-security handle, whose policy shows approved, reviewed rows only, and " +
      'it never writes. Every per-user ads table is still policed in this file.',
  },
  {
    match: /lib\/ads\/operator\.ts$/,
    tables: ['ad_house_creatives', 'ad_metrics_daily'],
    reason:
      'Operator functions for the house-ad catalogue and the daily totals: neither table holds ' +
      'user data or has an owner column (the totals carry no user id). They run on the owner ' +
      'connection from an admin-guarded route only, never from a request path a person reaches.',
  },
  {
    match: /lib\/ads\/cohorts\.ts$/,
    tables: ['ad_metrics_daily'],
    reason:
      'Writes and reads the daily totals the holdout cohorts roll up into: the table holds no user ' +
      'id or owner column. Called only from the nightly ads retention step on the owner ' +
      'connection, which measures cohorts across every account by design; the statements that ' +
      'read per-user rows stay policed in this file.',
  },
  {
    match: /lib\/ads\/retention\.ts$/,
    tables: ['ad_decisions', 'ad_events', 'ad_turn_facts', 'ad_metrics_daily'],
    reason:
      'The nightly 30-day sweep and daily rollup of the ads tables, called only from the ' +
      'purge-temporary-chats cron on the owner connection: it ages rows out and totals them ' +
      'across every account by design, and the totals table holds no user id.',
  },
  {
    match: /api\/cron\//,
    reason: 'cron routes are platform-scoped by design and run without a user',
  },
  {
    match: /api\/stripe-webhook/,
    reason: 'webhook resolves its own subject from the Stripe event',
  },
  {
    match: /lib\/services\/enterprise-billing-service\.ts$/,
    tables: ['organizations', 'organization_billing_contracts'],
    reason:
      'the same webhook subject reached through the billing service: the organization is ' +
      'resolved by its owner_user_id, which is the subscription owner the signed Stripe event ' +
      'mapped, and the contract is keyed by the Stripe subscription id only that event can supply',
  },
  {
    match: /lib\/server\/temporary-files\/purge\.ts$/,
    tables: ['media_assets'],
    functions: ['purgeTemporaryChatFiles'],
    reason:
      'a time-based fleet sweep reached only from api/cron/purge-temporary-chats, which has no ' +
      'caller to constrain by: it selects temporary-chat files past the 30-day window by age ' +
      'alone, and deletes exactly the ids that select returned, after their stored objects were ' +
      'deleted. It lives in its own module so every per-user statement in media-assets.ts stays ' +
      'policed by user_id, and `temporary_chat` is in both statements so a file a user saved to ' +
      'the Library, which clears the flag, is never in the candidate set.',
  },
  {
    match: /lib\/services\/shared-session-revocation\.ts$/,
    tables: ['shared_sessions'],
    functions: ['sweepExpiredSharedSessions'],
    reason:
      'a time-based fleet sweep reached only from api/cron/purge-temporary-chats, which has no ' +
      'caller to constrain by: it empties the transcript of share links past their expiry and ' +
      'deletes the rows of links expired past the retention window, selected by expiry alone. ' +
      'revokeSharesOfDeletedConversations in the same file stays policed by owner_id.',
  },
  {
    match: /lib\/connectors\/google-user-data-runs\.ts$/,
    tables: ['published_artifacts', 'web_conversations'],
    functions: ['publishedArtifactSourceHoldsGoogleUserData'],
    reason:
      "cross-user by design: a viewer runs the owner's published app, so the caller is not the " +
      'row owner. The artifact id comes from readRunnableArtifact, which resolves the runtime ' +
      'token and checks the owner may still serve it, and the statement returns one boolean ' +
      '(whether the source chat holds Google user data), never a row.',
  },
  {
    match: /lib\/slack\/slack-installations\.ts$/,
    tables: ['slack_installations', 'slack_assistant_runs'],
    reason:
      'a Slack installation belongs to a Slack workspace, not to an account: a signed Slack ' +
      'event names only the Slack team, so the installation and its sealed bot token are found ' +
      'by team id or by the id a link or run already carries, on the service role, and only ' +
      'the account that installed it may remove it, which the uninstall statement constrains by ' +
      'installed_by_user_id. Members read the rows they may see through the app_rls policy. ' +
      'Removing an installation reads the runs parked for approval under it, for every member, ' +
      'only to stop the AGI Work tasks they held, whose approval can no longer be given.',
  },
  {
    match: /lib\/services\/semantic-decisions\/trace-service\.ts$/,
    tables: ['semantic_decision_traces'],
    reason:
      'the table has no tenant column to constrain by, deliberately: every row is a bounded ' +
      'label or a bin from a vocabulary decided in code, with no state, no candidate text and ' +
      'no subject, so it identifies nobody and sits outside the account and workspace erasure ' +
      'cascades (0274). It is scanned here only because that migration turns RLS on as defence ' +
      'in depth against a future app_rls grant, which is a stronger position than the sibling ' +
      'routing_decision_traces table, not a weaker one. The insert is keyed by the decision id ' +
      'the host minted, and the delete is a time-based fleet sweep on the retention window run ' +
      'from the model-rollout cron, which has no caller to constrain by.',
  },
  {
    match: /lib\/services\/infrastructure-allocation-service\.ts$/,
    tables: ['infrastructure_vendor_bills'],
    reason:
      'the table holds one vendor bill total per month and has no tenant column to constrain ' +
      'by: a bill is the platform paying Vercel, Neon or Clerk, not a row any account owns. ' +
      '0303 turns RLS on and revokes app_rls as defence in depth. It is read and written only ' +
      'by the monthly allocation cron, which has no caller to constrain by and keys every ' +
      'write by the bill id it has just locked.',
  },
  {
    match: /lib\/server\/data-region\.ts$/,
    tables: ['organizations'],
    reason:
      'every statement is keyed by `id = $1`, which for organizations IS the tenant: the row ' +
      'read and written is the workspace whose region is being read or moved, and there is no ' +
      'narrower owner to constrain by. The callers prove admin membership of that workspace ' +
      'before naming it, and a region cutover is deliberately a privileged write rather than ' +
      'something a member can make under policy',
  },
  {
    match: /api\/webhooks\//,
    reason: 'inbound webhooks resolve their subject from the signed payload',
  },
  {
    match: /lib\/triggers\/trigger-service\.ts$/,
    tables: ['event_triggers'],
    functions: ['readConnectorTriggerSalt'],
    reason:
      'the api/webhooks/connectors entry reached through the trigger service: an inbound ' +
      'connector event names only its trigger id and is unauthenticated until its HMAC is ' +
      'checked, so there is no owner to constrain by yet. The statement reads one column, the ' +
      'signing salt of that connector trigger, which the route uses only to verify the ' +
      'signature before anything about the trigger or its owner is touched',
  },
  {
    match: /lib\/server\/chat-file-intake\/store\.ts$/,
    tables: ['chat_file_intakes'],
    functions: [
      'listIdleAwaitingPartsIntakes',
      'listStalledIntakes',
      'listUnpurgedTerminalIntakes',
      'listPrunableUnsealedSealingIntakes',
      'listRedispatchableIntakes',
      'pruneTerminalIntakes',
    ],
    reason:
      "the intake sweeper's fleet sweeps: the idle, stalled and unpurged listings and the prune " +
      'of ended rows past retention run for every owner at once from the cron, with no caller to ' +
      'constrain by. Every statement that later acts on a listed row goes through a store bound ' +
      'to the user id that row names, and the prune deletes only ended rows whose objects are gone. ' +
      'listRedispatchableIntakes is the same fleet sweep for intakes whose lease lapsed, reached only ' +
      'from api/cron/sweep-chat-file-intakes, which redispatches each row to a store bound to that ' +
      "row's user_id.",
  },
  {
    match: /lib\/server\/chat-file-preparation\/progress-store\.ts$/,
    tables: ['chat_file_preparations'],
    functions: ['failStalledPreparations', 'listOrphanedPreparations'],
    reason:
      'the intake sweeper ends preparations whose cursor has not moved within the stall window ' +
      'as a fleet sweep, whoever owns them, with no caller to constrain by. ' +
      'listOrphanedPreparations is that orphan listing, reached only from ' +
      'api/cron/sweep-chat-file-intakes. Every statement that acts on a row after the orphan ' +
      'listing carries the owner the listing returned.',
  },
  { match: /api\/admin\//, reason: 'platform-admin routes are deliberately cross-user' },
  { match: /api\/health/, reason: 'health probe touches no user data' },
  { match: /api\/releases/, reason: 'release metadata is global, not user-owned' },
  { match: /api\/waitlist/, reason: 'waitlist rows are pre-account' },
  {
    match: /lib\/services\/waitlistService\.ts$/,
    tables: ['cloud_managed_waitlist', 'waitlist'],
    reason:
      'the same pre-account rows the api/waitlist entry retires, reached through the service ' +
      'rather than the route: a waitlist row is an email captured before any account exists, ' +
      'so there is no owner to constrain by',
  },
  {
    match: /lib\/support\/tickets\/recovery\.ts$/,
    tables: ['profiles'],
    reason:
      'an account-recovery request comes from someone who has lost access, so there is no ' +
      'session to scope by: the email names the account, the caller gets the same answer ' +
      'whether or not a profile matches, and the matched id only files a support ticket and a ' +
      'security event for staff review',
  },
  {
    match: /lib\/server\/account-security\/store\.ts$/,
    tables: [
      'account_security_challenges',
      'account_security_enrollments',
      'scim_provisioned_users',
      'sso_connections',
      'profiles',
    ],
    functions: [
      'readOpenHandoff',
      'readEnrollmentUndo',
      'readOrganizationControl',
      'claimUndoCleanup',
    ],
    reason:
      'readOpenHandoff finds a browser verification handoff by the hash of its unguessable ' +
      'token, because the browser that opens it holds no session: the token is the capability, ' +
      'and every later write on that row is constrained by the user_id the row names. ' +
      'readEnrollmentUndo finds the enrollment an emailed turn-off link names the same way, ' +
      'for an owner who may have no session left, and undoEnrollment then writes only by that ' +
      'user_id. ' +
      'claimUndoCleanup leases the cleanup that same emailed link names, by the hash of its ' +
      'unguessable token, and returns the user_id the row names; recordUndoCleanupStep and ' +
      'endUndoCleanup then write only by that user_id and token hash. ' +
      'readOrganizationControl reads the account by its own id and asks whether an ' +
      "organization's directory has linked it or has verified its email domain, which the " +
      'directory and domain tables can answer only across organizations',
  },
  {
    match: /lib\/server\/security-log-retention\.ts$/,
    tables: ['security_audit_logs'],
    reason:
      'retention sweep over the whole audit log, reached only from api/cron and api/admin ' +
      '(both already retired above). It deletes by age, not by subject: constraining by owner ' +
      "would leave every other tenant's expired rows unpurged",
  },
  {
    match: /lib\/server\/content-report-triage\.ts$/,
    tables: ['content_reports'],
    reason:
      'moderation triage queue, reached only from api/admin/content-reports (which the ' +
      'api/admin entry already retires) and from the reviewer alerts, which read counts ' +
      "only. Reading every reporter's rows is the queue's " +
      'purpose: constraining by owner would show a moderator only their own reports',
  },
  {
    match: /lib\/server\/erasure-tombstones\.ts$/,
    tables: ['erasure_ledger_replays'],
    reason:
      'one row per post-restore erasure replay (0264). A replay is per database, not per ' +
      'subject or tenant, so there is no owner to constrain by; performed_by names the ' +
      'operator who ran it, not whose data it concerns. app_rls holds no grant on the table',
  },
  {
    match: /lib\/server\/account-erasure\.ts$/,
    tables: ['media_assets'],
    reason:
      'eraseUserMedia() deletes by id from a list it just read with `where user_id = $1`, ' +
      'after the R2 objects are gone; the id list IS the owner constraint',
  },
  {
    match: /lib\/services\/push-notification-service\.ts$/,
    tables: ['mobile_devices'],
    reason:
      'invalidateTokens() clears the exact push tokens Expo reported as unregistered; a token ' +
      'is a device credential, not a user, and the whole point is that it may belong to anyone',
  },
  {
    match: /lib\/improvement\/((agents|tasks|delivery)\/|(settings|advance)\.ts$)/,
    tables: [
      'improvement_issues',
      'improvement_reports',
      'improvement_issue_events',
      'improvement_tasks',
      'improvement_task_steps',
      'improvement_fixes',
      'improvement_fix_releases',
      'improvement_deployments',
      'improvement_approvals',
      'improvement_area_pauses',
      'improvement_history',
      'improvement_agents',
      'improvement_runners',
      'platform_settings',
      'feedback',
      'support_tickets',
      'provider_cost_events',
      'background_jobs',
    ],
    reason:
      'the product improvement engine (docs/specs/product-improvement-engine). Its thirteen tables ' +
      'belong to the company, hold no customer account id and are closed to app_rls. It runs from ' +
      'the job drain, the runner API behind IMPROVEMENT_RUNNER_TOKEN and the staff console behind the ' +
      'improvement.* capabilities, never for a customer. From feedback and support_tickets it reads ' +
      'user_id only, to count distinct reporters and to know that a notice has somebody to go to; no ' +
      'id or text of theirs reaches a runner. provider_cost_events is summed for the support ' +
      'assistant and background_jobs is probed for a notice already queued.',
  },
  {
    match: /lib\/improvement\/((issue-service|high-risk-kind)\.ts$|intake\/[\w-]+\.ts$)/,
    tables: [
      'improvement_issues',
      'improvement_reports',
      'improvement_issue_events',
      'improvement_fixes',
      'improvement_fix_releases',
      'improvement_history',
      'feedback',
      'support_tickets',
    ],
    reason:
      'the feedback analyst, the one writer of an issue and what raises its kind. They run in the background job drain ' +
      'and behind the staff improvement.* capabilities, never for a customer, and sort reports of ' +
      'every account by design. A report is read by its own id; what the analyst stores about it is ' +
      'cleared of personal data before it reaches a table an engineer reads',
  },
  {
    match: /lib\/improvement\/console\/[\w-]+\.ts$/,
    tables: [
      'improvement_issues',
      'improvement_reports',
      'improvement_issue_events',
      'improvement_tasks',
      'improvement_task_steps',
      'improvement_fixes',
      'improvement_fix_releases',
      'improvement_approvals',
      'improvement_deployments',
      'improvement_area_pauses',
      'improvement_history',
      'improvement_runners',
      'feedback',
      'support_tickets',
      'support_notifications',
      'support_review_items',
    ],
    reason:
      'the product improvement console: staff-only tables app_rls holds no grant on, reached only ' +
      'from api/admin/improvement routes behind requireStaffCapability (a 404 to anyone else) and ' +
      "spanning every account by design; people's own words are returned only to feedback.read or " +
      'tickets.manage and that read is audited',
  },
  {
    match: /lib\/support\/conversation\/store\.ts$/,
    tables: ['support_handoff_sessions', 'support_tickets'],
    reason:
      'the support conversation store (D-2026-12-13-01). Every customer read and write names the ' +
      'owner through owner_session_key (the account id when signed in, else the anonymous session ' +
      'id the server minted), a column this guard does not know as an owner key; writes by id run ' +
      'after that check in the same transaction, or for staff after the tickets.manage capability, ' +
      'and the anonymous-to-account claim names both the cookie owner and the signed-in account',
  },
  {
    match: /lib\/support\/conversation\/(assistant-turn|retention|review)\.ts$/,
    tables: ['support_handoff_sessions', 'support_tickets', 'support_review_items'],
    reason:
      'server-side support work with no customer request to scope by: the assistant runner reads ' +
      'the conversation its lease was claimed for by the owner-checked send; the retention sweep ' +
      'deletes only rows no account owns (D-2026-12-13-11); the review queue is staff-only behind ' +
      'tickets.manage and records signals by the conversation the server is already handling',
  },
  {
    match: /lib\/support\/tickets\/(case-service|desk-store|desk-service)\.ts$/,
    tables: [
      'support_tickets',
      'support_handoff_sessions',
      'billing_refund_requests',
      'profiles',
      'staff_roles',
    ],
    reason:
      'the support case service and the staff desk. Customer-driven case work runs by ' +
      'conversation or ticket id after the caller has proven the owner: the conversation service ' +
      '(a message, a close, an escalation) checks owner_session_key and locks the conversation in ' +
      'the same transaction, the customer ticket routes check user_id, the assistant runner and ' +
      'the customer refund action act on the conversation their owner-checked turn holds, and ' +
      'intake opens a case on a new conversation owned by the signed-in account (a usage ' +
      'discrepancy) or by the account a recovery request names (the signed-out recovery route ' +
      'and the CEO-only staff recovery route, behind requirePlatformAdmin). Staff work runs on ' +
      'api/support/staff routes behind requireStaffCapability, a 404 to anyone else, and spans ' +
      'all accounts by design: tickets.manage for the desk, billing.refund_read for the ' +
      'refund-review list and detail (desk-store), billing.refund for a refund decision, which ' +
      'records its case event by the ticket the request belongs to. Refund rows are read only by ' +
      'the case they belong to (support sees what the customer sees, D-2026-12-13-13); the ' +
      'profiles and staff_roles read lists the people a case may be assigned to',
  },
  {
    match: /lib\/server\/support-access-service\.ts$/,
    tables: ['support_tickets'],
    reason:
      'why a request for support access on a member’s consent is refused: read by the id the ' +
      'operator typed, on api/admin/support-access behind requirePlatformAdmin and a step-up, and ' +
      'only whether the case exists and whether its own account holder wrote in it signed in; the ' +
      'desk shows the same operator the whole case. The consent itself is still looked up by the ' +
      'member and the workspace',
  },
  {
    match: /lib\/support\/notifications\/dispatch\.ts$/,
    tables: [
      'support_notifications',
      'support_handoff_sessions',
      'support_tickets',
      'email_preferences',
    ],
    reason:
      'the support email outbox worker: no request to scope by. It claims rows the case service ' +
      'queued inside the same transaction as the change they report (one per dedupe key), reads ' +
      "the recipient from that case's own owner, records that owner's email preference, and " +
      'settles the row; it runs after a staff or owner-checked write and from the daily cron',
  },
  {
    match: /app\/api\/support\/staff\/conversations\/\[conversationId\]\/takeover\/route\.ts$/,
    tables: ['support_tickets'],
    reason:
      'staff take-over behind the tickets.manage capability: it reads the version of the case it ' +
      'opened or found for that conversation one statement earlier, in the same transaction',
  },
  {
    match: /lib\/support\/analytics\/metrics\.ts$/,
    tables: [
      'support_handoff_sessions',
      'support_tickets',
      'support_feedback',
      'billing_refund_requests',
    ],
    reason:
      'operational support metrics across all conversations, by design, reached only from ' +
      'api/support/staff/metrics behind the overview.support staff capability ' +
      '(requireStaffCapability, a 404 to anyone else), never a customer route. Most figures are ' +
      'counts, but the knowledge-gap list returns the text of recent customer questions the ' +
      'assistant could not answer, with their conversation references, so the route records the ' +
      'read as data_accessed, throttled like the desk lists',
  },
  {
    match: /lib\/services\/billing-refund-service\.ts$/,
    tables: ['billing_refund_requests', 'profiles'],
    functions: [
      'recordRefundDecision',
      'listPendingRefundRequests',
      'resolveOperatorQuery',
      'readPendingRequest',
      'issueOperatorRefund',
      'resolveOperatorRefundExposure',
      'lockRefundRequest',
      'recordProviderRefundState',
      'reconcileProviderRefundIn',
      'refreshRefundRequestFromProvider',
      'readRefundRequestLink',
      'readRefundRequestForCase',
    ],
    reason:
      'the operator refund console and the automatic refund decision. listPendingRefundRequests ' +
      'and resolveOperatorQuery serve api/admin/billing-refunds, which reads across accounts by ' +
      'design; readPendingRequest reads the request the operator named, and issueOperatorRefund ' +
      'the account a Stripe charge belongs to; resolveOperatorRefundExposure reads that same owner, ' +
      'by the charge customer reference, and the request the operator named, so a staff refund ' +
      'limit knows whom the money goes to; recordRefundDecision writes the decision to the ' +
      'one request id that was just resolved, and lockRefundRequest takes the row lock on that ' +
      'same id before the decision is settled: the automatic path passes the row it just filed ' +
      'for the caller, the operator paths the request named on the requirePlatformAdmin ' +
      'refund routes. A customer files and reads their own requests on the caller connection. ' +
      'recordProviderRefundState, reconcileProviderRefundIn and refreshRefundRequestFromProvider ' +
      'write the payment provider state of one request id: the id the settlement just used, or the ' +
      'one a signed Stripe refund names in its metadata (and whose charge must match). ' +
      'readRefundRequestLink reads one request id taken from such a refund or from the requests ' +
      "already listed for the caller's own account; readRefundRequestForCase serves the support " +
      "desk's refund review, gated by billing.refund_read, and is keyed by the case id",
  },
  {
    match: /lib\/support\/tools\/subject\.ts$/,
    tables: ['support_tickets'],
    functions: ['resolveToolSubject'],
    reason:
      'reads the escalation reason of the case of a conversation the caller was just verified to ' +
      'own (the conversation service owner predicate); the ticket id comes from that owned row, ' +
      'so no other account is named',
  },
  {
    match: /lib\/support\/actions\/refund\.ts$/,
    tables: ['billing_refund_requests', 'support_tickets'],
    functions: ['postRefundOutcomeIn', 'currentTicketId'],
    reason:
      "the support conversation's record of a refund: the conversation id comes from the " +
      'proposal the signed-in owner confirmed (bound to that owner and conversation), or from the ' +
      "request's own support_session_id when a provider report or a staff decision lands, and " +
      'the request id from the request filed for that owner; it links the request to that ' +
      "conversation's case and reads the case id by the conversation, so no other account is named",
  },
  {
    match: /lib\/services\/schedule-service\.ts$/,
    tables: ['scheduled_tasks'],
    reason:
      'the scheduler worker writes back to the task id it claimed from the due-set in the same ' +
      'transaction; there is no request subject to constrain by',
  },
  {
    match:
      /lib\/server\/free-model-promotion-ledger\.ts$|lib\/services\/(cogs-ledger-service|cost-rollups|infrastructure-allocation-service|prompt-cache-reuse)\.ts$|features\/admin\/services\/(council-metrics|economics-summary|product-metrics|usage-breakdown)\.ts$/,
    tables: ['provider_cost_events'],
    reason:
      'provider_cost_events records what a request cost US, not what a customer was charged, and its ' +
      '`user_id` is nullable attribution that account erasure nulls while the row survives (0127). ' +
      'These modules sum or reconcile every row for a cron, for the staff console and for the ' +
      'spend bound of a promotion, or count the chat sessions of a model; none lists a row back to ' +
      'a customer, so there is no owner to constrain by. app_rls reaches its own rows only (0519).',
  },
  {
    match: /lib\/services\/security-monitoring-service\.ts$/,
    tables: ['security_audit_logs'],
    reason:
      'getTopIpAddresses() is platform abuse detection, per-user counts cannot detect an ' +
      'attacker spraying many accounts from one IP',
  },
  {
    match: /api\/auth\/device\/code\/route\.ts$/,
    tables: ['device_authorization_codes'],
    reason:
      'RFC 8628 device flow: the pending row is expired by `user_code` BEFORE any account is ' +
      'attached, so there is no owner to constrain by, user_id is null until approval',
  },
  {
    match: /api\/auth\/device\/refresh\/route\.ts$|lib\/server\/developer-token\.ts$/,
    tables: ['device_refresh_tokens'],
    reason:
      'refresh-token reuse detection revokes the whole `family_id`, and the single-use write ' +
      'targets the row id resolved from the presented token hash; the credential IS the scope, ' +
      'and constraining by user would defeat the revocation',
  },
  {
    match: /api\/share\/\[token\]\/route\.ts$/,
    tables: ['shared_sessions'],
    reason:
      'reading a share by its unguessable token is the feature, a public share link has no ' +
      'viewer subject to constrain by',
  },
  {
    match: /lib\/services\/custom-agent-service\.ts$/,
    tables: ['user_agents', 'user_agent_versions'],
    functions: ['readAgentRow'],
    reason:
      'an agent is read by its owner and by the workspace members it is shared with, so the ' +
      'reader is not always the row owner. readAgentRow runs only on getUserScopedDb, where ' +
      'the 0376 owner and shared-read policies decide visibility; every write in the file ' +
      'carries user_id and stays policed.',
  },
  {
    match: /api\/shared\/route\.ts$/,
    tables: ['shared_conversations'],
    functions: ['handleGet'],
    reason:
      'reading a shared conversation by its unguessable UUID v4 token is the feature, a public ' +
      'share link has no viewer subject to constrain by. Scoped to handleGet so the POST insert, ' +
      'which must carry user_id, stays policed.',
  },
  {
    match: /lib\/services\/api-key-service\.ts$/,
    tables: ['api_keys'],
    functions: ['verifyKey'],
    reason:
      'verifyKey stamps last_used_at on the row id it just resolved from the presented key and ' +
      'confirmed with Argon2; the credential IS the subject, and there is no request user to ' +
      'constrain by. createApiKey/listApiKeys/revokeApiKey stay policed.',
  },
  {
    match: /lib\/services\/domain-retention-service\.ts$/,
    tables: [
      'user_projects',
      'media_assets',
      'connector_oauth_grants',
      'device_pairings',
      'notifications',
      'research_reports',
    ],
    functions: ['createDomainSweepers'],
    reason:
      'a per-workspace retention sweep run by cron with no request user to constrain by. Every ' +
      'candidate set is bounded by the workspace (`organization_id = $1`, or a join on ' +
      'organization_members for tables that carry no organization) and excludes members under ' +
      'legal hold; the id-keyed deletes remove exactly the ids the same sweeper selected under ' +
      'that scope after their stored objects were deleted.',
  },
  {
    match: /lib\/services\/cloud-agent-run-reaper\.ts$/,
    tables: ['cloud_agent_runs'],
    functions: ['reapOrphanedCloudAgentRuns'],
    reason:
      'a fleet-wide cron sweep with no caller to constrain by: it ends runs whose workflow ' +
      'invocation was killed before it could settle them, selected by age alone. The same shape ' +
      'as reapStuckCloudCodeTurns. Stated here because the statement would otherwise pass on the ' +
      '`user_id` in its RETURNING clause, which is a wording accident and not a scope. Every ' +
      'other statement over cloud_agent_runs stays policed.',
  },
  {
    match: /lib\/council\/sweep\.ts$/,
    tables: ['cloud_agent_runs', 'councils'],
    functions: ['closeEndedCouncils'],
    reason:
      'a fleet-wide cron sweep with no caller to constrain by, like reapOrphanedCloudAgentRuns: it ' +
      'reads the ids of ended councils nobody closed, and closes each on a connection claimed for ' +
      'its own account and workspace. Stated here because the statement would otherwise pass on ' +
      'the `user_id` of its join, which is no scope.',
  },
  {
    match: /lib\/services\/cloud-agent-run-reaper\.ts$/,
    tables: ['cloud_agent_runs', 'cloud_agent_events'],
    functions: ['compactFinishedRunEvents'],
    reason:
      'the second fleet-wide step of the same cron, with no caller to constrain by: it joins the ' +
      'streamed text pieces of runs that ended days ago, selected by state and age, and returns ' +
      'counts only. No row leaves its run and no text is removed.',
  },
  {
    match: /lib\/services\/cloud-agent-run-reaper\.ts$/,
    tables: ['cloud_agent_runs'],
    functions: ['deleteUnsavedChatRuns'],
    reason:
      'the third fleet-wide step of the same cron, with no caller to constrain by: it deletes ' +
      'runs that belong to no chat, agent or task three days after they last changed, selected ' +
      'by age and with the legal-hold predicate in the statement, and returns counts only.',
  },
  {
    match: /lib\/services\/cloud-code-agent-service\.ts$/,
    tables: ['cloud_code_agent_turns'],
    functions: ['executePersistedAgentTurn'],
    reason:
      'every write here targets `turnId`, which the caller obtained from an insert keyed on ' +
      '(user_id, idempotency_key) with the authenticated owner (startCloudCodeAgentTurn) or from ' +
      'a read carrying `and user_id = $3` (decideCloudCodeAgentApproval). The id IS the owner ' +
      'constraint. startCloudCodeAgentTurn’s own insert stays policed.',
  },
  {
    match: /lib\/services\/cloud-code-agent-approval-service\.ts$/,
    tables: ['cloud_code_agent_turns'],
    functions: ['decideCloudCodeAgentApproval'],
    reason:
      'the resume UPDATE re-states the turn id that the same function loaded earlier with a ' +
      'select carrying `and user_id = $3`; the join in listCloudCodeAgentApprovals and the ' +
      'expiry sweep both carry t.user_id and stay policed.',
  },
  {
    match: /lib\/server\/video-generation-jobs\.ts$/,
    tables: ['video_generation_jobs', 'credit_settlement_jobs'],
    functions: [
      'recordVideoProviderCancellationAttempt',
      'beginVideoProviderCancellationAttempt',
      'getVideoGenerationJobForSystem',
      'listDueVideoGenerationJobIds',
      'deferVideoGenerationJob',
      'deferVideoGenerationJobFailure',
      'nudgeVideoGenerationJobFromProviderEvent',
      'claimVideoIncidentAlert',
      'completeVideoIncidentAlert',
      'listPendingVideoIncidentAlertIds',
      'countExhaustedVideoIncidentAlerts',
      'claimVideoSettlementIncidentByReservation',
      'claimVideoSettlementIncidentById',
      'completeVideoSettlementIncident',
      'getVideoSettlementIncident',
      'listPendingVideoSettlementIncidentIds',
      'countExhaustedVideoSettlementIncidentAlerts',
    ],
    reason:
      'background reconciliation, provider-webhook and credit-settlement workers: each targets a ' +
      'job/settlement id already claimed from a status-based due-set (listDueVideoGenerationJobIds, ' +
      'the listPending* scans), resolved from a provider callback keyed on (provider, ' +
      'provider_task_id) and reached only from api/media/video/openrouter-webhook ' +
      '(nudgeVideoGenerationJobFromProviderEvent), or passed in by a caller that already loaded ' +
      'the job under getVideoGenerationJob(userId) (the video/cancel and video/status routes). ' +
      'There is no request subject to constrain by. getVideoGenerationJob, ' +
      'requestVideoGenerationCancellation, getVideoGenerationJobByIdempotencyKey and ' +
      'createVideoGenerationJob carry user_id and stay policed.',
  },
  {
    match: /lib\/services\/video-incident-alert-service\.ts$/,
    tables: ['video_generation_jobs', 'credit_settlement_jobs'],
    reason:
      'the two matches are runbook SQL embedded as plain text inside an operator alert email body ' +
      '(the "NEXT STEP" line), built from a template string and mailed via sendSupportEmail, ' +
      'never passed to db.query/db.execute; every real statement this file issues goes through ' +
      'the policed exports of video-generation-jobs.ts above.',
  },
  {
    match: /lib\/server\/image-generation-jobs\.ts$/,
    tables: ['image_generation_jobs', 'image_generation_job_assets'],
    functions: [
      'deferImageGenerationJobFailure',
      'failImageGenerationJob',
      'completeImageGenerationJob',
      'listImageGenerationJobAssetIds',
    ],
    reason:
      'the attempt workers, the same shape as video-generation-jobs.ts above: every update is ' +
      'keyed by `claim_token = $2 and claim_expires_at > now()`, and the only statement that ' +
      'issues a live claim token is claimImageGenerationJobAttempt, whose update carries ' +
      '`and user_id = $2`. The capability IS the owner constraint, and the worker holding it has ' +
      'no request subject of its own. listImageGenerationJobAssetIds is reached only from ' +
      'imageJobDeliveredImages, which is handed a job the media/image routes already read under ' +
      'getImageGenerationJob(userId). createImageGenerationJob, getImageGenerationJob, ' +
      'getImageGenerationJobByIdempotencyKey, claimImageGenerationJobAttempt, ' +
      'requeueImageGenerationJob, requestImageGenerationCancellation and ' +
      'closeCancelledImageGenerationJob carry user_id and stay policed.',
  },
  {
    match: /lib\/server\/image-generation-jobs\.ts$/,
    tables: ['image_generation_jobs', 'managed_usage_requests'],
    functions: ['listUnresumedImageFailures'],
    reason:
      'the recovery sweep for failed images nobody tried again, reached only from ' +
      'releaseUnresumedImageFailures: it finds jobs of every account by status and the lease of ' +
      'their own reservation, joined on (user_id, idempotency_key), and has no request subject. ' +
      'Each job it lists is settled and closed through createClaimedUserScopedDb bound to that ' +
      "job's owner and workspace.",
  },
  {
    match: /lib\/server\/support-access-service\.ts$/,
    tables: ['support_handoff_sessions', 'support_tickets'],
    functions: ['caseIdForReference'],
    reason:
      'turns the reference an operator typed into the id of its case and returns only that id. It ' +
      'is reached from api/admin/support-access/route.ts alone, behind requirePlatformAdmin() and ' +
      'a fresh confirmation, by staff who read the same case on the support desk. Whether the ' +
      'case counts as a consent is decided after it by consentingMember, which binds the ' +
      'workspace, the member and the open account',
  },
  {
    match: /lib\/server\/support-access-service\.ts$/,
    tables: ['support_access_grants'],
    functions: [
      'loadGrantForUpdate',
      'approveSupportAccess',
      'denySupportAccess',
      'revokeSupportAccess',
      'expireStaleSupportAccessGrants',
    ],
    reason:
      'break-glass decisions, reached only from api/admin/support-access/route.ts, which calls ' +
      'requirePlatformAdmin() before every action. The decider is deliberately NOT the owner of ' +
      'the row: approveSupportAccess refuses an actor equal to requested_by_user_id and ' +
      'support_access_grants_needs_a_second_approver refuses it again in the database, so ' +
      'constraining these updates by the actor would defeat the second-operator control they ' +
      'exist for. Each targets the grant id the same transaction just took `for update` and ' +
      're-states the status it must still be in. expireStaleSupportAccessGrants is a time-based ' +
      'sweep over approved grants past expires_at. requestSupportAccess, listSupportAccessGrants ' +
      'and findLiveSupportAccessGrant carry organization_id and stay policed.',
  },
  {
    match: /lib\/server\/identity-account\.ts$/,
    tables: ['identities'],
    reason:
      'the identity bridge runs BEFORE a principal exists: TOUCH stamps last_authenticated_at on ' +
      'the row keyed by (provider, subject), which is the identity the caller just authenticated ' +
      'as and the only subject there is at that point. The account id an owner predicate would ' +
      'name is exactly what this file exists to resolve, and RESOLVE reaches the same row by the ' +
      'same pair. LINK stays policed on its user_id.',
  },
  {
    match: /api\/settings\/team\/invitations\/invitation-email\.ts$/,
    tables: ['organizations'],
    reason:
      'readOrganizationName reads `name` where `id = $1`, which for organizations IS the tenant, ' +
      'the same reasoning as lib/server/data-region.ts above. Both callers ' +
      '(invitations/route.ts and invitations/[invitationId]/route.ts) prove admin membership of ' +
      'that workspace through requireTeamAdminAccess and requireOrgAdmin before naming it, and ' +
      'the name goes into the invitation email for that same workspace.',
  },
  {
    match: /lib\/services\/plugin-marketplace-service\.ts$/,
    tables: ['plugin_marketplace_sources', 'plugin_marketplace_entries'],
    functions: ['registerMarketplaceSource', 'refreshMarketplaceSource', 'replaceSourceEntries'],
    reason:
      'every follow-up statement targets a sourceId already ownership-verified moments earlier in ' +
      'the same function by a `where user_id = $N` lookup (findExistingSource in ' +
      'registerMarketplaceSource, the opening select in refreshMarketplaceSource); ' +
      'replaceSourceEntries is private and reached only from those two.',
  },
  {
    match: /features\/plugins\/server\/directory\/install\.ts$/,
    tables: ['plugin_marketplace_entries'],
    functions: ['upsertShadowEntry'],
    reason:
      'upsertShadowEntry is private and reached only from installDirectoryPlugin, which passes ' +
      'the sourceId that ensureShadowSource just read or inserted with `user_id = $1` in the ' +
      'same transaction; the entry delete in uninstallDirectoryInstallation joins sources on ' +
      'user_id and stays policed on its own.',
  },
  {
    match: /lib\/services\/plugin-marketplace-installation-service\.ts$/,
    tables: ['plugin_marketplace_installations', 'plugin_marketplace_entries'],
    functions: ['installMarketplaceEntry', 'mapInstallation'],
    reason:
      'installMarketplaceEntry: the flagged select re-fetches the row by the id an ' +
      '`on conflict (user_id, entry_id)` insert just returned earlier in the same function, so ' +
      'it can only belong to the caller. mapInstallation: the enclosing-declaration scan ' +
      'attributes the bare INSTALLATION_SELECT fragment (a column list plus from/join with no ' +
      'where clause, always completed by a caller-supplied predicate) to the nearest preceding ' +
      'function, mapInstallation, since it is a module-level const, not a function body; every ' +
      'call site that appends a where clause (listMarketplaceInstallations, ' +
      'setMarketplaceInstallationEnabled) carries user_id and stays policed on its own.',
  },
  {
    match:
      /lib\/services\/plugin-registry-service\.ts$|lib\/services\/plugin-installation-service\.ts$|lib\/services\/plugin-lifecycle\.ts$/,
    tables: [
      'plugin_registry_entries',
      'plugin_registry_versions',
      'plugin_registry_lifecycle_events',
    ],
    reason:
      'plugin_registry_entries is a world-readable catalog (0096_plugin_registry.sql grants ' +
      '`select using (true)`), has no user_id/organization_id column, and writes are service-role ' +
      'only; there is no tenant to constrain a read by. Its versions and lifecycle events (0259) ' +
      'are the same platform-wide catalog: a suspended version is suspended for every tenant, ' +
      'and the writers are the requirePlatformAdmin lifecycle routes',
  },
  {
    match: /lib\/services\/plugin-lifecycle\.ts$/,
    tables: ['plugin_installations'],
    reason:
      'suspending or rolling back a plugin version (0259) must reach every installation of that ' +
      'version in every tenant at once; the two statements key on plugin_id and version, never ' +
      'on a caller, and are reached only from the requirePlatformAdmin lifecycle routes. Member ' +
      'reads and writes of plugin_installations stay in plugin-installation-service.ts, constrained',
  },
  {
    match: /lib\/services\/mobile-iap-notification-service\.ts$/,
    tables: [
      'mobile_iap_transactions',
      'mobile_iap_notification_receipts',
      'mobile_app_transactions',
      'mobile_app_consent_rescissions',
    ],
    reason:
      'reached only from api/mobile/iap/apple-notifications and .../google-notifications, both of ' +
      'which verify the provider signature (Apple JWS, or Pub/Sub OIDC plus Play server ' +
      'verification) before calling in; every statement targets the row already resolved by the ' +
      "provider's own transaction identifiers and checked against app_account_token. " +
      'mobile_iap_notification_receipts has no owner column at all, a global webhook-dedup ledger. ' +
      'mobile_app_consent_rescissions has no owner column either: Apple names an install, never an ' +
      'account, in a signed RESCIND_CONSENT; mobile_app_transactions is read by that Apple-signed ' +
      'install id to find its accounts, and written only by api/mobile/age-assurance/app-transaction ' +
      'with userId from requireCurrentUserId and an install id from an Apple-signed app transaction.',
  },
  {
    match: /lib\/services\/mobile-iap-ledger-service\.ts$/,
    tables: ['mobile_iap_transactions'],
    reason:
      'reached only from api/mobile/iap/verify with userId from requireCurrentUserId (session), ' +
      'never client input; the one unscoped read, findExistingReceipt, is a global receipt-' +
      'uniqueness probe whose result is checked against that same userId before use',
  },
  {
    match: /lib\/services\/referral-service\.ts$/,
    tables: ['referrals', 'referral_codes', 'profiles'],
    functions: ['attributeReferralSignup'],
    reason:
      'sign-up attribution resolves a shared referral code to the account that owns it, which is ' +
      'the feature: the visitor holds only the code, so the owner is what the lookup finds rather ' +
      'than a filter it can apply. The row it inserts names both accounts and is keyed by the ' +
      'signing-up account, which the unique referred_user_id index lets exist once.',
  },
  {
    match: /lib\/services\/referral-service\.ts$/,
    tables: ['referrals'],
    functions: ['grantDueReferralRewards', 'settleDueReferral', 'issueReferralResets'],
    reason:
      'the daily referral reward sweep, reached only from api/cron/grant-referral-rewards: it ' +
      'selects converted referrals whose hold has passed by status and date alone, then settles ' +
      'each by the id it selected under a row lock that re-states the status it must still be ' +
      'in. issueReferralResets replays the limit resets of a rewarded referral the same sweep ' +
      'selected, locking it by that id and re-stating that it is still rewarded and not clawed ' +
      'back. There is no request subject; the two accounts it acts for are read from the row.',
  },
  {
    match: /lib\/services\/bonus-credit-service\.ts$/,
    tables: ['bonus_credit_grants'],
    functions: ['expireDueBonusCredits'],
    reason:
      'the daily bonus credit expiry sweep, reached only from api/cron/expire-bonus-credits: it ' +
      'lists the accounts holding grants past their expiry by date alone, then reconciles each ' +
      'account by its own id. It would otherwise pass on the user_id it groups by, which names ' +
      'the accounts it found rather than scoping the read to one of them.',
  },
  {
    match: /lib\/services\/purchased-credit-expiry-service\.ts$/,
    tables: ['expiring_credit_purchases'],
    functions: ['expireDuePurchasedCredits', 'remindExpiringPurchasedCredits'],
    reason:
      'the daily purchased credit expiry sweep, reached only from api/cron/expire-purchased-credits: ' +
      'it lists purchases under a local-law expiry that are due or within their reminder window ' +
      'by date alone, then reminds or reconciles each account by its own id. It would otherwise ' +
      'pass on the user_id it groups or selects, which names the accounts it found rather than ' +
      'scoping the read to one of them.',
  },
  {
    match: /lib\/server\/feedback-screenshot-cleanup\.ts$/,
    tables: ['feedback_screenshot_cleanups'],
    reason:
      'the feedback screenshot cleanup records, swept only from api/cron/purge-deleted-media: ' +
      'it lists records older than an hour across every account by date alone, then deletes ' +
      'each by its own storage key, which names exactly one object and embeds the owning ' +
      'account. The same delete statement is issued by the feedback route inside the ' +
      'transaction that stores the report, under the caller-scoped connection, where the ' +
      'owner-only policy of the table applies. There is no request subject on the sweep.',
  },
  {
    match: /lib\/services\/billing-reconciliation\.ts$/,
    tables: ['subscriptions'],
    reason:
      'the billed plan reconciliation sweep, reached only from api/cron/reconcile-billed-plans: ' +
      'it reads the least recently compared Stripe-billed subscriptions across every account, ' +
      'then stamps stripe_price_reconciled_at on exactly the stripe_subscription_id list that ' +
      'read returned. The id list IS the owner constraint; there is no request subject, and the ' +
      'stamp writes only the cursor column, never a plan, status or entitlement field. Both ' +
      'statements are module constants issued only by reconcileBilledPlans.',
  },
  {
    match: /lib\/services\/stripe-settlement-reconciliation-service\.ts$/,
    tables: ['subscriptions'],
    reason:
      'the Stripe subscription state reconciliation sweep, reached only from ' +
      'api/cron/reconcile-credits: it reads the least recently compared Stripe-billed ' +
      'subscriptions across every account, then stamps stripe_state_reconciled_at on exactly the ' +
      'stripe_subscription_id list that read returned. The id list IS the owner constraint; there ' +
      'is no request subject, and the stamp writes only the cursor column. Both statements are ' +
      'module constants issued only by reconcileStripeSettlement.',
  },
  {
    match: /lib\/services\/paid-subscription-recovery-service\.ts$/,
    tables: ['subscriptions', 'profiles'],
    functions: ['readHeldIds', 'accountOf'],
    reason:
      'the search for paid Stripe subscriptions no account holds, reached only from ' +
      'api/cron/reconcile-credits: readHeldIds asks which of the ids Stripe just listed are stored ' +
      'and returns only those ids, and accountOf maps the customer of one listed subscription to its ' +
      'account, as the webhook does. There is no request subject; every write goes through ' +
      'resyncSubscriptionFromStripe, which is bound to one account.',
  },
  {
    match: /lib\/server\/copyright-notices\.ts$/,
    tables: ['copyright_notices'],
    functions: ['recordCopyrightNotice'],
    reason:
      'public unauthenticated DMCA-style intake (api/copyright-notice, documented at ' +
      'route.ts:26-32); the reporter has no account to scope by',
  },
  {
    match: /lib\/server\/copyright-notices\.ts$/,
    tables: ['copyright_notices'],
    functions: ['listCopyrightNotices', 'setCopyrightNoticeDisposition'],
    reason:
      "the takedown moderation queue: reading every reporter's notice and updating its " +
      'disposition is the purpose, the same shape as the content-report-triage.ts entry above ' +
      '(an owner filter would hide every notice but one). The only caller is ' +
      'api/admin/copyright-notices, gated on requirePlatformAdmin like every other admin route.',
  },
  {
    match: /lib\/services\/organization-invitation-service\.ts$/,
    tables: ['organization_invitations'],
    functions: ['acceptInvitation', 'declineInvitation'],
    reason:
      'the invitee is not yet an organization member, so there is no membership to scope by. Both ' +
      'functions resolve the row by the single-use token_hash first ' +
      '(apps/web/app/api/settings/team/invitations/accept/route.ts:41), and acceptInvitation ' +
      'confirms the authenticated email matches the invitation before the accept-update reuses ' +
      'that same row id.',
  },
  {
    match: /lib\/services\/organization-invitation-service\.ts$/,
    tables: ['organization_invitations'],
    functions: ['expirePendingInvitations'],
    reason:
      'the global sweep variant with no organizationId argument, reached only from ' +
      'api/cron/expire-organization-invitations, gated by verifyCronRequest against CRON_SECRET ' +
      '(cron-auth.ts:55-70)',
  },
  {
    match: /features\/admin\/services\/operator-metrics\.ts$/,
    reason:
      'only imported by app/api/operator/route.ts, which calls requirePlatformAdmin() (a deny-by-' +
      'default AGI_PLATFORM_ADMIN_USER_IDS allowlist, route.ts:41-53) before every read and ' +
      'write; these are deliberately platform-wide aggregate reads across every tenant, not a ' +
      "single user's data",
  },
  {
    match: /lib\/early-access\/free-program-admin\.ts$/,
    tables: ['free_usage_controls', 'early_access_cohort_members'],
    reason:
      'only imported by app/api/admin/free-program/route.ts, which calls requirePlatformAdmin() ' +
      'before every read and write. free_usage_controls is the single platform-wide Free ' +
      "program row (id is always true), not any one account's data, and the cohort is only " +
      'counted, never listed.',
  },
  {
    match: /lib\/server\/staff-limits\.ts$/,
    tables: ['staff_limits', 'staff_limit_usage'],
    reason:
      'staff_limits is the single platform-wide limits row (id is always true), written only by a ' +
      'platform admin (updateStaffLimits refuses any staff actor). staff_limit_usage is keyed by ' +
      'the acting staff member, who checkLimit receives from requireStaffCapability, and counts ' +
      "that actor's own per-day usage; neither is a customer's data.",
  },
  {
    match: /lib\/services\/product-update-notification-service\.ts$/,
    tables: ['background_jobs'],
    functions: ['listAnnounceableReleases'],
    reason:
      'only reached from app/api/admin/product-updates/route.ts behind requirePlatformAdmin(); ' +
      'it reads whether the platform-wide announcement job for each release note exists, by job ' +
      'kind and idempotency key, never a job a user owns.',
  },
  {
    match: /lib\/services\/workspace-deletion-notice-service\.ts$/,
    tables: ['organizations'],
    functions: ['startWorkspaceDeletionReminders', 'readWorkspace'],
    reason:
      'server-initiated notices: the reminder sweep runs only from ' +
      'api/cron/purge-deleted-organizations behind verifyCronRequest and reads id and deletion ' +
      'date of workspaces close to erasure; readWorkspace reads one name by the organization id ' +
      'its own background job carries, enqueued by the owner-only deletion routes or that cron, ' +
      'never from client input.',
  },
  {
    match: /features\/admin\/services\/founder-feedback\.ts$/,
    tables: ['feedback'],
    reason:
      'only imported by app/api/operator/route.ts, which admits the CEO, or a role holding ' +
      'feedback.triage (setting a status) or tickets.manage (opening a case), before the write. ' +
      "Setting a feedback item's triage status and linking the ticket opened from " +
      'it is staff acting on a report a member sent to the platform, by its id, ' +
      'with an audit event carrying the old and new value.',
  },
  {
    match: /features\/admin\/services\/feedback-inbox\.ts$/,
    tables: ['feedback'],
    reason:
      'only imported by app/api/operator/route.ts, which admits the CEO or a role holding ' +
      'feedback.read before the read and writes a data_accessed audit event carrying the row ' +
      'count. Listing what every member sent to the platform, with its triage status and the ' +
      'case it became, is the purpose of the inbox; no caller-supplied account id is read.',
  },
  {
    match: /lib\/support\/tickets\/case-report\.ts$/,
    tables: ['feedback'],
    reason:
      'only imported by lib/support/tickets/desk-service.ts, whose routes require tickets.manage ' +
      'and audit every case read. It reads the one report linked to the case being opened, by ' +
      "the case id, so the specialist sees the reporter's app, page and screenshot.",
  },
  {
    match: /features\/admin\/services\/operator-waitlist\.ts$/,
    tables: ['cloud_managed_waitlist', 'waitlist', 'consent_records'],
    reason:
      'only imported by app/api/admin/waitlist/route.ts and app/api/admin/waitlist/export/route.ts, ' +
      'each of which calls requirePlatformAdmin(request) before the read and writes an ' +
      'admin_action audit entry carrying the row count. Listing every address that joined a ' +
      'waitlist with the consent decisions recorded for it is the purpose of the view: a ' +
      'waitlist row is captured before any account exists, so there is no owner to constrain ' +
      'by, and the consent rows are matched by the keyed hash of each listed address or by the ' +
      'account already attached to that waitlist row, never by a subject the caller supplies. ' +
      'The pseudonymous email column of the waitlist table is never selected',
  },
  {
    match: /features\/admin\/services\/product-metrics\.ts$/,
    tables: ['subscriptions', 'product_analytics_events', 'profiles'],
    reason:
      'imported by app/api/admin/product-metrics/route.ts, which calls requirePlatformAdmin() ' +
      'before the read, and by the daily rollup cron, which admits only the scheduler ' +
      'credential. All three statements are deliberately platform-wide: the paid count, the ' +
      'plan mix behind ARR, and the cancellations behind churn are figures about the ' +
      'business, and constraining any of them by owner would report an operator their own ' +
      'subscription instead. The event-stream statements are the same shape: the active-user ' +
      'counts, the cohort retention and the quality rates are distinct-user counts and ratios ' +
      'over every account, and the retention purge deletes by age across the whole stream. No ' +
      'row leaves the aggregate: the response carries counts and summed microUSD per metric, ' +
      'never a user id. The two signup-cohort statements read the id and creation time on ' +
      'profiles only to count signups and join them to the event stream and to subscriptions, ' +
      'never to return a row',
  },
  {
    match: /features\/admin\/services\/economics-summary\.ts$/,
    tables: ['subscriptions', 'credit_transactions'],
    reason:
      'only imported by app/api/admin/economics/route.ts, which calls requirePlatformAdmin() ' +
      'before the read, the same gate the operator-metrics entry above stands on. Both ' +
      'statements are deliberately platform-wide aggregates: the plan counts price the whole ' +
      'subscription base for a period, and the purchase sum is top-up revenue across every ' +
      'account. Constraining either by owner would report an operator their own spending ' +
      'instead of the business. No row leaves the aggregate: the response carries counts and ' +
      'summed cents per plan, never a user id. The credit_transactions read passes the owner ' +
      'check today only because it joins subscriptions on user_id, which is a join, not a ' +
      'scope, so it is declared here rather than left to that accident',
  },
  {
    match: /features\/admin\/services\/usage-breakdown\.ts$/,
    tables: ['subscriptions', 'profiles'],
    reason:
      'only imported by features/admin/services/overview-stats.ts, which app/api/admin/overview ' +
      'reaches after requireStaffCapability(overview.view) and narrows to the statistics the ' +
      "viewer's role holds. Every statement is a deliberately platform-wide aggregate: distinct " +
      'accounts and request counts by plan, model, provider and surface, the free and paid split ' +
      'of all accounts, and retention by plan over one signup day. Scoping any of them to one ' +
      'owner would report the viewer their own usage instead of the product. The subscriptions ' +
      'and profiles reads only assign each account to a plan or a cohort for counting; the ' +
      'response carries counts and rates, never a user id',
  },
  {
    match: /features\/admin\/services\/council-metrics\.ts$/,
    tables: ['cloud_agent_runs', 'councils', 'council_agents', 'council_tasks'],
    reason:
      'only imported by app/api/admin/council/route.ts, which calls ' +
      'requireStaffCapability(health.read) before the read and drops the money fields a role may ' +
      'not see. Every statement is a deliberately platform-wide aggregate over customer accounts: ' +
      'outcomes, percentiles, averages, failure counts and the councils that stopped moving. ' +
      'Scoping any of them to one owner would report the viewer their own councils instead of the ' +
      'product. The run id only joins the tables; the response carries counts, rates and amounts, ' +
      'never a user id, a run id, a question, an answer, a message or a note',
  },
  {
    match: /features\/admin\/services\/broken-rollup\.ts$/,
    tables: ['feedback', 'support_tickets'],
    reason:
      'only imported by features/admin/services/overview-stats.ts, behind the same ' +
      'requireStaffCapability(overview.view) gate and capability narrowing. The two statements ' +
      'count unread feedback and unresolved support tickets across every account, which is the ' +
      'size of the support queue; the response carries two numbers and no row, no subject and ' +
      'no message',
  },
  {
    match: /features\/admin\/services\/service-health-metrics\.ts$/,
    tables: [
      'security_audit_logs',
      'cloud_agent_approval_checkpoints',
      'desktop_devices',
      'cloud_agent_runs',
      'scheduled_tasks',
      'scheduled_task_runs',
      'video_generation_jobs',
      'credit_settlement_jobs',
      'project_knowledge_files',
    ],
    reason:
      'only imported by app/api/admin/service-health/route.ts, which calls requirePlatformAdmin() ' +
      'before the read, the same gate as the operator-metrics entry above. Every statement is a ' +
      'platform-wide service-health aggregate: tool and browser outcome counts and latency ' +
      'percentiles, device-step and desktop check-in counts, queue depth, and knowledge-file ' +
      'extraction counts. Scoping any of them to one owner would report the operator their own ' +
      'traffic instead of the fleet, and the response carries counts, rates and durations only, ' +
      'never a row or a user id',
  },
  {
    match: /api\/settings\/organization\/route\.ts$/,
    tables: ['organizations'],
    functions: ['handleCreate', 'handlePatch'],
    reason:
      "handleCreate's insert establishes ownership itself (created_by is the authenticated " +
      'userId, gated by requireTeamAdminAccess and a single-owner advisory lock); ' +
      "handlePatch's update targets membership.organization_id, resolved from the caller's own " +
      'organization_members row and confirmed by isOrganizationAdminRole before the statement runs',
  },
  {
    match: /api\/settings\/organization\/route\.ts$/,
    tables: ['organizations'],
    functions: ['handleDelete', 'fetchOrganizationDeletionStatus'],
    reason:
      'handleDelete resolves activeOrganizationId from resolveActiveOrganizationId(db, userId) ' +
      '(the caller’s own organization_members/user_settings row) and confirms the owner role ' +
      'via requireOrganizationOwner before any statement runs, the same pattern already accepted ' +
      "above for handlePatch. fetchOrganizationDeletionStatus's read is called only with that " +
      "same server-resolved id, from handleGet's own membership-scoped org.id and from " +
      'handleDelete after the owner check, never from client input.',
  },
  {
    match: /api\/settings\/organization\/deletion\/cancel\/route\.ts$/,
    tables: ['organizations'],
    reason:
      'handleCancel resolves activeOrganizationId from resolveActiveOrganizationId(db, userId) ' +
      'and confirms the owner role via requireOrganizationOwner before the update and the ' +
      'follow-up status read run, the same pattern as handleDelete in ../route.ts above',
  },
  {
    match: /lib\/server\/organization-erasure\.ts$/,
    tables: ['media_assets'],
    reason:
      'eraseOrganizationMedia() deletes by id from a list it just read with ' +
      '`where organization_id = $1`, after the storage objects are gone; the id list IS the ' +
      'owner constraint, the same precedent as account-erasure.ts above',
  },
  {
    match: /lib\/server\/organization-erasure\.ts$/,
    tables: ['organizations', 'subscriptions'],
    functions: ['eraseOrganizationData', 'endSeatBilling'],
    reason:
      "endSeatBilling reads only this organizationId's stripe_subscription_id, and the status of " +
      'the one subscription it names, to keep a workspace whose plan is live or cancel its seat ' +
      'plan before erasure, and is called only from eraseOrganizationData; ' +
      'the final row delete runs only after every scoped child table above it (including the ' +
      'legal-hold gate) has been cleared for this exact organizationId; the sole caller today is ' +
      'api/cron/purge-deleted-organizations, gated by verifyCronRequest against CRON_SECRET, ' +
      'which resolves the due list itself from organizations.deletion_scheduled_for <= now(), ' +
      'never from client input',
  },
  {
    match: /lib\/services\/workspace-posture-service\.ts$/,
    tables: ['organizations'],
    reason:
      'reached only from api/settings/organization/posture, which resolves organizationId from ' +
      "the caller's own membership and gates on isOrgAdminRole before calling in",
  },
  {
    match: /lib\/services\/organization-seat-service\.ts$/,
    tables: ['organizations'],
    reason:
      'reached only from api/settings/organization/seats, which verifies the caller is a member ' +
      'of the requested organizationId (organization_members where organization_id = $1 and ' +
      'user_id = $2) before calling in',
  },
  {
    match: /api\/user\/export\/route\.ts$/,
    tables: ['organizations'],
    reason:
      'orgIds is built solely from organization_members where user_id = the requesting userId, ' +
      'fetched earlier in the same route; the export never reads an org the caller is not a ' +
      'member of',
  },
  {
    match: /lib\/services\/web-push-service\.ts$/,
    tables: ['web_push_subscriptions'],
    functions: ['pruneSubscriptions'],
    reason:
      'private, called only from sendWebPushToUser with endpoints drawn exclusively from that ' +
      "same user's own subscriptions fetched moments earlier under a user_id filter; endpoint " +
      'also carries a database unique constraint',
  },
  {
    match: /lib\/server\/scim\/scim-provisioning-service\.ts$/,
    tables: ['profiles'],
    reason:
      'the email lookups run only inside an inbound SCIM request already authenticated by a per-' +
      'organization bearer token (scim-auth.ts:40 verifyScimToken, Argon2-verified) or, for the ' +
      'batch variant, behind the existing api/admin/ retirement above; the token is the tenant ' +
      'credential',
  },
  {
    match: /lib\/server\/scim\/scim-token-service\.ts$/,
    tables: ['scim_tokens'],
    reason:
      'stamps last_used_at on the row id resolved from the presented token prefix and confirmed ' +
      'by Argon2 in the same function, matching the api-key-service.ts verifyKey() precedent ' +
      'above: the credential IS the subject',
  },
  {
    match: /lib\/services\/enterprise-audit-service\.ts$/,
    tables: ['enterprise_audit_events'],
    reason:
      'buildPredicate binds organizationId as the first, mandatory parameter and always seeds ' +
      'the where clause with `organization_id = $1`; callers cannot omit it, and the route ' +
      '(api/settings/organization/audit) is additionally gated by isOrgAdminRole',
  },
  {
    match: /lib\/services\/published-artifact-service\.ts$/,
    tables: ['published_artifacts'],
    functions: ['isInviteOnlyPublication'],
    reason:
      'answers only whether an unguessable site token names an invite-only site, so the page ' +
      'can tell a visitor the RLS-scoped read refused to sign in with the invited address ' +
      'instead of calling the link dead. It selects the token back and no content, and the ' +
      'visitor is by definition not the owner, so there is no owner to constrain by',
  },
  {
    match: /lib\/services\/schedule-share-service\.ts$/,
    tables: ['scheduled_task_shares'],
    reason:
      'getSharedSchedule reads a share by its unguessable token and skips revoked rows; a public ' +
      'schedule link has no viewer subject to constrain by, and every other statement in the ' +
      'service runs on the caller-scoped adapter',
  },
  {
    match: /lib\/services\/org-shared-session-service\.ts$/,
    tables: ['shared_sessions'],
    reason:
      'two token reads with no owner predicate, each by design: the anonymous one already ' +
      "constrains visibility = 'public' and is the public-link feature, and the member one runs " +
      'only on the RLS-scoped adapter, where 0186 decides the answer, so repeating an owner ' +
      'clause here would hide whether the database is enforcing the share',
  },
  {
    match: /chat\/conversations\/\[id\]\/messages\/lib\/index-artifacts\.ts$/,
    tables: ['web_artifact_index'],
    reason:
      'message_id always comes from a row the same call chain just resolved or wrote under ' +
      'getUserScopedDb (messages/route.ts, messages/bulk/route.ts, chat/sync/route.ts), never an ' +
      'arbitrary caller-supplied id',
  },
  {
    match: /lib\/server\/data-rights-requests\.ts$/,
    tables: ['data_rights_requests'],
    functions: ['readOpenDataRightsRequests', 'countOpenDataRightsRequests'],
    reason:
      'the privacy review queue: reached only from api/admin/privacy/requests, gated by ' +
      'requirePlatformAdmin(request) before either read runs; reading every open request across ' +
      "all data subjects is the queue's purpose, and the count is the total that pages it",
  },
  {
    match: /api\/settings\/team\/route\.ts$/,
    tables: ['profiles'],
    functions: ['handleAddMember'],
    reason:
      'the email lookup runs only after requireTeamAdminAccess and an isOrganizationAdminRole ' +
      'check (route.ts:116,136) confirm the caller administers organizationId, and only under ' +
      'the settings-team-invite rate limit (10/min, fail-closed, rate-limit.ts:396); it returns ' +
      'exactly the columns the invite flow needs (id, email, display_name, avatar_url) to add ' +
      'the target as a member, nothing else',
  },
  {
    match: /lib\/support\/tickets\/store\.ts$/,
    tables: ['support_tickets'],
    reason:
      'every member statement carries user_id; the two staff reads (getTicketForStaff, ' +
      'startTicketForStaff) are reached only from the requirePlatformAdmin escalation route, ' +
      'where the escalating engineer is by definition not the ticket owner',
  },
  {
    match: /lib\/jobs\/(job-service|cancellation)\.ts$/,
    tables: ['background_jobs'],
    reason:
      'the background job worker claims, retries, reaps and prunes jobs across every tenant by ' +
      'design, fairness is the round-robin over tenant_key; it is reached only from the drain ' +
      'cron and the requirePlatformAdmin dead-letter routes, never with a request subject',
  },
  {
    match: /lib\/feature-flags\/flag-store\.ts$/,
    tables: ['feature_flags'],
    functions: ['archiveStaleFlagDefinition'],
    reason:
      'stale flag cleanup, reached only from api/admin/feature-flags/stale after ' +
      'requirePlatformAdmin: before archiving a fully rolled out flag it asks whether ANY live ' +
      'override still holds a subject off the default, across every account and workspace, ' +
      'because archiving would release all of them. It returns one boolean and no override row',
  },
  {
    match: /lib\/server\/project-deletion\.ts$/,
    tables: ['project_knowledge_files'],
    functions: ['projectStorageUrisUnderHold'],
    reason:
      'a duplicated project copies storage_uri rather than the object, so whether a stored ' +
      'object is under legal hold is a question about every row that names it, whichever ' +
      'account owns that row. The input is the URIs of files the caller already resolved under ' +
      'its own project, and the answer is the subset of those URIs a hold preserves, nothing else',
  },
  {
    match: /lib\/server\/retention\/deleted-project-files\.ts$/,
    tables: ['project_knowledge_files', 'project_knowledge_objects'],
    functions: ['deleteUnreferencedObjects'],
    reason:
      'the purge of soft-deleted project files deletes a stored object only when no live row ' +
      'anywhere still names it, because a duplicated project shares the object across accounts. ' +
      'For the same reason it leaves an object the knowledge object ledger tracks to the ' +
      'ledger cleanup, whichever account the ledger row names. The input is the URIs of the rows ' +
      'this purge just confirmed, and the answer is the subset still referenced or ledger owned, ' +
      'which only keeps objects and never exposes a row. Reached only from api/cron',
  },
  {
    match: /lib\/services\/cogs-import-coverage\.ts$/,
    tables: ['stripe_cogs_import_coverage'],
    reason:
      'single service-owned row keyed by source; it holds no user or workspace data, so there ' +
      'is no owner to constrain by. 0399 enables RLS with no policy and revokes app_rls, so only ' +
      'the owner connection the reconcile-credits cron uses can reach it',
  },
  {
    match: /api\/auth\/device\/approve\/route\.ts$/,
    tables: ['device_authorization_codes'],
    functions: ['handleDeviceCodeApprove'],
    reason:
      'RFC 8628 approval: the signed-in person types the short `user_code` the CLI displayed, and the row ' +
      'it names has no owner yet (user_id is null until this approval writes it), so the lookup has no ' +
      'owner to constrain by and the code is the capability. It returns only the device id, status and ' +
      'expiry; the deny and approve writes that follow set `user_id` to the caller and filter on that ' +
      "device id with `status = 'pending'` (the expiry update filters on the device id alone), and the " +
      'handler first requires an interactive sign-in ' +
      '(a developer token is refused), CSRF and the device-link rate limit',
  },
  {
    match: /api\/auth\/logout\/route\.ts$/,
    tables: ['device_refresh_tokens'],
    functions: ['revokeByRefreshToken'],
    reason:
      "sign-out with a refresh token and no access token: the presented token's hash IS the credential, " +
      'so the session family and the owner it names are found by that hash alone, the same reasoning as ' +
      'api/auth/device/refresh above. revokeDeveloperSessionFamily then revokes that family for exactly ' +
      'the user_id the row returned. The bearer path of the same route carries the verified userId',
  },
  {
    match: /lib\/server\/mobile-push-registration\.ts$/,
    tables: ['mobile_devices'],
    functions: ['registerMobilePushDevice'],
    reason:
      'the takeover probe: a device id comes from the client and may already belong to another account, ' +
      "which the caller's own scope cannot see and is exactly what this read exists to find. It returns " +
      'only user_id and push_token, registerMobilePushDevice compares them with the signed-in caller ' +
      "and refuses (the route answers 403) when another account's phone token holds the row. The read " +
      'runs inside the same transaction as the upsert that follows, which carries ' +
      "`where mobile_devices.user_id = excluded.user_id`, after the caller's session lifetime row is " +
      'locked (MOBILE-PUSH-REVOCATION-ORDER-01). The releases in releaseMobilePushDevice run on the ' +
      "caller's user-scoped handle and carry `user_id = $2`",
  },
  {
    match: /api\/web-push\/route\.ts$/,
    tables: ['web_push_subscriptions'],
    functions: ['handleSubscribe'],
    reason:
      'the takeover probe for a browser push endpoint, the same shape as api/mobile/push-token: the ' +
      'endpoint is a globally unique key the browser mints and may already belong to another account. ' +
      'The read returns only user_id, handleSubscribe answers 403 when it is not the caller, and the ' +
      "upsert that follows runs on the caller's scoped handle with " +
      '`where web_push_subscriptions.user_id = excluded.user_id`',
  },
  {
    match: /lib\/agents\/agent-stop\.ts$/,
    tables: ['cloud_agent_runs'],
    functions: ['stopActiveAgentRuns'],
    reason:
      "deleting an agent stops every person's live runs of it, including members' runs that the owner's " +
      'row-level security cannot see (the same reason as the workspace entry for this file). Its only ' +
      'caller, deleteAgent in custom-agent-service, runs requireOwnedAgent(db, userId, agentId) on the ' +
      "caller's scoped handle immediately before, so agent_id is an agent the caller owns; each run found " +
      "is then cancelled through requestCloudAgentRunCancellation with that run's own user_id",
  },
  {
    match: /lib\/connectors\/oauth-store\.ts$/,
    tables: ['connector_oauth_authorizations'],
    functions: ['appReturnOwner', 'pendingAuthorizationOwner'],
    reason:
      'each answers which account started an OAuth authorization from the unguessable `state` whose hash ' +
      "is the key: the provider's redirect arrives at the callback with no session, so the state is the " +
      "capability. They return only the owner's id, which the callers compare with the signed-in account " +
      '(api/connectors/oauth/complete, lib/connectors/bank-accounts) or use only to decide whether to ' +
      'hand an app-return back to the app (api/connectors/oauth/callback). Consuming the row is a ' +
      'separate statement that carries `user_id = $2`',
  },
  {
    match: /lib\/e2b\/agent-home-lease-sweep\.ts$/,
    tables: ['user_agents'],
    functions: ['scopeFor'],
    reason:
      'the cron sweep names a person and an agent from its own owed-continuation list and reads only the ' +
      "agent's workspace so the continuation runs inside it. The agent need not be the person's own, " +
      'because a member runs a shared agent, so `user_id` would exclude exactly the people the sweep ' +
      'serves; the scope it builds (createClaimedUserScopedDb) claims that person and workspace, so every ' +
      'later read of the turn is under row-level security as them',
  },
  {
    match: /lib\/feature-flags\/flag-store\.ts$/,
    tables: ['feature_flags'],
    functions: ['listFlagOverrides'],
    reason:
      'the override list of one platform flag across every workspace and person it targets; `user_id` and ' +
      "`organization_id` here are the override's subject, not an owner of content. Both callers are " +
      'operator surfaces: api/admin/feature-flags/[key] after requirePlatformAdmin, and ' +
      'listLockedDownTenants, used by api/admin/security and api/admin/feature-flags/kill-switches, ' +
      'which both call requirePlatformAdmin',
  },
  {
    match: /lib\/github-install-app-return\.ts$/,
    tables: ['github_install_authorizations'],
    functions: ['appInstallOwner'],
    reason:
      'the GitHub OAuth callback returns from github.com with no session, so the hash of the unguessable ' +
      'oauth state is the capability. The lookup of an unconsumed, unexpired authorization returns only ' +
      'the id of the account that started it, which api/github/oauth/callback uses to decide whether to ' +
      'hand the return back to the app; completing the install is a separate statement keyed by user_id',
  },
  {
    match: /lib\/server\/admin-api-keys\.ts$/,
    tables: ['organization_admin_api_keys', 'organization_service_principals'],
    functions: ['verifyAdminApiKey'],
    reason:
      "authenticating an admin API key: the key's hash is the credential and the caller has no session, so " +
      'the update stamps last_used_at on the live row that hash names, joined to its own service ' +
      "principal by id, and returns that key's organization and scopes. Its only caller is " +
      'lib/server/compliance-caller, which resolves the whole caller from this key',
  },
  {
    match: /lib\/server\/audit-last-change\.ts$/,
    tables: ['security_audit_logs'],
    functions: [
      'readLastAuditedChanges',
      'readRecentAuditedChanges',
      'readNewestAuditRecord',
      'readLastAuditedChangesByChangedKey',
    ],
    reason:
      "the operator console's `last changed by` lines for platform resources (feature flags, mandatory " +
      'restrictions, the free program). The rows are operator audit records about platform resources, ' +
      'selected by an event-type constant the caller supplies from code and never from a request, and ' +
      '`user_id` is the operator who made the change. Every caller sits behind requirePlatformAdmin: ' +
      'api/admin/feature-flags/kill-switches, api/admin/feature-flags/mandatory-restrictions, ' +
      'api/admin/platform-levers and api/admin/free-program. readNewestAuditRecord reads the one ' +
      'staff-limits change a CEO-only rollback restores from, by event type and resource constants, ' +
      'and the caller checks the actor and the record shape before using it. ' +
      'readLastAuditedChangesByChangedKey reads the newest staff-limits record that changed each ' +
      'named limit, by event type and resource constants, for the CEO-only limits in the settings registry',
  },
  {
    match: /lib\/server\/settings-registry\.ts$/,
    tables: ['platform_settings', 'security_audit_logs'],
    reason:
      'platform_settings is the registry of platform-wide operator overrides, one row per setting ' +
      "key, never a customer's data and not keyed by any account. Every reader is a server consumer " +
      'of a setting, or the settings routes, which sit behind requireStaffCapability(settings.view) ' +
      'and then the setting definition, which names who may read and change each key. The audit ' +
      'read selects the newest record per setting key by event type and resource type constants, ' +
      'for the operator console only, and the rollback it feeds is checked for source, actor role ' +
      'and shape before it is used.',
  },
  {
    match: /lib\/server\/managed-cloud-routing\/route-override-admin\.ts$/,
    tables: ['security_audit_logs'],
    functions: ['readLatestProposals'],
    reason:
      "the routing control's open proposals: the newest `routing_route_proposed` operator record for each " +
      'route flag key the caller lists, selected by the event type and action constants and by flag keys ' +
      'the service derives from the compiled routes, never from a request. `user_id` is the staff member ' +
      'who proposed. Reached only from api/admin/routing, behind requireStaffCapability(model_routing.read)',
  },
  {
    match: /features\/admin\/services\/operator-upgrade-access\.ts$/,
    tables: ['security_audit_logs'],
    functions: ['readUpgradeAccessState'],
    reason:
      "the last change of the billing-upgrades switch for the operator console: one platform flag's audit " +
      'record, selected by the `feature_flag_changed` event type and the flag key, where `user_id` is the ' +
      'operator who changed it. Reached only from api/admin/upgrade-access, which calls ' +
      'requirePlatformAdmin before it',
  },
  {
    match: /features\/admin\/services\/usage-promotions-switch\.ts$/,
    tables: ['security_audit_logs'],
    functions: ['readUsagePromotionsSwitch'],
    reason:
      "the last change of the usage-promotions switch for the operator console: one platform flag's audit " +
      'record, selected by the `feature_flag_changed` event type and the flag key, where `user_id` is the ' +
      'operator who changed it. Reached only from api/admin/usage-promotions, which calls ' +
      "requireStaffCapability('plans.read') before it",
  },
  {
    match: /lib\/server\/desktop-sign-in\.ts$/,
    tables: ['desktop_sign_in_grants'],
    functions: ['redeemDesktopSignInGrant'],
    reason:
      'the desktop app redeems a one-time grant before it has any session: the hash of the unguessable ' +
      'code together with the PKCE `code_challenge` IS the credential, so the update consumes the live ' +
      'grant that pair names exactly once and returns the user it was issued to. The grant was bound to ' +
      'that user when their signed-in web session created it',
  },
  {
    match: /lib\/server\/media-assets\.ts$/,
    tables: ['media_assets'],
    functions: ['getMediaAssetById'],
    reason:
      'reads one file row by id for two callers. lookupAttachment in chat-attachment-hydration takes an id ' +
      "from the request and compares the row's owner and workspace with the admitted caller in the same " +
      'function before any stored bytes are read, answering `foreign` for a mismatch and discarding the ' +
      'row, so no foreign content reaches the response. prepareChatFileStep is a workflow step addressed ' +
      'by the asset id of an already sealed intake, and derives the owner from the row it reads. An ' +
      "owner predicate in the statement would turn a live foreign attachment's 404 into the `removed` " +
      'note, which is a product decision',
  },
  {
    match: /lib\/server\/mobile-intent-tokens\.ts$/,
    tables: ['mobile_intent_tokens'],
    functions: ['resolveMobileIntentToken'],
    reason:
      'the shortcut request carries no session: the hash of its bearer token IS the credential, so the ' +
      'update stamps last_used_at on the live, unrevoked `chat_completion` token that hash names and ' +
      'returns the owner, workspace and install it resolves to',
  },
  {
    match: /lib\/server\/retention\/deleted-project-files\.ts$/,
    tables: ['user_projects'],
    functions: ['workspacesOf'],
    reason:
      'the retention sweep groups the project files it has already selected as due for purge by the ' +
      'workspace of their project, so each purge is recorded and bounded per workspace. The project ids ' +
      "come from that sweep's own candidate select, it runs only from api/cron/purge-deleted-media, and " +
      "it returns only each project's workspace id, never a row to a request",
  },
  {
    match: /lib\/server\/scim\/scim-sign-in-linking\.ts$/,
    tables: ['scim_provisioned_users'],
    functions: ['linkPendingScimUsersAtSignIn'],
    reason:
      'linking finds the directory records provisioned for the email the person just signed in with, in ' +
      'every organization whose directory named it, which is what linking means. The only caller is ' +
      'api/me with the session-verified email; the first read returns ids only, and each candidate is ' +
      're-read by id, connection and organization inside a transaction that then requires ' +
      "ownsEmailDomain(email, the organization's verified domains) before the update links it to the " +
      'signed-in user',
  },
  {
    match: /lib\/server\/sso\/jit-provisioning\.ts$/,
    tables: ['sso_connections'],
    functions: ['provisionEnterpriseSignIn'],
    reason:
      'enterprise sign-in resolves the organization from the identity-provider connection ids on the ' +
      "signed-in person's own verified enterprise accounts, before they hold any membership. Only active, " +
      'domain-verified, JIT-enabled connections qualify, each is matched to an account by connection id ' +
      'and emailBelongsToDomain, and the read returns only the organization and default role that ' +
      'connection grants, which then go through membership provisioning for that user',
  },
  {
    match: /lib\/services\/audit-streaming-service\.ts$/,
    tables: ['organization_audit_destinations'],
    functions: ['listStreamingOrganizations'],
    reason:
      'the audit-stream drain lists the organizations that have an enabled destination, across every ' +
      'organization, so each can be drained in turn. Reached only from api/cron/drain-audit-streams, it ' +
      "returns organization ids, and each organization's own drain reads its destination by " +
      'organization_id',
  },
  {
    match: /lib\/services\/credit-call-life\.ts$/,
    tables: ['managed_usage_requests'],
    functions: ['freeCreditCallsOfThisServer'],
    reason:
      'runs once when a server of our own starts (instrumentation.ts), with no caller to constrain by: it ' +
      'marks the turns on credits that this server name signed before it started as no longer seen, ' +
      'selected by server, state and time. It reads no content, moves no money, and a turn that still ' +
      'runs signs again',
  },
  {
    match: /lib\/services\/cloud-code-turn-reaper\.ts$/,
    tables: ['cloud_code_agent_turns'],
    functions: ['reapStuckCloudCodeTurns'],
    reason:
      'a fleet-wide cron sweep with no caller to constrain by (api/cron/reap-code-turns): it ends turns ' +
      'that have been `running` past the stall window, selected by state and age alone, the same shape as ' +
      'reapOrphanedCloudAgentRuns above',
  },
  {
    match: /lib\/services\/code-trial-expiry\.ts$/,
    tables: ['subscriptions'],
    reason:
      'the cron that ends Code trials which have run out (api/cron/expire-code-trials), a fleet sweep with ' +
      'no caller to constrain by: it selects trialing subscriptions with no store or Stripe billing past ' +
      'their period end, locks them skip-locked and ends exactly the ids it selected. The file has this ' +
      'one statement over subscriptions, and it sits outside any named function, which is why the entry ' +
      'names the table rather than a function',
  },
  {
    match: /lib\/services\/cogs-ledger-service\.ts$/,
    tables: ['managed_usage_requests'],
    reason:
      'the cost reconciliation (api/cron/reconcile-provider-costs) reads the requests finalized in one ' +
      'closed accounting window across every account, to compare delivered usage with the settled cost ' +
      'events. It returns cost positions to the finance report, never a row to a customer. The file has ' +
      'this one statement over managed_usage_requests, kept in a module constant, which is why the entry ' +
      'names the table rather than a function',
  },
  {
    match: /lib\/services\/custom-agent-service\.ts$/,
    tables: ['user_agent_access'],
    functions: ['readAgentAccess'],
    reason:
      "the list of people an agent is shared with, read for the agent's owner: its only caller, the " +
      'agents/[id]/share route, loads the agent with requireOwnedAgent on the same user-scoped handle ' +
      'first, and the 0370 `user_agent_access_read` policy applies on that handle. The grants are other ' +
      "people's ids by design, so a `user_id` filter would return only the owner's own row",
  },
  {
    match: /lib\/services\/enterprise-billing-service\.ts$/,
    tables: ['subscriptions'],
    functions: ['resolveOrganizationIdForSubscriptionOwner'],
    reason:
      'the Stripe webhook path of this service: the subscription is found by the Stripe subscription id ' +
      'that the signed event named, and only its owner is read, to map it to the organization that owner ' +
      'administers',
  },
  {
    match: /lib\/services\/enterprise-usage-metering\.ts$/,
    tables: ['organization_billing_contracts'],
    functions: ['readActiveMeteredContracts', 'readEndedContractsAwaitingCloseout'],
    reason:
      'the enterprise usage report (api/cron/report-enterprise-usage) lists every active metered contract, ' +
      'and every ended contract still awaiting its closeout report, so overage can be reported to Stripe. ' +
      'A contract belongs to an organization, there is no request subject, and each contract is then ' +
      'handled by its own organization_id',
  },
  {
    match: /lib\/services\/free-trial-service\.ts$/,
    tables: ['free_daily_usage_reservations'],
    functions: ['releaseExpiredFreeTrialReservations'],
    reason:
      'api/cron/recover-reservations releases the Free reservations whose lease has lapsed, for every ' +
      'account, selected by settlement and lease expiry alone and row-locked skip-locked; there is no ' +
      'request subject to constrain by',
  },
  {
    match: /lib\/services\/mobile-iap-ledger-service\.ts$/,
    tables: ['billing_refund_requests'],
    functions: ['fileUngrantedStoreCharge'],
    reason:
      'the dedupe is cross-account on purpose: a store transaction id is one charge however many accounts ' +
      'present its receipt, and it is filed once whatever was decided about it since (the unique index on ' +
      'charge_id covers only pending and refunded rows), so scoping the `not exists` by user would file ' +
      'the same charge again when a second account presents it. The statement writes one row for the ' +
      "verified purchase's own user and returns nothing",
  },
  {
    match: /lib\/services\/mobile-iap-notification-service\.ts$/,
    tables: ['mobile_iap_accounts'],
    functions: ['grantMobileIapPurchaseFromStore'],
    reason:
      'the Apple and Google server-notification routes authenticate the signed store notification, which ' +
      'carries only the app account token the app minted, so the account is found by that token; what is ' +
      'then granted is checked against the verified purchase',
  },
  {
    match: /lib\/services\/org-entitlements\.ts$/,
    tables: ['organizations', 'subscriptions'],
    functions: ['resolveOrganizationEntitlementPlan'],
    reason:
      '`organizations.id = $1` IS the tenant, the same reasoning as lib/server/data-region.ts above, and ' +
      "the statement returns only the id of the subscription that anchors the workspace's plan so a plan " +
      'tier can be derived; no organization or subscription row reaches a caller',
  },
  {
    match: /lib\/services\/org-shared-artifact-service\.ts$/,
    tables: ['published_artifacts', 'organization_shared_artifacts'],
    functions: ['getOrgReadableArtifactByToken', 'readGrants'],
    reason:
      "getOrgReadableArtifactByToken reads by the unguessable publish token on the viewer's user-scoped " +
      'handle (the shared-artifact page passes the handle from getCurrentCookieUserRlsDb), where the ' +
      'published_artifacts_org_shared_read policy decides owner, workspace and named-viewer access, and ' +
      'assertOrganizationSharedViewerAdmission checks the grant afterwards; an owner filter would hide the ' +
      "rows shared with the viewer. readGrants runs inside updatePublishedArtifactAudience's transaction, " +
      "after the same function loaded the publication as its owner, and reads that publication's own " +
      'grants',
  },
  {
    match: /lib\/services\/organization-shared-viewer-admission\.ts$/,
    tables: ['organization_shared_sessions', 'organization_shared_artifacts'],
    functions: ['assertOrganizationSharedViewerAdmission'],
    reason:
      'finds the organization a resource the caller can already read was shared into, so the tenant ' +
      'lockdown check can name it. The id is the shared session or published artifact the caller loaded ' +
      'under row-level security moments earlier (org-shared-artifact-service and ' +
      'org-shared-session-service pass their scoped handle), only organization_id is read, and an owner ' +
      'or a non-organization visibility returns before the query',
  },
  {
    match: /lib\/services\/published-artifact-service\.ts$/,
    tables: ['published_artifacts'],
    functions: ['getPublishedArtifactByToken'],
    reason:
      'the public page: a public link by its unguessable token is the feature, the same as ' +
      "api/share/[token] above. The statement requires `visibility = 'public'` and " +
      'ownerMayRunUnattendedSql, and returns only the publication its owner chose to make public',
  },
  {
    match: /lib\/services\/published-site-viewer-service\.ts$/,
    tables: ['published_artifacts'],
    functions: ['getInvitedReadableArtifactByToken'],
    reason:
      "an invited publication is read by its unguessable token on the viewer's user-scoped handle only " +
      '(the shared-artifact page passes the handle from getCurrentCookieUserRlsDb), where the invited-read ' +
      'policy of 0372 limits it to its owner and the viewer named on it; a `user_id` filter would hide the ' +
      'publications invited to the viewer',
  },
  {
    match: /lib\/server\/object-backup\.ts$/,
    tables: ['media_assets', 'project_knowledge_files'],
    functions: ['keysStillListed'],
    reason:
      'platform sweep reached only from api/cron/replicate-object-backups: it asks whether anybody at all ' +
      'still lists a stored object before its backup copy is deleted, so a filter on one owner would lose ' +
      "everybody else's; it returns the object keys it was given and nothing of the rows",
  },
  {
    match: /lib\/server\/object-backup-queue\.ts$/,
    tables: [
      'object_backup_queue',
      'object_backup_backfills',
      'media_assets',
      'project_knowledge_files',
    ],
    functions: [
      'storedBeforeTheQueueSql',
      'queueFilesStoredBefore',
      'dueObjectBackups',
      'settleObjectBackup',
      'postponeObjectBackup',
      'forgetQueuedBackups',
      'countUnreplicatedObjects',
    ],
    reason:
      'platform queue of stored files that still need their backup copy (0512), worked by ' +
      'api/cron/replicate-object-backups for every tenant; its rows carry an object key and no owner, ' +
      'app_rls has no grant on it, and a purge or an erasure removes the keys it was given and no others',
  },
  {
    match: /lib\/services\/retrieval-index-service\.ts$/,
    tables: ['retrieval_documents'],
    functions: ['claimRetrievalDocument', 'reserveDueRetrievalDocuments'],
    reason:
      'claimRetrievalDocument runs on createClaimedUserScopedDb(getNeonDb(), { userId, organizationId }), ' +
      "which indexRetrievalDocumentWorkflowStep builds from the dispatch's own document row, so the " +
      'retrieval_documents owner policy applies; the id is a document the reserve sweep or the reindex ' +
      'route (after its ownership check) dispatched, and every later indexing statement carries user_id. ' +
      'reserveDueRetrievalDocuments is the platform sweep reached only from ' +
      'api/cron/index-retrieval-documents: it holds the due documents of every owner for the dispatch ' +
      'window, selected by due time alone, and returns ids and owners to dispatch',
  },
  {
    match: /lib\/services\/team-seat-type-service\.ts$/,
    tables: ['organizations', 'organization_members', 'organization_invitations'],
    functions: [
      'readOrganizationBilling',
      'selectOrganizationBilling',
      'readSeatTypeSummary',
      'readSeatsHeld',
    ],
    reason:
      '`organizations.id` IS the tenant. readOrganizationBilling and selectOrganizationBilling run inside ' +
      'the seat-change transaction after resolveAuthority proved the actor administers organizationId; ' +
      'readSeatTypeSummary is called by api/settings/team/seat-types only after ' +
      'resolveOrganizationMembershipId proved the caller is a member of that organization, and returns ' +
      'seat counts, not member rows; readSeatsHeld is called only by requireReducibleSeats after ' +
      'requireMemberPermission proved the actor holds billing permission on that organization, and ' +
      'returns counts only',
  },
  {
    match: /lib\/services\/team-seat-type-service\.ts$/,
    tables: ['organizations', 'subscriptions'],
    functions: ['readPayerUserId'],
    reason:
      'names whose subscription pays for one organization id, which after a transfer is not always its ' +
      'owner, so an owner constraint would answer wrongly; it is reached only from the seat change after ' +
      'resolveAuthority and from readSeatTypeSummary after the membership check, and the payer id ' +
      'never leaves this module',
  },
  {
    match: /lib\/services\/trial-reminder-service\.ts$/,
    tables: ['subscriptions'],
    functions: ['remindConvertingTrials'],
    reason:
      'api/cron/remind-trials lists the converting trials across accounts by status and date to send ' +
      'each its reminder; there is no request subject, and the settlement stamp is written by subscription ' +
      'id',
  },
  {
    match: /lib\/jobs\/job-service\.ts$/,
    tables: ['organizations'],
    functions: ['enqueueJob'],
    reason:
      'the insert reads one column, data_region, of the organization the job is being filed under ' +
      '($4), writes it onto that job row and never returns it. Callers pass no id a request named ' +
      'unchecked: the workspace deletion routes prove the owner first, the voice route passes the ' +
      'admitted workspace, and the crons, job handlers, trigger, schedule, image and connector ' +
      'task callers pass the id of the stored row or workspace they are working on',
  },
  {
    match: /lib\/server\/organization-encryption-keys\.ts$/,
    tables: ['organizations'],
    functions: ['withOrganizationKeyFence'],
    reason:
      'a row lock on one workspace, keyed by `id = $1`, which for organizations IS the tenant; ' +
      'nothing of the row is returned. The settings key and rewrap routes pass the workspace ' +
      'requireKeyManagement or requireKeyOwner admitted, and upsertAuditDestination passes the ' +
      'membership its route proved with requireTeamAdminAccess',
  },
  {
    match: /lib\/services\/billing-refund-service\.ts$/,
    tables: ['security_audit_logs'],
    functions: ['readRefundPolicyChangedAt'],
    reason:
      'reads when a platform refund-policy setting last changed, from the settings audit record ' +
      'staff wrote: the setting keys are constants, there is no account to constrain by, and only ' +
      'the date is returned, to the public refund policy page',
  },
  {
    match: /lib\/services\/entitlement-resolution\.ts$/,
    tables: ['test_accounts'],
    functions: ['loadOverrideIndex'],
    reason:
      'the per-instance cache of which accounts hold a live test plan override, across all ' +
      'accounts by design. Its only caller, readTestAccountPlanOverride, asks whether the account ' +
      'it is resolving is in the set and then reads that account by user_id; no id leaves the module',
  },
  {
    match: /lib\/services\/plugin-installation-service\.ts$/,
    tables: ['plugin_installations'],
    functions: ['countPluginInstallations'],
    reason:
      'install counts for the public plugin catalogue, across every account by definition: the ' +
      'statement returns a plugin id and a number per plugin, never a user id or row, and its only ' +
      'caller is the directory catalogue',
  },
  {
    match: /lib\/services\/credit-purchase-service\.ts$/,
    tables: ['credit_transactions'],
    functions: ['purchasedUsd'],
    reason:
      'one purchase total, read by user_id or by card_hash. The card read spans accounts by ' +
      'design, the limit on one card used by many accounts: only purchaseWaitsToSettle asks it, ' +
      'from the signed Stripe webhook with the hash of the card that paid, and it returns sums ' +
      'that decide whether credits wait, never a row or an account',
  },
];

const CROSS_TENANT_TABLES = new Map([
  [
    'authentication_attempts',
    'the sign-in availability ledger the login SLO reads (0251). A failed or unreachable ' +
      'attempt has no authenticated subject, so `user_id` is nullable and mostly null; it is ' +
      'written by the verification path and read only in aggregate by lib/server/slo/attainment, ' +
      'never listed back to a user.',
  ],
  [
    'beta_applications',
    'the public beta intake queue. Applying requires no account, so `user_id` is nullable and ' +
      'most rows have no owner at all, a tenant policy would hide every anonymous application ' +
      'from the operators the queue exists for, and would refuse the signed-out insert that ' +
      'creates it. The only read is the platform-wide count in operator-metrics.ts; no ' +
      'user-facing path selects from it. Account erasure still deletes by user_id (0131), which ' +
      'is owner-constrained on its own.',
  ],
  [
    'support_agent_presence',
    'the support-agent roster. Its `agent_user_id` is staff, not a customer, and the console ' +
      'exists to list every online agent so a waiting visitor can be routed to one.',
  ],
  [
    'cogs_adjustments',
    'the non-provider half of the cost-of-goods ledger, processing fees, refunds, chargebacks, ' +
      'discounts and goodwill. Its `user_id` is nullable attribution that account erasure nulls ' +
      'while the row survives (0127). It is written by store and billing jobs and read as ' +
      'platform-wide sums, all on the service connection, and 0519 closes it to app_rls.',
  ],
  [
    'routing_decision_traces',
    'operational telemetry about which model the router chose and how that turn ended. Its ' +
      '`user_id` and `organization_id` are attribution that account erasure deletes and a ' +
      'workspace deletion nulls (0212); every read is the platform-wide cohort aggregate in the ' +
      'rollout cron and the operator console, so there is no tenant to scope a read to, and no ' +
      'user-facing path selects from it.',
  ],
]);

const UNPOLICED_APP_ENFORCED_TABLES = new Map([
  // Tables keep leaving this list as the data export gives each of them a real,
  // textually scannable query site: the reason below stops being true for one
  // the moment pass 1 can police it directly.
  ...['account_lockout_attempts', 'account_sessions', 'search_history'].map((t) => [
    t,
    'only query site is the interpolated-table erasure loop in ' +
      'lib/server/account-erasure.ts, which deletes `where ${column} = $1` from ' +
      'USER_SCOPED_TABLES; owner-scoped, but not attributable to a table by a textual scan',
  ]),
]);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '__tests__')
        continue;
      walk(full, out);
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const NOT_A_DECLARATION = new Set([
  'if',
  'for',
  'while',
  'switch',
  'catch',
  'return',
  'throw',
  'yield',
  'await',
  'typeof',
  'void',
  'delete',
  'new',
  'else',
  'do',
  'try',
  'case',
  'with',
  'in',
  'of',
  'function',
  'class',
  'const',
  'let',
  'var',
  'import',
  'export',
]);

// A `/` opens a regular expression where an operand is expected: after an operator, an
// opening bracket, a separator, a statement keyword, or at the start of the file. A quote
// inside such a literal (`/["']/`) must not open a string, or every declaration after it is
// masked and a statement is attributed to a function above it.
const REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'typeof',
  'case',
  'in',
  'of',
  'void',
  'delete',
]);

function startsRegexLiteral(source, slash) {
  let back = slash - 1;
  while (back >= 0 && /[ \t]/.test(source[back])) back -= 1;
  if (back < 0 || source[back] === '\n') return true;
  if (/[(,=:[!&|?{};+\-*%>~^]/.test(source[back])) return true;
  const word = /[A-Za-z_$][\w$]*$/.exec(source.slice(Math.max(0, back - 12), back + 1));
  return word !== null && REGEX_PRECEDING_KEYWORDS.has(word[0]);
}

function skipRegexLiteral(source, out, slash) {
  const n = source.length;
  let i = slash + 1;
  let inClass = false;
  while (i < n && source[i] !== '\n') {
    const c = source[i];
    if (c === '\\') i += 2;
    else {
      if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) break;
      i += 1;
    }
  }
  if (i >= n || source[i] !== '/') return slash + 1;
  for (let k = slash; k <= i; k += 1) out[k] = ' ';
  i += 1;
  while (i < n && /[a-z]/.test(source[i])) i += 1;
  return i;
}

function maskLiterals(source) {
  const out = source.split('');
  const n = source.length;
  let i = 0;
  while (i < n) {
    const c = source[i];
    if (c === '/' && source[i + 1] === '/') {
      while (i < n && source[i] !== '\n') out[i++] = ' ';
    } else if (c === '/' && source[i + 1] === '*') {
      out[i++] = ' ';
      out[i++] = ' ';
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] !== '\n') out[i] = ' ';
        i += 1;
      }
      if (i < n) {
        out[i++] = ' ';
        out[i++] = ' ';
      }
    } else if (c === '/' && startsRegexLiteral(source, i)) {
      i = skipRegexLiteral(source, out, i);
    } else if (c === '`' || c === "'" || c === '"') {
      i += 1;
      while (i < n) {
        if (source[i] === '\\') {
          out[i] = ' ';
          if (i + 1 < n && source[i + 1] !== '\n') out[i + 1] = ' ';
          i += 2;
          continue;
        }
        if (source[i] === c) {
          i += 1;
          break;
        }
        if (source[i] !== '\n') out[i] = ' ';
        i += 1;
      }
    } else {
      i += 1;
    }
  }
  return out.join('');
}

function declarationIndex(source) {
  const decls = [];
  const callable =
    /(?:^|\n)[ \t]*(?:export\s+)?(?:default\s+)?(?:static\s+)?(?:async\s+)?(?:function\s*\*?\s*)?([A-Za-z_$][\w$]*)\s*(?:<[^<>()]*>)?\s*(\()/g;
  const arrow =
    /(?:^|\n)[ \t]*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]*)?=\s*(?:async\s*)?(?:\([^()]*\)|[A-Za-z_$][\w$]*)\s*=>/g;
  let m;
  while ((m = callable.exec(source))) {
    if (NOT_A_DECLARATION.has(m[1])) continue;
    if (!opensABody(source, m.index + m[0].length - 1)) continue;
    decls.push({ name: m[1], index: m.index });
  }
  while ((m = arrow.exec(source))) {
    if (NOT_A_DECLARATION.has(m[1])) continue;
    decls.push({ name: m[1], index: m.index });
  }
  decls.sort((a, b) => a.index - b.index);
  return decls;
}

function opensABody(source, open) {
  let depth = 0;
  let i = open;
  for (; i < source.length; i += 1) {
    if (source[i] === '(') depth += 1;
    else if (source[i] === ')') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  if (depth !== 0) return false;
  let angle = 0;
  for (i += 1; i < source.length; i += 1) {
    const c = source[i];
    if (c === '<') angle += 1;
    else if (c === '>') angle = Math.max(0, angle - 1);
    else if (angle === 0) {
      if (c === '{') return true;
      if (c === ';' || c === ')' || c === ',' || c === '(') return false;
      if (!/[\s:|&[\]?.\w$]/.test(c)) return false;
    }
  }
  return false;
}

/**
 * The statements to judge: a SQL fragment held in a module constant and
 * spliced into other templates (`${PROMPT_SELECT} where p.user_id = $1`) is
 * judged at each place it is spliced, with the rest of that statement, rather
 * than alone. A constant nothing splices is judged as written.
 */
function withFragmentsAtUseSites(source, fileName) {
  const entries = [];
  for (const statement of sqlLiterals(source, fileName)) {
    const declared = /\bconst\s+([A-Za-z_$][\w$]*)\s*(?::[^=]*)?=\s*$/.exec(
      source.slice(Math.max(0, statement.index - 200), statement.index),
    );
    const name = declared?.[1];
    const splice = name ? new RegExp(`\\$\\{\\s*${name}\\s*\\}`) : null;
    const uses = splice
      ? sourceLiterals(source, fileName).filter(
          ({ text, index }) => source[index] === '`' && splice.test(text),
        )
      : [];
    if (uses.length === 0) {
      entries.push(statement);
      continue;
    }
    for (const use of uses) {
      entries.push({ sql: use.text.replace(splice, () => statement.sql), index: use.index });
    }
  }
  return entries;
}

function enclosingDeclaration(decls, index) {
  let found = null;
  for (const d of decls) {
    if (d.index > index) break;
    found = d.name;
  }
  return found;
}

function tablesIn(sql, scannedTables) {
  const found = new Set();
  const re = /\b(?:from|into|update|join)\s+(?:public\.)?([a-z_][a-z0-9_]*)/gi;
  let m;
  while ((m = re.exec(sql))) {
    const t = m[1].toLowerCase();
    if (scannedTables.has(t)) found.add(t);
  }
  return [...found];
}

// Comments are stripped before the scope-token scan. The window below is 600
// raw characters after a declaration, so a doc comment that merely MENTIONS
// user_id was enough to convince this check the statement was owner-scoped.
// waitlistService.ts passed for exactly that reason until the prose moved.
function resolvesToScope(rawSource, name, depth) {
  if (depth < 0) return false;
  const source = stripComments(rawSource);
  const decl = new RegExp(`(?:const|let|var)\\s+${name}\\b[\\s\\S]{0,600}`, 'g');
  const blocks = source.match(decl);
  if (!blocks) return false;
  for (const block of blocks) {
    if (SCOPE_TOKENS.some((tok) => block.toLowerCase().includes(tok))) return true;
    if (depth > 0) {
      const referenced = [...block.matchAll(/\.\.\.([A-Za-z_$][\w$]*)|\b([A-Za-z_$][\w$]*)\b/g)]
        .map((m) => m[1] || m[2])
        .filter((n) => n && n !== name);
      for (const next of new Set(referenced)) {
        if (resolvesToScope(source, next, depth - 1)) return true;
      }
    }
  }
  return false;
}

function scopingInterpolations(sql, lower) {
  const names = [];
  const start = lower.search(/\b(?:where|on\s+conflict)\b/);
  if (start >= 0) {
    const tail = lower.slice(start).search(/\b(?:returning|order\s+by|group\s+by|limit)\b/);
    const end = tail < 0 ? lower.length : start + tail;
    for (const m of sql.matchAll(/\$\{\s*([A-Za-z_$][\w$]*)/g)) {
      if (m.index >= start && m.index < end) names.push(m[1]);
    }
  }
  for (const m of sql.matchAll(
    /insert\s+into\s+(?:public\.)?[a-z_]+\s*\(\s*\$\{\s*([A-Za-z_$][\w$]*)/gi,
  )) {
    names.push(m[1]);
  }
  return names;
}

const MIGRATIONS_DIR = 'apps/web/db/neon';
const schema = readSchema(path.join(root, MIGRATIONS_DIR));
const SCANNED_TABLES = new Set([...USER_OWNED_TABLES, ...schema.rlsEnabled]);

const errors = [];
const workspaceErrors = [];
const workspaceCounts = new Map();
const files = [
  ...walk(path.join(root, 'apps/web/app')),
  ...walk(path.join(root, 'apps/web/lib')),
  ...walk(path.join(root, 'apps/web/features')),
];
let scanned = 0;
let workspaceScoped = 0;
let ownerConnectionFiles = 0;
const policedByTable = new Map();

for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  const rel = path.relative(root, file);
  if (!/getNeonDb\(\)|getNeonChatDb\(\)|DatabaseAdapter/.test(source)) continue;
  ownerConnectionFiles += 1;
  const exemptions = ALLOWLIST.filter((a) => a.match.test(rel));
  if (exemptions.some((a) => !a.tables)) continue;
  const decls = declarationIndex(maskLiterals(source));

  for (const { sql: sourceSql, index } of withFragmentsAtUseSites(source, rel)) {
    const sql = expandProjectReadScope(sourceSql, source, rel, root);
    const where = enclosingDeclaration(decls, index);
    const exemptTables = new Set(
      exemptions
        .filter((a) => !a.functions || (where !== null && a.functions.includes(where)))
        .flatMap((a) => a.tables),
    );
    const tables = tablesIn(sql, SCANNED_TABLES).filter((t) => !exemptTables.has(t));
    if (tables.length === 0) continue;
    scanned += 1;
    for (const t of tables) policedByTable.set(t, (policedByTable.get(t) ?? 0) + 1);
    const lower = sql.toLowerCase();

    const workspaceTables = tables.filter(
      (t) => WORKSPACE_SCOPED_TABLES.has(t) && !workspaceScopeExempt(rel, where, t),
    );
    if (
      sqlUnscopedRelations(sql, workspaceTables, constrainsByWorkspace).length > 0 &&
      !carriesWorkspacePredicateHelper(sql, source, rel)
    ) {
      workspaceScoped += 1;
      workspaceCounts.set(rel, (workspaceCounts.get(rel) ?? 0) + 1);
      workspaceErrors.push(
        `${rel}: statement over workspace-scoped table(s) [${workspaceTables.join(', ')}] carries ` +
          `no organization_id predicate, so it reads Personal and every organization at once.\n    ` +
          sql.replace(/\s+/g, ' ').trim().slice(0, 160),
      );
    }

    if (sqlUnscopedRelations(sql, tables, constrainsByScope).length === 0) continue;
    const interpolated = scopingInterpolations(sql, lower);
    const resolvedByVariable = interpolated.some((name) => resolvesToScope(source, name, 2));
    if (resolvedByVariable) continue;
    errors.push(
      `${rel}: statement over user-owned table(s) [${tables.join(', ')}] has no owner constraint ` +
        `on the BYPASSRLS owner connection.\n    ${sql.replace(/\s+/g, ' ').trim().slice(0, 160)}`,
    );
  }
}

if (errors.length > 0) {
  console.error('Database isolation check FAILED:\n');
  for (const e of errors) console.error(`- ${e}\n`);
  console.error(
    `\nEach statement above runs on the Neon owner role, which HAS BYPASSRLS, so no policy\n` +
      `applies. Constrain it by owner, move the route to getUserScopedDb(request), or add an\n` +
      `allowlist entry in scripts/check-db-isolation.mjs WITH a reason.`,
  );
  process.exit(1);
}

const workspaceVerdict = compareWorkspaceScopeToBaseline(workspaceCounts);

if (workspaceVerdict.regressions.length > 0 || workspaceVerdict.improvements.length > 0) {
  console.error('Database isolation check FAILED, workspace scope ratchet:\n');
  for (const { file, count, allowed } of workspaceVerdict.regressions) {
    console.error(
      `- ${file}: ${count} statement(s) over a workspace-scoped table carry no organization_id\n` +
        `  predicate, baseline allows ${allowed}. They read Personal and every organization at once.\n`,
    );
    for (const e of workspaceErrors.filter((entry) => entry.startsWith(`${file}:`))) {
      console.error(`    ${e.split('\n')[1]?.trim() ?? ''}\n`);
    }
  }
  for (const { file, count, allowed } of workspaceVerdict.improvements) {
    console.error(
      `- ${file}: baseline says ${allowed} unscoped statement(s), ${count} remain. Lower the\n` +
        `  WORKSPACE_SCOPE_BASELINE entry (or delete it at zero) so the ratchet holds.\n`,
    );
  }
  console.error(
    `\n0110 made Personal and each organization mutually exclusive for these tables, but the\n` +
      `owner role bypasses that policy. Add the workspace predicate with\n` +
      `workspaceOwnedPredicate() from apps/web/lib/server/workspace-scope, move the read to\n` +
      `getUserScopedDb(request), or add a WORKSPACE_SCOPE_ALLOWLIST entry WITH a reason.`,
  );
  process.exit(1);
}

const TENANT_COLUMN =
  /^(?:[a-z0-9_]*_)?(?:user_id|owner_id|organization_id|org_id|account_id|member_id)$/;

/**
 * The SQL with `--` and nested block comments blanked, line breaks kept, and
 * quoted text left alone so a `--` inside a string is not a comment.
 */
function stripSqlComments(sql) {
  const out = sql.split('');
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (c === "'" || c === '"') {
      i += 1;
      while (i < sql.length) {
        if (sql[i] === c && sql[i + 1] === c) i += 2;
        else if (sql[i] === c) {
          i += 1;
          break;
        } else i += 1;
      }
    } else if (c === '-' && sql[i + 1] === '-') {
      while (i < sql.length && sql[i] !== '\n') out[i++] = ' ';
    } else if (c === '/' && sql[i + 1] === '*') {
      let depth = 0;
      while (i < sql.length) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth += 1;
          out[i] = ' ';
          out[i + 1] = ' ';
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth -= 1;
          out[i] = ' ';
          out[i + 1] = ' ';
          i += 2;
          if (depth === 0) break;
        } else {
          if (sql[i] !== '\n') out[i] = ' ';
          i += 1;
        }
      }
    } else i += 1;
  }
  return out.join('');
}

function readSchema(dir) {
  const tables = new Map();
  const dropped = new Set();
  const rlsEnabled = new Set();
  if (!fs.existsSync(dir)) return { tables, rlsEnabled };
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const rlsEvents =
    /\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?([a-z_][a-z0-9_]*)\s+(enable|disable)\s+row\s+level\s+security\b|\bdrop\s+table\s+(?:if\s+exists\s+)?(?:public\.)?([a-z_][a-z0-9_]*)/gi;

  for (const name of files) {
    const sql = stripSqlComments(fs.readFileSync(path.join(dir, name), 'utf8'));

    // Creates and drops apply in statement order, so a table dropped and created
    // again in one migration is live, and one created then dropped is not.
    const lifecycle = [
      ...[
        ...sql.matchAll(
          /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?([a-z_][a-z0-9_]*)\s*\(([\s\S]*?)\n\s*\)\s*;/gi,
        ),
      ].map((m) => ({ index: m.index, create: m })),
      ...[
        ...sql.matchAll(/drop\s+table\s+(?:if\s+exists\s+)?(?:public\.)?([a-z_][a-z0-9_]*)/gi),
      ].map((m) => ({ index: m.index, drop: m[1].toLowerCase() })),
    ].sort((a, b) => a.index - b.index);
    for (const event of lifecycle) {
      if (event.drop) {
        dropped.add(event.drop);
        continue;
      }
      const m = event.create;
      const table = m[1].toLowerCase();
      dropped.delete(table);
      const columns = [...m[2].matchAll(/^\s{2,}([a-z_][a-z0-9_]*)\s+[a-z]/gim)].map((c) =>
        c[1].toLowerCase(),
      );
      const existing = tables.get(table);
      if (existing) for (const c of columns) existing.columns.add(c);
      else tables.set(table, { migration: name, columns: new Set(columns) });
    }

    for (const m of sql.matchAll(
      /alter\s+table\s+(?:if\s+exists\s+)?(?:public\.)?([a-z_][a-z0-9_]*)\s+add\s+column\s+(?:if\s+not\s+exists\s+)?([a-z_][a-z0-9_]*)/gi,
    )) {
      tables.get(m[1].toLowerCase())?.columns.add(m[2].toLowerCase());
    }

    // In statement order: ENABLE turns row security on, DISABLE turns it off, and
    // dropping the table takes it away with the table. FORCE only extends an
    // enabled policy to the owner, so on its own it decides nothing.
    for (const m of sql.matchAll(rlsEvents)) {
      if (m[3]) rlsEnabled.delete(m[3].toLowerCase());
      else if (m[2].toLowerCase() === 'enable') rlsEnabled.add(m[1].toLowerCase());
      else rlsEnabled.delete(m[1].toLowerCase());
    }
  }

  for (const table of dropped) tables.delete(table);
  return { tables, rlsEnabled };
}

function findUndecidedTables({ tables, rlsEnabled }, appEnforced, crossTenant) {
  const undecided = [];
  let tenantScoped = 0;
  for (const [table, meta] of tables) {
    const tenantColumns = [...meta.columns].filter((c) => TENANT_COLUMN.test(c));
    if (tenantColumns.length === 0) continue;
    tenantScoped += 1;
    if (rlsEnabled.has(table) || appEnforced.has(table) || crossTenant.has(table)) continue;
    undecided.push({ table, migration: meta.migration, tenantColumns });
  }
  return { undecided, tenantScoped };
}

const { undecided, tenantScoped } = findUndecidedTables(
  schema,
  USER_OWNED_TABLES,
  CROSS_TENANT_TABLES,
);

if (undecided.length > 0) {
  console.error('Database isolation check FAILED, tables with no isolation decision:\n');
  for (const u of undecided) {
    console.error(
      `- ${u.table} (${MIGRATIONS_DIR}/${u.migration}) carries [${u.tenantColumns.join(', ')}] ` +
        `but has no RLS policy, no USER_OWNED_TABLES entry, and no CROSS_TENANT_TABLES reason.\n`,
    );
  }
  console.error(
    `A tenant-scoped table with no decision is isolated by nothing and policed by nothing:\n` +
      `pass 1 skips statements over tables it does not know are user-owned. Pick one, \n` +
      `  1. enable row level security in the migration (database-enforced), or\n` +
      `  2. add it to USER_OWNED_TABLES in scripts/lib/db-isolation-tables.mjs so every statement\n` +
      `     over it must carry an owner predicate (app-enforced), or\n` +
      `  3. add it to CROSS_TENANT_TABLES WITH a reason it is deliberately cross-tenant.`,
  );
  process.exit(1);
}

function findHollowDecisions({ tables, rlsEnabled }, appEnforced, policed, declared) {
  const hollow = [];
  const stale = [];
  for (const table of appEnforced) {
    if (!tables.has(table) || rlsEnabled.has(table)) continue;
    const count = policed.get(table) ?? 0;
    if (count === 0 && !declared.has(table)) hollow.push(table);
    if (count > 0 && declared.has(table)) stale.push({ table, count });
  }
  return { hollow, stale };
}

const { hollow, stale } =
  ownerConnectionFiles > 0
    ? findHollowDecisions(schema, USER_OWNED_TABLES, policedByTable, UNPOLICED_APP_ENFORCED_TABLES)
    : { hollow: [], stale: [] };

if (hollow.length > 0 || stale.length > 0) {
  console.error('Database isolation check FAILED, app-enforcement that enforces nothing:\n');
  for (const table of hollow) {
    console.error(
      `- ${table} is in USER_OWNED_TABLES and has no RLS policy, but pass 1 policed ZERO\n` +
        `  statements over it. Nothing enforces its isolation: not the database, not this gate.\n`,
    );
  }
  for (const { table, count } of stale) {
    console.error(
      `- ${table} is listed in UNPOLICED_APP_ENFORCED_TABLES but pass 1 now polices ${count}\n` +
        `  statement(s) over it. The written reason has stopped being true.\n`,
    );
  }
  console.error(
    `Pass 2 accepts USER_OWNED_TABLES membership as an isolation decision, which is only\n` +
      `honest while pass 1 can actually READ the statements. For a hollow table, either:\n` +
      `  1. find why the SQL is invisible (quoting style, an injected db handle, an\n` +
      `     interpolated table name) and fix the scan, or\n` +
      `  2. enable row level security in the migration, or\n` +
      `  3. add it to UNPOLICED_APP_ENFORCED_TABLES WITH the reason zero is correct.\n` +
      `For a stale entry, delete it, the coverage it apologised for now exists.`,
  );
  process.exit(1);
}

console.log(
  `Database isolation check passed (${scanned} owner-connection statements over user-owned ` +
    `tables across ${ownerConnectionFiles} route and service modules, all owner-constrained; ` +
    `${tenantScoped} tenant-scoped tables across ${schema.tables.size} live tables, each with an ` +
    `explicit isolation decision; ${UNPOLICED_APP_ENFORCED_TABLES.size} app-enforced tables ` +
    `declared as policing zero statements, with reasons).`,
);
