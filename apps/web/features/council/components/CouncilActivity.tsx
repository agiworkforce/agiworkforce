'use client';

import type { CouncilMessageReference, CouncilRun } from '@agiworkforce/cloud-contracts';
import { AgiMark, useUiTranslation } from '@agiworkforce/ui';
import { CircleAlert, CirclePause, CircleStop, Scale } from 'lucide-react';

import {
  RESEARCH_CARD_CLASS,
  RESEARCH_OUTLINE_PILL_CLASS,
} from '@features/chat/components/research/ResearchAskingCard';
import { cn } from '@shared/lib/utils';

import { useCouncilContinue } from '../hooks/use-council-actions';
import { useCouncilClock, useCouncilIsHere, useCouncilRun } from '../hooks/use-council-run';
import { holdSentence, memberName, say, STAGE_ACTIVITY, type Copy } from '../lib/council-copy';
import { formatAmount, formatClock, formatDuration } from '../lib/council-format';
import { agentsAtWork } from '../lib/council-progress';
import { isOpenCouncilReference } from '../lib/council-reference';
import { useCouncilPanelStore, type CouncilPanelView } from '../stores/council-panel-store';
import { CouncilHoldActions, CouncilPlanOutline } from './CouncilHoldActions';
import { CouncilModelMark } from './CouncilModelMark';

const SHOWN_AGENTS = 4;
const LINE_CLASS =
  'flex min-h-8 flex-wrap items-center gap-x-2 text-sm text-[var(--chat-text-secondary)]';

function OpenButton({
  runId,
  label,
  view,
}: {
  runId: string;
  label: string;
  view: CouncilPanelView;
}) {
  const available = useCouncilPanelStore((state) => state.available);
  const open = useCouncilPanelStore((state) => state.open);
  if (!available) return null;
  return (
    <button
      type="button"
      onClick={() => open(runId, view)}
      className="-mx-1 inline-flex min-h-8 items-center rounded-md px-1 text-sm font-medium text-[var(--chat-text-primary)] underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11"
    >
      {label}
    </button>
  );
}

function LiveLine({ run }: { run: CouncilRun }) {
  const copy = useUiTranslation('chat');
  const { t } = copy;
  const seconds = useCouncilClock(run);
  const working = agentsAtWork(run);
  const shown = working.slice(0, SHOWN_AGENTS);
  const used = formatAmount(copy, run.spent);

  return (
    <>
      <div className={LINE_CLASS}>
        <AgiMark size={16} spinning aria-hidden="true" />
        <span className="chat-activity-shimmer">{say(t, STAGE_ACTIVITY[run.stage])}</span>
        <span className="tabular-nums" aria-hidden="true">
          {formatClock(seconds)}
        </span>
        {used ? <span>{t('council.live.used', '{{amount}} used', { amount: used })}</span> : null}
        <OpenButton runId={run.id} view="progress" label={t('council.live.open', 'Follow along')} />
      </div>
      {shown.length > 0 ? (
        <ul
          aria-label={t('council.live.agents', 'Agents working now')}
          className="ms-2 space-y-1 border-s border-[var(--chat-border-subtle)] ps-4 text-sm"
        >
          {shown.map((agent) => (
            <li key={agent.id} className="flex min-w-0 items-center gap-2">
              <CouncilModelMark model={agent.model} size={14} />
              <span className="min-w-0 truncate text-[var(--chat-text-primary)]">
                {memberName(t, agent)}
              </span>
              <span className="min-w-0 truncate text-[var(--chat-text-secondary)]">
                {agent.modelName}
              </span>
            </li>
          ))}
          {working.length > shown.length ? (
            <li className="text-[var(--chat-text-secondary)]">
              {t('council.live.more', 'and {{number}} more', {
                number: working.length - shown.length,
              })}
            </li>
          ) : null}
        </ul>
      ) : null}
    </>
  );
}

function HeldBlock({ run }: { run: CouncilRun }) {
  const { t } = useUiTranslation('chat');
  if (!run.hold) return null;
  const planned = run.hold.reason === 'plan_approval' ? run.plan : null;
  return (
    <div className={cn(RESEARCH_CARD_CLASS, 'space-y-3')} data-testid="council-held">
      <div className="flex items-start gap-2">
        <CirclePause
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--chat-text-secondary)]"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium text-[var(--chat-text-primary)]">
            {planned
              ? t('council.held.plan', 'Review the plan')
              : t('council.held.title', 'Council paused')}
          </p>
          <p className="text-[var(--chat-text-secondary)]">{holdSentence(t, run.hold)}</p>
        </div>
        <OpenButton runId={run.id} view="progress" label={t('council.held.open', 'Details')} />
      </div>
      {planned ? <CouncilPlanOutline plan={planned} /> : null}
      <CouncilHoldActions run={run} stoppable />
    </div>
  );
}

