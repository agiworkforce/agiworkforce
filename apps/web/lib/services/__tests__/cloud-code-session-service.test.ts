import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommandExecutionResult } from '@/lib/e2b/types';
type ScanModule0 = typeof import('@/lib/github-app');
type ScanModule1 = typeof import('@/lib/e2b/templates');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<RuntimeModule>()),
  getE2BExecutor: vi.fn(),
  killE2BSession: vi.fn(),
}));
vi.mock('@/lib/e2b/egress-host-resolution', async (importOriginal) => ({
  ...(await importOriginal<EgressHostResolutionModule>()),
  assertExtraEgressHostsResolveSafely: vi.fn(async () => undefined),
}));
const { managedCloudCodeSessionScope } = vi.hoisted(() => ({
  managedCloudCodeSessionScope: vi.fn(() => ({ scope: 'test' })),
}));
vi.mock('@/lib/e2b/session-store', async (importOriginal) => ({
  ...(await importOriginal<SessionStoreModule>()),
  managedCloudCodeSessionScope,
  CHAT_SANDBOX_NETWORK_ACCESS: 'trusted',
  deleteE2BSession: vi.fn(),
  getE2BSession: vi.fn(),
  saveE2BSession: vi.fn(),
  withUserSandboxLock: vi.fn(async (_scope: unknown, critical: () => Promise<unknown>) => ({
    locked: true,
    result: await critical(),
  })),
}));
vi.mock('@/lib/github-app', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    isGitHubAppConfigured: vi.fn(() => true),
    isGitHubInstallationLinkingAvailable: vi.fn(() => true),
    getInstallationAccessToken: vi.fn(),
    readPublicRepositoryToken: vi.fn(async () => null),
    getPrDiff: vi.fn(),
    postIssueComment: vi.fn(),
    postPrReview: vi.fn(),
    createGitHubPullRequest: vi.fn(),
    findOpenGitHubPullRequest: vi.fn(),
    getGitHubRepositoryDefaultBranch: vi.fn(),
  };
});
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<UserConnectorToolsModule>()),
  getUserGithubInstallations: vi.fn(async () => []),
}));
vi.mock('@/lib/e2b/templates', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return {
    ...actual,
    listCloudCodeRuntimes: vi.fn(async () => [
      { id: 'claude', name: 'Claude Code' },
      { id: 'codex', name: 'Codex' },
      { id: 'droid', name: 'Droid' },
    ]),
  };
});

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getPlanMaxSandboxes, type CreateCloudCodeSessionInput } from '@agiworkforce/types';
import { getE2BExecutor } from '@/lib/e2b/runtime';
import {
  CLOUD_CODE_AGENT_TURN_BUDGET_MS,
  CLOUD_CODE_AGENT_TURN_SANDBOX_HOLD_MS,
  CLOUD_CODE_ROUTE_FUNCTION_LIMIT_MS,
  CLOUD_CODE_SESSION_ROUTE_FUNCTION_LIMIT_MS,
} from '@/lib/services/cloud-code-turn-budget';
import {
  GitHubInstallationNotLinkedError,
  GitHubTemporarilyUnavailableError,
  getInstallationAccessToken,
  readPublicRepositoryToken,
} from '@/lib/github-app';
import { logger } from '@/lib/logger';
import {
  GITHUB_ACCESS_REVIEW_REQUIRED_REASON,
  GITHUB_APP_ACCESS_UNAVAILABLE_REASON,
  GITHUB_RECONNECT_REQUIRED_REASON,
  GitHubInstallationAccessError,
} from '@/lib/github-installation-access';
import {
  CLOUD_CODE_ENVIRONMENT_NOT_PROVISIONED_MESSAGE,
  CLOUD_CODE_PROVISIONING_FAILED_MESSAGE,
} from '@/lib/cloud-code-provisioning';
import { getUserGithubInstallations } from '@/lib/user-connector-tools';
import {
  CLOUD_CODE_RUN_LEASE_MARGIN_SECONDS,
  CLOUD_CODE_RUN_LEASE_SECONDS,
  CLOUD_CODE_SESSION_FAILURES,
  CloudCodeConflictError,
  CloudCodeGithubAccessError,
  CloudCodeGithubUnavailableError,
  CloudCodeLimitError,
  CloudCodeUnavailableError,
  CloudCodeValidationError,
  claimCloudCodeSessionForRun,
  classifyGitFailure,
  cloudCodeWorkingBranchName,
  commitAndPushCloudCodeSession,
  commitFileAndPushCloudCodeSession,
  createCloudCodeSession,
  discardCloudCodeSessionChanges,
  displayedSessionFailure,
  getCloudCodeSession,
  listCloudCodeNotebookFiles,
  readCloudCodeNotebookFile,
  readCloudCodeSessionChanges,
  readCloudCodeSessionPullRequestStatus,
  releaseCloudCodeSessionAfterRun,
  runCloudCodeCommand,
  runCloudCodeNotebookCell,
  writeCloudCodeNotebookFile,
  validateCreateCloudCodeSession,
  type CloudCodeOwner,
} from '@/lib/services/cloud-code-session-service';

type LoggerModule = typeof import('@/lib/logger');
type RuntimeModule = typeof import('@/lib/e2b/runtime');
type EgressHostResolutionModule = typeof import('@/lib/e2b/egress-host-resolution');
type SessionStoreModule = typeof import('@/lib/e2b/session-store');
type UserConnectorToolsModule = typeof import('@/lib/user-connector-tools');

const PLAN_TIER = 'premium';
const MAX_SESSIONS = getPlanMaxSandboxes(PLAN_TIER);
const ACTIVE_STATES = ['provisioning', 'ready', 'running'];

type StoredRow = {
  id: string;
  user_id: unknown;
  organization_id: unknown;
  request_id: unknown;
  title: unknown;
  repository_url: unknown;
  network_access: unknown;
  extra_hosts: unknown;
  state: unknown;
  workspace_path: unknown;
  working_branch: string | null;
  base_branch: string | null;
  pull_request_url: string | null;
  pull_request_number: number | null;
  archived_at: string | null;
  context_input_tokens: number;
  context_output_tokens: number;
  last_error: unknown;
  run_lease_token: string | null;
  run_lease_expires_at: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
};

interface TerminalRow {
  id: number;
  session_id: unknown;
  command: unknown;
  stdout: unknown;
  stderr: unknown;
  exit_code: unknown;
  started_at: unknown;
  completed_at: unknown;
}

/*
 * A very small SQL evaluator, enough for the statements this service emits.
 *
 * The fake adapter below used to decide behaviour by asking whether the SQL
 * contained a substring and then applying its own hand-written TypeScript in
 * place of the predicate. That catches a deleted predicate and nothing else:
 * rewriting the lease expiry to `now() + interval '999 days'` makes every LIVE
 * lease instantly reclaimable, two runs driving one sandbox, worse than the
 * wedge the feature fixes, and the suite stayed green. So the fake now parses
 * and executes the WHERE and SET the service actually emits. Anything it
 * cannot represent throws rather than being quietly approximated, so a rewrite
 * of these statements is loud instead of silently unasserted.
 */

type SqlValue =
  | { kind: 'null' }
  | { kind: 'text'; value: string }
  | { kind: 'number'; value: number }
  | { kind: 'timestamp'; value: number }
  | { kind: 'interval'; value: number }
  | { kind: 'array'; value: unknown[] };

const NULL_VALUE: SqlValue = { kind: 'null' };

const TIMESTAMP_COLUMNS = new Set([
  'created_at',
  'updated_at',
  'closed_at',
  'run_lease_expires_at',
]);

const INTERVAL_UNIT_MS: Record<string, number> = {
  second: 1_000,
  seconds: 1_000,
  minute: 60_000,
  minutes: 60_000,
  hour: 3_600_000,
  hours: 3_600_000,
  day: 86_400_000,
  days: 86_400_000,
};

const COMPARISONS = new Set(['=', '<>', '!=', '<', '<=', '>', '>=']);
const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

function stripSqlComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, ' ');
}

function tokenize(sql: string): string[] {
  const tokens: string[] = [];
  let index = 0;
  while (index < sql.length) {
    const char = sql[index]!;
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === "'") {
      let end = index + 1;
      while (end < sql.length && sql[end] !== "'") end += 1;
      if (end >= sql.length) throw new Error(`Fake adapter read an unterminated literal: ${sql}`);
      tokens.push(sql.slice(index, end + 1));
      index = end + 1;
      continue;
    }
    const pair = sql.slice(index, index + 2);
    if (['::', '=>', '<=', '>=', '<>', '!='].includes(pair)) {
      tokens.push(pair);
      index += 2;
      continue;
    }
    if ('=<>+-(),[]'.includes(char)) {
      tokens.push(char);
      index += 1;
      continue;
    }
    const word = /^[a-z_$][a-z0-9_$]*/i.exec(sql.slice(index));
    if (word) {
      tokens.push(word[0].toLowerCase());
      index += word[0].length;
      continue;
    }
    const number = /^\d+(?:\.\d+)?/.exec(sql.slice(index));
    if (number) {
      tokens.push(number[0]);
      index += number[0].length;
      continue;
    }
    throw new Error(`Fake adapter cannot tokenize '${char}' in: ${sql}`);
  }
  return tokens;
}

function literalValue(value: unknown, timestamp: boolean): SqlValue {
  if (value === null || value === undefined) return NULL_VALUE;
  if (Array.isArray(value)) return { kind: 'array', value };
  if (typeof value === 'number') return { kind: 'number', value };
  if (typeof value === 'string') {
    if (!timestamp) return { kind: 'text', value };
    const parsed = Date.parse(value);
    if (!Number.isFinite(parsed)) throw new Error(`Fake adapter read a bad timestamp: ${value}`);
    return { kind: 'timestamp', value: parsed };
  }
  throw new Error(`Fake adapter cannot represent the SQL value ${String(value)}`);
}

function storedValue(value: SqlValue): unknown {
  switch (value.kind) {
    case 'null':
      return null;
    case 'text':
      return value.value;
    case 'number':
      return value.value;
    case 'timestamp':
      return new Date(value.value).toISOString();
    default:
      throw new Error(`Fake adapter cannot store a ${value.kind}`);
  }
}

function numeric(value: SqlValue): number {
  if (value.kind === 'number' || value.kind === 'timestamp' || value.kind === 'interval') {
    return value.value;
  }
  throw new Error(`Fake adapter cannot order a ${value.kind}`);
}

function textOf(value: SqlValue): string {
  if (value.kind === 'text') return value.value;
  if (value.kind === 'number') return String(value.value);
  throw new Error(`Fake adapter cannot compare a ${value.kind} with text`);
}

function equalValues(left: SqlValue, right: SqlValue): boolean {
  if (left.kind === 'text' || right.kind === 'text') return textOf(left) === textOf(right);
  return numeric(left) === numeric(right);
}

/** Null propagates to false, which is how a WHERE clause treats SQL's unknown. */
function compareValues(operator: string, left: SqlValue, right: SqlValue): boolean {
  if (left.kind === 'null' || right.kind === 'null') return false;
  if (operator === '=') return equalValues(left, right);
  if (operator === '<>' || operator === '!=') return !equalValues(left, right);
  const first = numeric(left);
  const second = numeric(right);
  if (operator === '<') return first < second;
  if (operator === '<=') return first <= second;
  if (operator === '>') return first > second;
  if (operator === '>=') return first >= second;
  throw new Error(`Fake adapter cannot evaluate the operator '${operator}'`);
}

function addValues(operator: string, left: SqlValue, right: SqlValue): SqlValue {
  const signed = (base: number, offset: number) =>
    operator === '+' ? base + offset : base - offset;
  if (left.kind === 'timestamp' && right.kind === 'interval') {
    return { kind: 'timestamp', value: signed(left.value, right.value) };
  }
  if (left.kind === 'number' && right.kind === 'number') {
    return { kind: 'number', value: signed(left.value, right.value) };
  }
  throw new Error(`Fake adapter cannot apply '${operator}' to ${left.kind} and ${right.kind}`);
}

function intervalMs(literal: string): number {
  const match = /^(-?\d+(?:\.\d+)?)\s+([a-z]+)$/.exec(literal.trim());
  const unit = match?.[2] ? INTERVAL_UNIT_MS[match[2]] : undefined;
  if (!match?.[1] || unit === undefined) {
    throw new Error(`Fake adapter cannot read the interval '${literal}'`);
  }
  return Number(match[1]) * unit;
}

/** Parses and evaluates one clause against one row in a single pass. */
class SqlClause {
  private position = 0;

  constructor(
    private readonly tokens: string[],
    private readonly row: Record<string, unknown>,
    private readonly params: readonly unknown[],
    private readonly now: number,
  ) {}

  private peek(): string | undefined {
    return this.tokens[this.position];
  }

  private next(): string {
    const token = this.tokens[this.position];
    if (token === undefined) throw new Error('Fake adapter ran off the end of a SQL clause');
    this.position += 1;
    return token;
  }

  private expect(word: string): void {
    const token = this.next();
    if (token !== word) throw new Error(`Fake adapter expected '${word}' but read '${token}'`);
  }

  assertConsumed(): void {
    if (this.position !== this.tokens.length) {
      throw new Error(
        `Fake adapter left SQL unread: ${this.tokens.slice(this.position).join(' ')}`,
      );
    }
  }

  parseBoolean(): boolean {
    let value = this.parseConjunction();
    while (this.peek() === 'or') {
      this.next();
      const right = this.parseConjunction();
      value = value || right;
    }
    return value;
  }

  parseAssignments(): [string, SqlValue][] {
    const assignments: [string, SqlValue][] = [];
    for (;;) {
      const column = this.next();
      if (!IDENTIFIER.test(column)) throw new Error(`Fake adapter cannot assign to '${column}'`);
      this.expect('=');
      assignments.push([column, this.parseValue()]);
      if (this.peek() !== ',') break;
      this.next();
    }
    return assignments;
  }

  private parseConjunction(): boolean {
    let value = this.parseNegation();
    while (this.peek() === 'and') {
      this.next();
      const right = this.parseNegation();
      value = value && right;
    }
    return value;
  }

