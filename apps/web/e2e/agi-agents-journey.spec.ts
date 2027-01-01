import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import * as path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { settleConsent } from './lib/settle-consent';
import { apiCall, signInAsDevAccount } from './qa-capability-harness';

/**
 * The AGI Agents phase 1 journey steps that need no model provider and no
 * cloud computer (tasks.md WP8: 1, 3's Redirect, 6, 10), driven through the
 * real pages with a seeded local account. Rows a provider would have written
 * (an agent memory, a run in progress) are inserted into the local database,
 * which this spec refuses to touch unless it is on this machine.
 */

const ACCOUNT = 'premium';
const SECOND_AGENT = 'Journey helper';
const PREFERENCE = 'Prefers tables over bullet lists';
const STEER = 'use a table instead';
const SHOTS = process.env['AGENTS_E2E_SCREENSHOT_DIR'];

function databaseUrl(): string {
  const url = process.env['AGENTS_E2E_DATABASE_URL'] ?? process.env['DATABASE_URL'] ?? '';
  const host = url ? new URL(url).hostname : '';
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error('The agents journey seeds rows only into a database on this machine.');
  }
  return url;
}

function sql(statement: string, values: readonly string[] = []): string[] {
  const args = [databaseUrl(), '-v', 'ON_ERROR_STOP=1', '-Atq'];
  values.forEach((value, index) => args.push('-v', `p${index + 1}=${value}`));
  const output = execFileSync('psql', args, { input: statement, encoding: 'utf8' });
  return output.split('\n').filter((line) => line.length > 0);
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [key, canonical((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}

/** The server's hash of the paused call (tool-approval-action.ts), which a decision must echo. */
function actionHash(pause: { sessionId: string; turnId: string }, call: ToolCallSeed): string {
  return createHash('sha256')
    .update(
      JSON.stringify(
        canonical({
          v: 1,
          sessionId: pause.sessionId,
          turnId: pause.turnId,
          completedSteps: 0,
          toolCallId: call.id,
          qualifiedName: call.qualifiedName,
          args: call.args,
        }),
      ),
    )
    .digest('hex');
}

interface ToolCallSeed {
  id: string;
  qualifiedName: string;
  args: Record<string, unknown>;
}

async function organizationOf(agentId: string): Promise<string> {
  const [organizationId = ''] = sql(
    `select coalesce(organization_id::text, '') from public.user_agents where id = :'p1'`,
    [agentId],
  );
  return organizationId;
}

interface AgentRow {
  id: string;
  name: string;
  kind?: string;
  isOwner: boolean;
  threadConversationId?: string | null;
}

async function openChat(page: Page): Promise<void> {
  await page.goto('/chat');
  await page.waitForFunction(
    () => Boolean((window as unknown as { Clerk?: { session?: unknown } }).Clerk?.session),
    undefined,
    { timeout: 30_000 },
  );
  await settleConsent(page);
}

async function listAgents(page: Page): Promise<AgentRow[]> {
  const result = await apiCall(page, '/api/custom-agents');
  expect(result.status, result.body).toBe(200);
  return (JSON.parse(result.body) as { agents: AgentRow[] }).agents;
}

async function deleteAgent(page: Page, agentId: string): Promise<void> {
  const result = await apiCall(page, `/api/custom-agents/${agentId}`, { method: 'DELETE' });
  expect([200, 204]).toContain(result.status);
}

async function shoot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [1440, 1024, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(SHOTS, `${name}-${width}-${scheme}.png`) });
    }
  }
  await page.emulateMedia({ colorScheme: null });
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function openAssistantThread(page: Page): Promise<{ agent: AgentRow; threadId: string }> {
  const agent = (await listAgents(page)).find((row) => row.kind === 'assistant' && row.isOwner);
  expect(agent, 'step 1 creates the assistant').toBeTruthy();
  await page.goto('/chat/agents');
  await page
    .getByRole('link', { name: /^Assistant/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const threadId = new URL(page.url()).pathname.split('/').pop() as string;
  await expect(page.getByTestId('agent-thread-header')).toContainText('Assistant');
  return { agent: agent as AgentRow, threadId };
}

test.describe.configure({ mode: 'serial' });

test.describe('AGI Agents journey (web, no provider)', () => {
  test.setTimeout(180_000);
  let userId = '';

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    userId = await signInAsDevAccount(page, ACCOUNT);
  });

  test('1. creates the assistant from the Agents home and pins it in the sidebar', async ({
    page,
  }) => {
    await openChat(page);
    for (const agent of await listAgents(page)) {
      if (agent.isOwner && (agent.kind === 'assistant' || agent.name === SECOND_AGENT)) {
        await deleteAgent(page, agent.id);
      }
    }
    await page.reload();
    await expect(page.getByRole('link', { name: /^Assistant/ })).toHaveCount(0);

    await page.getByRole('link', { name: 'Agents', exact: true }).click();
    await expect(page).toHaveURL(/\/chat\/agents$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Agents' })).toBeVisible();
    await shoot(page, 'agents-home-empty');

    await page.getByRole('button', { name: 'Create assistant' }).click();
    await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/, { timeout: 30_000 });
    await expect(page.getByTestId('agent-thread-header')).toContainText('Assistant');
    const pinned = page.getByRole('link', { name: /^Assistant/ });
    await expect(pinned.first()).toBeVisible();
    await expect(pinned.first()).toHaveAttribute('aria-current', 'page');
    await shoot(page, 'assistant-thread');

    await page.getByRole('link', { name: 'Agents', exact: true }).click();
    const roster = page.getByRole('region', { name: 'Your agents' });
    await expect(roster.getByRole('link', { name: 'Assistant', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your assistant' })).toHaveCount(0);
    await shoot(page, 'agents-home');
  });

  test('3. a message sent while the assistant works redirects that run', async ({ page }) => {
    await openChat(page);
    const { agent, threadId } = await openAssistantThread(page);
    const [organizationId = ''] = sql(
      `select coalesce(organization_id::text, '') from public.user_agents where id = :'p1'`,
      [agent.id],
    );
    const runId = randomUUID();
    sql(
      `insert into public.cloud_agent_runs
         (id, user_id, request_id, conversation_id, agent_id, organization_id,
          origin_surface, work_mode, state, provider, model)
       values (:'p1'::uuid, :'p2', :'p3', :'p4', :'p5'::uuid, nullif(:'p6', '')::uuid,
               'web', 'chat', 'running', 'managed', 'auto')`,
      [runId, userId, `agents-e2e-${runId}`, threadId, agent.id, organizationId],
    );
    sql(
      `insert into public.web_messages (id, conversation_id, role, content, created_at)
       values (:'p1'::uuid, :'p2', 'user', 'Compare the three vendor quotes in a list', now())`,
      [randomUUID(), threadId],
    );
    try {
      await page.reload();
      const composer = page.getByPlaceholder('Tell Assistant what to change');
      await expect(composer).toBeVisible({ timeout: 30_000 });
      await composer.click();
      await page.keyboard.type(STEER);
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('queued-followup')).toContainText(
        `Sent to Assistant: ${STEER}`,
      );
      await expect
        .poll(async () => (await apiCall(page, `/api/llm/v1/chat/completions/runs/${runId}`)).body)
        .toContain(STEER);

      await page.getByRole('button', { name: 'Open Assistant panel' }).first().click();
      const panel = page.getByTestId('agent-thread-panel');
      await expect(panel.getByRole('tab', { name: 'Activity' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(panel.getByText('Working').first()).toBeVisible();
      await shoot(page, 'assistant-panel-activity');
      await panel.getByRole('tab', { name: 'Upcoming' }).click();
      await expect(panel.getByText('Nothing scheduled.')).toBeVisible();
      await expect(panel.getByRole('alert')).toHaveCount(0);
      await panel.getByRole('tab', { name: 'Outputs' }).click();
      await expect(panel.getByText('No files yet.')).toBeVisible();
      await expect(panel.getByRole('alert')).toHaveCount(0);
    } finally {
      sql(
        `update public.cloud_agent_runs
            set state = 'cancelled', completed_at = now(), updated_at = now()
          where id = :'p1'::uuid`,
        [runId],
      );
    }
  });

  test('6. deletes a preference from the Memory tab', async ({ page }) => {
    await openChat(page);
    const { agent } = await openAssistantThread(page);
    const [organizationId = ''] = sql(
      `select coalesce(organization_id::text, '') from public.user_agents where id = :'p1'`,
      [agent.id],
    );
    sql(
      `insert into public.user_memories (user_id, content, source, organization_id, agent_id)
       values (:'p1', :'p2', 'agent', nullif(:'p3', '')::uuid, :'p4'::uuid)`,
      [userId, PREFERENCE, organizationId, agent.id],
    );

    await page.getByRole('button', { name: 'Open Assistant panel' }).first().click();
    const panel = page.getByTestId('agent-thread-panel');
    await panel.getByRole('tab', { name: 'Memory' }).click();
    await expect(panel.getByText(PREFERENCE)).toBeVisible();
    await shoot(page, 'assistant-panel-memory');
    await panel.getByRole('tab', { name: 'Memory' }).click();

    await panel.getByRole('button', { name: `Delete memory: ${PREFERENCE}` }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('never uses it again');
    await dialog.getByRole('button', { name: 'Delete' }).click();
    await expect(panel.getByText(PREFERENCE)).toHaveCount(0);
    const memory = await apiCall(page, `/api/custom-agents/${agent.id}/memory`);
    expect(memory.body).not.toContain(PREFERENCE);
  });

  test('a result the agent posts appears in its thread as a card that opens the run', async ({
    page,
  }) => {
    await openChat(page);
    const { threadId } = await openAssistantThread(page);
    const runId = randomUUID();
    const card = {
      kind: 'result',
      source: { type: 'run', runId },
      title: 'Weekly numbers are ready',
      summary: 'Revenue is up 4 percent on last week.',
      status: 'done',
      link: `/tasks?run=${runId}`,
    };
    sql(
      `insert into public.web_messages (id, conversation_id, role, content, metadata, created_at)
       values (:'p1'::uuid, :'p2', 'assistant', :'p3', jsonb_build_object('agentThreadCard', :'p4'::jsonb), now())`,
      [randomUUID(), threadId, `${card.title}\n\n${card.summary}`, JSON.stringify(card)],
    );
    await page.reload();
    const article = page.getByRole('article', { name: `Result: ${card.title}` });
    await expect(article).toBeVisible({ timeout: 30_000 });
    await expect(article).toContainText(card.summary);
    await shoot(page, 'assistant-thread-card');
  });

  test('its routines show under Upcoming and a scheduled result arrives as an update card', async ({
    page,
  }) => {
    await openChat(page);
    const { agent, threadId } = await openAssistantThread(page);
    const organizationId = await organizationOf(agent.id);
    const scheduleId = randomUUID();
    sql(
      `insert into public.scheduled_tasks
         (id, user_id, name, schedule_type, cron_expression, action_type, prompt, status,
          next_execution_at, organization_id, agent_id)
       values (:'p1'::uuid, :'p2', 'Weekly numbers', 'cron', '0 9 * * 1', 'agent',
               'Summarize last week', 'active', now() + interval '2 days',
               nullif(:'p3', '')::uuid, :'p4'::uuid)`,
      [scheduleId, userId, organizationId, agent.id],
    );
    const card = {
      kind: 'update',
      source: { type: 'schedule_run', scheduleRunId: randomUUID() },
      title: 'Weekly numbers',
      summary: 'Signups rose to 412 from 380.',
      status: 'done',
      link: `/open/schedule/${scheduleId}`,
    };
    sql(
      `insert into public.web_messages (id, conversation_id, role, content, metadata, created_at)
       values (:'p1'::uuid, :'p2', 'assistant', :'p3', jsonb_build_object('agentThreadCard', :'p4'::jsonb), now())`,
      [randomUUID(), threadId, `${card.title}\n\n${card.summary}`, JSON.stringify(card)],
    );
    try {
      await page.reload();
      const update = page.getByRole('article', { name: `Update: ${card.title}` });
      await expect(update).toBeVisible({ timeout: 30_000 });
      await expect(update).toContainText(card.summary);
      await page.getByRole('button', { name: 'Open Assistant panel' }).first().click();
      const panel = page.getByTestId('agent-thread-panel');
      await panel.getByRole('tab', { name: 'Upcoming' }).click();
      await expect(panel.getByText('Weekly numbers')).toBeVisible();
      await expect(panel.getByText(/^Next:/)).toBeVisible();
      await shoot(page, 'assistant-panel-upcoming');
    } finally {
      sql(`delete from public.scheduled_tasks where id = :'p1'::uuid`, [scheduleId]);
    }
  });

  test('7. an email it wants to send shows the agent, every recipient and the body; Deny answers that exact action', async ({
    page,
  }) => {
    await openChat(page);
    const { agent, threadId } = await openAssistantThread(page);
    const organizationId = await organizationOf(agent.id);
    const runId = randomUUID();
    const pause = { sessionId: `agents-e2e-${runId}`, turnId: `turn-${runId}` };
    const call: ToolCallSeed = {
      id: 'call_send_quote_summary',
      qualifiedName: 'send_email',
      args: {
        to: ['dana@example.com', 'lee@example.com'],
        cc: ['finance@example.com'],
        subject: 'Vendor quotes',
        body: 'Hi both,\n\nVendor B is cheapest at 12,400. Vendor A delivers a week sooner.\n\nThanks',
      },
    };
    const hash = actionHash(pause, call);
    sql(
      `insert into public.cloud_agent_runs
         (id, user_id, request_id, conversation_id, agent_id, organization_id,
          origin_surface, work_mode, state, provider, model)
       values (:'p1'::uuid, :'p2', :'p3', :'p4', :'p5'::uuid, nullif(:'p6', '')::uuid,
               'web', 'chat', 'awaiting_input', 'managed', 'auto')`,
      [runId, userId, `agents-e2e-${runId}`, threadId, agent.id, organizationId],
    );
    sql(
      `insert into public.cloud_agent_approval_checkpoints
         (run_id, user_id, version, session_id, turn_id, next_event_sequence, request, messages,
          pending_tool_calls, state, completed_steps, checkpoint_kind)
       values (:'p1'::uuid, :'p2', 1, :'p3', :'p4', 0, '{}'::jsonb, '[]'::jsonb,
               :'p5'::jsonb, 'pending', 0, 'approval')`,
      [runId, userId, pause.sessionId, pause.turnId, JSON.stringify([call])],
    );
    const metadata = {
      cloudAgentRun: {
        runId,
        runPath: `/api/llm/v1/chat/completions/runs/${runId}`,
        lastSequence: 0,
        state: 'awaiting_approval',
      },
      cloudApproval: {
        schemaVersion: 1,
        runId,
        calls: [
          {
            toolCallId: call.id,
            name: call.qualifiedName,
            input: JSON.stringify(call.args),
            actionHash: hash,
          },
        ],
      },
      tools: [
        {
          id: call.id,
          name: call.qualifiedName,
          status: 'awaiting_approval',
          requiresApproval: true,
          toolCallId: call.id,
          parameters: call.args,
          approvalReview: { riskTier: 'high', destructive: false, scopes: ['once'] },
          approvalRequest: {
            actionHash: hash,
            reason: 'approval_level',
            expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
            agent: { id: agent.id, name: 'Assistant' },
          },
        },
      ],
    };
    sql(
      `insert into public.web_messages (id, conversation_id, role, content, metadata, created_at)
       values (:'p1'::uuid, :'p2', 'assistant', '', :'p3'::jsonb, now())`,
      [randomUUID(), threadId, JSON.stringify(metadata)],
    );
    try {
      await page.reload();
      const decision = page.getByRole('group', { name: /^Decision for / });
      await expect(decision).toBeVisible({ timeout: 30_000 });
      const approval = page.locator('[data-message-id]').filter({ has: decision }).last();
      await expect(approval).toContainText('Assistant');
      for (const recipient of ['dana@example.com', 'lee@example.com', 'finance@example.com']) {
        await expect(approval).toContainText(recipient);
      }
      await expect(approval).toContainText('Vendor B is cheapest at 12,400.');
      await shoot(page, 'assistant-approval-card');
      const answered = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/llm/v1/chat/completions/approve',
      );
      await decision.getByRole('button', { name: 'Deny' }).click();
      const response = await answered;
      const sent = response.request().postDataJSON() as {
        run_id: string;
        tool_approvals: { tool_call_id: string; decision: string; action_hash?: string }[];
      };
      expect(sent.run_id).toBe(runId);
      expect(sent.tool_approvals).toEqual([
        { tool_call_id: call.id, decision: 'rejected', action_hash: hash },
      ]);
      // The server took the decision for exactly the call the card showed. What
      // follows a Deny continues the model turn, which needs a provider and a
      // checkpoint a real turn wrote; this spec runs without either.
      const answer = (await response.json().catch(() => ({}))) as { error?: { code?: string } };
      expect(answer.error?.code).not.toBe('tool_approval_action_mismatch');
      expect(answer.error?.code).not.toBe('tool_approval_action_required');
      await expect(decision).toHaveCount(0);
      await expect(page.getByText('1 denied')).toBeVisible();
    } finally {
      sql(
        `update public.cloud_agent_runs
            set state = 'cancelled', completed_at = now(), updated_at = now()
          where id = :'p1'::uuid and completed_at is null`,
        [runId],
      );
    }
  });

  test('10. deletes a second agent from its Settings and keeps its thread in Recently deleted', async ({
    page,
  }) => {
    await openChat(page);
    const created = await apiCall(page, '/api/custom-agents', {
      method: 'POST',
      body: { name: SECOND_AGENT, description: 'Checks the weekly numbers' },
    });
    expect(created.status).toBe(201);
    const { agent } = JSON.parse(created.body) as { agent: AgentRow };

    await page.goto('/chat/agents');
    await page
      .getByRole('region', { name: 'Your agents' })
      .getByRole('link', { name: SECOND_AGENT, exact: true })
      .click();
    await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/, { timeout: 30_000 });
    await expect(page.getByTestId('agent-thread-header')).toContainText(SECOND_AGENT);
    const secondThreadId = new URL(page.url()).pathname.split('/').pop() as string;
    sql(
      `insert into public.web_messages (id, conversation_id, role, content, created_at)
       values (:'p1'::uuid, :'p2', 'user', 'How did last week go?', now())`,
      [randomUUID(), secondThreadId],
    );

    await page
      .getByRole('link', { name: `${SECOND_AGENT} settings` })
      .first()
      .click();
    await expect(page).toHaveURL(new RegExp(`/chat/agents/${agent.id}/edit$`));
    await expect(page.getByLabel('When it acts')).toBeVisible();
    await shoot(page, 'agent-settings');

    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Its memories and scheduled tasks are deleted');
    await expect(dialog).toContainText('Its thread moves to Recently deleted');
    await expect(dialog).toContainText(
      "Its memories and scheduled tasks are deleted, and its thread moves to Recently deleted. Files and other chats are kept. This can't be undone.",
    );
    await expect(dialog).toContainText(
      "Its memories and scheduled tasks are deleted, and its thread moves to Recently deleted. Files and other chats are kept. This can't be undone.",
    );
    await shoot(page, 'agent-delete-dialog');
    await dialog.getByRole('button', { name: 'Delete agent' }).click();
    await expect(page).toHaveURL(/\/chat\/agents$/, { timeout: 30_000 });
    await expect(page.getByRole('link', { name: SECOND_AGENT, exact: true })).toHaveCount(0);

    await page.goto('/settings/deleted-chats');
    await expect(
      page
        .getByRole('listbox', { name: 'Deleted chat list' })
        .or(page.getByLabel('Deleted chat list')),
    ).toContainText(SECOND_AGENT, { timeout: 30_000 });
  });

  test('the task board filters by agent', async ({ page }) => {
    await page.goto('/tasks');
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await page.getByRole('button', { name: 'Board', exact: true }).click();
    const filter = page.getByLabel('Agent', { exact: true });
    await expect(filter).toBeVisible({ timeout: 30_000 });
    await expect(filter.locator('option', { hasText: 'Assistant' })).toHaveCount(1);
    await shoot(page, 'tasks-agent-filter');
  });
});
