// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/types';
import {
  CloudAgentApprovalCheckpointConflictError,
  CloudAgentApprovalCheckpointNotFoundError,
  claimCloudAgentApprovalCheckpoint,
  claimCloudAgentCallerCheckpoint,
  claimCloudAgentDeviceCheckpoint,
  claimCloudAgentInputCheckpoint,
  claimCloudAgentPauseCheckpoint,
  completeCloudAgentApprovalCheckpoint,
  releaseCloudAgentApprovalCheckpoint,
} from '@/lib/services/cloud-agent-run-service';
import {
  checkToolApprovalActions,
  toolApprovalActionHash,
} from '@/app/api/llm/v1/chat/completions/lib/tool-approval-action';

/**
 * Who may answer an approval, and how often, against PostgreSQL through the real
 * claim statements. The claim opens its own transaction, so these cases commit
 * rows under fresh ids and remove them afterwards rather than rolling back.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The ledger fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const SUFFIX = randomUUID().slice(0, 8);
const OWNER = `approval_claim_owner_${SUFFIX}`;
const OTHER = `approval_claim_other_${SUFFIX}`;

const SEND = {
  id: 'call_send',
  qualifiedName: 'mcp__gmail__send_email',
  args: { to: ['ana@example.com', 'ben@example.com', 'carla@example.com'], body: 'Numbers' },
};

let db: DatabaseAdapter;

beforeAll(async () => {
  if (!connectionString) return;
  db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 1 });
  await db.execute(`insert into public.profiles (id) values ($1), ($2) on conflict do nothing`, [
    OWNER,
    OTHER,
  ]);
});

afterAll(async () => {
  if (!db) return;
  await db.execute(`delete from public.cloud_agent_runs where user_id in ($1, $2)`, [OWNER, OTHER]);
  await db.execute(`delete from public.profiles where id in ($1, $2)`, [OWNER, OTHER]);
  await db.dispose();
});

async function pausedRun(
  args: Record<string, unknown> = SEND.args,
): Promise<{ runId: string; checkpointId: string }> {
  const [run] = await db.query<{ id: string }>(
    `insert into public.cloud_agent_runs
       (user_id, request_id, origin_surface, work_mode, state, provider, model)
     values ($1, $2, 'web', 'chat', 'awaiting_input', 'openai', 'fixture-model')
     returning id`,
    [OWNER, `approval-claim-${randomUUID()}`],
  );
  const checkpointId = await pause(run!.id, 1, 1, args);
  return { runId: run!.id, checkpointId };
}

async function pause(
  runId: string,
  version: number,
  completedSteps: number,
  args: Record<string, unknown>,
): Promise<string> {
  const [checkpoint] = await db.query<{ id: string }>(
    `insert into public.cloud_agent_approval_checkpoints
       (run_id, user_id, version, session_id, turn_id, next_event_sequence, completed_steps,
        request, messages, pending_tool_calls)
     values ($1, $2, $3, 'session-1', 'turn-1', 6, $4, '{}'::jsonb, '[]'::jsonb, $5::jsonb)
     returning id`,
    [runId, OWNER, version, completedSteps, JSON.stringify([{ ...SEND, args }])],
  );
  return checkpoint!.id;
}

async function checkpointState(checkpointId: string): Promise<string | undefined> {
  const [row] = await db.query<{ state: string }>(
    `select state from public.cloud_agent_approval_checkpoints where id = $1`,
    [checkpointId],
  );
  return row?.state;
}

const APPROVE = [{ toolCallId: SEND.id, decision: 'approved' as const }];

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; rows are removed afterwards.
describe.skipIf(!connectionString)('an approval claim answers only for the run owner, once', () => {
  it("finds no checkpoint for another user's approval and leaves it waiting", async () => {
    const { runId, checkpointId } = await pausedRun();

    await expect(
      claimCloudAgentApprovalCheckpoint(db, { userId: OTHER, runId, approvals: APPROVE }),
    ).rejects.toBeInstanceOf(CloudAgentApprovalCheckpointNotFoundError);

    expect(await checkpointState(checkpointId)).toBe('pending');
  });

  it('refuses a replayed approval once the checkpoint was answered', async () => {
    const { runId, checkpointId } = await pausedRun();

    const claim = await claimCloudAgentApprovalCheckpoint(db, {
      userId: OWNER,
      runId,
      approvals: APPROVE,
    });
    await completeCloudAgentApprovalCheckpoint(db, {
      userId: OWNER,
      checkpointId,
      leaseToken: claim.leaseToken,
    });

    await expect(
      claimCloudAgentApprovalCheckpoint(db, { userId: OWNER, runId, approvals: APPROVE }),
    ).rejects.toBeInstanceOf(CloudAgentApprovalCheckpointConflictError);
    expect(await checkpointState(checkpointId)).toBe('resolved');
  });

  it('refuses to approve a run whose cancellation was requested', async () => {
    const { runId, checkpointId } = await pausedRun();
    await db.execute(
      `update public.cloud_agent_runs set cancellation_requested_at = now() where id = $1`,
      [runId],
    );

    await expect(
      claimCloudAgentApprovalCheckpoint(db, { userId: OWNER, runId, approvals: APPROVE }),
    ).rejects.toBeInstanceOf(CloudAgentApprovalCheckpointConflictError);

    expect(await checkpointState(checkpointId)).toBe('pending');
    const [run] = await db.query<{ state: string }>(
      `select state from public.cloud_agent_runs where id = $1`,
      [runId],
    );
    expect(run?.state).toBe('awaiting_input');
  });

  it('refuses a concurrent second claim while the first is resuming', async () => {
    const { runId } = await pausedRun();

    await claimCloudAgentApprovalCheckpoint(db, { userId: OWNER, runId, approvals: APPROVE });

    await expect(
      claimCloudAgentApprovalCheckpoint(db, { userId: OWNER, runId, approvals: APPROVE }),
    ).rejects.toBeInstanceOf(CloudAgentApprovalCheckpointConflictError);
  });

  it('binds a replayed decision to the earlier action, so a new pause of the same call id is refused', async () => {
    const { runId, checkpointId } = await pausedRun();
    const first = await claimCloudAgentApprovalCheckpoint(db, {
      userId: OWNER,
      runId,
      approvals: APPROVE,
    });
    const shownHash = toolApprovalActionHash(
      first.checkpoint,
      first.checkpoint.pendingToolCalls[0]!,
    );
    await completeCloudAgentApprovalCheckpoint(db, {
      userId: OWNER,
      checkpointId,
      leaseToken: first.leaseToken,
    });
    await db.execute(`update public.cloud_agent_runs set state = 'awaiting_input' where id = $1`, [
      runId,
    ]);
    await pause(runId, 2, 2, { ...SEND.args, to: ['eve@example.com'] });

    const second = await claimCloudAgentApprovalCheckpoint(db, {
      userId: OWNER,
      runId,
      approvals: APPROVE,
    });

    expect(
      checkToolApprovalActions(
        second.checkpoint,
        second.checkpoint.pendingToolCalls,
        [{ tool_call_id: SEND.id, decision: 'approved', action_hash: shownHash }],
        { requireHash: true },
      ),
    ).toEqual({ ok: false, code: 'tool_approval_action_mismatch' });
    await releaseCloudAgentApprovalCheckpoint(db, {
      userId: OWNER,
      runId,
      checkpointId: second.checkpoint.id,
      leaseToken: second.leaseToken,
    });
  });

  it('reproduces the hash it was shown from the stored row', async () => {
    const { runId } = await pausedRun({
      subject: 'Numbers',
      to: 'ana@example.com',
      cc: 'ben@example.com',
    });
    const claim = await claimCloudAgentApprovalCheckpoint(db, {
      userId: OWNER,
      runId,
      approvals: APPROVE,
    });
    const shown = toolApprovalActionHash(
      { sessionId: 'session-1', turnId: 'turn-1', completedSteps: 1 },
      { ...SEND, args: { cc: 'ben@example.com', to: 'ana@example.com', subject: 'Numbers' } },
    );

    expect(
      checkToolApprovalActions(
        claim.checkpoint,
        claim.checkpoint.pendingToolCalls,
        [{ tool_call_id: SEND.id, decision: 'approved', action_hash: shown }],
        { requireHash: true },
      ),
    ).toEqual({ ok: true });
  });
});

const DEVICE_ID = 'device-1';

// A run its owner or its agent's deletion asked to stop, parked at a checkpoint
// of the given kind. Every claim must leave it parked rather than resume it.
async function stoppingRun(
  kind: 'input' | 'device' | 'pause',
): Promise<{ runId: string; checkpointId: string }> {
  const [run] = await db.query<{ id: string }>(
    `insert into public.cloud_agent_runs
       (user_id, request_id, origin_surface, work_mode, state, provider, model,
        cancellation_requested_at)
     values ($1, $2, 'web', 'chat', $3, 'openai', 'fixture-model', now())
     returning id`,
    [OWNER, `stopping-claim-${randomUUID()}`, kind === 'pause' ? 'paused' : 'awaiting_input'],
  );
  const [checkpoint] = await db.query<{ id: string }>(
    `insert into public.cloud_agent_approval_checkpoints
       (run_id, user_id, version, session_id, turn_id, next_event_sequence, completed_steps,
        request, messages, pending_tool_calls, checkpoint_kind, input_requests, request_state,
        device_step)
     values ($1, $2, 1, 'session-1', 'turn-1', 6, 1, '{}'::jsonb, '[]'::jsonb, $3::jsonb, $4,
             $5::jsonb, $6::jsonb, $7::jsonb)
     returning id`,
    [
      run!.id,
      OWNER,
      JSON.stringify(kind === 'pause' ? [] : [SEND]),
      kind,
      kind === 'input' ? JSON.stringify({ [SEND.id]: { priority: { type: 'string' } } }) : null,
      kind === 'input' ? JSON.stringify({ [SEND.id]: { round: 0 } }) : null,
      kind === 'device'
        ? JSON.stringify({
            deviceId: DEVICE_ID,
            deviceName: 'Laptop',
            steps: [{ toolCallId: SEND.id, summary: 'Click Send' }],
          })
        : null,
    ],
  );
  return { runId: run!.id, checkpointId: checkpoint!.id };
}

async function runState(runId: string): Promise<string | undefined> {
  const [row] = await db.query<{ state: string }>(
    `select state from public.cloud_agent_runs where id = $1`,
    [runId],
  );
  return row?.state;
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; rows are removed afterwards.
describe.skipIf(!connectionString)('no checkpoint claim resumes a run being stopped', () => {
  it('refuses an input answer', async () => {
    const { runId, checkpointId } = await stoppingRun('input');

    await expect(
      claimCloudAgentInputCheckpoint(db, {
        userId: OWNER,
        runId,
        inputs: [{ toolCallId: SEND.id, inputResponses: { priority: 'high' } }],
      }),
    ).rejects.toBeInstanceOf(CloudAgentApprovalCheckpointConflictError);
    expect(await checkpointState(checkpointId)).toBe('pending');
    expect(await runState(runId)).toBe('awaiting_input');
  });

  it('refuses a device step result', async () => {
    const { runId, checkpointId } = await stoppingRun('device');

    await expect(
      claimCloudAgentDeviceCheckpoint(db, {
        userId: OWNER,
        runId,
        deviceId: DEVICE_ID,
        results: [{ toolCallId: SEND.id, content: 'clicked', isError: false }],
      }),
    ).rejects.toBeInstanceOf(CloudAgentApprovalCheckpointConflictError);
    expect(await checkpointState(checkpointId)).toBe('pending');
    expect(await runState(runId)).toBe('awaiting_input');
  });

  it('refuses a Resume after Pause', async () => {
    const { runId, checkpointId } = await stoppingRun('pause');

    await expect(
      claimCloudAgentPauseCheckpoint(db, { userId: OWNER, runId }),
    ).rejects.toBeInstanceOf(CloudAgentApprovalCheckpointConflictError);
    expect(await checkpointState(checkpointId)).toBe('pending');
    expect(await runState(runId)).toBe('paused');
  });

  it('refuses caller tool results', async () => {
    const { runId } = await stoppingRun('input');

    await expect(
      claimCloudAgentCallerCheckpoint(db, {
        userId: OWNER,
        organizationId: null,
        resume: {
          schema_version: AGENT_EVENT_SCHEMA_VERSION,
          run_id: runId,
          turn_id: 'turn-1',
          next_event_sequence: 6,
          tool_results: [{ tool_call_id: SEND.id, content: 'done' }],
        },
      }),
    ).rejects.toThrow(/cancelled/);
    expect(await runState(runId)).toBe('awaiting_input');
  });
});