  private parseNegation(): boolean {
    if (this.peek() !== 'not') return this.parseComparison();
    this.next();
    return !this.parseNegation();
  }

  private parseComparison(): boolean {
    if (this.peek() === '(') {
      this.next();
      const grouped = this.parseBoolean();
      this.expect(')');
      return grouped;
    }
    const left = this.parseValue();
    const operator = this.next();
    if (operator === 'is') return this.parseIs(left);
    if (operator === 'in') return this.parseIn(left);
    if (!COMPARISONS.has(operator)) {
      throw new Error(`Fake adapter cannot evaluate the operator '${operator}'`);
    }
    if (operator === '=' && this.peek() === 'any') {
      this.next();
      this.expect('(');
      const array = this.parseValue();
      this.expect(')');
      return this.anyOf(left, array);
    }
    return compareValues(operator, left, this.parseValue());
  }

  private parseIs(left: SqlValue): boolean {
    const negated = this.peek() === 'not';
    if (negated) this.next();
    const token = this.next();
    if (token === 'null') return negated ? left.kind !== 'null' : left.kind === 'null';
    if (token !== 'distinct') throw new Error(`Fake adapter cannot evaluate 'is ${token}'`);
    this.expect('from');
    const right = this.parseValue();
    const equal =
      left.kind === 'null' || right.kind === 'null'
        ? left.kind === right.kind
        : equalValues(left, right);
    return negated ? equal : !equal;
  }

  private parseIn(left: SqlValue): boolean {
    this.expect('(');
    const candidates: SqlValue[] = [];
    for (;;) {
      candidates.push(this.parseValue());
      if (this.peek() !== ',') break;
      this.next();
    }
    this.expect(')');
    return candidates.some((candidate) => compareValues('=', left, candidate));
  }

  private anyOf(left: SqlValue, array: SqlValue): boolean {
    if (array.kind !== 'array') throw new Error("Fake adapter expected an array after '= any'");
    return array.value.some((candidate) =>
      compareValues('=', left, literalValue(candidate, false)),
    );
  }

  private parseValue(): SqlValue {
    let value = this.parseTerm();
    for (;;) {
      const operator = this.peek();
      if (operator !== '+' && operator !== '-') return value;
      this.next();
      value = addValues(operator, value, this.parseTerm());
    }
  }

  private parseTerm(): SqlValue {
    const value = this.parseAtom();
    while (this.peek() === '::') {
      this.next();
      this.next();
      if (this.peek() === '[') {
        this.next();
        this.expect(']');
      }
    }
    return value;
  }

  private parseAtom(): SqlValue {
    const token = this.next();
    if (token.startsWith("'")) {
      return { kind: 'text', value: token.slice(1, -1).replaceAll("''", "'") };
    }
    if (/^\$\d+$/.test(token)) return literalValue(this.params[Number(token.slice(1)) - 1], false);
    if (/^\d/.test(token)) return { kind: 'number', value: Number(token) };
    if (token === 'null') return NULL_VALUE;
    if (token === 'now') {
      this.expect('(');
      this.expect(')');
      return { kind: 'timestamp', value: this.now };
    }
    if (token === 'interval') {
      const literal = this.next();
      if (!literal.startsWith("'"))
        throw new Error(`Fake adapter cannot read 'interval ${literal}'`);
      return { kind: 'interval', value: intervalMs(literal.slice(1, -1)) };
    }
    if (token === 'make_interval') {
      this.expect('(');
      this.expect('secs');
      this.expect('=>');
      const seconds = this.parseValue();
      this.expect(')');
      if (seconds.kind !== 'number') {
        throw new Error(`Fake adapter cannot read make_interval(secs => ${seconds.kind})`);
      }
      return { kind: 'interval', value: seconds.value * 1_000 };
    }
    if (token === 'case') {
      this.expect('when');
      const condition = this.parseBoolean();
      this.expect('then');
      const consequent = this.parseValue();
      this.expect('else');
      const alternate = this.parseValue();
      this.expect('end');
      return condition ? consequent : alternate;
    }
    if (!IDENTIFIER.test(token)) throw new Error(`Fake adapter cannot evaluate '${token}'`);
    if (!(token in this.row)) throw new Error(`Fake adapter has no column '${token}'`);
    return literalValue(this.row[token], TIMESTAMP_COLUMNS.has(token));
  }
}

function clauseBetween(sql: string, opening: RegExp, closing: RegExp): string {
  const body = stripSqlComments(sql);
  const start = opening.exec(body);
  if (!start) throw new Error(`Fake adapter found no ${String(opening)} in: ${sql}`);
  const rest = body.slice(start.index + start[0].length);
  const end = closing.exec(rest);
  const clause = (end ? rest.slice(0, end.index) : rest).trim();
  if (!clause) throw new Error(`Fake adapter read an empty clause from: ${sql}`);
  return clause;
}

const WHERE_END = /\breturning\b|\border\s+by\b|\blimit\b/;

function matchesWhere(sql: string, row: StoredRow, params: readonly unknown[], now: number) {
  const clause = new SqlClause(
    tokenize(clauseBetween(sql, /\bwhere\b/, WHERE_END)),
    row,
    params,
    now,
  );
  const matched = clause.parseBoolean();
  clause.assertConsumed();
  return matched;
}

function applyAssignments(
  sql: string,
  row: StoredRow,
  params: readonly unknown[],
  now: number,
): void {
  const clause = new SqlClause(
    tokenize(clauseBetween(sql, /\bset\b/, /\bwhere\b/)),
    row,
    params,
    now,
  );
  // Every right-hand side reads the pre-update row, as Postgres does.
  const assignments = clause.parseAssignments();
  clause.assertConsumed();
  const target: Record<string, unknown> = row;
  for (const [column, value] of assignments) {
    if (!(column in row)) throw new Error(`Fake adapter has no column '${column}'`);
    target[column] = storedValue(value);
  }
}

function applyLimit(sql: string, rows: StoredRow[]): StoredRow[] {
  const limit = /\blimit\s+(\d+)/.exec(stripSqlComments(sql));
  return limit?.[1] ? rows.slice(0, Number(limit[1])) : rows;
}

interface FakeDb extends DatabaseAdapter {
  rows: StoredRow[];
  lockKeys: string[];
  /** Models wall-clock passing beyond a held lease without moving the suite's clock. */
  expireLease: (sessionId: string) => void;
}

function createFakeDb(): FakeDb {
  const rows: StoredRow[] = [];
  const terminalRows: TerminalRow[] = [];
  const lockKeys: string[] = [];
  const locks = new Map<string, Promise<void>>();
  let sequence = 0;

  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  async function acquire(key: string): Promise<() => void> {
    for (;;) {
      const held = locks.get(key);
      if (!held) break;
      await held;
    }
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = () => {
        locks.delete(key);
        resolve();
      };
    });
    locks.set(key, held);
    return release;
  }

  async function run<T>(
    sql: string,
    params: unknown[] = [],
    releases?: (() => void)[],
  ): Promise<T[]> {
    await tick();
    // One `now()` for the whole statement, as Postgres gives a statement.
    const now = Date.now();
    if (sql.includes('pg_advisory_xact_lock')) {
      if (!releases) throw new Error('advisory lock taken outside a transaction');
      const key = String(params[0]);
      lockKeys.push(key);
      releases.push(await acquire(key));
      return [] as T[];
    }
    if (sql.includes('insert into cloud_code_sessions')) {
      sequence += 1;
      const timestamp = new Date(now).toISOString();
      const row: StoredRow = {
        // Session ids are validated as UUIDs before any lookup runs.
        id: `0190a000-0000-4000-8000-${String(sequence).padStart(12, '0')}`,
        user_id: params[0],
        organization_id: params[1],
        request_id: params[2],
        title: params[3],
        repository_url: params[4],
        network_access: params[5],
        state: 'provisioning',
        workspace_path: params[6],
        extra_hosts: params[9],
        working_branch: null,
        base_branch: null,
        pull_request_url: null,
        pull_request_number: null,
        archived_at: null,
        context_input_tokens: 0,
        context_output_tokens: 0,
        last_error: null,
        run_lease_token: null,
        run_lease_expires_at: null,
        created_at: timestamp,
        updated_at: timestamp,
        closed_at: null,
      };
      rows.push(row);
      return [row] as unknown as T[];
    }
    // Every remaining statement against cloud_code_sessions is answered by
    // running its own WHERE, including the lease predicate, whatever the
    // service currently emits, over the fixture rows.
    if (sql.includes('from cloud_code_sessions') && sql.includes('count(*)')) {
      const count = rows.filter((row) => matchesWhere(sql, row, params, now)).length;
      return [{ count }] as unknown as T[];
    }
    if (sql.includes('select *') && sql.includes('from cloud_code_sessions')) {
      // The approval lookup has its own WHERE and its own tables; its live test runs it.
      const sessionSql = sql.replace(
        /exists \([\s\S]*?\) as awaiting_approval/,
        'awaiting_approval',
      );
      const matched = rows.filter((row) => matchesWhere(sessionSql, row, params, now));
      return applyLimit(sql, matched) as unknown as T[];
    }
    if (sql.includes('update cloud_code_sessions')) {
      const matched = rows.filter((row) => matchesWhere(sql, row, params, now));
      for (const row of matched) applyAssignments(sql, row, params, now);
      return matched as unknown as T[];
    }
    if (sql.includes('delete from cloud_code_sessions')) {
      const matched = rows.filter((row) => matchesWhere(sql, row, params, now));
      for (const row of matched) rows.splice(rows.indexOf(row), 1);
      return matched as unknown as T[];
    }
    if (sql.includes('insert into cloud_code_terminal_entries')) {
      const entry: TerminalRow = {
        id: terminalRows.length + 1,
        session_id: params[0],
        command: params[3],
        stdout: params[4],
        stderr: params[5],
        exit_code: params[6],
        started_at: params[7],
        completed_at: params[8],
      };
      terminalRows.push(entry);
      return [entry] as unknown as T[];
    }
    throw new Error(`Unexpected SQL in fake adapter: ${sql}`);
  }

  function adapter(releases?: (() => void)[]): DatabaseAdapter {
    return {
      query: (sql, params) => run(sql, params, releases),
      execute: async (sql, params) => (await run(sql, params, releases)).length,
      transaction: async (fn) => {
        if (releases) throw new Error('nested transaction');
        const held: (() => void)[] = [];
        try {
          return await fn(adapter(held));
        } finally {
          for (const release of held) release();
        }
      },
      withUser: () => adapter(releases),
      withOrg: () => adapter(releases),
      dispose: async () => {},
    };
  }

  function expireLease(sessionId: string): void {
    const row = rows.find((candidate) => candidate.id === sessionId);
    if (!row) throw new Error(`No fake session row for ${sessionId}`);
    row.run_lease_expires_at = new Date(Date.now() - 1_000).toISOString();
  }

  return Object.assign(adapter(), { rows, lockKeys, expireLease });
}

function createInput(index: number): CreateCloudCodeSessionInput {
  return {
    requestId: `request-00${index}`,
    title: `Session ${index}`,
    networkAccess: 'none',
  } as CreateCloudCodeSessionInput;
}

const OWNER: CloudCodeOwner = { userId: 'user-1', organizationId: null };

function activeRows(db: FakeDb): StoredRow[] {
  return db.rows.filter((row) => ACTIVE_STATES.includes(String(row.state)));
}

describe('createCloudCodeSession quota enforcement', () => {
  beforeEach(() => {
    vi.mocked(getE2BExecutor).mockResolvedValue({
      runCommand: vi.fn(async () => ({ ok: true, stdout: '', stderr: '', exitCode: 0 })),
      pause: vi.fn(async () => {}),
      dispose: vi.fn(async () => {}),
    } as unknown as Awaited<ReturnType<typeof getE2BExecutor>>);
  });

  it('caps concurrent creates at the plan sandbox quota', async () => {
    const db = createFakeDb();
    const attempts = MAX_SESSIONS + 2;

    const settled = await Promise.allSettled(
      Array.from({ length: attempts }, (_, index) =>
        createCloudCodeSession(db, OWNER, createInput(index), PLAN_TIER),
      ),
    );

    const created = settled.filter((result) => result.status === 'fulfilled');
    const rejected = settled.filter((result) => result.status === 'rejected');
    expect(created).toHaveLength(MAX_SESSIONS);
    expect(activeRows(db)).toHaveLength(MAX_SESSIONS);
    expect(rejected).toHaveLength(attempts - MAX_SESSIONS);
    for (const result of rejected) {
      expect(result.reason).toBeInstanceOf(CloudCodeLimitError);
    }
    expect(db.lockKeys).toContain('-:user-1');
  });

  it('keys the quota lock on the organization when the owner is an organization', async () => {
    const db = createFakeDb();
    await createCloudCodeSession(
      db,
      { userId: 'user-1', organizationId: 'org-9' },
      createInput(0),
      PLAN_TIER,
    );
    expect(db.lockKeys).toEqual(['org-9:user-1']);
  });

  it('reuses the existing session for a repeated requestId without a second insert', async () => {
    const db = createFakeDb();
    const first = await createCloudCodeSession(db, OWNER, createInput(0), PLAN_TIER);
    const second = await createCloudCodeSession(db, OWNER, createInput(0), PLAN_TIER);

    expect(first.reused).toBe(false);
    expect(second.reused).toBe(true);
    expect(second.session.id).toBe(first.session.id);
    expect(db.rows).toHaveLength(1);
  });

  it('reports the session a concurrent request inserted first as reused', async () => {
    const db = createFakeDb();
    const winner = await createCloudCodeSession(db, OWNER, createInput(0), PLAN_TIER);
    const racing: FakeDb = {
      ...db,
      transaction: async () => {
        throw Object.assign(new Error('duplicate key value violates unique constraint'), {
          code: '23505',
        });
      },
    };

    const loser = await createCloudCodeSession(racing, OWNER, createInput(0), PLAN_TIER);

    expect(loser.reused).toBe(true);
    expect(loser.session.id).toBe(winner.session.id);
    expect(db.rows).toHaveLength(1);
  });

  it('rejects a reused requestId that carries different session details', async () => {
    const db = createFakeDb();
    await createCloudCodeSession(db, OWNER, createInput(0), PLAN_TIER);

    await expect(
      createCloudCodeSession(db, OWNER, { ...createInput(0), title: 'Different title' }, PLAN_TIER),
    ).rejects.toBeInstanceOf(CloudCodeConflictError);
    expect(db.rows).toHaveLength(1);
  });
});

