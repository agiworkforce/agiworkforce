import 'server-only';

import { createHash } from 'node:crypto';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { CouncilTaskKind } from '@agiworkforce/cloud-contracts';
import { clampReasoningEffort } from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { recordCloudAgentRunAlive } from '@/lib/services/cloud-agent-run-liveness';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';

import { addressesIn } from './checks';
import {
  callCouncilModel,
  councilUsageKey,
  readCouncilToolCharge,
  releaseCouncilHold,
  settleCouncilReceipt,
  type CouncilCall,
  type CouncilCallOutcome,
  type CouncilToolCharge,
} from './model-call';
import { readReview, visibleDraft } from './parse';
import { roomWithin, shapeOf } from './pricing';
import {
  buildCouncilPrompt,
  COUNCIL_PROMPT_VERSION,
  labelsShownTo,
  type CouncilPrompt,
} from './prompts';
import { isUsable, namesOfWithheld, readableDraft, readReply } from './reply';
import { readWorkspaceMaxEffort } from './resources';
import { readCouncilSettings } from './settings';
import {
  agentById,
  councilSources,
  type CouncilAgentState,
  type CouncilState,
  type CouncilTaskState,
} from './state';
import { loadCouncil, type CouncilKey } from './store';
import {
  claimTask,
  endTask,
  findReusableResult,
  keepStoppedText,
  listLostCalls,
  markSettled,
  recordAnswer,
  recordHold,
  recordLostCall,
  recordReuse,
  recordStarted,
  renewTask,
  returnTask,
  startNextAttempt,
  STOPPED_NOTE,
  type LostCall,
  type TaskClaim,
  type TaskHeartbeat,
} from './task-store';

/** What a task tells the step after it. The answer itself is in the database, never here. */
export type CouncilTaskReport =
  | { taskId: string; outcome: 'done' }
  /** The plan or credits do not cover this now, so the council waits for the person. */
  | { taskId: string; outcome: 'usage_limit'; message: string };

const RENEW_INTERVAL_MS = 4_000;
const LIVENESS_EVERY = 7;
const RETRY_BASE_MS = 5_000;
const RETRY_MOST_MS = 120_000;
/** The table’s own bound. Each attempt has its own key in the ledger. */
const MOST_ATTEMPTS = 1_000;
/** As many addresses as the tool loop keeps. */
const MOST_ADDRESSES = 512;
/** Shown to the person beside an answer that stopped at its length limit. */
export const CUT_NOTE = 'This stopped at its length limit.';

/**
 * Calls whose whole input is the request and the roster, so the same input asks
 * for the same thing. Answers and judgements are never reused: they are worth
 * having because they are made afresh.
 */
const REUSABLE_KINDS: ReadonlySet<CouncilTaskKind> = new Set(['plan', 'challenge']);

/** Calls that end work already paid for. A full usage window does not stop them. */
const FINISHING_KINDS: ReadonlySet<CouncilTaskKind> = new Set(['decide', 'correct', 'verify']);

function inputHash(input: {
  agent: CouncilAgentState;
  prompt: CouncilPrompt;
  effort: string | undefined;
  maxTokens: number;
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        COUNCIL_PROMPT_VERSION,
        input.agent.model,
        input.effort ?? null,
        input.maxTokens,
        input.prompt.system,
        input.prompt.messages,
        input.prompt.tools,
        input.prompt.json,
      ]),
    )
    .digest('hex');
}

function retryDelay(attempt: number, retryAfterMs: number | null): number {
  return Math.min(RETRY_MOST_MS, Math.max(retryAfterMs ?? 0, RETRY_BASE_MS * 3 ** (attempt - 1)));
}

/**
 * Ends what an earlier process left behind, and says which try this is. A process
 * that went away counts as one even if it had held nothing yet, or a task that
 * takes its process down each time would be picked up for ever.
 */
