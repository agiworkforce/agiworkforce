'use client';

import { useState } from 'react';
import type { CouncilMessage, CouncilRun, CouncilTask } from '@agiworkforce/cloud-contracts';
import { AgiMark, useUiTranslation, type UiTranslate } from '@agiworkforce/ui';
import { CircleCheck, CircleDashed, CirclePause, CircleSlash } from 'lucide-react';

import { inPhrase } from '@shared/utils/format';
import { cn } from '@shared/lib/utils';

import {
  holdSentence,
  memberName,
  MESSAGE_KIND_NAME,
  say,
  STAGE_NAME,
  TASK_STATUS_NAME,
} from '../lib/council-copy';
import { stageProgress, taskBoard, waitsFor, type StageState } from '../lib/council-progress';
import { useCouncilPanelStore } from '../stores/council-panel-store';
import { CouncilHoldActions, CouncilPlanOutline } from './CouncilHoldActions';
import { CouncilSection } from './CouncilSection';

const SHOWN_MESSAGES = 6;

function StageMark({ state, held }: { state: StageState; held: boolean }) {
  const className = 'h-4 w-4 shrink-0';
  if (state === 'current') {
    return held ? (
      <CirclePause className={cn(className, 'text-[var(--chat-text-secondary)]')} aria-hidden />
    ) : (
      <AgiMark size={16} spinning aria-hidden="true" />
    );
  }
  const Icon = state === 'done' ? CircleCheck : state === 'skipped' ? CircleSlash : CircleDashed;
  return (
    <Icon
      className={cn(
        className,
        state === 'done' ? 'text-[var(--chat-text-primary)]' : 'text-[var(--chat-text-muted)]',
      )}
      aria-hidden
    />
  );
}

const STAGE_STATE_NAME = {
  done: ['council.stageState.done', 'Done'],
  current: ['council.stageState.current', 'Now'],
  upcoming: ['council.stageState.upcoming', 'Later'],
  skipped: ['council.stageState.skipped', 'Skipped'],
} as const;

function Stages({ run }: { run: CouncilRun }) {
  const { t } = useUiTranslation('chat');
  return (
    <ol className="space-y-0.5">
      {stageProgress(run).map(({ stage, state, finished, total }) => (
        <li
          key={stage}
          data-state={state}
          {...(state === 'current' ? { 'aria-current': 'step' as const } : {})}
          className="flex min-h-7 items-center gap-2.5 text-sm"
        >
          <StageMark state={state} held={run.hold !== null} />
          <span
            className={cn(
              'min-w-0 flex-1 truncate',
              state === 'current'
                ? 'font-medium text-[var(--chat-text-primary)]'
                : state === 'done'
                  ? 'text-[var(--chat-text-primary)]'
                  : 'text-[var(--chat-text-secondary)]',
            )}
          >
            {say(t, STAGE_NAME[stage])}
          </span>
          <span className="shrink-0 text-xs text-[var(--chat-text-secondary)]">
            {state === 'current' && total > 0
              ? t('council.stage.count', '{{finished}} of {{total}}', { finished, total })
              : say(t, STAGE_STATE_NAME[state])}
          </span>
        </li>
      ))}
    </ol>
  );
}

function TaskRow({ run, task }: { run: CouncilRun; task: CouncilTask }) {
  const { t } = useUiTranslation('chat');
  const openAgent = useCouncilPanelStore((state) => state.openAgent);
  const agent = run.agents.find((candidate) => candidate.id === task.agentId);
  const waiting = waitsFor(run, task);
  return (
    <li>
      <button
        type="button"
        onClick={() => openAgent(task.agentId)}
        className="block w-full rounded-md px-2 py-1.5 text-start text-sm transition-colors hover:bg-[var(--chat-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11"
      >
        <span dir="auto" className="block text-start text-[var(--chat-text-primary)]">
          {task.title}
        </span>
        {agent ? (
          <span className="block truncate text-xs text-[var(--chat-text-secondary)]">
            {`${memberName(t, agent)}, ${agent.modelName}`}
          </span>
        ) : null}
        {task.status === 'in_progress' && task.preview ? (
          <span
            dir="auto"
            className="mt-0.5 line-clamp-2 text-xs text-[var(--chat-text-secondary)]"
          >
            {task.preview}
          </span>
        ) : null}
        {waiting.length > 0 ? (
          <span className="block text-xs text-[var(--chat-text-secondary)]">
            {t('council.task.waitsFor', 'Waits for: {{tasks}}', { tasks: waiting.join(', ') })}
          </span>
        ) : null}
        {task.note ? (
          <span
            className={cn(
              'block text-xs',
              task.status === 'failed' || task.status === 'blocked'
                ? 'text-warning-text'
                : 'text-[var(--chat-text-secondary)]',
            )}
          >
            {task.note}
          </span>
        ) : null}
        {task.reused ? (
          <span className="block text-xs text-[var(--chat-text-secondary)]">
            {t('council.task.reused', 'Used an earlier result, at no cost.')}
          </span>
        ) : null}
      </button>
    </li>
  );
}

