import type { CouncilTaskKind } from '@agiworkforce/cloud-contracts';

import {
  authorsObjectedTo,
  STARTED_AGAIN_NOTE,
  TAKEN_OFF_NOTE,
  toolFlags,
  wasMadeUpFor,
} from './planner';
import { labelsShownTo } from './prompts';
import {
  agentById,
  agentsWith,
  currentAnswer,
  hasResult,
  type CouncilAgentState,
  type CouncilState,
  type CouncilTaskState,
} from './state';

/**
 * What a council that goes on from an ended one keeps. A result is kept only
 * when nothing that came before it is missing: a decision written without an
 * answer that is asked for now has not read that answer.
 */

const DECIDE = 1_000;
const VERIFY = 1_001;

/** Where in a council a kind of work happens. Rounds of revision and review alternate. */
function placeOf(kind: CouncilTaskKind, round: number): number {
  switch (kind) {
    case 'plan':
      return 0;
    case 'challenge':
    case 'finalize_plan':
      return 1;
    case 'work':
    case 'lead':
    case 'replan':
      return 2;
    case 'respond':
      return 3;
    case 'revise':
      return 3 + 2 * round;
    case 'review':
      return 4 + 2 * round;
    case 'decide':
      return DECIDE;
    case 'verify':
    case 'correct':
      return VERIFY;
    case 'follow_up':
      return 3 + 2 * round;
  }
}

function taskPlace(task: CouncilTaskState): number {
  // A message is worked through in the stage it came in.
  if (task.kind === 'follow_up' && task.stage === 'work') return 2;
  return placeOf(task.kind, task.round);
}

function takesPart(agent: CouncilAgentState | undefined): boolean {
  return agent !== undefined && agent.control !== 'cancelled';
}

/** Preparatory work that ended without a result, and that nobody took off the plan or made up for. */
function missingWork(state: CouncilState): CouncilTaskState[] {
  return state.tasks.filter(
    (task) =>
      (task.kind === 'work' || task.kind === 'lead') &&
      !hasResult(task) &&
      task.note !== TAKEN_OFF_NOTE &&
      task.note !== STARTED_AGAIN_NOTE &&
      takesPart(agentById(state, task.agentId)) &&
      !wasMadeUpFor(state, task),
  );
}

/** Whether a lead reported again later. Only its last report is read, so only that one is written anew. */
function wasReportedAgain(state: CouncilState, task: CouncilTaskState): boolean {
  return state.tasks.some(
    (other) => other.kind === 'lead' && other.agentId === task.agentId && other.round > task.round,
  );
}

/** The missing work and everything that was built on it without it. */
function workToRepeat(state: CouncilState): Set<string> {
  const again = new Set(missingWork(state).map((task) => task.id));
  let known: number;
  do {
    known = again.size;
    for (const task of state.tasks) {
      const works =
        task.kind === 'work' || (task.kind === 'lead' && !wasReportedAgain(state, task));
      // What somebody delivered before they were stopped is all there will be from them.
      const canRepeat = takesPart(agentById(state, task.agentId));
      if (works && canRepeat && hasResult(task) && task.dependsOn.some((id) => again.has(id))) {
        again.add(task.id);
      }
    }
  } while (again.size > known);
  return again;
}

/** The earliest place where something another try could add is missing, or null when nothing is. */
export function firstGap(state: CouncilState): number | null {
  const delivered = (kind: CouncilTaskKind, agent: CouncilAgentState, round: number) =>
    state.tasks.some(
      (task) =>
        task.kind === kind && task.agentId === agent.id && task.round === round && hasResult(task),
    );
  if (!state.plan) return placeOf('plan', 0);
  // A failed one is named in the report. One that was cut off or left out was still to be made.
  const unexamined = state.tasks.some(
    (task) =>
      (task.kind === 'challenge' || task.kind === 'finalize_plan') &&
      (task.status === 'cancelled' || task.status === 'skipped') &&
      takesPart(agentById(state, task.agentId)),
  );
  const neverExamined =
    state.wrapUp !== null &&
    !state.plan.standard &&
    agentsWith(state, 'challenger').some(takesPart) &&
    !state.tasks.some((task) => task.kind === 'challenge');
  if (unexamined || neverExamined) return placeOf('challenge', 0);
  // Told to finish before the work was given out, a council has planned work nobody was asked for.
  const neverWorked = state.wrapUp !== null && !state.tasks.some((task) => task.stage === 'work');
  const planned =
    state.plan.workstreams.length > 0 || agentsWith(state, 'specialist').some(takesPart);
  if (missingWork(state).length > 0 || (neverWorked && planned)) return placeOf('work', 0);
  const responders = agentsWith(state, 'responder').filter(takesPart);
  if (responders.some((agent) => !currentAnswer(state, agent.id))) return placeOf('respond', 0);
  const reviewers = agentsWith(state, 'reviewer').filter(takesPart);
  if (reviewers.some((agent) => !delivered('review', agent, 0))) return placeOf('review', 0);
  for (let round = 1; round <= state.config.limits.reviewRounds; round += 1) {
    const authors = authorsObjectedTo(state, round - 1);
    if (authors.length === 0) break;
    if (authors.some((agent) => !delivered('revise', agent, round))) {
      return placeOf('revise', round);
    }
    if (round === state.config.limits.reviewRounds) break;
    const readers = reviewers.filter((agent) => labelsShownTo(state, agent, round).length > 0);
    if (readers.some((agent) => !delivered('review', agent, round))) {
      return placeOf('review', round);
    }
  }
  if (!state.tasks.some((task) => task.kind === 'decide' && hasResult(task))) return DECIDE;
  const verifiers = agentsWith(state, 'verifier').filter(takesPart);
  if (verifiers.some((agent) => !delivered('verify', agent, 0))) return VERIFY;
  const uncorrected =
    state.checks.some((check) => check.result === 'failed') &&
    !state.tasks.some((task) => task.kind === 'correct' && hasResult(task));
  return uncorrected ? VERIFY : null;
}

/**
 * The tasks the new council starts with. Everything before the gap is kept as it
 * ended, losses included, so they are neither done again nor forgotten. At the
 * gap only what was delivered is kept, and lost preparatory work waits to be done
 * again by the agent that has it. Everything after the gap is worked out anew.
 */
export function carriedTasks(state: CouncilState): CouncilTaskState[] {
  const gap = firstGap(state);
  if (gap === null) return [];
  const again = workToRepeat(state);
  const working = new Set(
    state.tasks.filter((task) => again.has(task.id)).map((task) => task.agentId),
  );
  return state.tasks.flatMap((task) => {
    const place = taskPlace(task);
    if (place > gap) return [];
    // Written beside work that is done again, it would stand in for the new result.
    if (task.kind === 'follow_up' && task.stage === 'work' && working.has(task.agentId)) return [];
    if (again.has(task.id)) return [reopened(task)];
    if (place < gap || hasResult(task)) return [task];
    // Its loss no longer matters once the work it was about is done again.
    if (task.kind === 'replan') return [{ ...task, status: 'skipped', note: STARTED_AGAIN_NOTE }];
    return task.stage === 'work' ? [task] : [];
  });
}

function reopened(task: CouncilTaskState): CouncilTaskState {
  return {
    ...task,
    status: 'pending',
    output: '',
    // What it reported is gone with its result. What it may use stays.
    structured: toolFlags(task),
    note: null,
    allowanceMicrousd: null,
    startedAt: null,
    completedAt: null,
  };
}
