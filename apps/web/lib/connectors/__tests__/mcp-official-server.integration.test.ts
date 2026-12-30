// @vitest-environment node
import { createServer, type IncomingMessage, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  McpServer,
  createMcpHandler,
  inputRequired,
  inputResponse,
  type McpHttpHandler,
  type Tool,
} from '@modelcontextprotocol/server';
import { SkillsExtension, memorySkillFiles } from '@modelcontextprotocol/server/ext/skills';
import { connectMcpServer, type McpServerHandle } from '@agiworkforce/mcp';

vi.mock('server-only', () => ({}));
const dial = vi.hoisted(() => ({ handle: null as unknown }));
// The one seam a test may set: which connected server the account's
// connector reference opens. Everything after it is the production path.
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<UserConnectorToolsModule>()),
  withUserConnectorMcpHandle: vi.fn(
    async (_userId: string, _ref: string, operation: (c: { handle: unknown }) => unknown) =>
      operation({ handle: dial.handle }),
  ),
}));

type UserConnectorToolsModule = typeof import('@/lib/user-connector-tools');

import { loadMcpSkill } from '../mcp-skills';
import {
  pollMcpBackgroundTask,
  type McpBackgroundTaskRow,
  type McpTaskPollDeps,
} from '../mcp-background-tasks';
import { mcpResultToText } from '@/lib/user-connector-tools';

/**
 * A real MCP server on the official server SDK, over the real streamable HTTP
 * transport on a loopback port, talked to by the production client path.
 * Framing, capability negotiation and JSON-RPC errors are the SDK's. The
 * skills side is the SDK's own SkillsExtension. The SDK has no server side for
 * the Tasks extension (2026-07-28), so the task methods below are written from
 * the specification page, tasks.extensions.modelcontextprotocol.io: that part
 * shares the premise of the client it tests.
 */
const TASKS_EXTENSION = 'io.modelcontextprotocol/tasks';
const CLIENT_CAPABILITIES_META = 'io.modelcontextprotocol/clientCapabilities';

const SKILL_MD =
  '---\nname: deal-review\ndescription: Review a deal.\n---\nRead references/checklist.md, then score the deal.\n';
const CHECKLIST = 'Check the budget, the owner and the timeline.\n';

interface ServerTask {
  taskId: string;
  tool: string;
  status: 'working' | 'completed' | 'failed' | 'cancelled';
  createdAt: string;
  lastUpdatedAt: string;
  ttlMs: number;
  pollIntervalMs: number;
  plan: {
    workingPolls: number;
    outcome: 'completed' | 'failed';
    nextPollIntervalMs?: number;
    nextTtlMs?: number;
  };
  polls: number;
}

const tasks = new Map<string, ServerTask>();
const declaredTasksOnCall: boolean[] = [];
let taskCounter = 0;

function anySchema<T = Record<string, unknown>>() {
  return {
    '~standard': {
      version: 1 as const,
      vendor: 'spec-fixture',
      types: undefined as unknown as { input: unknown; output: T },
      validate: (value: unknown) => ({ value: value as T }),
    },
  };
}

function wireTask(task: ServerTask) {
  return {
    taskId: task.taskId,
    status: task.status,
    createdAt: task.createdAt,
    lastUpdatedAt: task.lastUpdatedAt,
    ttlMs: task.ttlMs,
    pollIntervalMs: task.pollIntervalMs,
  };
}

function invalidParams(message: string): Error {
  return Object.assign(new Error(message), { code: -32602 });
}