describe('createCloudCodeSession extra egress hosts', () => {
  beforeEach(() => {
    managedCloudCodeSessionScope.mockClear();
    vi.mocked(getE2BExecutor).mockResolvedValue({
      runCommand: vi.fn(async () => ({ ok: true, stdout: '', stderr: '', exitCode: 0 })),
      pause: vi.fn(async () => {}),
      dispose: vi.fn(async () => {}),
    } as unknown as Awaited<ReturnType<typeof getE2BExecutor>>);
  });

  it('rejects an invalid extra host at validation time', () => {
    expect(() =>
      validateCreateCloudCodeSession({
        ...createInput(0),
        extraHosts: ['not a host'],
      }),
    ).toThrow(CloudCodeValidationError);
  });

  it('rejects more than the named maximum of extra hosts', () => {
    expect(() =>
      validateCreateCloudCodeSession({
        ...createInput(0),
        extraHosts: Array.from({ length: 11 }, (_, i) => `host-${i}.example.com`),
      }),
    ).toThrow(CloudCodeValidationError);
  });

  it('normalizes and forwards extra hosts to the sandbox scope', async () => {
    const db = createFakeDb();
    await createCloudCodeSession(
      db,
      OWNER,
      { ...createInput(0), extraHosts: ['Example.com', 'example.com'] },
      PLAN_TIER,
    );

    expect(managedCloudCodeSessionScope).toHaveBeenCalledWith(
      OWNER.userId,
      expect.any(String),
      'none',
      PLAN_TIER,
      null,
      null,
      ['example.com'],
    );
  });

  it('persists the normalized extra hosts and returns them from the created session', async () => {
    const db = createFakeDb();
    const { session } = await createCloudCodeSession(
      db,
      OWNER,
      { ...createInput(0), extraHosts: ['Example.com', 'example.com', 'other.example.com'] },
      PLAN_TIER,
    );

    expect(session.extraHosts.slice().sort()).toEqual(['example.com', 'other.example.com']);
  });

  it('reports no extra hosts for a session created without any', async () => {
    const db = createFakeDb();
    const { session } = await createCloudCodeSession(db, OWNER, createInput(0), PLAN_TIER);

    expect(session.extraHosts).toEqual([]);
  });

  it('reuses the session unchanged when a retried requestId repeats the same extra hosts', async () => {
    const db = createFakeDb();
    const first = await createCloudCodeSession(
      db,
      OWNER,
      { ...createInput(0), extraHosts: ['example.com'] },
      PLAN_TIER,
    );
    const second = await createCloudCodeSession(
      db,
      OWNER,
      { ...createInput(0), extraHosts: ['example.com'] },
      PLAN_TIER,
    );

    expect(second).toMatchObject({ session: { id: first.session.id }, reused: true });
    expect(db.rows).toHaveLength(1);
  });

  it('reuses the session when a retried requestId repeats the same hosts in a different order', async () => {
    const db = createFakeDb();
    const first = await createCloudCodeSession(
      db,
      OWNER,
      { ...createInput(0), extraHosts: ['a.example.com', 'b.example.com'] },
      PLAN_TIER,
    );
    const second = await createCloudCodeSession(
      db,
      OWNER,
      { ...createInput(0), extraHosts: ['b.example.com', 'a.example.com'] },
      PLAN_TIER,
    );

    expect(second).toMatchObject({ session: { id: first.session.id }, reused: true });
    expect(db.rows).toHaveLength(1);
  });

  it('rejects a reused requestId that changes the extra hosts, as a conflict rather than a silent no-op', async () => {
    const db = createFakeDb();
    await createCloudCodeSession(
      db,
      OWNER,
      { ...createInput(0), extraHosts: ['example.com'] },
      PLAN_TIER,
    );

    await expect(
      createCloudCodeSession(
        db,
        OWNER,
        { ...createInput(0), extraHosts: ['different.example.com'] },
        PLAN_TIER,
      ),
    ).rejects.toBeInstanceOf(CloudCodeConflictError);
    expect(db.rows).toHaveLength(1);
  });

  it('rejects a reused requestId that drops a previously requested extra host', async () => {
    const db = createFakeDb();
    await createCloudCodeSession(
      db,
      OWNER,
      { ...createInput(0), extraHosts: ['example.com'] },
      PLAN_TIER,
    );

    await expect(
      createCloudCodeSession(db, OWNER, { ...createInput(0), extraHosts: [] }, PLAN_TIER),
    ).rejects.toBeInstanceOf(CloudCodeConflictError);
  });
});

describe('createCloudCodeSession codex proxy bootstrap', () => {
  const originalAppUrl = process.env['NEXT_PUBLIC_APP_URL'];
  let writeFile: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env['NEXT_PUBLIC_APP_URL'] = 'https://app.agiworkforce.test';
    writeFile = vi.fn(async () => ({ ok: true, output: '' }));
    vi.mocked(getE2BExecutor).mockResolvedValue({
      runCommand: vi.fn(async () => ({ ok: true, stdout: '', stderr: '', exitCode: 0 })),
      writeFile,
      pause: vi.fn(async () => {}),
      dispose: vi.fn(async () => {}),
    } as unknown as Awaited<ReturnType<typeof getE2BExecutor>>);
  });

  afterEach(() => {
    if (originalAppUrl === undefined) delete process.env['NEXT_PUBLIC_APP_URL'];
    else process.env['NEXT_PUBLIC_APP_URL'] = originalAppUrl;
  });

  it('writes a codex config.toml pointing at the session proxy root and the credential env var, once at creation', async () => {
    const db = createFakeDb();
    const { session } = await createCloudCodeSession(
      db,
      OWNER,
      { ...createInput(0), runtimeId: 'codex' },
      PLAN_TIER,
    );

    expect(writeFile).toHaveBeenCalledTimes(1);
    const call = writeFile.mock.calls[0]![0] as { path: string; content: string };
    expect(call.path).toBe('/home/user/.codex/config.toml');
    expect(call.content).toContain(
      `base_url = "https://app.agiworkforce.test/api/code/sessions/${session.id}/provider-proxy"`,
    );
    expect(call.content).toContain('env_key = "CODEX_API_KEY"');
    expect(call.content).toContain('wire_api = "responses"');
  });

  it('does not write a config file for claude, which the proxy covers through an env var instead', async () => {
    const db = createFakeDb();
    await createCloudCodeSession(db, OWNER, { ...createInput(1), runtimeId: 'claude' }, PLAN_TIER);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('does not write a config file for a harness the proxy does not cover at all', async () => {
    const db = createFakeDb();
    await createCloudCodeSession(db, OWNER, { ...createInput(2), runtimeId: 'droid' }, PLAN_TIER);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('skips the config file once the caller brings an explicit harness credential', async () => {
    const db = createFakeDb();
    await createCloudCodeSession(
      db,
      OWNER,
      { ...createInput(3), runtimeId: 'codex', harnessCredential: 'sk-user-openai-key' },
      PLAN_TIER,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe('cloud code session run lease', () => {
  beforeEach(() => {
    vi.mocked(getE2BExecutor).mockResolvedValue({
      runCommand: vi.fn(async () => ({ ok: true, stdout: 'out', stderr: '', exitCode: 0 })),
      pause: vi.fn(async () => {}),
      dispose: vi.fn(async () => {}),
    } as unknown as Awaited<ReturnType<typeof getE2BExecutor>>);
  });

  async function readySession(db: FakeDb): Promise<string> {
    const { session } = await createCloudCodeSession(db, OWNER, createInput(0), PLAN_TIER);
    expect(session.state).toBe('ready');
    return session.id;
  }

  function storedRow(db: FakeDb, sessionId: string): StoredRow {
    const row = db.rows.find((candidate) => candidate.id === sessionId);
    if (!row) throw new Error(`No fake session row for ${sessionId}`);
    return row;
  }

  it('outlives the longest turn the platform will let run', () => {
    // WEB-CODE-RUN-LEASE-SHORTER-THAN-TURN-01. The agent and approvals routes
    // declare maxDuration = 800 and the other session routes 600; the agent
    // turn budget sits under the first. The lease clock starts at claim time,
    // strictly after the request began, so a TTL past every holder's platform
    // kill point, plus the margin, means a live turn can never lose its session
    // to a second claimant such as opening Changes.
    const longestHolderMs = Math.max(
      CLOUD_CODE_ROUTE_FUNCTION_LIMIT_MS,
      CLOUD_CODE_SESSION_ROUTE_FUNCTION_LIMIT_MS,
      CLOUD_CODE_AGENT_TURN_SANDBOX_HOLD_MS,
    );
    expect(CLOUD_CODE_RUN_LEASE_SECONDS * 1_000).toBeGreaterThanOrEqual(
      longestHolderMs + CLOUD_CODE_RUN_LEASE_MARGIN_SECONDS * 1_000,
    );
    expect(CLOUD_CODE_AGENT_TURN_BUDGET_MS).toBeLessThan(CLOUD_CODE_RUN_LEASE_SECONDS * 1_000);
  });

  it('records a bounded lease when a run claims a ready session', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);

    const claim = await claimCloudCodeSessionForRun(db, OWNER, sessionId);

    expect(claim).not.toBeNull();
    expect(claim?.session.state).toBe('running');
    const row = storedRow(db, sessionId);
    expect(row.run_lease_token).toBe(claim?.leaseToken);
    expect(Date.parse(String(row.run_lease_expires_at))).toBeGreaterThan(Date.now());
  });

  it('refuses a second claim while the lease is still live', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    const first = await claimCloudCodeSessionForRun(db, OWNER, sessionId);

    const second = await claimCloudCodeSessionForRun(db, OWNER, sessionId);

    expect(second).toBeNull();
    expect(storedRow(db, sessionId).run_lease_token).toBe(first?.leaseToken);
  });

  it('reclaims a session whose holder was killed before it could release', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    const killed = await claimCloudCodeSessionForRun(db, OWNER, sessionId);
    // The run is SIGKILLed here: no release, no state change, lease left behind.
    db.expireLease(sessionId);

    const reclaimed = await claimCloudCodeSessionForRun(db, OWNER, sessionId);

    expect(reclaimed).not.toBeNull();
    expect(reclaimed?.leaseToken).not.toBe(killed?.leaseToken);
    expect(storedRow(db, sessionId).run_lease_token).toBe(reclaimed?.leaseToken);
  });

  it('returns the session to ready when its holder releases it', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    const claim = await claimCloudCodeSessionForRun(db, OWNER, sessionId);

    const released = await releaseCloudCodeSessionAfterRun(
      db,
      OWNER,
      sessionId,
      String(claim?.leaseToken),
    );

    expect(released?.state).toBe('ready');
    const row = storedRow(db, sessionId);
    expect(row.run_lease_token).toBeNull();
    expect(row.run_lease_expires_at).toBeNull();
  });

  it('ignores a release from a run whose lease was already reclaimed', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    const stale = await claimCloudCodeSessionForRun(db, OWNER, sessionId);
    db.expireLease(sessionId);
    const current = await claimCloudCodeSessionForRun(db, OWNER, sessionId);

    // The killed run somehow survives and reaches its `finally`.
    const released = await releaseCloudCodeSessionAfterRun(
      db,
      OWNER,
      sessionId,
      String(stale?.leaseToken),
    );

    expect(released).toBeNull();
    const row = storedRow(db, sessionId);
    expect(row.state).toBe('running');
    expect(row.run_lease_token).toBe(current?.leaseToken);
  });

  it('refuses commands and commits on an existing session once the plan no longer includes Code', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    const executorCalls = vi.mocked(getE2BExecutor).mock.calls.length;

    await expect(runCloudCodeCommand(db, OWNER, sessionId, 'ls', 'free')).rejects.toBeInstanceOf(
      CloudCodeLimitError,
    );
    await expect(
      commitAndPushCloudCodeSession(db, OWNER, sessionId, 'free', 'fix things'),
    ).rejects.toBeInstanceOf(CloudCodeLimitError);

    expect(vi.mocked(getE2BExecutor).mock.calls.length).toBe(executorCalls);
    expect(storedRow(db, sessionId).run_lease_token).toBeNull();
  });

  it('runs a command on a session wedged by a killed turn instead of reporting it busy', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    await claimCloudCodeSessionForRun(db, OWNER, sessionId);
    db.expireLease(sessionId);

    const result = await runCloudCodeCommand(db, OWNER, sessionId, 'ls', PLAN_TIER);

    expect(result.session.state).toBe('ready');
    expect(result.terminalEntry.stdout).toBe('out');
    const row = storedRow(db, sessionId);
    expect(row.run_lease_token).toBeNull();
  });

  it('holds a command sandbox only as long as a Code session route can run', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    const startedMs = Date.now();

    await runCloudCodeCommand(db, OWNER, sessionId, 'ls', PLAN_TIER);

    const endedMs = Date.now();
    const { releaseByMs } = vi.mocked(getE2BExecutor).mock.calls.at(-1)![0] as {
      releaseByMs: number;
    };
    expect(releaseByMs).toBeGreaterThanOrEqual(
      startedMs + CLOUD_CODE_SESSION_ROUTE_FUNCTION_LIMIT_MS,
    );
    expect(releaseByMs).toBeLessThanOrEqual(endedMs + CLOUD_CODE_SESSION_ROUTE_FUNCTION_LIMIT_MS);
  });

  it('still reports a session busy while another run holds a live lease', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    await claimCloudCodeSessionForRun(db, OWNER, sessionId);

    await expect(runCloudCodeCommand(db, OWNER, sessionId, 'ls', PLAN_TIER)).rejects.toThrow(
      new CloudCodeConflictError('Code session is busy; wait and try again'),
    );
  });
});

const REPO_URL = 'https://github.com/acme/widgets.git';

function repoInput(index: number): CreateCloudCodeSessionInput {
  return {
    requestId: `request-repo-${index}`,
    title: `Repo session ${index}`,
    networkAccess: 'trusted',
    repositoryUrl: REPO_URL,
  } as CreateCloudCodeSessionInput;
}

