'use client';

import { useState } from 'react';
import { Button } from '@agiworkforce/ui';
import {
  endedShortOfImprovement,
  isActiveImprovementTask,
  type ImprovementStepView,
  type ImprovementTaskState,
  type ImprovementTaskView,
} from '@agiworkforce/cloud-contracts/improvement';

import { changeTask } from '../lib/api';
import { formatAgo, formatSpend, formatStepTime } from '../lib/format';
import {
  STEP_LABEL,
  STEP_STATE_LABEL,
  TASK_KIND_LABEL,
  TASK_STATE_LABEL,
  agentName,
} from '../lib/labels';
import type { ConsoleAction } from '../lib/useConsoleAction';
import type { ImprovementViewer } from '../lib/viewer';
import { IssueLink, Mark } from './ConsoleParts';

const TASK_TONE: Readonly<Record<ImprovementTaskState, 'good' | 'warning' | 'plain'>> = {
  queued: 'plain',
  running: 'plain',
  succeeded: 'good',
  failed: 'warning',
  blocked: 'warning',
  cancelled: 'plain',
};

function StepRow({ step }: { step: ImprovementStepView }) {
  return (
    <li className="flex flex-col gap-1 border-t border-border py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Mark
          tone={step.state === 'passed' ? 'good' : step.state === 'failed' ? 'warning' : 'plain'}
        >
          {STEP_STATE_LABEL[step.state]}
        </Mark>
        <span>{STEP_LABEL[step.step]}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {formatStepTime(step.durationMs)}
          {step.costMicrousd > 0 ? `, ${formatSpend(step.costMicrousd)}` : ''}
        </span>
      </div>
      <p className="break-words text-muted-foreground">{step.summary}</p>
      {step.command ? (
        <p className="break-all font-mono text-xs">
          {step.command}
          {step.exitCode === null ? '' : ` (exit code ${step.exitCode})`}
        </p>
      ) : null}
      {step.outputTail ? (
        <details>
          <summary className="min-h-6 cursor-pointer text-xs text-muted-foreground">
            What it printed last
          </summary>
          <pre
            tabIndex={0}
            className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md bg-muted p-3 font-mono text-xs"
          >
            {step.outputTail}
          </pre>
        </details>
      ) : null}
    </li>
  );
}

/** One piece of engineering work: who does it, how far it got, what each step ran and said. */
export function TaskCard({
  task,
  viewer,
  now,
  action,
  namesIssue,
}: {
  task: ImprovementTaskView;
  viewer: ImprovementViewer;
  now: number;
  action: ConsoleAction;
  /** False where the problem is already on screen. */
  namesIssue: boolean;
}) {
  const active = isActiveImprovementTask(task.state);
  const [open, setOpen] = useState(active);
  const stopped = endedShortOfImprovement(task.state);
  const name = `${TASK_KIND_LABEL[task.kind]} for ${task.issueRef}`;

  const stop = () =>
    action.confirm({
      title: `Stop “${name}”?`,
      description:
        task.state === 'running'
          ? 'The runner stops within half a minute. What it has written so far is thrown away and what it spent stays spent. You can start it again.'
          : 'No runner takes it. You can start it again.',
      confirmLabel: 'Stop it',
      destructive: true,
      onConfirm: () =>
        action.run(`${task.id}:cancel`, 'Stopped.', () =>
          changeTask(task.id, { action: 'cancel' }),
        ),
    });

  const retry = () =>
    action.run(`${task.id}:retry`, 'Queued again as a new attempt.', () =>
      changeTask(task.id, { action: 'retry' }),
    );

  return (
    <article
      aria-label={name}
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Mark tone={TASK_TONE[task.state]}>
          {task.cancelRequested && active ? 'Stopping' : TASK_STATE_LABEL[task.state]}
        </Mark>
        <span className="text-sm font-medium">{TASK_KIND_LABEL[task.kind]}</span>
        {namesIssue ? (
          <span className="min-w-0 text-sm">
            <IssueLink issue={{ id: task.issueId, ref: task.issueRef, title: task.issueTitle }} />
          </span>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        {agentName(task.agent)}, attempt {task.attempt}. {formatSpend(task.spentMicrousd)} of{' '}
        {formatSpend(task.budgetMicrousd)} spent.{' '}
        {task.finishedAt
          ? `Ended ${formatAgo(task.finishedAt, now)}.`
          : task.startedAt
            ? `Started ${formatAgo(task.startedAt, now)}.`
            : `Queued ${formatAgo(task.createdAt, now)}.`}
      </p>
      {task.failureReason ? <p className="break-words text-sm">{task.failureReason}</p> : null}
      {task.steps.length > 0 ? (
        <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
          <summary className="min-h-6 cursor-pointer text-sm">
            {task.steps.length} {task.steps.length === 1 ? 'step' : 'steps'}
          </summary>
          <ol className="mt-2">
            {task.steps.map((step, index) => (
              <StepRow key={`${step.step}:${index}`} step={step} />
            ))}
          </ol>
        </details>
      ) : null}
      {viewer.mayEngineer && (active || stopped) ? (
        <div className="flex flex-wrap gap-2">
          {active ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={action.busy !== null || task.cancelRequested}
              isLoading={action.busy === `${task.id}:cancel`}
              onClick={stop}
            >
              Stop
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={action.busy !== null}
              isLoading={action.busy === `${task.id}:retry`}
              onClick={() => void retry()}
            >
              Try again
            </Button>
          )}
        </div>
      ) : null}
    </article>
  );
}