async function recover(
  db: DatabaseAdapter,
  key: CouncilKey,
  claim: TaskClaim,
  taskId: string,
): Promise<{ attempt: number; tries: number }> {
  if (!claim.lost) return { attempt: claim.attempt, tries: claim.tries };
  const held = claim.billingState !== 'none' && claim.billingState !== 'released';
  const spent = held ? await endLostHold(db, key, { ...claim, taskId }) : NOTHING_SPENT;
  const next = { attempt: claim.attempt + (held ? 1 : 0), tries: claim.tries + 1 };
  await startNextAttempt(db, key, { taskId, leaseToken: claim.leaseToken }, { ...next, spent });
  return next;
}

/**
 * Whether a critic speaks only of answers it was shown. One that objects to another
 * letter has mixed them up, and its objection would reach nobody.
 */
function knowsItsAnswers(
  state: CouncilState,
  agent: CouncilAgentState,
  task: CouncilTaskState,
  text: string,
): boolean {
  if (task.kind !== 'review') return true;
  const shown = new Set(labelsShownTo(state, agent, task.round));
  return (readReview(text)?.answers ?? []).every(
    (answer) => shown.has(answer.label) || answer.objections.length === 0,
  );
}

const NOTHING_SPENT: CouncilToolCharge = { chargeMicrousd: 0, creditMicrousd: 0 };

/** Ends the hold of a call whose process went away. What its tools used by then is still owed. */
async function endLostHold(
  db: DatabaseAdapter,
  key: CouncilKey,
  call: LostCall,
): Promise<CouncilToolCharge> {
  if (call.hold) {
    await releaseCouncilHold({
      db,
      userId: key.userId,
      hold: call.hold,
      started: call.billingState === 'started',
      reason: 'process_lost',
    }).catch((error: unknown) => {
      // The lease on the hold ends it when this cannot.
      logger.warn({ error, runId: key.runId }, '[council] a lost hold was not released');
    });
  }
  return readCouncilToolCharge(
    db,
    key.userId,
    councilUsageKey({ runId: key.runId, taskId: call.taskId, attempt: call.attempt }),
    { andCall: true },
  );
}

/** Closes the books of an ended council: nothing it had running is left held or uncounted. */
export async function endLostCalls(db: DatabaseAdapter, key: CouncilKey): Promise<void> {
  for (const call of await listLostCalls(db, key)) {
    await recordLostCall(db, key, call.taskId, await endLostHold(db, key, call));
  }
}