/** Lines GitHub sends, as git shows them: prefixed, and padded when stderr is not a terminal. */
function remoteLines(...lines: string[]): string {
  return lines.map((line) => `remote: ${line}        `).join('\n');
}

const FAILED_TO_PUSH = "error: failed to push some refs to 'https://github.com/acme/widgets.git'";
const REJECTED_BEHIND = [
  'To https://github.com/acme/widgets.git',
  ' ! [rejected]        agi/fix -> agi/fix (non-fast-forward)',
  FAILED_TO_PUSH,
  'hint: Updates were rejected because the tip of your current branch is behind',
  'hint: its remote counterpart. If you want to integrate the remote changes,',
  "hint: use 'git pull' before pushing again.",
].join('\n');
const PUSH_PROTECTED =
  remoteLines(
    'error: GH006: Protected branch update failed for refs/heads/main.',
    'error: Changes must be made through a pull request.',
  ) +
  '\nTo https://github.com/acme/widgets.git\n ! [remote rejected] main -> main (protected branch hook declined)\n' +
  FAILED_TO_PUSH;
const PUSH_AUTHENTICATION_FAILED =
  "remote: Invalid username or password.\nfatal: Authentication failed for 'https://github.com/acme/widgets.git/'";
const PUSH_FORBIDDEN =
  "remote: Permission to acme/widgets.git denied to agi-workforce[bot].\nfatal: unable to access 'https://github.com/acme/widgets.git/': The requested URL returned error: 403";
const CLONE_REPOSITORY_NOT_FOUND =
  "Cloning into '/home/user/widgets'...\nremote: Repository not found.\nfatal: repository 'https://github.com/acme/widgets.git/' not found";
const NETWORK_UNREACHABLE =
  "fatal: unable to access 'https://github.com/acme/widgets.git/': Could not resolve host: github.com";

/** What the runtime returns for a git command that exited on its own (runtime.ts commandResult). */
function gitExit(stderr: string, exitCode: number) {
  return {
    ok: false,
    output: stderr || '(no output)',
    stdout: '',
    stderr,
    error: `exit status ${exitCode}`,
    exitCode,
  };
}

function gitExecutor() {
  return {
    runCommand: vi.fn(async () => ({ ok: true, stdout: '', stderr: '', exitCode: 0 })),
    git: {
      clone: vi.fn(async (_input: Record<string, unknown>): Promise<CommandExecutionResult> => ({
        ok: true,
        output: '',
        stdout: '',
        stderr: '',
        exitCode: 0,
      })),
      currentBranch: vi.fn(async (_input: { path: string }) => ({
        ok: true,
        output: 'main',
        stdout: 'main\n',
        stderr: '',
        exitCode: 0,
      })),
      createBranch: vi.fn(async (_input: { path: string; branch: string }) => ({
        ok: true,
        output: '',
        stdout: '',
        stderr: '',
        exitCode: 0,
      })),
      add: vi.fn(async () => ({ ok: true, output: '', stdout: '', stderr: '', exitCode: 0 })),
      status: vi.fn(async () => ({ ok: true, output: '', stdout: '', stderr: '', exitCode: 0 })),
      diff: vi.fn(async () => ({ ok: true, output: '', stdout: '', stderr: '', exitCode: 0 })),
      commit: vi.fn(async () => ({ ok: true, output: '', stdout: '', stderr: '', exitCode: 0 })),
      push: vi.fn(async (): Promise<CommandExecutionResult> => ({
        ok: true,
        output: 'pushed',
        stdout: 'pushed',
        stderr: '',
        exitCode: 0,
      })),
    },
    pause: vi.fn(async () => {}),
    dispose: vi.fn(async () => {}),
  };
}

describe('cloud code session GitHub App credentials', () => {
  beforeEach(() => {
    vi.mocked(getUserGithubInstallations).mockResolvedValue([]);
  });

  it('clones with the connected GitHub App installation token', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 42,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: null,
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('installation-token');

    await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER);

    expect(executor.git.clone).toHaveBeenCalledWith(
      expect.objectContaining({
        url: REPO_URL,
        username: 'x-access-token',
        password: 'installation-token',
      }),
    );
  });

  it('mints a clone credential narrowed to this repository and to read', async () => {
    // WEB-SEC-SCAN-2026-09-09-F35: the git helper materialises this credential
    // inside the sandbox, which runs repository code and model-directed
    // commands. An unscoped installation token there is write access to every
    // repository the installation covers, reachable over the sandbox's own
    // allowlisted egress to github.com.
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 42,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: null,
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('installation-token');

    await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER);

    expect(getInstallationAccessToken).toHaveBeenCalledWith(42, {
      repositories: ['widgets'],
      permissions: { contents: 'read' },
    });
  });

  it('refuses to clone a repository the linking account never proved it can reach', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 42,
        login: 'acme',
        verifiedRepositories: ['acme/public-docs'],
        writableRepositories: null,
      },
    ]);

    await expect(createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER)).rejects.toBeInstanceOf(
      CloudCodeValidationError,
    );
    expect(getInstallationAccessToken).not.toHaveBeenCalled();
  });

  it('clones anonymously when no installation covers the repository owner', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    vi.mocked(getUserGithubInstallations).mockResolvedValue([]);

    await createCloudCodeSession(db, OWNER, repoInput(1), PLAN_TIER);

    const call = executor.git.clone.mock.calls[0]![0] as Record<string, unknown>;
    expect(call['username']).toBeUndefined();
    expect(call['password']).toBeUndefined();
  });

  it('clones another owner’s repository anonymously when the user has one installation', async () => {
    // A single linked installation covers only its own account's repositories, so a
    // public repository pasted by URL must not be judged against it and refused.
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 42,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: null,
      },
    ]);
    const input = {
      ...repoInput(2),
      repositoryUrl: 'https://github.com/octocat/hello-world',
    } as CreateCloudCodeSessionInput;

    await createCloudCodeSession(db, OWNER, input, PLAN_TIER);

    expect(getInstallationAccessToken).not.toHaveBeenCalled();
    const call = executor.git.clone.mock.calls[0]![0] as Record<string, unknown>;
    expect(call['url']).toBe('https://github.com/octocat/hello-world.git');
    expect(call['username']).toBeUndefined();
    expect(call['password']).toBeUndefined();
  });

  it('uses the installation that proved access to the repository when its login differs', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 42,
        login: 'acme-old-name',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: null,
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('installation-token');

    await createCloudCodeSession(db, OWNER, repoInput(3), PLAN_TIER);

    expect(getInstallationAccessToken).toHaveBeenCalledWith(42, {
      repositories: ['widgets'],
      permissions: { contents: 'read' },
    });
  });
});

describe('a clone credential GitHub refuses', () => {
  const INSTALLATION = {
    installationId: 42,
    login: 'acme',
    verifiedRepositories: ['acme/widgets'],
    writableRepositories: null,
  };

  beforeEach(() => {
    vi.mocked(getUserGithubInstallations).mockResolvedValue([INSTALLATION]);
    vi.mocked(readPublicRepositoryToken).mockReset().mockResolvedValue(null);
  });

  function refusal() {
    return new GitHubInstallationAccessError(422, 'token', {
      message: 'The permissions requested are not granted to this installation.',
    });
  }

  it('is answered before a sandbox or a session row exists, with the access the reader can fix', async () => {
    const db = createFakeDb();
    vi.mocked(getInstallationAccessToken).mockRejectedValue(refusal());
    vi.mocked(getE2BExecutor).mockClear();

    const failure = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(CloudCodeGithubAccessError);
    expect((failure as CloudCodeGithubAccessError).message).toBe(
      "GitHub has not given AGI access to read widgets. Review the AGI app's access on GitHub.",
    );
    expect((failure as CloudCodeGithubAccessError).reason).toBe(
      GITHUB_ACCESS_REVIEW_REQUIRED_REASON,
    );
    expect(db.rows).toHaveLength(0);
    expect(getE2BExecutor).not.toHaveBeenCalled();
  });

  function appLacksContents() {
    return new GitHubInstallationAccessError(422, 'token', {
      message: 'The permissions requested are not granted to this installation.',
      permissionGap: 'app',
    });
  }

  it('clones a public repository with no credential when the App cannot grant contents', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    vi.mocked(getInstallationAccessToken).mockRejectedValue(appLacksContents());
    vi.mocked(readPublicRepositoryToken).mockResolvedValue('ghs_metadata');

    const opened = await createCloudCodeSession(
      db,
      OWNER,
      { ...repoInput(0), installationId: 42 } as CreateCloudCodeSessionInput,
      PLAN_TIER,
    );

    expect(opened.session.state).toBe('ready');
    expect(readPublicRepositoryToken).toHaveBeenCalledWith(42, 'acme', 'widgets');
    const call = executor.git.clone.mock.calls[0]![0] as Record<string, unknown>;
    expect(call['password']).toBeUndefined();
    expect(call['username']).toBeUndefined();
  });

  it('says private repositories are not open right now, with nothing to click, when the App lacks contents', async () => {
    const db = createFakeDb();
    vi.mocked(getInstallationAccessToken).mockRejectedValue(appLacksContents());
    vi.mocked(readPublicRepositoryToken).mockResolvedValue(null);
    vi.mocked(getE2BExecutor).mockClear();

    const failure = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(CloudCodeGithubAccessError);
    expect((failure as CloudCodeGithubAccessError).message).toBe(
      "AGI Code can't open private repositories right now. Public repositories work.",
    );
    expect((failure as CloudCodeGithubAccessError).reason).toBe(
      GITHUB_APP_ACCESS_UNAVAILABLE_REASON,
    );
    expect(db.rows).toHaveLength(0);
    expect(getE2BExecutor).not.toHaveBeenCalled();
  });

  it('does not try the public fallback for a refusal that is not a permission gap', async () => {
    const db = createFakeDb();
    vi.mocked(getInstallationAccessToken).mockRejectedValue(
      new GitHubInstallationAccessError(403, 'token'),
    );
    vi.mocked(readPublicRepositoryToken).mockClear();

    await expect(createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER)).rejects.toBeInstanceOf(
      CloudCodeGithubAccessError,
    );
    expect(readPublicRepositoryToken).not.toHaveBeenCalled();
  });

  it('opens no second session when the request that opened one is sent again', async () => {
    const db = createFakeDb();
    vi.mocked(getE2BExecutor).mockResolvedValue(
      gitExecutor() as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    vi.mocked(getInstallationAccessToken).mockReset().mockResolvedValue('installation-token');
    const first = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER);

    vi.mocked(getInstallationAccessToken).mockRejectedValue(refusal());
    const again = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER);

    expect(again.reused).toBe(true);
    expect(again.session.id).toBe(first.session.id);
    expect(db.rows).toHaveLength(1);
    expect(getInstallationAccessToken).toHaveBeenCalledTimes(1);
  });

  it('is a retryable outage, not a refusal, when GitHub does not answer at all', async () => {
    const db = createFakeDb();
    vi.mocked(getInstallationAccessToken).mockRejectedValue(new Error('fetch failed: ETIMEDOUT'));

    const failure = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(CloudCodeUnavailableError);
    expect((failure as CloudCodeUnavailableError).userSafe).toBe(true);
    expect((failure as Error).message).not.toContain('ETIMEDOUT');
    expect(db.rows).toHaveLength(0);
  });

  it('is the same typed refusal when a push needs the credential', async () => {
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      { ...INSTALLATION, writableRepositories: ['acme/widgets'] },
    ]);
    vi.mocked(getInstallationAccessToken).mockRejectedValue(refusal());
    const db = createFakeDb();
    vi.mocked(getInstallationAccessToken).mockResolvedValueOnce('clone-token');
    vi.mocked(getE2BExecutor).mockResolvedValue(
      gitExecutor() as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    const { session } = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER);

    const failure = await commitAndPushCloudCodeSession(
      db,
      OWNER,
      session.id,
      PLAN_TIER,
      'message',
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(CloudCodeGithubAccessError);
    expect((failure as Error).message).toContain('access to change widgets');
  });
});

describe('what a failed provisioning leaves on the session', () => {
  beforeEach(() => {
    vi.mocked(getUserGithubInstallations).mockResolvedValue([]);
  });

  it('names the slot to free when the sandboxes of the plan are all in use', async () => {
    const db = createFakeDb();
    vi.mocked(getE2BExecutor).mockImplementationOnce(async (_scope, onUnavailable) => {
      onUnavailable?.('no-capacity');
      return null;
    });

    const failure = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(CloudCodeLimitError);
    expect((failure as Error).message).toBe(
      "Your plan's cloud sandboxes are all in use. Close a Code session you have finished with, then try again.",
    );
  });

  it('opens a new session when the same request is sent again after a slot was freed', async () => {
    const db = createFakeDb();
    vi.mocked(getE2BExecutor).mockImplementationOnce(async (_scope, onUnavailable) => {
      onUnavailable?.('no-capacity');
      return null;
    });
    await expect(createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER)).rejects.toBeInstanceOf(
      CloudCodeLimitError,
    );
    expect(db.rows).toEqual([]);

    vi.mocked(getE2BExecutor).mockResolvedValue(
      gitExecutor() as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    const retried = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER);

    expect(retried.reused).toBe(false);
    expect(retried.session.state).toBe('ready');
  });

  it('stores a sentence for the reader and keeps what a driver said out of it', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const driverText = 'connect ECONNRESET 10.0.0.7:443 at TLSSocket (/srv/app/node_modules/x.js)';
    executor.git.clone.mockRejectedValue(new Error(driverText));
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );

    const failure = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER).catch(
      (error: unknown) => error,
    );

    expect(db.rows[0]?.state).toBe('failed');
    expect(db.rows[0]?.last_error).toBe(CLOUD_CODE_PROVISIONING_FAILED_MESSAGE);
    expect(failure).toBeInstanceOf(CloudCodeUnavailableError);
    expect((failure as CloudCodeUnavailableError).message).toBe(
      CLOUD_CODE_PROVISIONING_FAILED_MESSAGE,
    );
    expect((failure as CloudCodeUnavailableError).userSafe).toBe(true);
  });

  it('keeps the written cause of a git step failure and delivers it', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    executor.git.clone.mockResolvedValue({
      ok: false,
      output: '',
      stdout: '',
      stderr: CLONE_REPOSITORY_NOT_FOUND,
      error: 'exit status 128',
      exitCode: 128,
    });
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );

    const failure = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER).catch(
      (error: unknown) => error,
    );

    expect(String(db.rows[0]?.last_error)).toMatch(
      /^Repository setup failed\. The repository could not be found/,
    );
    expect((failure as CloudCodeUnavailableError).userSafe).toBe(true);
    expect((failure as Error).message).toBe(db.rows[0]?.last_error);
  });
});

