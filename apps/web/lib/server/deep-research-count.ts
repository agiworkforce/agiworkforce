import 'server-only';

import { createHash, randomUUID } from 'node:crypto';

import { planCountLimitMessage } from '@agiworkforce/types';
import { z } from 'zod';

import { logger } from '@/lib/logger';
import { getKeyValueStore } from '@/lib/server/key-value';
import { admitCountedUse } from '@/lib/server/plan-count-store';
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';

export const DEEP_RESEARCH_LIMIT_REACHED_CODE = 'deep_research_limit_reached';
export const DEEP_RESEARCH_COUNT_UNAVAILABLE_CODE = 'deep_research_count_unavailable';

const RUN_KEY_PREFIX = 'agi:research-run';
const PLAN_KEY_PREFIX = 'agi:research-plan';
/** The most steps a run's plan record keeps: an approved plan and the steps the run adds. */
const MAX_PLAN_KEYS = 200;
/** A counted run can be continued within its week, the shortest window it is counted in. */
const RUN_TTL_SECONDS = 7 * 24 * 60 * 60;
/**
 * Continuations one counted run may make without being counted again: the
 * answers to its clarifying questions, the approval of its plan and a retry or
 * resume. Each continuation is handed a fresh id, so an id works once.
 */
export const MAX_DEEP_RESEARCH_CONTINUATIONS = 3;
const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface DeepResearchRunAdmission {
  /** What the client sends back as `research_resume.run_id` to continue this run. */
  runId: string;
  /** Gives the run, or the continuation, back when the turn never started. */
  release: () => Promise<void>;
}

/** A plan step as the continuation and the run name it: what it searches for. */
export interface ResearchPlanStepRef {
  description: string;
  query?: string | undefined;
}

/** A step a resume reports as already done; a completed search is carried into the run. */
export interface ResearchPriorStepRef extends ResearchPlanStepRef {
  type: string;
  status: string;
}

/**
 * The steps a request runs: the plan it approves and the searches it carries
 * as done, which the research loop runs a plan from without asking again.
 */
function stepsRun(input: {
  approvedSteps?: readonly ResearchPlanStepRef[] | undefined;
  priorSteps?: readonly ResearchPriorStepRef[] | undefined;
}): ResearchPlanStepRef[] {
  return [
    ...(input.approvedSteps ?? []),
    ...(input.priorSteps ?? []).filter(
      (step) => step.type === 'search' && step.status === 'completed',
    ),
  ];
}

/**
 * What the store keeps of a counted run. `executed` is set once a continuation
 * has run an approved plan; from then on a continuation may only run steps the
 * run already holds, so one count buys one plan and its retries.
 */
interface RunRecord {
  left: number;
  executed: boolean;
  /** A digest of the question the run was counted for; a continuation asks the same one. */
  question: string | null;
}

const RunRecordSchema = z.object({
  left: z.number().int(),
  executed: z.boolean().optional(),
  question: z.string().nullable().optional(),
});

function runKey(userId: string, runId: string): string {
  return `${RUN_KEY_PREFIX}:${userId}:${runId}`;
}

function planKey(userId: string, runId: string): string {
  return `${PLAN_KEY_PREFIX}:${userId}:${runId}`;
}

