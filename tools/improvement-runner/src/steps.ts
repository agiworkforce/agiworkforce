import type { RunnerApi } from './api.ts';
import type { ImprovementStep, ImprovementStepState, RunnerTask } from './contract.ts';
import { messageOf, TaskStopped } from './errors.ts';
import type { Log } from './log.ts';
import type { Redact } from './redact.ts';

export interface StepReport {
  readonly summary: string;
  readonly command?: string | null;
  readonly exitCode?: number | null;
  readonly durationMs?: number;
  readonly costMicrousd?: number;
  readonly output?: string | null;
}

export type ReportStep = (
  step: ImprovementStep,
  state: ImprovementStepState,
  report: StepReport,
) => Promise<void>;

// eslint-disable-next-line no-control-regex -- colours and control characters are what is removed
const CONTROL = /\u001b\[[0-9;?]*[A-Za-z]|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

export function clean(text: string, redact: Redact): string {
  return redact(text.replace(CONTROL, '')).trim();
}

/** Tells the server what was run and what came back, in the sizes it takes. */
export function createStepReporter(
  api: RunnerApi,
  task: RunnerTask,
  redact: Redact,
  log: Log,
): ReportStep {
  return async (step, state, report) => {
    log(`task ${task.id}: ${step} ${state}`);
    const output = report.output ? clean(report.output, redact).slice(-4_000) : '';
    const exitCode = report.exitCode ?? null;
    try {
      await api.step(task, {
        step,
        state,
        summary: clean(report.summary, redact).slice(0, 600) || step,
        command: report.command ? clean(report.command, redact).slice(0, 1_000) : null,
        exitCode: exitCode === null ? null : Math.min(255, Math.max(-1, exitCode)),
        durationMs: Math.min(86_400_000, Math.max(0, Math.round(report.durationMs ?? 0))),
        costMicrousd: report.costMicrousd ?? 0,
        outputTail: output || null,
      });
    } catch (error) {
      if (error instanceof TaskStopped) throw error;
      // The record is worth having, and the work is worth more: a lost step does not end it.
      log(`task ${task.id}: the step could not be recorded (${messageOf(error)})`);
    }
  };
}