describe('commitAndPushCloudCodeSession', () => {
  async function readySession(
    db: FakeDb,
    executor: ReturnType<typeof gitExecutor>,
  ): Promise<string> {
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    const { session } = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER);
    expect(session.state).toBe('ready');
    return session.id;
  }

  it('refuses to push when no GitHub installation can authenticate the remote', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getUserGithubInstallations).mockResolvedValue([]);
    const sessionId = await readySession(db, executor);

    await expect(
      commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix things'),
    ).rejects.toBeInstanceOf(CloudCodeValidationError);
    expect(executor.git.push).not.toHaveBeenCalled();
  });

  it('mints a push credential narrowed to this repository and to write', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 7,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: ['acme/widgets'],
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('push-token');
    const sessionId = await readySession(db, executor);

    await commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix things');

    expect(getInstallationAccessToken).toHaveBeenCalledWith(7, {
      repositories: ['widgets'],
      permissions: { contents: 'write' },
    });
  });

  it('asks to reconnect GitHub, minting and pushing nothing, for a link that never recorded what it can push to', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 7,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: ['acme/widgets'],
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('clone-token');
    const sessionId = await readySession(db, executor);
    vi.mocked(getInstallationAccessToken).mockClear();
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 7,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: null,
      },
    ]);

    const failure = await commitAndPushCloudCodeSession(
      db,
      OWNER,
      sessionId,
      PLAN_TIER,
      'fix things',
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(CloudCodeValidationError);
    expect(failure).toMatchObject({
      reason: 'github_reconnect_required',
      message: expect.stringMatching(/^Reconnect GitHub to push or open pull requests/),
    });
    expect(getInstallationAccessToken).not.toHaveBeenCalled();
    expect(executor.git.commit).not.toHaveBeenCalled();
    expect(executor.git.push).not.toHaveBeenCalled();
  });

  it('refuses to push a repository the linking account can see but not push to', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 7,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: [],
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('clone-token');
    const sessionId = await readySession(db, executor);
    vi.mocked(getInstallationAccessToken).mockClear();

    await expect(
      commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix things'),
    ).rejects.toThrow(/Your GitHub account cannot push to acme\/widgets/);
    expect(getInstallationAccessToken).not.toHaveBeenCalled();
    expect(executor.git.push).not.toHaveBeenCalled();
  });

  it('stages, commits and pushes through the authenticated remote', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(executor.git.status).mockResolvedValue({
      ok: true,
      output: '',
      stdout: ' M src/app.ts\n',
      stderr: '',
      exitCode: 0,
    });
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 7,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: ['acme/widgets'],
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('push-token');
    const sessionId = await readySession(db, executor);

    const result = await commitAndPushCloudCodeSession(
      db,
      OWNER,
      sessionId,
      PLAN_TIER,
      'fix things',
    );

    expect(executor.git.add).toHaveBeenCalledWith(expect.objectContaining({ all: true }));
    expect(executor.git.commit).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'fix things' }),
    );
    expect(executor.git.push).toHaveBeenCalledWith(
      expect.objectContaining({ username: 'x-access-token', password: 'push-token' }),
    );
    expect(result.session.state).toBe('ready');
    expect(result.push.stdout).toBe('pushed');
  });

  it('commits only the chosen files and leaves a file already in the index out of the commit', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(executor.git.status).mockResolvedValue({
      ok: true,
      output: '',
      stdout: ' M src/a.ts\nM  src/b.ts\n',
      stderr: '',
      exitCode: 0,
    });
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 7,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: ['acme/widgets'],
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('push-token');
    const sessionId = await readySession(db, executor);

    await commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix things', [
      'src/a.ts',
    ]);

    expect(executor.git.add).toHaveBeenCalledWith({
      path: expect.any(String),
      files: ['src/a.ts'],
    });
    expect(executor.git.commit).toHaveBeenCalledWith({
      path: expect.any(String),
      message: 'fix things',
      only: ['src/a.ts'],
    });
  });

  it('commits both sides of a chosen rename and nothing else', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(executor.git.status).mockResolvedValue({
      ok: true,
      output: '',
      stdout: 'R  src/old.ts -> src/new.ts\nM  src/b.ts\n',
      stderr: '',
      exitCode: 0,
    });
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 7,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: ['acme/widgets'],
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('push-token');
    const sessionId = await readySession(db, executor);

    await commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'move it', ['src/new.ts']);

    expect(executor.git.commit).toHaveBeenCalledWith({
      path: expect.any(String),
      message: 'move it',
      only: ['src/old.ts', 'src/new.ts'],
    });
  });

  it('records the branch the clone checked out as the base the work is measured against', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getUserGithubInstallations).mockResolvedValue([]);
    const sessionId = await readySession(db, executor);

    const session = await getCloudCodeSession(db, OWNER, sessionId);
    expect(session.baseBranch).toBe('main');
    // Asked before the working branch is created, or HEAD would already be it.
    const askedAt = executor.git.currentBranch.mock.invocationCallOrder[0] ?? 0;
    const branchedAt = executor.git.createBranch.mock.invocationCallOrder[0] ?? 0;
    expect(askedAt).toBeLessThan(branchedAt);
  });

  it('falls back to the requested ref when git cannot name the checked-out branch', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    executor.git.currentBranch = vi.fn(async () => ({
      ok: true,
      output: 'HEAD',
      stdout: 'HEAD\n',
      stderr: '',
      exitCode: 0,
    })) as never;
    vi.mocked(getUserGithubInstallations).mockResolvedValue([]);
    const sessionId = await readySession(db, executor);

    const session = await getCloudCodeSession(db, OWNER, sessionId);
    expect(session.baseBranch).toBeNull();
  });

  it('works on a branch of its own and pushes that branch, never the base', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 7,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: ['acme/widgets'],
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('push-token');
    const sessionId = await readySession(db, executor);

    const workingBranch = executor.git.createBranch.mock.calls[0]![0].branch;
    expect(workingBranch.startsWith('agi/')).toBe(true);

    const result = await commitAndPushCloudCodeSession(
      db,
      OWNER,
      sessionId,
      PLAN_TIER,
      'fix things',
    );

    expect(result.session.workingBranch).toBe(workingBranch);
    expect(executor.git.push).toHaveBeenCalledWith(
      expect.objectContaining({ branch: workingBranch }),
    );
  });

  it('rejects an empty commit message', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 7,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: ['acme/widgets'],
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('push-token');
    const sessionId = await readySession(db, executor);

    await expect(
      commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, '  '),
    ).rejects.toBeInstanceOf(CloudCodeValidationError);
    expect(executor.git.add).not.toHaveBeenCalled();
  });
});

describe('commitFileAndPushCloudCodeSession', () => {
  async function pushableSession(
    db: FakeDb,
    executor: ReturnType<typeof gitExecutor>,
  ): Promise<string> {
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 7,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: ['acme/widgets'],
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('push-token');
    const { session } = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER);
    return session.id;
  }

  it('commits only the named file and pushes that commit', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const sessionId = await pushableSession(db, executor);

    const push = await commitFileAndPushCloudCodeSession(
      db,
      OWNER,
      sessionId,
      PLAN_TIER,
      'fix: sql injection',
      'src/api/users.ts',
    );

    expect(executor.git.add).not.toHaveBeenCalled();
    expect(executor.git.commit).toHaveBeenCalledWith({
      path: expect.any(String),
      message: 'fix: sql injection',
      only: ['src/api/users.ts'],
    });
    expect(executor.git.push).toHaveBeenCalledWith(
      expect.objectContaining({ username: 'x-access-token', password: 'push-token' }),
    );
    expect(push.stdout).toBe('pushed');
    expect(db.rows.find((row) => row.id === sessionId)?.state).toBe('ready');
  });

  it('refuses before committing when the branch already has unpushed commits', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const sessionId = await pushableSession(db, executor);
    executor.runCommand.mockImplementation(async (input?: unknown) => {
      const { command } = input as { command: string };
      return command.startsWith('git rev-list')
        ? { ok: true, stdout: `${'c'.repeat(40)}\n`, stderr: '', exitCode: 0 }
        : { ok: true, stdout: '', stderr: '', exitCode: 0 };
    });

    await expect(
      commitFileAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix', 'src/a.ts'),
    ).rejects.toBeInstanceOf(CloudCodeConflictError);
    expect(executor.git.commit).not.toHaveBeenCalled();
    expect(executor.git.push).not.toHaveBeenCalled();
    expect(db.rows.find((row) => row.id === sessionId)?.state).toBe('ready');
  });

  it('keeps the session usable and the commit in place when GitHub rejects the push', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const sessionId = await pushableSession(db, executor);
    executor.git.push.mockResolvedValueOnce({
      ok: false,
      output: '',
      stdout: '',
      stderr: REJECTED_BEHIND,
      error: 'exit status 1',
      exitCode: 1,
    });

    await expect(
      commitFileAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix', 'src/a.ts'),
    ).rejects.toThrow('Push failed');
    expect(executor.git.commit).toHaveBeenCalledTimes(1);
    const row = db.rows.find((candidate) => candidate.id === sessionId);
    expect(row?.state).toBe('ready');
    expect(row?.run_lease_token).toBeNull();
  });
});

describe('commitAndPushCloudCodeSession after the shared push checks moved out', () => {
  it('still commits the whole index and keeps the session usable when GitHub rejects the push', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 7,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: ['acme/widgets'],
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('push-token');
    const { session } = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER);
    executor.git.status.mockResolvedValue({
      ok: true,
      output: '',
      stdout: ' M src/app.ts\n',
      stderr: '',
      exitCode: 0,
    });
    executor.git.push.mockResolvedValueOnce({
      ok: false,
      output: '',
      stdout: '',
      stderr: REJECTED_BEHIND,
      error: 'exit status 1',
      exitCode: 1,
    });

    await expect(
      commitAndPushCloudCodeSession(db, OWNER, session.id, PLAN_TIER, 'fix things'),
    ).rejects.toThrow('Push failed');
    expect(executor.git.commit).toHaveBeenCalledWith({
      path: expect.any(String),
      message: 'fix things',
    });
    expect(executor.runCommand).not.toHaveBeenCalledWith(
      expect.objectContaining({ command: expect.stringContaining('rev-list') }),
    );
    const row = db.rows.find((candidate) => candidate.id === session.id);
    expect(row?.state).toBe('ready');
    expect(row?.run_lease_token).toBeNull();
    expect(row?.last_error).toBeNull();
  });
});

describe('the branch a repository session works on', () => {
  beforeEach(() => {
    vi.mocked(getUserGithubInstallations).mockResolvedValue([]);
  });

  async function provision(db: FakeDb, executor: ReturnType<typeof gitExecutor>) {
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    return (await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER)).session;
  }

  it('is cut before any work, and never the ref the clone checked out', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const session = await provision(db, executor);

    const expected = cloudCodeWorkingBranchName(session.title, session.id);
    expect(executor.git.createBranch).toHaveBeenCalledWith({
      path: expect.any(String),
      branch: expected,
    });
    expect(expected).not.toBe('main');
  });

  it('stores the receipt on the session, so a later push knows where it belongs', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const session = await provision(db, executor);

    const row = db.rows.find((candidate) => candidate.id === session.id);
    expect(row?.working_branch).toBe(cloudCodeWorkingBranchName(session.title, session.id));
    expect(row?.base_branch).toBe('main');
    expect(session.workingBranch).toBe(row?.working_branch);
  });

  it('fails the session rather than working on the base branch when the name is taken', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    executor.git.createBranch.mockResolvedValue({
      ok: false,
      output: '',
      stdout: '',
      stderr: "fatal: a branch named 'agi/repo-session-0-abcdef12' already exists",
      exitCode: 128,
    });

    await expect(provision(db, executor)).rejects.toThrow('Working branch could not be created');

    const row = db.rows[0];
    expect(row?.state).toBe('failed');
    expect(row?.working_branch).toBeNull();
  });

  it('tells the reader which step failed and not what git printed', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const gitText =
      "Cloning into '/home/user/widgets'...\nfatal: unable to access 'https://github.com/acme/widgets.git/': Could not resolve host: github.com";
    executor.git.clone.mockResolvedValue({
      ok: false,
      output: gitText,
      stdout: '',
      stderr: gitText,
      error: 'exit status 128',
      exitCode: 128,
    });

    await expect(provision(db, executor)).rejects.toThrow('Repository setup failed');

    const row = db.rows[0];
    expect(String(row?.last_error)).toBe(
      'Repository setup failed. The repository host could not be reached. Try again in a moment.',
    );
    expect(String(row?.last_error)).not.toContain('fatal:');
    expect(String(row?.last_error)).not.toContain('github.com');
  });

  it('names the move that fixes each kind of git failure, and only from a closed set', () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      [PUSH_PROTECTED, 'branch_protected'],
      [REJECTED_BEHIND, 'branch_behind'],
      [CLONE_REPOSITORY_NOT_FOUND, 'repository_not_found'],
      ["fatal: Authentication failed for 'https://github.com/o/r.git/'", 'credentials'],
      [PUSH_FORBIDDEN, 'credentials'],
      [NETWORK_UNREACHABLE, 'network'],
      // GitHub's own words on a remote line name nothing without git's verdict line.
      [remoteLines('error: GH006: Protected branch update failed for refs/heads/main.'), 'unknown'],
      ['error: something git has never printed before', 'unknown'],
      ['', 'unknown'],
    ];
    for (const [output, kind] of cases) {
      expect(classifyGitFailure(output), output).toBe(kind);
    }
  });
});