export async function runCouncilTask(input: {
  db: DatabaseAdapter;
  key: CouncilKey;
  launchId: string;
  taskId: string;
}): Promise<CouncilTaskReport> {
  const { db, key, launchId, taskId } = input;
  const done: CouncilTaskReport = { taskId, outcome: 'done' };
  const claim = await claimTask(db, key, { taskId, launchId });
  if (!claim) return done;
  const owned = { taskId, leaseToken: claim.leaseToken, launchId };

  const state = await loadCouncil(db, key);
  const task = state?.tasks.find((entry) => entry.id === taskId);
  const agent = state && task ? agentById(state, task.agentId) : undefined;
  if (!state || !task || !agent) return done;

  const settings = await readCouncilSettings();
  const { attempt, tries } = await recover(db, key, claim, taskId);
  if (claim.lost && tries >= settings.callAttempts) {
    await endTask(db, key, owned, 'failed', 'This was interrupted too many times.');
    return done;
  }

  const { plan: planTier } = await resolveEntitlementBundle(db, key.userId, {
    ...(key.organizationId ? { workspaceOrganizationId: key.organizationId } : {}),
    throwOnSeatLookupError: true,
  });
  // A rule of the workspace that changed since the start holds from the next call on.
  const allowed = await readWorkspaceMaxEffort(db, key);
  state.maxEffort = allowed
    ? (clampReasoningEffort(state.maxEffort ?? allowed, allowed) ?? allowed)
    : state.maxEffort;
  const prompt = buildCouncilPrompt(state, task);
  const shape = shapeOf(state, task, planTier, prompt);
  const allowance = task.allowanceMicrousd ?? state.spendLimitMicrousd;
  const room = roomWithin(agent.model, prompt, shape, allowance);
  if (!room) {
    await endTask(db, key, owned, 'failed', 'There was not enough left of the limit for this.');
    return done;
  }

  // What a call with tools finds changes, so only the same words are answered from what is kept.
  const hash = shape.tools
    ? null
    : inputHash({ agent, prompt, effort: shape.effort, maxTokens: shape.maxTokens });
  if (hash) {
    const earlier = await findReusableResult(db, key, {
      inputHash: hash,
      kind: task.kind,
      agentKey: agent.key,
      withinMinutes: REUSABLE_KINDS.has(task.kind) ? settings.reuseMinutes : 0,
      continuedFromRunId: state.continuedFromRunId,
    });
    if (earlier && (await recordReuse(db, key, owned, { ...earlier, inputHash: hash }))) {
      return done;
    }
  }

  const found = councilSources(state).map((source) => source.url);
  const said = state.messages.filter((message) => message.author === 'person');
  const { outcome, heartbeat } = await callWhileOwned(
    { db, key, owned, kind: task.kind },
    ({ signal, onText, endedBy, keepStopped }) =>
      callCouncilModel({
        db,
        userId: key.userId,
        organizationId: key.organizationId,
        planTier,
        conversationId: state.conversationId,
        runId: key.runId,
        taskId,
        attempt,
        tries,
        leaseToken: claim.leaseToken,
        model: agent.model,
        prompt,
        shape,
        room,
        allowanceMicrousd: allowance,
        timeoutMs: settings.callTimeoutMs,
        signal,
        endedBy,
        keepStopped,
        // As in a chat, how the person wants replies written is not something they keep private.
        privateContext: state.contextText !== '' || said.length > 0,
        shownUrls: addressesIn(
          [state.objective, state.instructionsText, ...said.map(({ body }) => body)].join('\n'),
        ).slice(0, MOST_ADDRESSES),
        foundUrls: found.slice(0, MOST_ADDRESSES),
        accepts: (text, afterTools) =>
          isUsable(task, text, afterTools) && knowsItsAnswers(state, agent, task, text),
        finishing: FINISHING_KINDS.has(task.kind) && state.funding === 'plan',
        onText,
        onHeld: (hold) => recordHold(db, key, owned, hold),
        onStarted: () => recordStarted(db, key, owned),
        onAnswered: (receipt) => {
          const reply = readReply(task, receipt.text, receipt.afterTools);
          const { withheld } = receipt;
          const notes = [
            receipt.cut ? CUT_NOTE : '',
            withheld.length > 0 ? `This could not ${namesOfWithheld(withheld)}.` : '',
          ];
          const shares = task.kind === 'work' || task.kind === 'lead';
          return recordAnswer(
            db,
            key,
            owned,
            {
              output: reply.output,
              structured:
                withheld.length > 0
                  ? { ...(reply.structured as object | null), withheld }
                  : reply.structured,
              note: notes.filter(Boolean).join(' ') || null,
              inputHash: receipt.cut ? null : hash,
              artifact: shares ? { agentId: agent.id, name: task.title } : null,
            },
            receipt,
          );
        },
      }),
  );

  switch (outcome.kind) {
    case 'answered':
      if (outcome.settled) await markSettled(db, key, taskId);
      return done;
    case 'usage_limit':
      await returnTask(db, key, owned, {
        attempt: Math.min(MOST_ATTEMPTS, attempt + 1),
        tries,
        delayMs: 0,
        note: null,
        spent: outcome.tools,
      });
      return { taskId, outcome: 'usage_limit', message: outcome.message };
    case 'stopped':
      if (heartbeat === 'moved') {
        // Nobody stopped it: the council went to another workflow, which does it again.
        await returnTask(db, key, owned, {
          attempt: Math.min(MOST_ATTEMPTS, attempt + 1),
          tries,
          delayMs: 0,
          note: null,
          spent: outcome.tools,
        });
        return done;
      }
      if (outcome.kept) await recordLostCall(db, key, taskId, outcome.tools);
      else await endTask(db, key, owned, 'cancelled', STOPPED_NOTE, outcome.tools);
      return done;
    case 'failed': {
      // A model that twice wrote what nobody can read is not asked a third time.
      const most = outcome.unreadable ? Math.min(2, settings.callAttempts) : settings.callAttempts;
      if (outcome.retryable && tries + 1 < most) {
        await returnTask(db, key, owned, {
          attempt: Math.min(MOST_ATTEMPTS, attempt + 1),
          tries: tries + 1,
          delayMs: retryDelay(tries + 1, outcome.retryAfterMs),
          note: `${outcome.message} Trying again.`,
          spent: outcome.tools,
        });
      } else {
        await endTask(db, key, owned, 'failed', outcome.message, outcome.tools);
      }
      return done;
    }
  }
}