function ContinueButton({ run }: { run: CouncilRun }) {
  const { t } = useUiTranslation('chat');
  const here = useCouncilIsHere(run);
  const { continuing, goOn, dialog } = useCouncilContinue(run);
  if (!run.canContinue || !here) return null;
  return (
    <>
      <button
        type="button"
        disabled={continuing}
        onClick={goOn}
        className={RESEARCH_OUTLINE_PILL_CLASS}
      >
        {continuing
          ? t('council.actions.continuing', 'Continuing…')
          : t('council.actions.continue', 'Continue from here')}
      </button>
      {dialog}
    </>
  );
}

function secondsOf(reference: CouncilMessageReference, run: CouncilRun | null): number | null {
  if (run) return run.activeSeconds;
  if (reference.activeSeconds !== undefined) return reference.activeSeconds;
  if (!reference.endedAt) return null;
  const seconds = (Date.parse(reference.endedAt) - Date.parse(reference.startedAt)) / 1_000;
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/** What is said beside a council that did not simply finish. */
const ENDING: Partial<
  Record<CouncilMessageReference['status'], { words: Copy; Icon: typeof Scale; explains: boolean }>
> = {
  failed: {
    words: ['council.done.failed', 'The council could not finish.'],
    Icon: CircleAlert,
    explains: true,
  },
  cancelled: {
    words: ['council.done.stopped', 'Council stopped.'],
    Icon: CircleStop,
    explains: false,
  },
  partial: {
    words: ['council.done.partial', 'Finished with gaps.'],
    Icon: Scale,
    explains: true,
  },
};

function SettledLine({
  reference,
  run,
  hasText,
}: {
  reference: CouncilMessageReference;
  run: CouncilRun | null;
  hasText: boolean;
}) {
  const { t, plural } = useUiTranslation('chat');
  const seconds = secondsOf(reference, run);
  const size = plural('council.done.size', reference.agents, {
    one: 'Council of {{count}} agent',
    other: 'Council of {{count}} agents',
  });
  const summary =
    seconds === null
      ? size
      : t('council.done.sizeAndTime', '{{size}}, {{time}}', {
          size,
          time: formatDuration(t, seconds),
        });
  const { status } = reference;
  const ending = ENDING[status];
  const Icon = ending?.Icon ?? Scale;
  const failed = status === 'failed';
  const reason = ending?.explains ? (run?.limitations[0] ?? null) : null;

  return (
    <>
      <div className={LINE_CLASS}>
        <Icon className={cn('h-4 w-4 shrink-0', failed && 'text-danger')} aria-hidden="true" />
        <span>{summary}</span>
        {ending && (status === 'partial' || !hasText) ? (
          <span className="text-[var(--chat-text-primary)]">{say(t, ending.words)}</span>
        ) : null}
        <OpenButton
          runId={reference.runId}
          view="findings"
          label={t('council.done.open', 'Open report')}
        />
      </div>
      {reason ? <p className="ps-6 text-sm text-[var(--chat-text-secondary)]">{reason}</p> : null}
      {run && ending ? (
        <div className="ps-6 pt-1 empty:hidden">
          <ContinueButton run={run} />
        </div>
      ) : null}
    </>
  );
}

/**
 * The council inside its answer: what it is doing while it runs, what it waits
 * for when it is held, and one quiet line above the answer once it is over.
 */
export function CouncilActivity({
  reference,
  hasText = false,
}: {
  reference: CouncilMessageReference;
  /** Whether the message below says something itself, such as why there is no answer. */
  hasText?: boolean;
}) {
  const { t } = useUiTranslation('chat');
  const open = isOpenCouncilReference(reference);
  const { run, unreachable, gone } = useCouncilRun(
    reference.runId,
    reference.status !== 'completed',
  );
  const live = run ? run.outcome === null : open;

  return (
    <div className="mb-3 space-y-1.5" data-testid="council-activity" data-status={reference.status}>
      {!live ? (
        <SettledLine reference={reference} run={run} hasText={hasText} />
      ) : !run || gone ? (
        <div className={LINE_CLASS} role="status">
          {unreachable ? null : <AgiMark size={16} spinning aria-hidden="true" />}
          <span>
            {gone
              ? t('council.live.gone', 'This council can no longer be opened.')
              : unreachable
                ? t('council.live.unknown', 'The council’s progress could not be read.')
                : t('council.live.opening', 'Opening the council…')}
          </span>
        </div>
      ) : run.hold ? (
        <HeldBlock run={run} />
      ) : (
        <LiveLine run={run} />
      )}
      {live && run && unreachable && !gone ? (
        <p role="status" className="text-xs text-[var(--chat-text-muted)]">
          {t('council.live.reconnecting', 'Connection lost. The council keeps running.')}
        </p>
      ) : null}
      {live && run && !gone ? (
        <p role="status" className="sr-only">
          {run.hold ? holdSentence(t, run.hold) : say(t, STAGE_ACTIVITY[run.stage])}
        </p>
      ) : null}
    </div>
  );
}