describe('listCloudCodeNotebookFiles', () => {
  async function sessionWithFiles(listFiles: () => Promise<unknown>) {
    vi.mocked(getE2BExecutor).mockResolvedValue({
      listFiles: vi.fn(listFiles),
      runCommand: vi.fn(async () => ({ ok: true, stdout: '', stderr: '', exitCode: 0 })),
      pause: vi.fn(async () => {}),
      dispose: vi.fn(async () => {}),
    } as unknown as Awaited<ReturnType<typeof getE2BExecutor>>);
    const db = createFakeDb();
    const { session } = await createCloudCodeSession(db, OWNER, createInput(0), PLAN_TIER);
    return { db, sessionId: session.id };
  }

  it('reports an unavailable provider listing instead of an empty inventory, and frees the session', async () => {
    const { db, sessionId } = await sessionWithFiles(async () => null);

    await expect(
      listCloudCodeNotebookFiles(db, OWNER, sessionId, PLAN_TIER),
    ).rejects.toBeInstanceOf(CloudCodeUnavailableError);

    const session = await getCloudCodeSession(db, OWNER, sessionId);
    expect(session.state).toBe('ready');
  });

  it('lists a genuinely empty workspace as no files', async () => {
    const { db, sessionId } = await sessionWithFiles(async () => []);

    const result = await listCloudCodeNotebookFiles(db, OWNER, sessionId, PLAN_TIER);

    expect(result.files).toEqual([]);
  });

  it('lists files relative to the workspace and leaves directories out', async () => {
    const { db, sessionId } = await sessionWithFiles(async () => [
      { path: '/home/user/data.csv', name: 'data.csv', isDir: false, byteSize: 4 },
      { path: '/home/user/sub', name: 'sub', isDir: true, byteSize: 0 },
    ]);

    const result = await listCloudCodeNotebookFiles(db, OWNER, sessionId, PLAN_TIER);

    expect(result.files).toEqual([
      { path: 'data.csv', name: 'data.csv', isDir: false, byteSize: 4 },
    ]);
  });
});

describe('what a failed run leaves on the session', () => {
  // WEB-CODE-SESSION-RAW-LAST-ERROR-01: a run that failed after provisioning
  // stored the raw error text, and every surface showed it.
  const RAW =
    'error: FATAL: password authentication failed for user "neon" at /srv/app/node_modules/pg/lib/client.js:132';
  const INSTALLATION = {
    installationId: 7,
    login: 'acme',
    verifiedRepositories: ['acme/widgets'],
    writableRepositories: ['acme/widgets'],
  };

  beforeEach(() => {
    vi.mocked(getUserGithubInstallations).mockResolvedValue([INSTALLATION]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('installation-token');
    vi.mocked(logger.warn).mockClear();
  });

  async function readyRepositorySession(
    db: FakeDb,
    executor: ReturnType<typeof gitExecutor>,
  ): Promise<string> {
    vi.mocked(getE2BExecutor).mockResolvedValue(
      executor as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    const { session } = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER);
    expect(session.state).toBe('ready');
    return session.id;
  }

  function row(db: FakeDb, sessionId: string): StoredRow {
    const found = db.rows.find((candidate) => candidate.id === sessionId);
    if (!found) throw new Error(`No fake session row for ${sessionId}`);
    return found;
  }

  it('keeps the session, and logs the raw text with it, when a command threw', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const sessionId = await readyRepositorySession(db, executor);
    executor.runCommand.mockRejectedValue(new Error(RAW));

    await expect(runCloudCodeCommand(db, OWNER, sessionId, 'ls', PLAN_TIER)).rejects.toThrow(RAW);

    expect(row(db, sessionId)).toMatchObject({
      state: 'ready',
      last_error: null,
      run_lease_token: null,
    });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId,
        operation: 'terminal command',
        reason: expect.stringContaining('password authentication failed'),
      }),
      '[code] session operation failed; keeping the session',
    );
  });

  it('saves what a command printed without the characters its history columns refuse', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const sessionId = await readyRepositorySession(db, executor);
    executor.runCommand.mockResolvedValue({
      ok: true,
      stdout: 'a.ts\u0000b.ts\u0000',
      stderr: 'warn\u0000ing \ud800',
      exitCode: 0,
    });

    const ran = await runCloudCodeCommand(db, OWNER, sessionId, 'git ls-files -z', PLAN_TIER);

    expect(ran.terminalEntry).toMatchObject({ stdout: 'a.tsb.ts', stderr: 'warning \ufffd' });
  });

  it('keeps the session when a command ran but its history row could not be saved', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const sessionId = await readyRepositorySession(db, executor);
    executor.runCommand.mockResolvedValue({
      ok: true,
      stdout: 'done',
      stderr: '',
      exitCode: 0,
    });
    vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error(RAW));

    const failure = await runCloudCodeCommand(db, OWNER, sessionId, 'ls', PLAN_TIER).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(CloudCodeUnavailableError);
    expect(failure).toMatchObject({
      userSafe: true,
      message:
        'The command ran, but its output could not be saved. The session and its files are still here. Check the result before you run the command again.',
    });
    expect(row(db, sessionId).state).toBe('ready');

    await expect(
      runCloudCodeCommand(db, OWNER, sessionId, 'git status', PLAN_TIER),
    ).resolves.toMatchObject({ session: { state: 'ready' } });
  });

  it.each([
    [
      'a notebook cell',
      'runCode',
      (db: FakeDb, id: string) =>
        runCloudCodeNotebookCell(
          db,
          OWNER,
          id,
          { code: 'print(1)', language: 'python' },
          PLAN_TIER,
        ),
    ],
    [
      'a notebook upload',
      'writeFile',
      (db: FakeDb, id: string) =>
        writeCloudCodeNotebookFile(
          db,
          OWNER,
          id,
          'data.csv',
          Buffer.from('a,b').toString('base64'),
          PLAN_TIER,
        ),
    ],
    [
      'the notebook file list',
      'listFiles',
      (db: FakeDb, id: string) => listCloudCodeNotebookFiles(db, OWNER, id, PLAN_TIER),
    ],
    [
      'a notebook file read',
      'readFileBytes',
      (db: FakeDb, id: string) => readCloudCodeNotebookFile(db, OWNER, id, 'data.csv', PLAN_TIER),
    ],
  ])('keeps the session when %s failed on a sandbox still there', async (_label, method, run) => {
    const db = createFakeDb();
    const executor = { ...gitExecutor(), [method]: vi.fn().mockRejectedValue(new Error(RAW)) };
    const sessionId = await readyRepositorySession(
      db,
      executor as unknown as ReturnType<typeof gitExecutor>,
    );

    await expect(run(db, sessionId)).rejects.toThrow(RAW);

    expect(row(db, sessionId)).toMatchObject({
      state: 'ready',
      last_error: null,
      run_lease_token: null,
    });
  });

  // WEB-CODE-PUSH-REJECT-FAILS-SESSION-01: a push GitHub refuses for a reason the
  // reader can fix must leave the session open for that fix.
  it('delivers the written git step sentence and keeps the session open when a push is refused', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const sessionId = await readyRepositorySession(db, executor);
    executor.git.push.mockResolvedValue({
      ok: false,
      output: '',
      stdout: '',
      stderr: PUSH_PROTECTED,
      error: 'exit status 1',
      exitCode: 1,
    });

    const failure = await commitAndPushCloudCodeSession(
      db,
      OWNER,
      sessionId,
      PLAN_TIER,
      'fix things',
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(CloudCodeUnavailableError);
    expect((failure as CloudCodeUnavailableError).userSafe).toBe(true);
    expect((failure as Error).message).toBe(
      'Push failed. This branch is protected and does not take a direct push. Push to another branch and open a pull request.',
    );
    expect(row(db, sessionId).state).toBe('ready');
    expect(row(db, sessionId).last_error).toBeNull();
    expect(row(db, sessionId).run_lease_token).toBeNull();
  });

  it('reads git output, not the sandbox exit line, to name a branch that is behind', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const sessionId = await readyRepositorySession(db, executor);
    const refused = {
      ok: false,
      output: '',
      stdout: '',
      stderr:
        ' ! [rejected]        agi/fix -> agi/fix (fetch first)\nerror: failed to push some refs to the remote',
      error: 'exit status 1',
      exitCode: 1,
    };
    executor.git.push.mockResolvedValue(refused);

    await expect(
      commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix things'),
    ).rejects.toThrow(
      'Push failed. The remote branch has commits this session does not have. Ask the agent to pull them in, then push again.',
    );
    expect(row(db, sessionId).state).toBe('ready');
  });

  // A push always carries the installation credential, so the SDK reruns git
  // with it and rethrows git's own exit (withRemoteCredentials); the runtime
  // returns that exit's output and code unchanged (sandbox-command-failure.test
  // pins it). This is that result for a credential GitHub refused.
  it('keeps the session open when GitHub refuses the credential on a push', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const sessionId = await readyRepositorySession(db, executor);
    executor.git.push.mockResolvedValue(gitExit(PUSH_AUTHENTICATION_FAILED, 128));

    await expect(
      commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix things'),
    ).rejects.toThrow(
      'Push failed. GitHub did not accept the connection for this repository. Check that the GitHub app still has access to it, then try again.',
    );
    expect(row(db, sessionId).state).toBe('ready');
  });

  it.each([
    "[unavailable] sandbox ibx7 was not found: The sandbox was killed or reached its timeout. You can modify the sandbox timeout by passing 'timeoutMs' when starting the sandbox or calling '.setTimeout' on the sandbox with the desired timeout.",
    "[unavailable] stream ended: The sandbox could not be reached and its state is unknown, it may have been killed or reached its timeout, or the connection to it was lost. Check the sandbox state with 'Sandbox.getInfo()'.",
    'something the sandbox client has never said before',
  ])('keeps the session when the sandbox, not git, stopped the push: %s', async (said) => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const sessionId = await readyRepositorySession(db, executor);
    const lost = {
      ok: false,
      output: '(no output)',
      stdout: '',
      stderr: '',
      error: said,
      exitCode: 1,
    };
    executor.git.push.mockResolvedValue(lost);

    await expect(
      commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix things'),
    ).rejects.toThrow('Push failed');
    expect(row(db, sessionId).state).toBe('ready');
  });

  // GH-01: a failed git step names a cause only from git's own verdict line,
  // and only a cause that step can have; everything else gets the unspecific
  // sentence. Hook output, file names and branch names cannot steer it.
  const PUSH_UNSPECIFIC = 'Push failed. Try again. If it keeps failing, start a new session.';
  const PUSH_RULE =
    "Push failed. A rule on the repository declined this push. Check the repository's rules for this branch, then ask the agent to change the commits or push them to another branch.";
  const pushCases: ReadonlyArray<readonly [string, string, number, string]> = [
    [
      'push protection for a secret',
      remoteLines(
        'error: GH013: Repository rule violations found for refs/heads/agi/fix.',
        '',
        '- GITHUB PUSH PROTECTION',
        '  -----------------------------------------',
        '    Resolve the following violations before pushing again',
        '',
        '    - Push cannot contain secrets',
        '',
        '      -- GitHub Personal Access Token ----------------------',
        '        locations:',
        '          - commit: 8728dbe67',
        '            path: README.md:4',
      ) +
        '\nTo https://github.com/acme/widgets.git\n ! [remote rejected] agi/fix -> agi/fix (push declined due to repository rule violations)\n' +
        FAILED_TO_PUSH,
      1,
      PUSH_RULE,
    ],
    [
      'a file larger than GitHub takes',
      remoteLines(
        'error: Trace: 3b1f4c2d9e8a7b6c5d4e3f2a1b0c9d8e',
        'error: See https://gh.io/lfs for more information.',
        "error: File assets/model.bin is 123.45 MB; this exceeds GitHub's file size limit of 100.00 MB",
        'error: GH001: Large files detected. You may want to try Git Large File Storage - https://git-lfs.github.com.',
      ) +
        '\nTo https://github.com/acme/widgets.git\n ! [remote rejected] agi/fix -> agi/fix (pre-receive hook declined)\n' +
        FAILED_TO_PUSH,
      1,
      'Push failed. A file in these commits is larger than GitHub accepts. Ask the agent to take it out of the commits, or track it with Git LFS, then push again.',
    ],
    [
      'a ruleset that requires a pull request',
      remoteLines(
        'error: GH013: Repository rule violations found for refs/heads/main.',
        'Review all repository rules at https://github.com/acme/widgets/rules?ref=refs%2Fheads%2Fmain',
        '',
        '- Changes must be made through a pull request.',
        '',
      ) +
        '\nTo https://github.com/acme/widgets.git\n ! [remote rejected] main -> main (push declined due to repository rule violations)\n' +
        FAILED_TO_PUSH,
      1,
      PUSH_RULE,
    ],
    [
      'a pre-receive hook on a branch whose name carries GH006',
      remoteLines('always_reject.sh: failed with exit status 1', 'error: rejecting all pushes') +
        '\nTo https://github.com/acme/widgets.git\n ! [remote rejected] fix/GH006-x -> fix/GH006-x (pre-receive hook declined)\n' +
        FAILED_TO_PUSH,
      1,
      PUSH_RULE,
    ],
    [
      'a hook whose own words name other causes',
      remoteLines(
        'error: non-fast-forward pushes are not allowed: repository not found in the allow list',
        'fatal: Authentication failed for the policy service',
      ) +
        '\nTo https://github.com/acme/widgets.git\n ! [remote rejected] agi/fix -> agi/fix (pre-receive hook declined)\n' +
        FAILED_TO_PUSH,
      1,
      PUSH_RULE,
    ],
    [
      'a local pre-push hook whose own words name other causes',
      "sh: 1: lint-staged: not found\nfatal: repository 'https://github.com/acme/widgets.git/' not found\nhusky - pre-push hook exited with code 127 (error)\n" +
        FAILED_TO_PUSH,
      1,
      PUSH_UNSPECIFIC,
    ],
    [
      'a refusal reason GitHub documents nowhere',
      'To https://github.com/acme/widgets.git\n ! [remote rejected] agi/fix -> agi/fix (push declined due to secret scanning)\n' +
        FAILED_TO_PUSH,
      1,
      PUSH_UNSPECIFIC,
    ],
    [
      'a branch that is behind',
      REJECTED_BEHIND,
      1,
      'Push failed. The remote branch has commits this session does not have. Ask the agent to pull them in, then push again.',
    ],
    [
      'a protected branch',
      PUSH_PROTECTED,
      1,
      'Push failed. This branch is protected and does not take a direct push. Push to another branch and open a pull request.',
    ],
    [
      'a refused credential',
      PUSH_AUTHENTICATION_FAILED,
      128,
      'Push failed. GitHub did not accept the connection for this repository. Check that the GitHub app still has access to it, then try again.',
    ],
    [
      'a refused permission',
      PUSH_FORBIDDEN,
      128,
      'Push failed. GitHub did not accept the connection for this repository. Check that the GitHub app still has access to it, then try again.',
    ],
    [
      'a repository that is gone',
      "remote: Repository not found.\nfatal: repository 'https://github.com/acme/widgets.git/' not found",
      128,
      'Push failed. The repository could not be found with this connection. Check that it still exists and that the GitHub app can see it.',
    ],
    [
      'a host that cannot be reached',
      NETWORK_UNREACHABLE,
      128,
      'Push failed. The repository host could not be reached. Try again in a moment.',
    ],
  ];

  it.each(pushCases)(
    'names the cause of a push refused for %s and keeps the session open',
    async (_label, stderr, exitCode, sentence) => {
      const db = createFakeDb();
      const executor = gitExecutor();
      const sessionId = await readyRepositorySession(db, executor);
      executor.git.push.mockResolvedValue(gitExit(stderr, exitCode));

      const failure = await commitAndPushCloudCodeSession(
        db,
        OWNER,
        sessionId,
        PLAN_TIER,
        'fix things',
      ).catch((error: unknown) => error);

      expect((failure as Error).message).toBe(sentence);
      expect((failure as CloudCodeUnavailableError).userSafe).toBe(true);
      expect(row(db, sessionId).state).toBe('ready');
      expect(row(db, sessionId).last_error).toBeNull();
    },
  );

  it.each([
    [
      'a hook that is not installed',
      'sh: 1: lint-staged: not found\nhusky - pre-commit hook exited with code 127 (error)',
    ],
    [
      'a hook that ran git against the remote',
      "fatal: Authentication failed for 'https://github.com/acme/widgets.git/'\nhusky - pre-commit hook exited with code 128 (error)",
    ],
    ['a hook that printed a rejected line', ' ! [rejected]        main -> main (non-fast-forward)'],
  ])('gives a commit stopped by %s no remote cause', async (_label, stderr) => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const sessionId = await readyRepositorySession(db, executor);
    executor.git.status.mockResolvedValue({
      ok: true,
      output: ' M src/app.ts',
      stdout: ' M src/app.ts\n',
      stderr: '',
      exitCode: 0,
    });
    executor.git.commit.mockResolvedValue(gitExit(stderr, 1));

    await expect(
      commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix things'),
    ).rejects.toThrow(/^Commit failed\. Try again\. If it keeps failing, start a new session\.$/);
    expect(executor.git.push).not.toHaveBeenCalled();
    // Git answered, so the sandbox still works and the work stays in the session.
    expect(row(db, sessionId).state).toBe('ready');
  });

  it('keeps the session, and no driver text on it, when a push step throws', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const sessionId = await readyRepositorySession(db, executor);
    executor.git.status.mockRejectedValue(new Error(RAW));

    await expect(
      commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix things'),
    ).rejects.toThrow(RAW);

    expect(row(db, sessionId).state).toBe('ready');
    expect(row(db, sessionId).last_error).toBeNull();
  });

  it('shows a row written before the set as the generic sentence, and a sentence of the set as itself', async () => {
    const db = createFakeDb();
    const executor = gitExecutor();
    const sessionId = await readyRepositorySession(db, executor);
    const stored = row(db, sessionId);
    stored.state = 'failed';

    stored.last_error = `Sandbox exited: ${RAW}`;
    expect((await getCloudCodeSession(db, OWNER, sessionId)).lastError).toBe(
      CLOUD_CODE_SESSION_FAILURES.unknown,
    );

    stored.last_error = CLOUD_CODE_ENVIRONMENT_NOT_PROVISIONED_MESSAGE;
    expect((await getCloudCodeSession(db, OWNER, sessionId)).lastError).toBe(
      CLOUD_CODE_ENVIRONMENT_NOT_PROVISIONED_MESSAGE,
    );

    stored.last_error = null;
    expect((await getCloudCodeSession(db, OWNER, sessionId)).lastError).toBeNull();
  });

  it('recognises only the closed set', () => {
    for (const sentence of Object.values(CLOUD_CODE_SESSION_FAILURES)) {
      expect(displayedSessionFailure(sentence)).toBe(sentence);
    }
    expect(
      displayedSessionFailure(
        'Repository setup failed. The repository host could not be reached. Try again in a moment.',
      ),
    ).toBe(
      'Repository setup failed. The repository host could not be reached. Try again in a moment.',
    );
    expect(displayedSessionFailure('Repository setup failed. fatal: unable to access')).toBe(
      CLOUD_CODE_SESSION_FAILURES.unknown,
    );
    expect(displayedSessionFailure('File upload failed')).toBe(CLOUD_CODE_SESSION_FAILURES.unknown);
  });
});