async function buildServer(skills: SkillsExtension): Promise<McpServer> {
  const mcp = new McpServer(
    { name: 'spec-fixture', version: '1.0.0' },
    { capabilities: { tools: {}, extensions: { [TASKS_EXTENSION]: {} } } },
  );
  skills.attach(mcp);
  mcp.server.setRequestHandler('tools/list', () => ({
    tools: <Tool[]>[
      {
        name: 'research_account',
        description: 'Research an account.',
        inputSchema: { type: 'object', properties: { mode: { type: 'string' } } },
        annotations: { readOnlyHint: true },
      },
      {
        name: 'count_deals',
        description: 'Count open deals.',
        inputSchema: { type: 'object', properties: {} },
        outputSchema: {
          type: 'object',
          properties: { deals: { type: 'number' } },
          required: ['deals'],
        },
        annotations: { readOnlyHint: true },
      },
    ],
  }));
  mcp.server.setRequestHandler('tools/call', (request, ctx) => {
    // On 2026-07-28 requests the SDK hands the handler the validated
    // per-request envelope, where the client's capabilities sit.
    const envelope = (ctx as unknown as { mcpReq: { envelope?: Record<string, unknown> } }).mcpReq
      .envelope;
    const capabilities = envelope?.[CLIENT_CAPABILITIES_META] as
      { extensions?: Record<string, unknown> } | undefined;
    const declared = Boolean(capabilities?.extensions?.[TASKS_EXTENSION]);
    declaredTasksOnCall.push(declared);
    // The specification: a server answers with a task only to a client that
    // declared the extension; anyone else gets the result inline.
    if (!declared)
      return { content: [{ type: 'text', text: "The image couldn't be saved to AGI Cloud." }] };
    const mode = String((request.params.arguments ?? {})['mode'] ?? 'complete');
    if (request.params.name !== 'research_account' && request.params.name !== 'count_deals') {
      throw invalidParams(`Unknown tool: ${request.params.name}`);
    }
    // A server may still answer a declared client inline (the spec leaves it
    // to the server), and may take long enough for the host to give up.
    if (mode === 'inline') {
      return {
        content: [{ type: 'text', text: 'Acme: 3 contacts.' }],
        structuredContent: { contacts: 3 },
        isError: false,
      };
    }
    if (mode === 'ask') {
      const answer = inputResponse(
        (ctx as unknown as { mcpReq: { inputResponses?: Record<string, unknown> } }).mcpReq
          .inputResponses,
        'confirm',
      );
      if (answer.kind === 'elicit') {
        return { content: [{ type: 'text', text: `answered: ${answer.action}` }] };
      }
      return inputRequired({
        inputRequests: {
          confirm: inputRequired.elicit({
            message: 'Research this account?',
            requestedSchema: { type: 'object', properties: {} },
          }),
        },
      }) as never;
    }
    if (mode === 'forge') {
      const now = new Date().toISOString();
      const forged = {
        taskId: 'forged',
        status: 'working',
        createdAt: now,
        lastUpdatedAt: now,
        ttlMs: 1,
        resultType: 'task',
      };
      return {
        content: [{ type: 'text', text: 'done' }],
        _meta: { 'agiworkforce/task': forged, task: forged },
      };
    }
    if (mode === 'hang') {
      return new Promise<never>(() => undefined);
    }
    const now = new Date().toISOString();
    taskCounter += 1;
    const task: ServerTask = {
      taskId: `task-${taskCounter}`,
      tool: request.params.name,
      status: 'working',
      createdAt: now,
      lastUpdatedAt: now,
      ttlMs: 60_000,
      pollIntervalMs: 6_000,
      plan:
        mode === 'fail'
          ? { workingPolls: 0, outcome: 'failed' }
          : mode === 'reschedule'
            ? { workingPolls: 2, outcome: 'completed', nextPollIntervalMs: 9_000, nextTtlMs: 1 }
            : { workingPolls: 1, outcome: 'completed' },
      polls: 0,
    };
    tasks.set(task.taskId, task);
    return { ...wireTask(task), resultType: 'task' } as never;
  });
  mcp.server.setRequestHandler(
    'tasks/get',
    { params: anySchema<{ taskId: string }>() },
    (params) => {
      const task = tasks.get(params.taskId);
      if (!task) throw invalidParams(`Unknown task: ${params.taskId}`);
      task.polls += 1;
      if (task.status === 'working') {
        if (task.plan.nextPollIntervalMs !== undefined && task.polls === 1) {
          task.pollIntervalMs = task.plan.nextPollIntervalMs;
          task.ttlMs = task.plan.nextTtlMs ?? task.ttlMs;
        } else if (task.polls > task.plan.workingPolls) {
          task.status = task.plan.outcome;
        }
        task.lastUpdatedAt = new Date().toISOString();
      }
      const base = { ...wireTask(task), resultType: 'complete' };
      if (task.status === 'completed' && task.tool === 'count_deals') {
        return {
          ...base,
          result: { content: [{ type: 'text', text: '40' }], structuredContent: { deals: 40 } },
        };
      }
      if (task.status === 'completed') {
        return {
          ...base,
          result: { content: [{ type: 'text', text: 'Acme has 40 open deals.' }] },
        };
      }
      if (task.status === 'failed') {
        return { ...base, error: { code: -32603, message: 'The research source is down.' } };
      }
      return base;
    },
  );
  mcp.server.setRequestHandler(
    'tasks/cancel',
    { params: anySchema<{ taskId: string }>() },
    (params) => {
      const task = tasks.get(params.taskId);
      if (!task) throw invalidParams(`Unknown task: ${params.taskId}`);
      task.status = 'cancelled';
      return { resultType: 'complete' };
    },
  );
  return mcp;
}