/**
 * Makes the call while its lease is renewed, what it writes is shown, and a stop
 * reaches it. A failed look at the database does not end a paid call; losing the
 * lease does.
 */
async function callWhileOwned(
  scope: {
    db: DatabaseAdapter;
    key: CouncilKey;
    owned: { taskId: string; leaseToken: string; launchId: string };
    kind: CouncilTaskKind;
  },
  call: (
    watch: Pick<CouncilCall, 'signal' | 'onText' | 'endedBy' | 'keepStopped'>,
  ) => Promise<CouncilCallOutcome>,
): Promise<{ outcome: CouncilCallOutcome; heartbeat: TaskHeartbeat }> {
  const { db, key, owned, kind } = scope;
  const controller = new AbortController();
  let written = '';
  let stored = '';
  /** The last of it that the person could read. */
  let shown = '';
  let beats = 0;
  let busy = false;
  let heartbeat: TaskHeartbeat = 'on';
  const beat = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    try {
      const draft = visibleDraft(written);
      const now = await renewTask(db, key, owned, draft === stored ? null : draft);
      stored = draft;
      if (heartbeat === 'on') heartbeat = now;
      if (now !== 'on') controller.abort();
      else shown = readableDraft(kind, stored) || shown;
      beats += 1;
      if (beats % LIVENESS_EVERY === 1) {
        await recordCloudAgentRunAlive(db, {
          userId: key.userId,
          organizationId: key.organizationId,
          runId: key.runId,
        });
      }
    } catch (error) {
      logger.warn({ error, runId: key.runId }, '[council] a task could not be renewed');
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => void beat(), RENEW_INTERVAL_MS);
  try {
    await beat();
    const outcome = await call({
      signal: controller.signal,
      onText: (text) => {
        written = text;
      },
      endedBy: () => (heartbeat === 'on' ? null : heartbeat === 'stopped' ? 'person' : 'platform'),
      keepStopped: async () => {
        if (shown === '') return false;
        return keepStoppedText(db, key, owned, readableDraft(kind, visibleDraft(written)) || shown);
      },
    });
    return { outcome, heartbeat };
  } finally {
    clearInterval(timer);
  }
}

/** Finishes the ledger’s side of answers that are already stored. */
export async function settleCouncilAnswers(
  db: DatabaseAdapter,
  key: CouncilKey,
  answers: ReadonlyArray<{
    taskId: string;
    kind: string;
    hold: Parameters<typeof settleCouncilReceipt>[0]['hold'];
    usage: Parameters<typeof settleCouncilReceipt>[0]['usage'];
  }>,
  conversationId: string | null,
): Promise<void> {
  for (const answer of answers) {
    try {
      await settleCouncilReceipt({
        db,
        userId: key.userId,
        hold: answer.hold,
        usage: answer.usage,
        conversationId,
        kind: answer.kind,
      });
      await markSettled(db, key, answer.taskId);
    } catch (error) {
      logger.error(
        { error, runId: key.runId, taskId: answer.taskId },
        '[council] a stored answer is still not settled',
      );
    }
  }
}