describe('a GitHub outage while minting the repository credential', () => {
  // WEB-CODE-GITHUB-TOKEN-OUTAGE-UNTYPED-01.
  beforeEach(() => {
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 42,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: null,
      },
    ]);
    vi.mocked(readPublicRepositoryToken).mockResolvedValue(null);
    vi.mocked(getE2BExecutor).mockClear();
  });

  it('tells the reader to try again shortly and opens nothing', async () => {
    const db = createFakeDb();
    vi.mocked(getInstallationAccessToken).mockRejectedValue(
      new GitHubTemporarilyUnavailableError(503),
    );

    const failure = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(CloudCodeUnavailableError);
    expect((failure as CloudCodeUnavailableError).userSafe).toBe(true);
    expect((failure as Error).message).toBe(
      'GitHub is not answering right now. Try again shortly.',
    );
    expect(db.rows).toHaveLength(0);
    expect(getE2BExecutor).not.toHaveBeenCalled();
  });

  it('reports an outage during the public-repository check as an outage, with the wait GitHub gave', async () => {
    const db = createFakeDb();
    vi.mocked(getInstallationAccessToken).mockRejectedValue(
      new GitHubInstallationAccessError(422, 'token', {
        message: 'The permissions requested are not granted to this installation.',
        permissionGap: 'app',
      }),
    );
    vi.mocked(readPublicRepositoryToken).mockRejectedValue(
      new GitHubTemporarilyUnavailableError(429, 600),
    );

    const failure = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(CloudCodeUnavailableError);
    expect((failure as Error).message).toBe(
      'GitHub is not answering right now. Try again in about 10 minutes.',
    );
  });

  it('tells a reader whose link is gone to reconnect, not to wait', async () => {
    const db = createFakeDb();
    vi.mocked(getInstallationAccessToken).mockRejectedValue(
      new GitHubInstallationNotLinkedError(42),
    );

    const failure = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(CloudCodeGithubAccessError);
    expect((failure as CloudCodeGithubAccessError).reason).toBe(GITHUB_RECONNECT_REQUIRED_REASON);
    expect((failure as Error).message).toBe(
      'The GitHub connection for widgets is no longer linked to this account. Reconnect GitHub to continue.',
    );
    expect((failure as Error).message).not.toMatch(/try again/i);
  });

  it('does not tell the reader to reconnect for a failure that says nothing about the link', async () => {
    // A database blip or a signing failure inside the token helper: reconnecting fixes neither.
    const db = createFakeDb();
    vi.mocked(getInstallationAccessToken).mockRejectedValue(
      new Error('Connection terminated unexpectedly'),
    );

    const failure = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(CloudCodeUnavailableError);
    expect((failure as CloudCodeUnavailableError).userSafe).toBe(true);
    expect((failure as Error).message).toBe(
      'Access to widgets on GitHub could not be set up. Try again in a moment.',
    );
    expect((failure as Error).message).not.toMatch(/reconnect|Connection terminated/i);
  });
});

describe('reading the checks on a session pull request', () => {
  // A removed installation must not hide behind a retry message, and an outage
  // must not read as a removed installation.
  const INSTALLATION = {
    installationId: 42,
    login: 'acme',
    verifiedRepositories: ['acme/widgets'],
    writableRepositories: ['acme/widgets'],
  };

  async function sessionWithPullRequest(db: FakeDb): Promise<string> {
    vi.mocked(getUserGithubInstallations).mockResolvedValue([INSTALLATION]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('installation-token');
    vi.mocked(getE2BExecutor).mockResolvedValue(
      gitExecutor() as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    const { session } = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER);
    const stored = db.rows.find((candidate) => candidate.id === session.id);
    if (!stored) throw new Error('No fake session row');
    stored.pull_request_url = 'https://github.com/acme/widgets/pull/7';
    stored.pull_request_number = 7;
    return session.id;
  }

  it('tells the reader to reconnect when the installation was removed', async () => {
    const db = createFakeDb();
    const sessionId = await sessionWithPullRequest(db);
    vi.mocked(getInstallationAccessToken).mockRejectedValue(
      new GitHubInstallationAccessError(404, 'token'),
    );

    const failure = await readCloudCodeSessionPullRequestStatus(db, OWNER, sessionId).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(CloudCodeGithubAccessError);
    expect((failure as CloudCodeGithubAccessError).reason).toBe(GITHUB_RECONNECT_REQUIRED_REASON);
  });

  it('tells the reader to try again when GitHub is not answering', async () => {
    const db = createFakeDb();
    const sessionId = await sessionWithPullRequest(db);
    vi.mocked(getInstallationAccessToken).mockRejectedValue(
      new GitHubTemporarilyUnavailableError(502),
    );

    const failure = await readCloudCodeSessionPullRequestStatus(db, OWNER, sessionId).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(CloudCodeUnavailableError);
    expect(failure).not.toBeInstanceOf(CloudCodeGithubAccessError);
    expect((failure as CloudCodeUnavailableError).userSafe).toBe(true);
    expect((failure as Error).message).toBe(
      'GitHub is not answering right now. Try again shortly.',
    );
  });

  // WEB-CODE-PR-CHECKS-UNTYPED-01: the reads after the token turned an outage
  // or a rate limit into a plain error, which the route answered as a 500.
  function githubReadAnswers(status: number, headers: Record<string, string> = {}): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: 'GitHub said no' }), {
            status,
            headers: { 'Content-Type': 'application/json', ...headers },
          }),
      ),
    );
  }

  it('tells the reader to wait when reading the pull request hits an outage', async () => {
    const db = createFakeDb();
    const sessionId = await sessionWithPullRequest(db);
    githubReadAnswers(503);

    const failure = await readCloudCodeSessionPullRequestStatus(db, OWNER, sessionId)
      .catch((error: unknown) => error)
      .finally(() => vi.unstubAllGlobals());

    expect(failure).toBeInstanceOf(CloudCodeGithubUnavailableError);
    expect((failure as CloudCodeGithubUnavailableError).userSafe).toBe(true);
    expect((failure as Error).message).toBe(
      'GitHub is not answering right now. Try again shortly.',
    );
  });

  it('carries the wait GitHub gave when reading the checks is rate limited', async () => {
    const db = createFakeDb();
    const sessionId = await sessionWithPullRequest(db);
    githubReadAnswers(429, { 'retry-after': '180' });

    const failure = await readCloudCodeSessionPullRequestStatus(db, OWNER, sessionId)
      .catch((error: unknown) => error)
      .finally(() => vi.unstubAllGlobals());

    expect(failure).toBeInstanceOf(CloudCodeGithubUnavailableError);
    expect((failure as CloudCodeGithubUnavailableError).retryAfterSeconds).toBe(180);
    expect((failure as Error).message).toBe(
      'GitHub is not answering right now. Try again in about 3 minutes.',
    );
  });

  it('points at reconnecting when GitHub refuses the credential on the read', async () => {
    const db = createFakeDb();
    const sessionId = await sessionWithPullRequest(db);
    githubReadAnswers(401);

    const failure = await readCloudCodeSessionPullRequestStatus(db, OWNER, sessionId)
      .catch((error: unknown) => error)
      .finally(() => vi.unstubAllGlobals());

    expect(failure).toBeInstanceOf(CloudCodeGithubAccessError);
    expect((failure as CloudCodeGithubAccessError).reason).toBe(GITHUB_RECONNECT_REQUIRED_REASON);
  });

  it('says no installation is connected only when none matches the repository', async () => {
    const db = createFakeDb();
    const sessionId = await sessionWithPullRequest(db);
    vi.mocked(getUserGithubInstallations).mockResolvedValue([]);

    const failure = await readCloudCodeSessionPullRequestStatus(db, OWNER, sessionId).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(CloudCodeValidationError);
    expect((failure as Error).message).toBe(
      'No connected GitHub installation can read the checks on this pull request',
    );
  });
});