function participant(run: CouncilRun, id: string | null, t: UiTranslate): string | null {
  const agent = id ? run.agents.find((candidate) => candidate.id === id) : undefined;
  return agent ? memberName(t, agent) : null;
}

/** Who a message is from and for, in one line. */
export function messageHeading(run: CouncilRun, message: CouncilMessage, t: UiTranslate): string {
  const from =
    message.author === 'person'
      ? t('council.message.you', 'You')
      : (participant(run, message.fromAgentId, t) ?? t('council.message.council', 'Council'));
  const to =
    participant(run, message.toAgentId, t) ??
    message.team ??
    t('council.message.everyone', 'Everyone');
  return t('council.message.fromTo', '{{from}} to {{to}}', { from, to });
}

export function CouncilMessageRow({ run, message }: { run: CouncilRun; message: CouncilMessage }) {
  const { t } = useUiTranslation('chat');
  const [open, setOpen] = useState(false);
  const long = message.body.length > 240;
  return (
    <li className="text-sm">
      <p className="text-xs text-[var(--chat-text-secondary)]">
        {`${messageHeading(run, message, t)}, ${inPhrase(say(t, MESSAGE_KIND_NAME[message.kind]))}`}
      </p>
      <p
        dir="auto"
        className={cn(
          'whitespace-pre-line break-words text-[var(--chat-text-primary)]',
          long && !open && 'line-clamp-3',
        )}
      >
        {message.body}
      </p>
      {long ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="min-h-6 rounded-sm text-xs font-medium text-[var(--chat-text-secondary)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11"
        >
          {open ? t('council.showLess', 'Show less') : t('council.showMore', 'Show more')}
        </button>
      ) : null}
    </li>
  );
}

/** Where the council stands: its stages, its tasks and what its agents said to each other. */
export function CouncilProgressView({ run }: { run: CouncilRun }) {
  const { t } = useUiTranslation('chat');
  const [allMessages, setAllMessages] = useState(false);
  const board = taskBoard(run);
  const newest = [...run.messages].reverse();
  const messages = allMessages ? newest : newest.slice(0, SHOWN_MESSAGES);

  return (
    <div className="space-y-6">
      {run.hold ? (
        <div className="space-y-3">
          <p className="text-sm text-[var(--chat-text-primary)]">{holdSentence(t, run.hold)}</p>
          {run.hold.reason === 'plan_approval' && run.plan ? (
            <CouncilPlanOutline plan={run.plan} />
          ) : null}
          <CouncilHoldActions run={run} />
        </div>
      ) : null}
      <CouncilSection title={t('council.panel.stages', 'Stages')}>
        <Stages run={run} />
      </CouncilSection>
      <CouncilSection title={t('council.panel.tasks', 'Tasks')}>
        {board.length === 0 ? (
          <p className="text-sm text-[var(--chat-text-secondary)]">
            {t('council.panel.noTasks', 'The first task has not started yet.')}
          </p>
        ) : (
          <div className="space-y-3">
            {board.map(({ status, tasks }) => (
              <div key={status}>
                <h4 className="px-2 text-xs font-medium text-[var(--chat-text-secondary)]">
                  {`${say(t, TASK_STATUS_NAME[status])} ${tasks.length}`}
                </h4>
                <ul>
                  {tasks.map((task) => (
                    <TaskRow key={task.id} run={run} task={task} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </CouncilSection>
      {messages.length > 0 ? (
        <CouncilSection title={t('council.panel.activity', 'Activity')}>
          <ul className="space-y-3">
            {messages.map((message) => (
              <CouncilMessageRow key={message.id} run={run} message={message} />
            ))}
          </ul>
          {newest.length > messages.length ? (
            <button
              type="button"
              onClick={() => setAllMessages(true)}
              className="mt-2 min-h-8 rounded-md text-sm font-medium text-[var(--chat-text-primary)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11"
            >
              {t('council.panel.allActivity', 'Show all {{total}}', { total: newest.length })}
            </button>
          ) : null}
        </CouncilSection>
      ) : null}
    </div>
  );
}
