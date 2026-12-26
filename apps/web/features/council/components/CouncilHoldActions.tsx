'use client';

import type { CouncilRun } from '@agiworkforce/cloud-contracts';
import { useConfirmAction, useUiTranslation } from '@agiworkforce/ui';

import {
  RESEARCH_FILLED_PILL_CLASS,
  RESEARCH_OUTLINE_PILL_CLASS,
} from '@features/chat/components/research/ResearchAskingCard';

import {
  useCouncilActions,
  useCouncilFinishRequest,
  useCouncilStopRequest,
} from '../hooks/use-council-actions';
import { useCouncilIsHere } from '../hooks/use-council-run';
import { agentsAtWork } from '../lib/council-progress';
import { useCouncilPanelStore } from '../stores/council-panel-store';
import { CouncilRaiseLimit } from './CouncilRaiseLimit';

/** The plan a waiting council asks about, as the person has to judge it. */
export function CouncilPlanOutline({ plan }: { plan: NonNullable<CouncilRun['plan']> }) {
  const { t } = useUiTranslation('chat');
  return (
    <div className="space-y-2 text-sm">
      <p dir="auto" className="whitespace-pre-line text-[var(--chat-text-primary)]">
        {plan.approach}
      </p>
      {plan.workstreams.length > 0 ? (
        <ul className="space-y-1">
          {plan.workstreams.map((stream, index) => (
            <li key={`${stream.title}-${index}`} className="flex gap-2">
              <span
                aria-hidden="true"
                className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--chat-text-muted)]"
              />
              <span className="min-w-0 text-[var(--chat-text-primary)]">
                {stream.title}
                <span className="text-[var(--chat-text-secondary)]">
                  {` · ${[stream.role, stream.team].filter(Boolean).join(', ')}`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {plan.completionCriteria.length > 0 ? (
        <div>
          <p className="text-xs font-medium text-[var(--chat-text-secondary)]">
            {t('council.plan.criteria', 'Finished when')}
          </p>
          <ul className="mt-1 space-y-1">
            {plan.completionCriteria.map((criterion, index) => (
              <li key={`${criterion}-${index}`} className="text-[var(--chat-text-secondary)]">
                {criterion}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {plan.standard ? (
        <p className="text-xs text-[var(--chat-text-muted)]">
          {t('council.plan.standard', 'The standard plan is used for this request.')}
        </p>
      ) : null}
    </div>
  );
}

/** What a held council waits for, and the one step that lets it go on. */
export function CouncilHoldActions({
  run,
  stoppable = false,
}: {
  run: CouncilRun;
  /** Set where no other control offers to stop the council. */
  stoppable?: boolean;
}) {
  const { t } = useUiTranslation('chat');
  const { busy, act } = useCouncilActions(run.id);
  const { confirm, dialog } = useConfirmAction();
  const finishRequest = useCouncilFinishRequest();
  const stopRequest = useCouncilStopRequest();
  const panelAvailable = useCouncilPanelStore((state) => state.available);
  const openPanel = useCouncilPanelStore((state) => state.open);
  const here = useCouncilIsHere(run);
  if (!run.hold || !here) return null;
  const waiting = busy !== null;
  const { reason } = run.hold;

  const stop = stoppable ? (
    <button
      type="button"
      disabled={waiting}
      onClick={() => confirm(stopRequest(() => act({ action: 'cancel' })))}
      className={RESEARCH_OUTLINE_PILL_CLASS}
    >
      {busy === 'cancel'
        ? t('council.actions.stopping', 'Stopping…')
        : t('council.stop.confirm', 'Stop council')}
    </button>
  ) : null;

  if (reason === 'spend_limit') {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <CouncilRaiseLimit run={run} />
        {stoppable ? (
          <button
            type="button"
            disabled={waiting}
            onClick={() => confirm(finishRequest(() => act({ action: 'finish' })))}
            className={RESEARCH_OUTLINE_PILL_CLASS}
          >
            {busy === 'finish'
              ? t('council.actions.finishing', 'Finishing…')
              : t('council.actions.finish', 'Finish now')}
          </button>
        ) : null}
        {stop}
        {dialog}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={waiting}
        onClick={() =>
          void act(reason === 'plan_approval' ? { action: 'approve_plan' } : { action: 'resume' })
        }
        className={RESEARCH_FILLED_PILL_CLASS}
      >
        {reason === 'plan_approval'
          ? busy === 'approve_plan'
            ? t('council.actions.starting', 'Starting…')
            : t('council.actions.approve', 'Approve and start')
          : busy === 'resume'
            ? t('council.actions.resuming', 'Resuming…')
            : t('council.actions.resume', 'Resume')}
      </button>
      {reason === 'agent_paused' && panelAvailable && agentsAtWork(run).length === 0 ? (
        <button
          type="button"
          onClick={() => openPanel(run.id, 'agents')}
          className={RESEARCH_OUTLINE_PILL_CLASS}
        >
          {t('council.actions.seeAgents', 'See agents')}
        </button>
      ) : null}
      {stop}
      {dialog}
    </div>
  );
}
