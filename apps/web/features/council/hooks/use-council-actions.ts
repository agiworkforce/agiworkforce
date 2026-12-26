'use client';

import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import type { CouncilAction, CouncilRun } from '@agiworkforce/cloud-contracts';
import { useUiTranslation, type ConfirmActionRequest } from '@agiworkforce/ui';

import { announceInFlightTurnSettled } from '@/lib/hooks/inFlightTurnRecovery';
import { toUserMessage } from '@/lib/user-error-message';
import { useChatStore } from '@shared/stores/web-chat-store';

import { councilApi, type CouncilApi } from '../lib/council-client';
import { useCouncilPanelStore } from '../stores/council-panel-store';
import { attachCouncilMessage, receiveCouncilRun } from '../stores/council-run-store';

/**
 * A council continued under a new id takes over its message and the panel. An
 * answer this tab has not loaded is read with the chat.
 */
function moveToCouncil(run: CouncilRun): void {
  const panel = useCouncilPanelStore.getState();
  if (panel.panelOpen) panel.open(run.id, panel.view);
  const { conversationId, messageId } = run;
  if (!conversationId || !messageId) return;
  attachCouncilMessage(run.id, { conversationId, messageId });
  const rows = useChatStore.getState().messagesByConversation[conversationId] ?? [];
  if (!rows.some((message) => message.id === messageId)) {
    announceInFlightTurnSettled(conversationId);
  }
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