// A step is kept as a digest of what it searches for, so no question text is stored.
// Text is kept as a digest of its normalized form, so none of it is stored.
function textDigest(text: string | null | undefined): string | null {
  const normalized = (text ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return normalized ? createHash('sha256').update(normalized).digest('hex').slice(0, 32) : null;
}

function stepDigest(step: ResearchPlanStepRef): string | null {
  return textDigest(step.query?.trim() || step.description);
}

function stepDigests(steps: readonly ResearchPlanStepRef[]): string[] {
  return [...new Set(steps.flatMap((step) => stepDigest(step) ?? []))];
}

// Stores may hand back the JSON they were given or the value it encodes.
function decoded(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function recordRun(userId: string, runId: string, record: RunRecord): Promise<boolean> {
  const store = getKeyValueStore();
  if (!store) return false;
  try {
    await store.set(runKey(userId, runId), JSON.stringify(record), {
      ttlSeconds: RUN_TTL_SECONDS,
    });
    return true;
  } catch (error) {
    logger.error({ error, userId }, '[deep-research] a run record could not be kept');
    return false;
  }
}

async function readPlan(userId: string, runId: string): Promise<string[]> {
  const raw = await getKeyValueStore()?.get<unknown>(planKey(userId, runId));
  const parsed = z.array(z.string()).max(MAX_PLAN_KEYS).safeParse(decoded(raw));
  return parsed.success ? parsed.data : [];
}

async function writePlan(userId: string, runId: string, digests: readonly string[]): Promise<void> {
  await getKeyValueStore()?.set(
    planKey(userId, runId),
    JSON.stringify(digests.slice(0, MAX_PLAN_KEYS)),
    { ttlSeconds: RUN_TTL_SECONDS },
  );
}

async function keepPlan(userId: string, runId: string, digests: readonly string[]): Promise<void> {
  await writePlan(userId, runId, digests).catch((error: unknown) =>
    logger.warn({ error, userId }, '[deep-research] a run plan could not be kept'),
  );
}

/**
 * Adds the steps a running plan holds now, including those the run added as it
 * went, to its record, so a retry of any of them continues the run. Called only
 * by a turn that runs an approved plan; a turn that only proposes one records
 * nothing, or a later approval of a new plan would read as a retry.
 */
export async function rememberResearchPlanSteps(
  userId: string,
  runId: string | undefined,
  steps: readonly ResearchPlanStepRef[],
): Promise<void> {
  if (!runId) return;
  try {
    const held = await readPlan(userId, runId);
    const merged = [...new Set([...held, ...stepDigests(steps)])];
    if (merged.length > held.length) await writePlan(userId, runId, merged);
  } catch (error) {
    logger.warn({ error, userId }, '[deep-research] a run plan could not be recorded');
  }
}

async function forgetRun(userId: string, runId: string): Promise<void> {
  await getKeyValueStore()
    ?.delete(runKey(userId, runId))
    .catch(() => undefined);
}

/**
 * Takes the record of a counted run, so the id cannot be used again, and says
 * how many continuations it had left. Null when the id names no run of this
 * user's, has none left, or the store cannot answer: the caller counts a new run.
 */
async function claimRun(userId: string, runId: string): Promise<RunRecord | null> {
  const store = getKeyValueStore();
  if (!store) return null;
  const key = runKey(userId, runId);
  try {
    const parsed = RunRecordSchema.safeParse(decoded(await store.get<unknown>(key)));
    if (!parsed.success || parsed.data.left <= 0) return null;
    if ((await store.delete(key)) !== 1) return null;
    return {
      left: parsed.data.left,
      executed: parsed.data.executed === true,
      question: parsed.data.question ?? null,
    };
  } catch (error) {
    logger.error({ error, userId }, '[deep-research] a run record could not be read');
    return null;
  }
}

/**
 * Counts one Deep Research run against the plan's weekly and monthly runs
 * (weeklyDeepResearch, monthlyDeepResearch in the catalog). A run is counted
 * when it starts; {@link admitDeepResearchContinuation} continues it without a
 * second count. A refusal names when runs start again; a count that cannot be
 * kept refuses rather than runs uncounted. `release` gives the run back when
 * the turn never started, such as when its usage could not be reserved.
 */
export async function admitDeepResearchRun(input: {
  userId: string;
  plan: string | null | undefined;
  /** The steps the counted request runs at once; a request that only plans has none. */
  runsSteps?: readonly ResearchPlanStepRef[];
  /** The question the run is counted for: the person's latest message. */
  question?: string;
  now?: Date;
}): Promise<DeepResearchRunAdmission> {
  const admission = await admitCountedUse({
    plan: input.plan,
    feature: 'deep_research',
    keyPrefix: 'research',
    userId: input.userId,
    ...(input.now ? { now: input.now } : {}),
  });
  if (admission.outcome === 'admitted') {
    const runId = randomUUID();
    const runs = stepDigests(input.runsSteps ?? []);
    await recordRun(input.userId, runId, {
      left: MAX_DEEP_RESEARCH_CONTINUATIONS,
      executed: runs.length > 0,
      question: textDigest(input.question),
    });
    if (runs.length > 0) await keepPlan(input.userId, runId, runs);
    return {
      runId,
      release: async () => {
        await forgetRun(input.userId, runId);
        await admission.release();
      },
    };
  }
  if (admission.outcome === 'unavailable') {
    throw new ManagedUsageRequestError(
      'Deep Research runs can’t be counted right now, so this one did not start. Try again in a moment.',
      503,
      DEEP_RESEARCH_COUNT_UNAVAILABLE_CODE,
    );
  }
  const error = new ManagedUsageRequestError(
    planCountLimitMessage(input.plan, 'deep_research', admission.refusal),
    429,
    DEEP_RESEARCH_LIMIT_REACHED_CODE,
  );
  error.limitContext = {
    resetsAt: admission.refusal.resetsAt.toISOString(),
    alternativeModel: null,
  };
  throw error;
}

/**
 * A request that continues a run: its clarifying answers, the approved plan, a
 * retry or a resume. Only an id this server issued for a counted run of the
 * same user continues it, once, within its bound; anything else, a missing or
 * replayed id included, is counted as the new run it would otherwise start.
 *
 * A continuation asks the question the run was counted for, whitespace and
 * case aside. The first approved plan may be any the person edited; once it
 * has run, a continuation that runs steps the run does not hold is counted as a
 * new run. Either mismatch leaves the id for the run's own retry. A plan record
 * that cannot be read holds nothing, so such a continuation is counted.
 */
export async function admitDeepResearchContinuation(input: {
  userId: string;
  plan: string | null | undefined;
  runId: string | null | undefined;
  approvedSteps?: readonly ResearchPlanStepRef[];
  priorSteps?: readonly ResearchPriorStepRef[];
  question?: string;
  now?: Date;
}): Promise<DeepResearchRunAdmission> {
  const runsSteps = stepsRun(input);
  const countNewRun = () =>
    admitDeepResearchRun({
      userId: input.userId,
      plan: input.plan,
      runsSteps,
      ...(input.question !== undefined ? { question: input.question } : {}),
      ...(input.now ? { now: input.now } : {}),
    });
  const priorRunId = input.runId?.trim().toLowerCase() ?? '';
  const prior = RUN_ID_PATTERN.test(priorRunId) ? await claimRun(input.userId, priorRunId) : null;
  if (prior === null) return countNewRun();

  const runs = stepDigests(runsSteps);
  const held = await readPlan(input.userId, priorRunId).catch((): string[] => []);
  const askedElsewhere = textDigest(input.question) !== prior.question;
  if (askedElsewhere || (prior.executed && runs.some((digest) => !held.includes(digest)))) {
    await recordRun(input.userId, priorRunId, prior);
    return countNewRun();
  }

  const runId = randomUUID();
  const executed = prior.executed || runs.length > 0;
  await recordRun(input.userId, runId, {
    left: prior.left - 1,
    executed,
    question: prior.question,
  });
  if (executed) await keepPlan(input.userId, runId, [...new Set([...held, ...runs])]);
  return {
    runId,
    release: async () => {
      await forgetRun(input.userId, runId);
      await recordRun(input.userId, priorRunId, prior);
    },
  };
}
