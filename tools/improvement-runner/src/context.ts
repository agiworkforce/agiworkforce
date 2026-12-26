import type { CheckContext } from './check-programs.ts';
import type { RunnerTask } from './contract.ts';
import type { FindsCredential } from './credentials.ts';
import type { Engine, EngineMode, EngineResult } from './engines/engine.ts';
import { TaskFailed } from './errors.ts';
import type { GitHub } from './github.ts';
import type { Git } from './git.ts';
import { throwIfStopped } from './lease.ts';
import type { Redact } from './redact.ts';
import type { Spending } from './spending.ts';
import type { ReportStep } from './steps.ts';
import type { Workspace } from './workspace.ts';

/** Everything one task works with. */
export interface TaskContext {
  readonly task: RunnerTask;
  readonly workspace: Workspace;
  readonly engine: Engine;
  readonly spending: Spending;
  readonly rules: string;
  readonly checks: CheckContext;
  readonly report: ReportStep;
  readonly git: Git;
  readonly github: GitHub;
  readonly redact: Redact;
  readonly findsCredential: FindsCredential;
  readonly signal: AbortSignal;
}

export interface Answered {
  readonly output: unknown;
  readonly costMicrousd: number;
  readonly result: EngineResult;
}

const MAX_TURNS: Readonly<Record<EngineMode, number>> = { read: 60, edit: 120 };

/** One model call inside the budget. Its cost is counted whether or not it gave an answer. */
export async function askModel(
  context: TaskContext,
  call: {
    readonly mode: EngineMode;
    readonly prompt: string;
    readonly schema: Readonly<Record<string, unknown>>;
    /** Share of the whole budget to keep back for what comes after. */
    readonly keepShare?: number;
  },
): Promise<Answered> {
  const { task, workspace, spending, signal } = context;
  const budgetMicrousd = spending.allowance(call.keepShare);
  const result = await context.engine.ask({
    mode: call.mode,
    cwd: workspace.tree,
    scratch: workspace.folder,
    rules: context.rules,
    prompt: call.prompt,
    schema: call.schema,
    modelTier: task.modelTier,
    budgetMicrousd,
    maxTurns: MAX_TURNS[call.mode],
    timeoutMs: task.maxMinutes * 60_000,
    signal,
  });
  const costMicrousd = spending.record(result.costMicrousd, budgetMicrousd);
  throwIfStopped(signal);
  return { output: result.failure ? null : result.output, costMicrousd, result };
}

export function requireAnswer(answered: Answered): unknown {
  if (answered.output === null) {
    throw new TaskFailed(answered.result.failure ?? 'The model gave no answer');
  }
  return answered.output;
}
