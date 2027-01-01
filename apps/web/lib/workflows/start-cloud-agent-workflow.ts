import 'server-only';

import { observeFreeLaneAttemptFailure } from '@/lib/services/free-lane/runtime-state-service';
import { withCloudAgentRunCancellation } from '@/lib/services/cloud-agent-run-cancellation';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { start, type WorkflowReadableStream } from 'workflow/api';
import { withTimeout } from '@agiworkforce/utils';

import { WORKFLOW_WORLD_CALL_DEADLINE_MS } from '@/lib/deadline-policy';

import { buildApprovalCheckpointRequest } from '@/app/api/llm/v1/chat/completions/lib/approval-checkpoint-request';
import { ADAPTER_PROVIDERS } from '@/app/api/llm/v1/chat/completions/lib/adapter-providers';
import { buildManagedAgentStream } from '@/app/api/llm/v1/chat/completions/lib/managed-agent-stream';
import { createFailoverPlan } from '@/app/api/llm/v1/chat/completions/lib/managed-failover';
import type { ProcessedRequest } from '@/app/api/llm/v1/chat/completions/lib/request-processor';
import { runToolLoop, type ApprovalMode } from '@/app/api/llm/v1/chat/completions/lib/tool-loop';
import {
  PLATFORM_ADMIN_ENV_VAR,
  isPlatformAdmin,
} from '@/features/admin/lib/platform-admin-access';
import { isAppError } from '@/lib/errors';
import { assertCapabilityAvailable } from '@/lib/feature-flags/capability-gate';
import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import { WORK_CAPABILITY } from '@/lib/feature-flags/kill-switches';
import { managedCloudDataRegion } from '@/lib/server/data-region';
import { logger } from '@/lib/logger';
import { OBSERVABILITY_ATTRIBUTE } from '@/lib/observability/attributes';
import { withSpan, type ActiveSpan } from '@/lib/observability/span';
import { buildRunDetachedStream } from './durable-stream-bounds';
import { claimLiveDurableStream, isDurableTransportCoolingDown } from './durable-stream-liveness';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';
import { createObservedProviderUsage } from '@/lib/services/managed-usage-accounting-service';
import { recordManagedAutoMemoryTurn } from '@/lib/services/managed-auto-memory-service';
import {
  completeCloudAgentApprovalCheckpoint,
  isCloudAgentRunCancellationRequested,
  isCloudAgentRunPauseRequested,
  saveCloudAgentApprovalCheckpoint,
  saveCloudAgentCallerCheckpoint,
  saveCloudAgentDeviceCheckpoint,
  saveCloudAgentInputCheckpoint,
  saveCloudAgentPauseCheckpoint,
  takeCloudAgentRunSteers,
} from '@/lib/services/cloud-agent-run-service';
import { makeUserConnectorExecutor } from '@/lib/user-connector-tools';
import type { ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';
import {
  attachCloudAgentWorkflow,
  supersedeCloudAgentWorkflow,
} from '@/lib/services/cloud-agent-execution-service';
import { withClearedDevice } from '@/lib/device-steps/device-clearance';
import { cloudAgentWorkflow } from './cloud-agent-workflow';
import {
  buildCloudAgentWorkflowInput,
  CloudAgentWorkflowBillingUnavailableError,
  type CloudAgentWorkflowInput,
} from './cloud-agent-workflow-input';
import { areDurableInitialTurnsEnabled } from './durable-initial-turns';
import { CloudAgentCapabilityRefusedError } from './cloud-agent-capability-refusal';
import type { ConnectorToolPermissions } from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import {
  connectorToolNames,
  createCloudAgentToolPermissionGate,
} from './cloud-agent-tool-permission-gate';

const CLOUD_AGENT_ENQUEUE_SPAN = 'workflow.enqueue';
const CLOUD_AGENT_QUEUE_NAME = 'cloud-agent-turn';

/**
 * The one choke point every Work caller reaches, so the switch is read here
 * rather than at each entry point. Refusing before the span means a switched
 * off capability starts no run and leaves nothing to unwind.
 */
function workFlagSubject(input: WorkAdmissionInput): FlagSubject {
  return {
    userId: input.userId,
    workspaceId: input.processed.organizationId ?? null,
    surface: input.processed.chatSurface,
    role: null,
    plan: null,
    region: managedCloudDataRegion(),
    country: null,
    clientVersion: null,
    internalStaff: isPlatformAdmin(input.userId, process.env[PLATFORM_ADMIN_ENV_VAR]),
  };
}

/** Exported for a caller that must know the answer before it does what it cannot undo. */
export async function assertWorkAdmitted(input: WorkAdmissionInput): Promise<void> {
  if (input.processed.chatRequest.work_mode !== 'agiwork') return;
  try {
    await assertCapabilityAvailable(workFlagSubject(input), WORK_CAPABILITY, 'Multi-step tasks');
  } catch (error) {
    if (isAppError(error) && error.userSafe) throw new CloudAgentCapabilityRefusedError(error);
    throw error;
  }
}

type WorkAdmissionInput = Pick<StartCloudAgentWorkflowExecutionInput, 'userId' | 'processed'>;

export interface StartCloudAgentWorkflowExecutionInput {
  db: DatabaseAdapter;
  runId: string;
  userId: string;
  processed: ProcessedRequest;
  mcpTools: WebMcpToolDef[];
  approvalMode: ApprovalMode;
  toolApprovalPolicy?: ToolApprovalPolicy;
  connectorPermissions?: ConnectorToolPermissions;
  /** The run's Allow for this task grants; `connectorPermissions` already carries them inline. */
  taskToolGrants?: readonly string[];
  continuation?: CloudAgentWorkflowInput['continuation'];
  predecessorApproval?: CloudAgentWorkflowInput['predecessorApproval'];
  research?: CloudAgentWorkflowInput['research'];
}

/**
 * The durable primitive: hand this turn to the Workflow platform and attach the
 * run to it. Throws when the platform refuses, when the turn carries no
 * reservation to replay, or when the durable attachment cannot be recorded.
 *
 * Prefer {@link runCloudAgentTurn} at an entry point; this export stays because
 * "start durably, no fallback" is still a meaningful thing to ask for.
 */
export async function startCloudAgentWorkflowExecution(
  input: StartCloudAgentWorkflowExecutionInput,
): Promise<{
  workflowRunId: string;
  readable: WorkflowReadableStream<Uint8Array>;
  cancel: () => Promise<void>;
}> {
  await assertWorkAdmitted(input);
  return withSpan(
    CLOUD_AGENT_ENQUEUE_SPAN,
    {
      kind: 'producer',
      domain: 'task',
      attributes: {
        [OBSERVABILITY_ATTRIBUTE.queueName]: CLOUD_AGENT_QUEUE_NAME,
        [OBSERVABILITY_ATTRIBUTE.runId]: input.runId,
        [OBSERVABILITY_ATTRIBUTE.sessionId]: input.processed.conversationId,
        [OBSERVABILITY_ATTRIBUTE.turnId]: input.processed.requestId,
      },
    },
    (span) => enqueueCloudAgentWorkflow(input, span),
  );
}

export class CloudAgentWorkflowUncertainStartError extends Error {
  constructor(
    readonly workflowRunId: string,
    cause: unknown,
  ) {
    super('An admitted durable agent turn could not be stopped', { cause });
    this.name = 'CloudAgentWorkflowUncertainStartError';
  }
}

async function enqueueCloudAgentWorkflow(
  input: StartCloudAgentWorkflowExecutionInput,
  span: ActiveSpan,
): Promise<{
  workflowRunId: string;
  readable: WorkflowReadableStream<Uint8Array>;
  cancel: () => Promise<void>;
}> {
  const workflowInput = buildCloudAgentWorkflowInput(input);
  const workflowRun = await withTimeout(
    () => start(cloudAgentWorkflow, [workflowInput]),
    WORKFLOW_WORLD_CALL_DEADLINE_MS,
  );
  span.setAttributes({ [OBSERVABILITY_ATTRIBUTE.queueJobId]: workflowRun.runId });
  const cancel = async () => {
    await withTimeout(() => workflowRun.cancel(), WORKFLOW_WORLD_CALL_DEADLINE_MS);
  };
  try {
    await attachCloudAgentWorkflow(input.db, {
      userId: input.userId,
      runId: input.runId,
      workflowRunId: workflowRun.runId,
    });
  } catch (error) {
    const stopped = await cancel().then(
      () => true,
      () => false,
    );
    if (!stopped) throw new CloudAgentWorkflowUncertainStartError(workflowRun.runId, error);
    throw error;
  }

  return {
    workflowRunId: workflowRun.runId,
    readable: workflowRun.getReadable<Uint8Array>(),
    cancel,
  };
}

/**
 * Takes a stalled durable turn back so it can be served request-scoped. A
 * workflow cancel only records an event and never stops the step already
 * running, so the run is first marked as no longer this workflow's; the step
 * polls that mark and stops without settling or charging anything more.
 * False when the mark could not be written: the step may still be running, so
 * the caller must follow the durable run instead of starting the turn again.
 */
export async function handOverStalledCloudAgentWorkflow(
  db: DatabaseAdapter,
  input: {
    userId: string;
    organizationId: string | null;
    runId: string;
    workflow: { workflowRunId: string; cancel: () => Promise<void> };
  },
): Promise<boolean> {
  try {
    await supersedeCloudAgentWorkflow(db, {
      userId: input.userId,
      organizationId: input.organizationId,
      runId: input.runId,
      workflowRunId: input.workflow.workflowRunId,
    });
  } catch (error) {
    logger.error(
      { error, runId: input.runId, workflowRunId: input.workflow.workflowRunId },
      'A stalled durable turn could not be handed over; it stays durable',
    );
    return false;
  }
  await input.workflow.cancel().catch((error: unknown) => {
    logger.warn(
      { error, runId: input.runId, workflowRunId: input.workflow.workflowRunId },
      'Cancelling a handed-over durable agent turn failed; its step stops on the handover mark',
    );
  });
  return true;
}

export type CloudAgentTransportKind = 'durable' | 'inline';

/**
 * Why a turn that asked for the durable transport did not get it. Carried on the
 * result so a degraded turn is reportable rather than silently indistinguishable
 * from a durable one.
 */
export type CloudAgentTransportDegradeReason =
  | 'kill_switch'
  | 'no_reservation'
  | 'workflow_start_failed'
  | 'workflow_stream_stalled'
  | 'transport_cooling_down';

export interface RunCloudAgentTurnInput extends StartCloudAgentWorkflowExecutionInput {
  /**
   * What to do when the durable transport is unavailable.
   *
   * `'inline'`, run the turn request-scoped instead: same SSE wire, same run
   * journal, same checkpoints, same settlement. The turn is merely no longer
   * detachable.
   * `'fail'`, rethrow and let the caller answer for it.
   *
   * This degrades the TRANSPORT ONLY. Every authorization gate an entry point
   * runs, auth, managed compute, organization policy, spend limit, checkpoint
   * ownership, connector permissions, runs before a transport is chosen and is
   * unaffected by which one is picked.
   */
  onDurableUnavailable: 'inline' | 'fail';
  /**
   * The entry request's abort signal. Required, because the inline transport
   * must be able to abort the in-flight provider call when the client goes away
   * rather than bill a whole agentic turn nobody sees.
   */
  signal: AbortSignal;
  /** Settlement reason recorded when an inline turn ends normally. */
  completionReason: string;
  /** Settlement reason recorded when an inline turn is cancelled. */
  cancellationReason: string;
  /** Bind a connector executor for the inline loop only when connectors are in play. */
  hasConnectorTools?: boolean;
}

export interface CloudAgentTurnTransport {
  transport: CloudAgentTransportKind;
  /** Null on the inline transport: there is no durable run to reattach to. */
  workflowRunId: string | null;
  readable: ReadableStream<Uint8Array>;
  degradedReason?: CloudAgentTransportDegradeReason;
}

/**
 * Run one agent turn on the best transport available.
 *
 * This is the single execution entry every agent turn passes through, an
 * initial turn, an approval resume, an input resume. Durability used to be
 * decided ad hoc at each entry point, which produced the two defects this
 * function exists to remove:
 *
 *  - AGI-126: the initial turn went durable only when it held a MANAGED usage
 *    reservation, so a free-trial turn got a `cloud_agent_runs` row that LOOKED
 *    durable, listed by the runs API, claimable by the approval APIs, and then
 *    died with the client connection, and a pause it recorded could never be
 *    resumed. Both reservations now cross the invocation boundary (see
 *    `CloudAgentWorkflowBilling`), so the tier no longer decides the transport.
 *    The workflow rehydrates the Free access marker onto
 *    `processed.freeTrial`, preserving feature policy and any shared event
 *    reservation without creating an account usage allowance.
 *
 *  - AGI-39: the resume entry points always started the durable workflow with no
 *    fallback, so a Workflow-platform outage, or the AGI_DURABLE_INITIAL_TURNS
 *    kill-switch being engaged, turned every pending approval and input resume
 *    into a 503, even though `runToolLoop` has always been able to run that same
 *    resume request-scoped. `onDurableUnavailable: 'inline'` reaches that path.
 */
export async function runCloudAgentTurn(
  input: RunCloudAgentTurnInput,
): Promise<CloudAgentTurnTransport> {
  const degrade = async (
    reason: CloudAgentTransportDegradeReason,
    error?: unknown,
  ): Promise<CloudAgentTurnTransport> => {
    if (input.onDurableUnavailable === 'fail') {
      throw error instanceof Error ? error : new Error(`Durable transport unavailable: ${reason}`);
    }
    logger.warn(
      {
        ...(error ? { error } : {}),
        reason,
        userId: input.userId,
        runId: input.runId,
        requestId: input.processed.requestId,
        resume: Boolean(input.continuation?.resume),
      },
      'Durable agent transport unavailable; running this turn request-scoped',
    );
    return {
      transport: 'inline',
      workflowRunId: null,
      readable: buildInlineCloudAgentTurn({
        ...input,
        processed: await withClearedDevice(input.db, input.userId, input.processed),
        approvalMode: input.approvalMode,
      }),
      degradedReason: reason,
    };
  };

  const handOffToAdmittedWorkflow = (
    workflowRunId: string,
    reason: CloudAgentTransportDegradeReason,
    error?: unknown,
  ): CloudAgentTurnTransport => {
    if (input.onDurableUnavailable === 'fail') {
      throw error instanceof Error ? error : new Error(`Durable transport unavailable: ${reason}`);
    }
    logger.error(
      {
        ...(error ? { error } : {}),
        reason,
        userId: input.userId,
        runId: input.runId,
        workflowRunId,
        requestId: input.processed.requestId,
      },
      'Admitted durable agent turn could not be stopped; the client follows it in the run journal',
    );
    return {
      transport: 'durable',
      workflowRunId,
      readable: buildRunDetachedStream(input.runId),
      degradedReason: reason,
    };
  };

  if (!areDurableInitialTurnsEnabled()) return degrade('kill_switch');
  if (await isDurableTransportCoolingDown()) return degrade('transport_cooling_down');

  let workflow: Awaited<ReturnType<typeof startCloudAgentWorkflowExecution>>;
  try {
    workflow = await startCloudAgentWorkflowExecution(input);
  } catch (error) {
    if (error instanceof CloudAgentCapabilityRefusedError) throw error.refusal;
    if (error instanceof CloudAgentWorkflowUncertainStartError) {
      return handOffToAdmittedWorkflow(error.workflowRunId, 'workflow_start_failed', error);
    }
    return degrade(
      error instanceof CloudAgentWorkflowBillingUnavailableError
        ? 'no_reservation'
        : 'workflow_start_failed',
      error,
    );
  }

  const live = await claimLiveDurableStream(workflow.readable);
  if (live) {
    return {
      transport: 'durable',
      workflowRunId: workflow.workflowRunId,
      readable: live,
    };
  }
  const stopped = await handOverStalledCloudAgentWorkflow(input.db, {
    userId: input.userId,
    organizationId: input.processed.organizationId ?? null,
    runId: input.runId,
    workflow,
  });
  if (!stopped) {
    return handOffToAdmittedWorkflow(workflow.workflowRunId, 'workflow_stream_stalled');
  }
  return degrade('workflow_stream_stalled');
}

/**
 * The request-scoped twin of the durable workflow: the same tool loop, the same
 * SSE projection, the same run journal, the same settlement.
 *
 * Every non-terminal exit still records its boundary. An approval pause writes an
 * approval checkpoint; an MCP `input_required` pause writes an input checkpoint;
 * and a resume that carried a predecessor lease resolves that lease on the way
 * out. A turn never ends with work done and nothing recorded.
 */
function buildInlineCloudAgentTurn(input: RunCloudAgentTurnInput): ReadableStream<Uint8Array> {
  const { processed } = input;
  const permissionGate = createCloudAgentToolPermissionGate(input.db, {
    userId: input.userId,
    organizationId: processed.organizationId ?? null,
    connectorToolNames: connectorToolNames(input.mcpTools),
    conversationId: processed.conversationId,
    temporary: processed.conversationIsTemporary === true,
    disabledConnectorIds: processed.chatRequest.disabled_connector_ids,
  });
  const usage = createObservedProviderUsage();
  const cancellation = new AbortController();
  const signal = AbortSignal.any([input.signal, cancellation.signal]);
  let pauseCheckpointSaved = false;
  // The tool loop can rotate to a managed-failover candidate mid-run; keep the
  // serving view so attribution and settlement follow what actually answered.
  let serving: ProcessedRequest = processed;
  const failover = createFailoverPlan(processed, {
    signal,
    isProviderDispatchable: (candidate) => Boolean(ADAPTER_PROVIDERS[candidate]),
    modelPolicy: processed.modelPolicy ?? null,
    ...(processed.freeLane ? { onAttemptFailure: observeFreeLaneAttemptFailure } : {}),
  });

  let safetyDeclined = false;
  let providerFault = false;
  const generator = runToolLoop(processed, {
    onSafetyDeclined: () => {
      safetyDeclined = true;
    },
    onProviderFault: (fault) => {
      providerFault = fault;
    },
    mcpTools: input.mcpTools,
    approvalMode: input.approvalMode,
    ...(input.toolApprovalPolicy ? { toolApprovalPolicy: input.toolApprovalPolicy } : {}),
    ...(input.connectorPermissions ? { connectorPermissions: input.connectorPermissions } : {}),
    sessionGrantRefusal: (name, risk) => permissionGate.refusalFor(name, risk),
    userId: input.userId,
    agentRunId: input.runId,
    ...(input.hasConnectorTools
      ? { connectorExecutor: makeUserConnectorExecutor(input.userId, processed.organizationId) }
      : {}),
    usage,
    signal,
    // The durable transport replays a resume through these same options. The
    // inline one is not a lesser resume, it is the same resume, minus the
    // detachment.
    ...(input.continuation
      ? {
          ...(input.continuation.resume ? { resume: input.continuation.resume } : {}),
          eventSessionId: input.continuation.eventSessionId,
          eventTurnId: input.continuation.eventTurnId,
          initialEventSequence: input.continuation.initialEventSequence,
          initialCompletedSteps: input.continuation.initialCompletedSteps,
          invocationContinuation: input.continuation.invocationContinuation,
          ...(input.continuation.resumedFromPause
            ? { resumedFromPause: input.continuation.resumedFromPause }
            : {}),
        }
      : {}),
    failover: {
      next: (error, context) => {
        const attempt = failover.next(error, context);
        if (attempt) serving = attempt.processed;
        return attempt;
      },
    },
    isCancellationRequested: () =>
      isCloudAgentRunCancellationRequested(input.db, {
        userId: input.userId,
        runId: input.runId,
      }),
    isPauseRequested: () =>
      isCloudAgentRunPauseRequested(input.db, { userId: input.userId, runId: input.runId }),
    takeSteerMessages: () =>
      takeCloudAgentRunSteers(input.db, {
        userId: input.userId,
        organizationId: input.processed.organizationId ?? null,
        runId: input.runId,
      }),
    onPauseCheckpoint: async (checkpoint) => {
      await saveCloudAgentPauseCheckpoint(input.db, {
        userId: input.userId,
        runId: input.runId,
        sessionId: checkpoint.sessionId,
        turnId: checkpoint.turnId,
        nextEventSequence: checkpoint.nextEventSequence,
        completedSteps: checkpoint.completedSteps,
        request: buildApprovalCheckpointRequest(
          processed.chatRequest,
          processed.callerToolFields,
          processed.turnAttachments,
          processed.modelSelection,
          processed.turnToolProhibition,
          checkpoint.toolSchemaState,
          processed.contextPolicySnapshot,
          processed.largeFileTurn,
          checkpoint.turnTrust ?? processed.untrustedContextPresent,
          processed.llmRequest.turnContext,
          processed.assistantContinuationSeed,
        ),
        messages: checkpoint.messages,
        events: checkpoint.events,
      });
      pauseCheckpointSaved = true;
    },
    onCallerToolCheckpoint: async (checkpoint) => {
      const saved = await saveCloudAgentCallerCheckpoint(input.db, {
        userId: input.userId,
        organizationId: input.processed.organizationId ?? null,
        runId: input.runId,
        sessionId: checkpoint.sessionId,
        turnId: checkpoint.turnId,
        nextEventSequence: checkpoint.nextEventSequence,
        completedSteps: checkpoint.completedSteps,
        request: buildApprovalCheckpointRequest(
          processed.chatRequest,
          processed.callerToolFields,
          processed.turnAttachments,
          processed.modelSelection,
          processed.turnToolProhibition,
          checkpoint.toolSchemaState,
          processed.contextPolicySnapshot,
          processed.largeFileTurn,
          checkpoint.turnTrust ?? processed.untrustedContextPresent,
          processed.llmRequest.turnContext,
          processed.assistantContinuationSeed,
        ),
        messages: checkpoint.messages,
        pendingToolCalls: checkpoint.pendingToolCalls,
        events: checkpoint.events,
      });
      pauseCheckpointSaved = true;
      return saved;
    },
    onApprovalCheckpoint: async (checkpoint) => {
      await saveCloudAgentApprovalCheckpoint(input.db, {
        userId: input.userId,
        runId: input.runId,
        sessionId: checkpoint.sessionId,
        turnId: checkpoint.turnId,
        nextEventSequence: checkpoint.nextEventSequence,
        completedSteps: checkpoint.completedSteps,
        request: buildApprovalCheckpointRequest(
          processed.chatRequest,
          processed.callerToolFields,
          processed.turnAttachments,
          processed.modelSelection,
          processed.turnToolProhibition,
          checkpoint.toolSchemaState,
          processed.contextPolicySnapshot,
          processed.largeFileTurn,
          checkpoint.turnTrust ?? processed.untrustedContextPresent,
          processed.llmRequest.turnContext,
          processed.assistantContinuationSeed,
        ),
        messages: checkpoint.messages,
        pendingToolCalls: checkpoint.pendingToolCalls,
        events: checkpoint.events,
      });
      pauseCheckpointSaved = true;
    },
    onInputCheckpoint: async (checkpoint) => {
      await saveCloudAgentInputCheckpoint(input.db, {
        userId: input.userId,
        runId: input.runId,
        sessionId: checkpoint.sessionId,
        turnId: checkpoint.turnId,
        nextEventSequence: checkpoint.nextEventSequence,
        completedSteps: checkpoint.completedSteps,
        request: buildApprovalCheckpointRequest(
          processed.chatRequest,
          processed.callerToolFields,
          processed.turnAttachments,
          processed.modelSelection,
          processed.turnToolProhibition,
          checkpoint.toolSchemaState,
          processed.contextPolicySnapshot,
          processed.largeFileTurn,
          checkpoint.turnTrust ?? processed.untrustedContextPresent,
          processed.llmRequest.turnContext,
          processed.assistantContinuationSeed,
        ),
        messages: checkpoint.messages,
        pendingToolCalls: checkpoint.pendingToolCalls,
        inputRequests: checkpoint.inputRequests,
        requestState: checkpoint.requestState,
        events: checkpoint.events,
      });
      pauseCheckpointSaved = true;
    },
    onDeviceCheckpoint: async (checkpoint) => {
      await saveCloudAgentDeviceCheckpoint(input.db, {
        userId: input.userId,
        runId: input.runId,
        sessionId: checkpoint.sessionId,
        turnId: checkpoint.turnId,
        nextEventSequence: checkpoint.nextEventSequence,
        completedSteps: checkpoint.completedSteps,
        request: buildApprovalCheckpointRequest(
          processed.chatRequest,
          processed.callerToolFields,
          processed.turnAttachments,
          processed.modelSelection,
          processed.turnToolProhibition,
          checkpoint.toolSchemaState,
          processed.contextPolicySnapshot,
          processed.largeFileTurn,
          checkpoint.turnTrust ?? processed.untrustedContextPresent,
          processed.llmRequest.turnContext,
          processed.assistantContinuationSeed,
        ),
        messages: checkpoint.messages,
        pendingToolCalls: checkpoint.pendingToolCalls,
        deviceStep: checkpoint.deviceStep,
        events: checkpoint.events,
      });
      pauseCheckpointSaved = true;
    },
  });

  return buildManagedAgentStream({
    generator: withCloudAgentRunCancellation(generator, {
      db: input.db,
      userId: input.userId,
      runId: input.runId,
      controller: cancellation,
    }),
    processed,
    usage,
    userId: input.userId,
    getServingRequest: () => serving,
    completionReason: input.completionReason,
    cancellationReason: input.cancellationReason,
    runJournal: { db: input.db, userId: input.userId, runId: input.runId },
    persistsRunContinuation: Boolean(input.continuation),
    safetyDeclined: () => safetyDeclined,
    providerFault: () => providerFault,
    onTerminal: async (outcome, details) => {
      // The durable transport resolves the predecessor lease inside
      // settleWorkflowInvocation. Inline owes the same write: without it the
      // resumed checkpoint stays leased and its run can never be resumed again.
      if (input.predecessorApproval) {
        await completeCloudAgentApprovalCheckpoint(input.db, {
          userId: input.userId,
          checkpointId: input.predecessorApproval.checkpointId,
          leaseToken: input.predecessorApproval.leaseToken,
          outcome: outcome === 'failed' || outcome === 'cancelled' ? 'failed' : 'resolved',
        }).catch((error) => {
          logger.error(
            { error, userId: input.userId, runId: input.runId },
            'Inline agent turn could not resolve the predecessor approval lease',
          );
        });
      }
      // A turn the provider blocked starts no auto-memory call.
      if (!details?.safetyDeclined) {
        await recordManagedAutoMemoryTurn({
          db: input.db,
          userId: input.userId,
          processed,
          outcome,
        });
      }
    },
    preserveAwaitingInputOnCancel: () => pauseCheckpointSaved,
  });
}
