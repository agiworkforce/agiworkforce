import {
  COUNCIL_ESTIMATE_PATH,
  COUNCIL_PATH,
  COUNCIL_PRESETS_PATH,
  COUNCIL_RUNS_PATH,
  COUNCIL_STAGES,
  CouncilAgentReplySchema,
  CouncilEstimateReplySchema,
  CouncilOverviewReplySchema,
  CouncilPresetReplySchema,
  CouncilPresetsReplySchema,
  CouncilRunPollReplySchema,
  CouncilRunReplySchema,
  CouncilStartReplySchema,
  councilAgentPath,
  councilPresetPath,
  councilRunActionsPath,
  councilRunPath,
  isCouncilSettled,
  type CouncilAction,
  type CouncilAgentReply,
  type CouncilEstimateReply,
  type CouncilEstimateRequest,
  type CouncilOverviewReply,
  type CouncilPreset,
  type CouncilPresetWrite,
  type CouncilRun,
  type CouncilRunPollReply,
  type CouncilStage,
  type CouncilStartReply,
  type CouncilStartRequest,
} from '@agiworkforce/cloud-contracts';

/** What every app needs to use a council. The server runs it, so an app only asks and shows. */

export interface CouncilRequestInit {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

/**
 * An app’s own signed-in request to its account server. It resolves to the parsed
 * JSON body and rejects when the answer is not a success, with its HTTP status as
 * `status` where the server answered.
 */
export type CouncilTransport = (path: string, init: CouncilRequestInit) => Promise<unknown>;

export interface CouncilApi {
  overview(signal?: AbortSignal): Promise<CouncilOverviewReply>;
  estimate(request: CouncilEstimateRequest, signal?: AbortSignal): Promise<CouncilEstimateReply>;
  presets(): Promise<CouncilPreset[]>;
  savePreset(input: CouncilPresetWrite): Promise<CouncilPreset>;
  updatePreset(id: string, input: CouncilPresetWrite): Promise<CouncilPreset>;
  deletePreset(id: string): Promise<void>;
  start(request: CouncilStartRequest): Promise<CouncilStartReply>;
  poll(runId: string, since: number | null, signal?: AbortSignal): Promise<CouncilRunPollReply>;
  agent(runId: string, agentId: string, signal?: AbortSignal): Promise<CouncilAgentReply>;
  act(runId: string, action: CouncilAction): Promise<CouncilRun>;
}

export function createCouncilApi(request: CouncilTransport): CouncilApi {
  const get = (path: string, signal?: AbortSignal) =>
    request(path, { method: 'GET', ...(signal ? { signal } : {}) });
  const write = (
    method: 'POST' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ) =>
    request(path, {
      method,
      ...(body === undefined ? {} : { body }),
      ...(signal ? { signal } : {}),
    });
  return {
    overview: async (signal) => CouncilOverviewReplySchema.parse(await get(COUNCIL_PATH, signal)),
    estimate: async (input, signal) =>
      CouncilEstimateReplySchema.parse(await write('POST', COUNCIL_ESTIMATE_PATH, input, signal)),
    presets: async () => CouncilPresetsReplySchema.parse(await get(COUNCIL_PRESETS_PATH)).presets,
    savePreset: async (input) =>
      CouncilPresetReplySchema.parse(await write('POST', COUNCIL_PRESETS_PATH, input)).preset,
    updatePreset: async (id, input) =>
      CouncilPresetReplySchema.parse(await write('PATCH', councilPresetPath(id), input)).preset,
    deletePreset: async (id) => {
      await write('DELETE', councilPresetPath(id));
    },
    start: async (input) =>
      CouncilStartReplySchema.parse(await write('POST', COUNCIL_RUNS_PATH, input)),
    poll: async (runId, since, signal) =>
      CouncilRunPollReplySchema.parse(
        await get(
          since === null ? councilRunPath(runId) : `${councilRunPath(runId)}?since=${since}`,
          signal,
        ),
      ),
    agent: async (runId, agentId, signal) =>
      CouncilAgentReplySchema.parse(await get(councilAgentPath(runId, agentId), signal)),
    act: async (runId, action) =>
      CouncilRunReplySchema.parse(await write('POST', councilRunActionsPath(runId), action)).run,
  };
}

const POLL_MS = 1_500;
/** A council that is held or slow is looked at less often, and a server that fails less still. */
const SLOWEST_POLL_MS = 15_000;

export interface FollowCouncilOptions {
  onChange(run: CouncilRun): void;
  signal?: AbortSignal;
  /** Resolves after the wait, or at once when the signal aborts. For tests and app timers. */
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Failures in a row after which the last error is thrown. */
  mostFailures?: number;
}

/** A refusal that asking again cannot change: signed out, not theirs, or not there. */
function isFinalRefusal(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return (
    typeof status === 'number' && status >= 400 && status < 500 && ![408, 425, 429].includes(status)
  );
}

/**
 * Follows a council until it ends or waits for a person, and returns it as it is
 * then. Stopping to follow does not stop the council. Null when it was aborted
 * before the council was ever read.
 */
export async function followCouncil(
  api: Pick<CouncilApi, 'poll'>,
  runId: string,
  options: FollowCouncilOptions,
): Promise<CouncilRun | null> {
  const wait = options.wait ?? pause;
  const mostFailures = options.mostFailures ?? 8;
  let run: CouncilRun | null = null;
  let quiet = 0;
  let failures = 0;
  while (!options.signal?.aborted) {
    try {
      const reply = await api.poll(runId, run?.revision ?? null, options.signal);
      failures = 0;
      if (reply.changed) {
        quiet = 0;
        run = reply.run;
        options.onChange(run);
        if (isCouncilSettled(run) || run.hold) return run;
      } else quiet += 1;
    } catch (error) {
      if (options.signal?.aborted) break;
      failures += 1;
      if (failures >= mostFailures || isFinalRefusal(error)) throw error;
    }
    const slower = Math.max(Math.floor(quiet / 10), failures);
    await wait(Math.min(SLOWEST_POLL_MS, POLL_MS * 2 ** Math.min(slower, 4)), options.signal);
  }
  return run;
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });
}

const FINISHED = new Set(['completed', 'failed', 'cancelled', 'skipped']);

export interface CouncilStageCount {
  stage: CouncilStage;
  /** One-based, for “step 2 of 6”. */
  step: number;
  steps: number;
  finished: number;
  total: number;
}

/** Where a council is, for an app that has room for one line of it. */
export function councilStageCount(run: Pick<CouncilRun, 'stage' | 'tasks'>): CouncilStageCount {
  const steps = COUNCIL_STAGES.length - 1;
  const tasks = run.tasks.filter((task) => task.stage === run.stage);
  return {
    stage: run.stage,
    step: Math.min(steps, COUNCIL_STAGES.indexOf(run.stage) + 1),
    steps,
    finished: tasks.filter((task) => FINISHED.has(task.status)).length,
    total: tasks.length,
  };
}
