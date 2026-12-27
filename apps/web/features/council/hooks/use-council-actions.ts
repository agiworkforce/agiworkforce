'use client';

import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import {
  councilAnswerIn,
  type CouncilAction,
  type CouncilRun,
} from '@agiworkforce/cloud-contracts';
import { useConfirmAction, useUiTranslation, type ConfirmActionRequest } from '@agiworkforce/ui';

import { announceInFlightTurnSettled } from '@/lib/hooks/inFlightTurnRecovery';
import { toUserMessage } from '@/lib/user-error-message';

import { councilApi, type CouncilApi } from '../lib/council-client';
import { useCouncilPanelStore } from '../stores/council-panel-store';
import { councilMessage, receiveCouncilRun } from '../stores/council-run-store';

/** The panel follows a council continued under a new id. A chat this tab has not loaded is read. */
function moveToCouncil(run: CouncilRun): void {
  const panel = useCouncilPanelStore.getState();
  if (panel.panelOpen) panel.open(run.id, panel.view);
  if (run.conversationId && !councilMessage(run)) announceInFlightTurnSettled(run.conversationId);
}

export interface CouncilActions {
  /** The action on its way, so its control can show it and the others can wait. */
  busy: CouncilAction['action'] | null;
  act: (action: CouncilAction) => Promise<boolean>;
}

export function useCouncilActions(runId: string, api: CouncilApi = councilApi): CouncilActions {
  const { t } = useUiTranslation('chat');
  const [busy, setBusy] = useState<CouncilAction['action'] | null>(null);
  const act = useCallback(
    async (action: CouncilAction) => {
      setBusy(action.action);
      try {
        const run = await api.act(runId, action);
        if (run.id !== runId) moveToCouncil(run);
        receiveCouncilRun(run, api);
        return true;
      } catch (error) {
        toast.error(
          toUserMessage(
            error,
            t('council.actions.failed', 'That did not reach the council. Try again.'),
          ),
        );
        return false;
      } finally {
        setBusy(null);
      }
    },
    [api, runId, t],
  );
  return { busy, act };
}

/** Goes on from a council that ended early, and asks first where an answer would be replaced. */
export function useCouncilContinue(run: CouncilRun) {
  const { t } = useUiTranslation('chat');
  const { busy, act } = useCouncilActions(run.id);
  const { confirm, dialog } = useConfirmAction();
  const goOn = () => {
    const onConfirm = () => act({ action: 'continue' });
    if (!councilAnswerIn(councilMessage(run)?.content ?? '')) {
      void onConfirm();
      return;
    }
    confirm({
      title: t('council.continue.title', 'Continue this council?'),
      description: t(
        'council.continue.description',
        'The council uses more. If it reaches a new answer, that replaces the one in this chat, and this one cannot be brought back.',
      ),
      confirmLabel: t('council.continue.confirm', 'Continue council'),
      cancelLabel: t('council.continue.cancel', 'Keep this answer'),
      destructive: false,
      onConfirm,
    });
  };
  return { continuing: busy === 'continue', goOn, dialog };
}

/** The question before a council decides with what it has. */
export function useCouncilFinishRequest(): (onConfirm: () => unknown) => ConfirmActionRequest {
  const { t } = useUiTranslation('chat');
  return useCallback(
    (onConfirm) => ({
      title: t('council.finish.title', 'Finish now?'),
      description: t(
        'council.finish.description',
        'No new task starts, and the final answer is written from what is there. Reviews and checks still open are skipped.',
      ),
      confirmLabel: t('council.actions.finish', 'Finish now'),
      cancelLabel: t('council.stop.cancel', 'Keep going'),
      destructive: false,
      onConfirm,
    }),
    [t],
  );
}

/** The question before a council is stopped for good. */
export function useCouncilStopRequest(): (onConfirm: () => unknown) => ConfirmActionRequest {
  const { t } = useUiTranslation('chat');
  return useCallback(
    (onConfirm) => ({
      title: t('council.stop.title', 'Stop this council?'),
      description: t(
        'council.stop.description',
        'Answers still being written are lost and no final answer is written. What it already used stays used.',
      ),
      confirmLabel: t('council.stop.confirm', 'Stop council'),
      cancelLabel: t('council.stop.cancel', 'Keep going'),
      onConfirm,
    }),
    [t],
  );
}