describe('a repository session whose sandbox is gone', () => {
  // The reclaim sweep, a full sandbox quota and the mapping's own expiry each
  // take a paused session's sandbox. Its clone and commits went with it, so the
  // session ends with a sentence that says so rather than asking for a retry.
  const ENDED = CLOUD_CODE_SESSION_FAILURES.environmentEnded;
  const MISSING_WORKSPACE =
    "fatal: cannot change to '/home/user/project': No such file or directory";

  beforeEach(() => {
    vi.mocked(getUserGithubInstallations).mockResolvedValue([
      {
        installationId: 7,
        login: 'acme',
        verifiedRepositories: ['acme/widgets'],
        writableRepositories: ['acme/widgets'],
      },
    ]);
    vi.mocked(getInstallationAccessToken).mockResolvedValue('installation-token');
  });

  async function readySession(db: FakeDb): Promise<string> {
    vi.mocked(getE2BExecutor).mockResolvedValue(
      gitExecutor() as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );
    const { session } = await createCloudCodeSession(db, OWNER, repoInput(0), PLAN_TIER);
    expect(session.state).toBe('ready');
    return session.id;
  }

  function sandboxEnded(): void {
    vi.mocked(getE2BExecutor).mockImplementation(async (_scope, onUnavailable) => {
      onUnavailable?.('sandbox-ended' as never);
      return null;
    });
  }

  function row(db: FakeDb, sessionId: string): StoredRow {
    const found = db.rows.find((candidate) => candidate.id === sessionId);
    if (!found) throw new Error(`No fake session row for ${sessionId}`);
    return found;
  }

  it('ends the session when commit and push finds the sandbox gone', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    sandboxEnded();

    await expect(
      commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix things'),
    ).rejects.toThrow(ENDED);

    expect(row(db, sessionId).state).toBe('failed');
    expect(row(db, sessionId).last_error).toBe(ENDED);
  });

  it('ends the session when git answers from a sandbox that holds no checkout', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    const empty = gitExecutor();
    empty.git.status.mockResolvedValue(gitExit(MISSING_WORKSPACE, 128));
    empty.runCommand.mockResolvedValue(gitExit(MISSING_WORKSPACE, 128));
    vi.mocked(getE2BExecutor).mockResolvedValue(
      empty as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );

    await expect(
      commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix things'),
    ).rejects.toThrow(ENDED);

    expect(empty.runCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        command: "git -C '/home/user/project' rev-parse --is-inside-work-tree",
      }),
    );
    expect(row(db, sessionId).state).toBe('failed');
    expect(row(db, sessionId).last_error).toBe(ENDED);
  });

  it('keeps the session when git refuses a step on a checkout that is still there', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    const live = gitExecutor();
    live.git.push.mockResolvedValue(gitExit(REJECTED_BEHIND, 1));
    live.runCommand.mockResolvedValue({ ok: true, stdout: 'true\n', stderr: '', exitCode: 0 });
    vi.mocked(getE2BExecutor).mockResolvedValue(
      live as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );

    await expect(
      commitAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix things'),
    ).rejects.toThrow('Push failed');

    expect(row(db, sessionId).state).toBe('ready');
    expect(row(db, sessionId).last_error).toBeNull();
  });

  it('ends the session when committing one file meets a workspace that holds no checkout', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    const empty = gitExecutor();
    empty.runCommand.mockResolvedValue(gitExit(MISSING_WORKSPACE, 128));
    vi.mocked(getE2BExecutor).mockResolvedValue(
      empty as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );

    await expect(
      commitFileAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix', 'src/a.ts'),
    ).rejects.toThrow(ENDED);

    expect(empty.runCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        command: "git -C '/home/user/project' rev-parse --is-inside-work-tree",
      }),
    );
    expect(row(db, sessionId).state).toBe('failed');
    expect(row(db, sessionId).last_error).toBe(ENDED);
  });

  it('keeps the session when git refuses pushing one file from a checkout that is still there', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    const live = gitExecutor();
    live.git.push.mockResolvedValue(gitExit(REJECTED_BEHIND, 1));
    live.runCommand.mockResolvedValue({ ok: true, stdout: '', stderr: '', exitCode: 0 });
    vi.mocked(getE2BExecutor).mockResolvedValue(
      live as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );

    await expect(
      commitFileAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix', 'src/a.ts'),
    ).rejects.toThrow('Push failed');

    expect(row(db, sessionId).state).toBe('ready');
    expect(row(db, sessionId).last_error).toBeNull();
  });

  it('ends the session when discarding meets a workspace that holds no checkout', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    const empty = gitExecutor();
    empty.git.status.mockResolvedValue(gitExit(MISSING_WORKSPACE, 128));
    empty.runCommand.mockResolvedValue(gitExit(MISSING_WORKSPACE, 128));
    vi.mocked(getE2BExecutor).mockResolvedValue(
      empty as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );

    await expect(
      discardCloudCodeSessionChanges(db, OWNER, sessionId, PLAN_TIER, ['src/a.ts']),
    ).rejects.toThrow(ENDED);

    expect(row(db, sessionId).state).toBe('failed');
    expect(row(db, sessionId).last_error).toBe(ENDED);
  });

  it('keeps the session when discarding meets a git refusal on a checkout that is still there', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    const live = gitExecutor();
    live.git.status.mockResolvedValue(gitExit('fatal: unable to read index', 128));
    live.runCommand.mockResolvedValue({ ok: true, stdout: 'true\n', stderr: '', exitCode: 0 });
    vi.mocked(getE2BExecutor).mockResolvedValue(
      live as unknown as Awaited<ReturnType<typeof getE2BExecutor>>,
    );

    await expect(
      discardCloudCodeSessionChanges(db, OWNER, sessionId, PLAN_TIER, ['src/a.ts']),
    ).rejects.toThrow('Workspace status could not be read');

    expect(row(db, sessionId).state).toBe('ready');
  });

  it('ends the session when committing one file finds the sandbox gone', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    sandboxEnded();

    await expect(
      commitFileAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix', 'src/a.ts'),
    ).rejects.toThrow(ENDED);

    expect(row(db, sessionId).state).toBe('failed');
    expect(row(db, sessionId).last_error).toBe(ENDED);
  });

  it('ends the session when discarding finds the sandbox gone', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    sandboxEnded();

    await expect(
      discardCloudCodeSessionChanges(db, OWNER, sessionId, PLAN_TIER, ['src/a.ts']),
    ).rejects.toThrow(ENDED);

    expect(row(db, sessionId).state).toBe('failed');
    expect(row(db, sessionId).last_error).toBe(ENDED);
  });

  it('names the ended sandbox when a terminal command finds it gone', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    sandboxEnded();

    await expect(runCloudCodeCommand(db, OWNER, sessionId, 'ls', PLAN_TIER)).rejects.toThrow(ENDED);

    expect(row(db, sessionId).state).toBe('failed');
    expect(row(db, sessionId).last_error).toBe(ENDED);
  });

  it('keeps the session for a commit when the sandbox service is only unavailable', async () => {
    const db = createFakeDb();
    const sessionId = await readySession(db);
    vi.mocked(getE2BExecutor).mockImplementation(async (_scope, onUnavailable) => {
      onUnavailable?.('provider-error');
      return null;
    });

    await expect(
      commitFileAndPushCloudCodeSession(db, OWNER, sessionId, PLAN_TIER, 'fix', 'src/a.ts'),
    ).rejects.toThrow(CLOUD_CODE_SESSION_FAILURES.environmentNotAttached);

    expect(row(db, sessionId).state).toBe('ready');
  });

  // A connect or a store read that only failed keeps the sandbox and its
  // mapping. Failing the session there made the person close it, and closing it
  // killed the very sandbox that held the clone.
  const ATTACHING_OPERATIONS: ReadonlyArray<
    readonly [string, (db: FakeDb, sessionId: string) => Promise<unknown>]
  > = [
    ['a terminal command', (db, id) => runCloudCodeCommand(db, OWNER, id, 'ls', PLAN_TIER)],
    [
      'a notebook cell',
      (db, id) =>
        runCloudCodeNotebookCell(
          db,
          OWNER,
          id,
          { code: 'print(1)', language: 'python' },
          PLAN_TIER,
        ),
    ],
    [
      'a notebook upload',
      (db, id) =>
        writeCloudCodeNotebookFile(
          db,
          OWNER,
          id,
          'data.csv',
          Buffer.from('a,b').toString('base64'),
          PLAN_TIER,
        ),
    ],
    ['the notebook file list', (db, id) => listCloudCodeNotebookFiles(db, OWNER, id, PLAN_TIER)],
    [
      'a notebook file read',
      (db, id) => readCloudCodeNotebookFile(db, OWNER, id, 'data.csv', PLAN_TIER),
    ],
    [
      'commit and push',
      (db, id) => commitAndPushCloudCodeSession(db, OWNER, id, PLAN_TIER, 'fix things'),
    ],
    ['the changes panel', (db, id) => readCloudCodeSessionChanges(db, OWNER, id, PLAN_TIER)],
  ];

  it.each(ATTACHING_OPERATIONS)(
    'keeps the session for %s when the sandbox could only not be reached',
    async (_label, operation) => {
      const db = createFakeDb();
      const sessionId = await readySession(db);
      vi.mocked(getE2BExecutor).mockImplementation(async (_scope, onUnavailable) => {
        onUnavailable?.('provider-error');
        return null;
      });

      const refused = operation(db, sessionId);
      await expect(refused).rejects.toBeInstanceOf(CloudCodeUnavailableError);
      await expect(refused).rejects.toThrow(CLOUD_CODE_SESSION_FAILURES.environmentNotAttached);

      expect(row(db, sessionId).state).toBe('ready');
      expect(row(db, sessionId).last_error).toBeNull();
      expect(row(db, sessionId).run_lease_token).toBeNull();
    },
  );

  it.each(ATTACHING_OPERATIONS)(
    'ends the session for %s when the sandbox is gone',
    async (_label, operation) => {
      const db = createFakeDb();
      const sessionId = await readySession(db);
      sandboxEnded();

      await expect(operation(db, sessionId)).rejects.toThrow(ENDED);

      expect(row(db, sessionId).state).toBe('failed');
      expect(row(db, sessionId).last_error).toBe(ENDED);
    },
  );
});

describe('a notebook read or list on a sandbox that ended or could not be reached', () => {
  // WEB-ENDED-SANDBOX-OUTSIDE-ROUTER-01: the read answered 404 and the list a
  // bare "try again" whatever happened, so an ended sandbox read as a missing
  // file and the session kept running on a sandbox that was gone.
  const ENDED = CLOUD_CODE_SESSION_FAILURES.environmentEnded;
  const SANDBOX_ENDED = 'The code sandbox for this chat ended and cannot run more steps.';
  const UNREACHABLE = 'The sandbox is not reachable right now. Try again in a moment.';

  async function sessionWith(executor: Record<string, unknown>) {
    vi.mocked(getE2BExecutor).mockResolvedValue({
      runCommand: vi.fn(async () => ({ ok: true, stdout: '', stderr: '', exitCode: 0 })),
      pause: vi.fn(async () => {}),
      dispose: vi.fn(async () => {}),
      ...executor,
    } as unknown as Awaited<ReturnType<typeof getE2BExecutor>>);
    const db = createFakeDb();
    const { session } = await createCloudCodeSession(db, OWNER, createInput(0), PLAN_TIER);
    return { db, sessionId: session.id };
  }

  function row(db: FakeDb, sessionId: string): StoredRow {
    const found = db.rows.find((candidate) => candidate.id === sessionId);
    if (!found) throw new Error(`No fake session row for ${sessionId}`);
    return found;
  }

  const ended = async () => ({
    status: 'failed' as const,
    failure: { ok: false, output: '', error: SANDBOX_ENDED, unavailable: true },
  });
  const unreachable = async () => ({
    status: 'failed' as const,
    failure: { ok: false, output: '', error: UNREACHABLE },
  });

  it('ends the session when the file read finds the sandbox ended', async () => {
    const { db, sessionId } = await sessionWith({
      readFileBytes: vi.fn(async () => null),
      readFileOutcome: vi.fn(ended),
    });

    await expect(
      readCloudCodeNotebookFile(db, OWNER, sessionId, 'data.csv', PLAN_TIER),
    ).rejects.toThrow(ENDED);

    expect(row(db, sessionId).state).toBe('failed');
    expect(row(db, sessionId).last_error).toBe(ENDED);
  });

  it('answers a read that could not reach the sandbox with its sentence and keeps the session', async () => {
    const { db, sessionId } = await sessionWith({
      readFileBytes: vi.fn(async () => null),
      readFileOutcome: vi.fn(unreachable),
    });

    const refused = readCloudCodeNotebookFile(db, OWNER, sessionId, 'data.csv', PLAN_TIER);
    await expect(refused).rejects.toBeInstanceOf(CloudCodeUnavailableError);
    await expect(refused).rejects.toMatchObject({ message: UNREACHABLE, userSafe: true });

    expect(row(db, sessionId).state).toBe('ready');
    expect(row(db, sessionId).last_error).toBeNull();
    expect(row(db, sessionId).run_lease_token).toBeNull();
  });

  it('keeps a missing file a 404 and the session ready', async () => {
    const { db, sessionId } = await sessionWith({
      readFileOutcome: vi.fn(async () => ({ status: 'missing' as const })),
    });

    await expect(
      readCloudCodeNotebookFile(db, OWNER, sessionId, 'data.csv', PLAN_TIER),
    ).rejects.toMatchObject({ name: 'CloudCodeNotFoundError' });

    expect(row(db, sessionId).state).toBe('ready');
    expect(row(db, sessionId).run_lease_token).toBeNull();
  });

  it('returns the bytes a read found', async () => {
    const bytes = new TextEncoder().encode('a,b');
    const { db, sessionId } = await sessionWith({
      readFileOutcome: vi.fn(async () => ({ status: 'found' as const, value: bytes })),
    });

    const result = await readCloudCodeNotebookFile(db, OWNER, sessionId, 'data.csv', PLAN_TIER);

    expect(result.bytes).toBe(bytes);
    expect(result.session.state).toBe('ready');
  });

  it('ends the session when the file list finds the sandbox ended', async () => {
    const { db, sessionId } = await sessionWith({
      listFiles: vi.fn(async () => null),
      listFilesOutcome: vi.fn(ended),
    });

    await expect(listCloudCodeNotebookFiles(db, OWNER, sessionId, PLAN_TIER)).rejects.toThrow(
      ENDED,
    );

    expect(row(db, sessionId).state).toBe('failed');
    expect(row(db, sessionId).last_error).toBe(ENDED);
  });

  it('answers a list that could not reach the sandbox with its sentence and keeps the session', async () => {
    const { db, sessionId } = await sessionWith({
      listFiles: vi.fn(async () => null),
      listFilesOutcome: vi.fn(unreachable),
    });

    const refused = listCloudCodeNotebookFiles(db, OWNER, sessionId, PLAN_TIER);
    await expect(refused).rejects.toBeInstanceOf(CloudCodeUnavailableError);
    await expect(refused).rejects.toMatchObject({ message: UNREACHABLE, userSafe: true });

    expect(row(db, sessionId).state).toBe('ready');
    expect(row(db, sessionId).last_error).toBeNull();
    expect(row(db, sessionId).run_lease_token).toBeNull();
  });
});