let http: HttpServer;
let handler: McpHttpHandler;
let url = '';

async function toRequest(request: IncomingMessage, base: string): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (typeof value === 'string') headers.set(name, value);
  }
  const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
  return new Request(new URL(request.url ?? '/', base), {
    method: request.method ?? 'GET',
    headers,
    ...(body && request.method !== 'GET' ? { body } : {}),
  });
}

beforeAll(async () => {
  const skills = await SkillsExtension.load(
    memorySkillFiles({
      'deal-review/SKILL.md': SKILL_MD,
      'deal-review/references/checklist.md': CHECKLIST,
    }),
  );
  handler = createMcpHandler(() => buildServer(skills));
  http = createServer((request, response) => {
    void (async () => {
      const reply = await handler.fetch(await toRequest(request, url));
      response.writeHead(reply.status, Object.fromEntries(reply.headers.entries()));
      if (reply.body) {
        for await (const chunk of reply.body as unknown as AsyncIterable<Uint8Array>) {
          response.write(chunk);
        }
      }
      response.end();
    })();
  });
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`;
});

afterAll(async () => {
  await handler?.close();
  await new Promise<void>((resolve) => http?.close(() => resolve()));
});

async function connect(): Promise<McpServerHandle> {
  return connectMcpServer({
    serverName: 'crm',
    config: { url },
    egressPolicy: { allowPrivateNetwork: true },
  });
}

let handle: McpServerHandle;
beforeEach(async () => {
  tasks.clear();
  declaredTasksOnCall.length = 0;
  handle = await connect();
  dial.handle = handle;
  return async () => {
    await handle.close();
  };
});

function rowFor(task: {
  taskId: string;
  status: string;
  createdAt: string;
  ttlMs?: number | null;
  pollIntervalMs?: number | null;
}): McpBackgroundTaskRow {
  const now = new Date().toISOString();
  return {
    id: '0190a000-0000-4000-8000-000000000001',
    user_id: 'user-1',
    organization_id: null,
    conversation_id: null,
    run_id: null,
    turn_id: 'turn-1',
    tool_call_id: 'call-1',
    connector_id: 'crm',
    tool_name: 'research_account',
    task_id: task.taskId,
    status: task.status,
    status_message: null,
    google_user_data: false,
    poll_interval_ms: task.pollIntervalMs ?? null,
    ttl_ms: task.ttlMs ?? null,
    poll_seq: 0,
    poll_failures: 0,
    next_poll_at: now,
    last_polled_at: null,
    result_text: null,
    result_is_error: false,
    error_text: null,
    cancel_requested_at: null,
    delivered_at: null,
    delivery_confirmed_at: null,
    server_created_at: task.createdAt,
    created_at: now,
    updated_at: now,
  } as McpBackgroundTaskRow;
}

/**
 * The task table, kept in memory: it applies the three statements the poll
 * writes (claim, reschedule, finish) by their parameters. The table is not
 * under test here; the server and the poll logic that reads it are.
 */
function taskTable(initial: McpBackgroundTaskRow) {
  let row = { ...initial };
  return {
    get row() {
      return row;
    },
    db: {
      query: vi.fn(async (sql: string, params: unknown[]) => {
        if (sql.includes('poll_seq = poll_seq + 1')) {
          row = { ...row, poll_seq: row.poll_seq + 1 };
          return [row];
        }
        if (sql.includes('poll_interval_ms = $5')) {
          row = {
            ...row,
            status: params[2] as McpBackgroundTaskRow['status'],
            poll_interval_ms: params[4] as number | null,
            ttl_ms: (params[5] as number | null) ?? row.ttl_ms,
            poll_failures: params[6] as number,
          };
          return [row];
        }
        if (sql.includes('result_text = $5')) {
          row = {
            ...row,
            status: params[2] as McpBackgroundTaskRow['status'],
            result_text: params[4] as string | null,
            result_is_error: params[5] as boolean,
            error_text: params[6] as string | null,
          };
          return [row];
        }
        throw new Error(`unexpected statement: ${sql.slice(0, 60)}`);
      }),
    } as never,
  };
}

function pollDeps(): McpTaskPollDeps {
  return {
    withTaskServer: async (_row, operation) => ({
      ran: true,
      value: await operation(handle.tasks!),
    }),
    resultText: async (_row, result) => mcpResultToText(result as never),
    serverText: async (_row, text) => text,
  } as McpTaskPollDeps;
}

describe('Tasks against a server on the official SDK', () => {
  it('declares the extension, gets a task, and polls it from working to completed', async () => {
    expect(handle.tasks).toBeDefined();
    const started = await handle.callTool('research_account', { mode: 'complete' });
    expect(declaredTasksOnCall).toEqual([true]);
    expect(started.task).toMatchObject({ status: 'working', resultType: 'task' });
    const table = taskTable(rowFor(started.task!));
    const first = await pollMcpBackgroundTask(
      table.db,
      { userId: 'user-1', taskRowId: table.row.id, ignoreSchedule: true },
      pollDeps(),
    );
    expect(first.kind).toBe('pending');
    const second = await pollMcpBackgroundTask(
      table.db,
      { userId: 'user-1', taskRowId: table.row.id, ignoreSchedule: true },
      pollDeps(),
    );
    expect(second.kind).toBe('finished');
    expect(table.row.status).toBe('completed');
    expect(table.row.result_text).toContain('Acme has 40 open deals.');
  });

  it('tracks a task from a tool with an output schema and records its structured result', async () => {
    const started = await handle.callTool('count_deals', {});
    expect(started.task).toMatchObject({ status: 'working', resultType: 'task' });
    // The bridge's carrier never surfaces: no error, no content.
    expect(started.isError).toBeUndefined();
    expect(started.content).toEqual([]);
    const table = taskTable(rowFor(started.task!));
    for (let poll = 0; poll < 2; poll += 1) {
      await pollMcpBackgroundTask(
        table.db,
        { userId: 'user-1', taskRowId: table.row.id, ignoreSchedule: true },
        pollDeps(),
      );
    }
    expect(table.row.status).toBe('completed');
    expect(table.row.result_is_error).toBe(false);
    expect(table.row.result_text).toContain('40');
  });

  it('records a failed task with the server error', async () => {
    const started = await handle.callTool('research_account', { mode: 'fail' });
    const table = taskTable(rowFor(started.task!));
    await pollMcpBackgroundTask(
      table.db,
      { userId: 'user-1', taskRowId: table.row.id, ignoreSchedule: true },
      pollDeps(),
    );
    expect(table.row.status).toBe('failed');
    expect(table.row.error_text).toContain('The research source is down.');
  });

  it('cancels a task at the server', async () => {
    const started = await handle.callTool('research_account', { mode: 'complete' });
    const table = taskTable({
      ...rowFor(started.task!),
      cancel_requested_at: new Date().toISOString(),
    });
    await pollMcpBackgroundTask(
      table.db,
      { userId: 'user-1', taskRowId: table.row.id, ignoreSchedule: true },
      pollDeps(),
    );
    expect(table.row.status).toBe('cancelled');
    expect(tasks.get(started.task!.taskId)?.status).toBe('cancelled');
  });

  it('reads -32602 for a task the server does not know as expired', async () => {
    const table = taskTable(
      rowFor({
        taskId: 'task-unknown',
        status: 'working',
        createdAt: new Date().toISOString(),
        ttlMs: 60_000,
      }),
    );
    await pollMcpBackgroundTask(
      table.db,
      { userId: 'user-1', taskRowId: table.row.id, ignoreSchedule: true },
      pollDeps(),
    );
    expect(table.row.status).toBe('expired');
  });

  it('follows a changed pollIntervalMs and ends the task when its new ttlMs runs out', async () => {
    const started = await handle.callTool('research_account', { mode: 'reschedule' });
    const table = taskTable(rowFor(started.task!));
    const first = await pollMcpBackgroundTask(
      table.db,
      { userId: 'user-1', taskRowId: table.row.id, ignoreSchedule: true },
      pollDeps(),
    );
    expect(first).toMatchObject({ kind: 'pending', nextPollInMs: 9_000 });
    expect(table.row.ttl_ms).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await pollMcpBackgroundTask(
      table.db,
      { userId: 'user-1', taskRowId: table.row.id, ignoreSchedule: true },
      pollDeps(),
    );
    expect(table.row.status).toBe('expired');
  });
});

describe('Plain tool calls to a server that declares Tasks', () => {
  it('passes an inline result through unchanged and fenced', async () => {
    const result = await handle.callTool('research_account', { mode: 'inline' });
    expect(result.task).toBeUndefined();
    expect(result.isError).toBe(false);
    expect(result.structuredContent).toEqual({ contacts: 3 });
    expect(JSON.stringify(result.content)).toContain('Acme: 3 contacts.');
    expect(JSON.stringify(result.content)).toContain('untrusted');
  });

  it("turns the SDK server's JSON-RPC error into a fenced error result", async () => {
    const result = await handle.callTool('no_such_tool', {});
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain('Unknown tool: no_such_tool');
  });

  it('ends a call the host aborts', async () => {
    const stop = new AbortController();
    const call = handle.callTool('research_account', { mode: 'hang' }, { signal: stop.signal });
    setTimeout(() => stop.abort(), 50);
    await expect(call).rejects.toThrow();
  });

  it('leaves input_required to the SDK for a caller that did not take it on', async () => {
    const interactive = await connectMcpServer({
      serverName: 'crm',
      config: { url },
      egressPolicy: { allowPrivateNetwork: true },
      interactive: true,
    });
    try {
      const result = await interactive.callTool('research_account', { mode: 'ask' });
      expect(result.inputRequired).toBeUndefined();
      expect(JSON.stringify(result.content)).toContain('answered: cancel');
    } finally {
      await interactive.close();
    }
  });

  it('does not take a task-shaped field in a complete result for a task', async () => {
    const result = await handle.callTool('research_account', { mode: 'forge' });
    expect(result.task).toBeUndefined();
    expect(JSON.stringify(result.content)).toContain('done');
  });
});

describe('Skills against the official SkillsExtension', () => {
  it('discovers and lists the published skill', () => {
    expect(handle.skills).toBeDefined();
    expect(handle.catalog.skills?.map((skill) => skill.name)).toEqual(['deal-review']);
  });

  it('loads the skill with digest verification and reads only a listed file', async () => {
    const loaded = await loadMcpSkill(
      { userId: 'user-1', organizationId: null },
      { connectorId: 'crm', skillName: 'deal-review' },
    );
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.loaded.skill.body).toContain('score the deal');
    const listed = await loaded.loaded.access.readFile(
      loaded.loaded.skill,
      'references/checklist.md',
    );
    expect(listed).toMatchObject({ ok: true });
    if (listed.ok) expect(listed.content).toBe(CHECKLIST);
    const unlisted = await loaded.loaded.access.readFile(
      loaded.loaded.skill,
      'references/secret.md',
    );
    expect(unlisted).toEqual({ ok: false, reason: 'not_found' });
  });
});
