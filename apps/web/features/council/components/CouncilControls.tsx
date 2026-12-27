'use client';

import { useState } from 'react';
import { canMessageCouncil, type CouncilRun } from '@agiworkforce/cloud-contracts';
import { Button, useConfirmAction, useUiTranslation } from '@agiworkforce/ui';

import {
  useCouncilActions,
  useCouncilContinue,
  useCouncilFinishRequest,
  useCouncilStopRequest,
} from '../hooks/use-council-actions';
import { useCouncilIsHere } from '../hooks/use-council-run';
import { CouncilMessageBox } from './CouncilMessageBox';

const BUTTON_CLASS = 'pointer-coarse:min-h-11';

/** What the person can do with the council now. Nothing is offered that its state refuses. */
export function CouncilControls({ run }: { run: CouncilRun }) {
  const { t } = useUiTranslation('chat');
  const { busy, act } = useCouncilActions(run.id);
  const { confirm, dialog } = useConfirmAction();
  const finishRequest = useCouncilFinishRequest();
  const stopRequest = useCouncilStopRequest();
  const [writing, setWriting] = useState(false);
  const { continuing, goOn, dialog: continueDialog } = useCouncilContinue(run);
  const here = useCouncilIsHere(run);
  const waiting = busy !== null || run.asked === 'stop';
  if (!here) return null;

  if (run.outcome !== null) {
    if (!run.canContinue) return null;
    return (
      <div className="border-t border-[var(--chat-border-subtle)] px-4 py-3">
        <Button
          size="sm"
          variant="outline"
          disabled={continuing}
          onClick={goOn}
          className={BUTTON_CLASS}
        >
          {continuing
            ? t('council.actions.continuing', 'Continuing…')
            : t('council.actions.continue', 'Continue from here')}
        </Button>
        {continueDialog}
      </div>
    );
  }

  const paused = run.hold !== null;
  const pausing = run.asked === 'pause';
  const deciding =
    run.asked === 'finish' ||
    run.stage === 'decide' ||
    run.stage === 'verify' ||
    run.stage === 'done';
  const reachable = canMessageCouncil(run);

  return (
    <div className="space-y-3 border-t border-[var(--chat-border-subtle)] px-4 py-3">
      {pausing || run.asked === 'finish' ? (
        <p role="status" className="text-sm text-[var(--chat-text-secondary)]">
          {pausing
            ? t('council.asked.pause', 'Pauses once the running work is done.')
            : t('council.asked.finish', 'Finishes once the running work is done.')}
        </p>
      ) : null}
      {writing && reachable ? (
        <CouncilMessageBox run={run} onSent={() => setWriting(false)} />
      ) : null}
      <div className="flex flex-wrap items-center gap-2" data-testid="council-controls">
        {paused ? null : (
          <Button
            size="sm"
            variant="outline"
            disabled={waiting}
            onClick={() => void act({ action: pausing ? 'resume' : 'pause' })}
            className={BUTTON_CLASS}
          >
            {pausing
              ? t('council.actions.keepWorking', 'Keep going')
              : busy === 'pause'
                ? t('council.actions.pausing', 'Pausing…')
                : t('council.actions.pause', 'Pause')}
          </Button>
        )}
        {deciding ? null : (
          <Button
            size="sm"
            variant="outline"
            disabled={waiting}
            onClick={() => confirm(finishRequest(() => act({ action: 'finish' })))}
            className={BUTTON_CLASS}
          >
            {busy === 'finish'
              ? t('council.actions.finishing', 'Finishing…')
              : t('council.actions.finish', 'Finish now')}
          </Button>
        )}
        {reachable ? (
          <Button
            size="sm"
            variant="outline"
            aria-expanded={writing}
            onClick={() => setWriting((open) => !open)}
            className={BUTTON_CLASS}
          >
            {t('council.actions.message', 'Message')}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          disabled={waiting}
          onClick={() => confirm(stopRequest(() => act({ action: 'cancel' })))}
          className={`${BUTTON_CLASS} ms-auto text-danger-text`}
        >
          {busy === 'cancel' || run.asked === 'stop'
            ? t('council.actions.stopping', 'Stopping…')
            : t('council.actions.stop', 'Stop')}
        </Button>
      </div>
      {dialog}
    </div>
  );
}
