import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { CouncilAction } from '@agiworkforce/cloud-contracts';
import i18next from 'i18next';
import { receiveCouncilAction, useCouncilRunStore } from './runStore';
import { councilApi, councilFailureMessage } from './service';

/** Resolves to null when the council took the action, and to the reason when it did not. */
export async function actOnCouncil(runId: string, action: CouncilAction): Promise<string | null> {
  try {
    receiveCouncilAction(runId, await councilApi.act(runId, action));
    return null;
  } catch (error) {
    return councilFailureMessage(error, i18next.t('council.actions.failed', { ns: 'chat' }));
  }
}

export interface CouncilActions {
  /** The action on its way, or a stop that is still to happen, so the other controls wait. */
  busy: CouncilAction['action'] | null;
  /** Why the last action did not go through, until another is tried. */
  failure: string | null;
  act: (action: CouncilAction) => Promise<string | null>;
}

export function useCouncilActions(runId: string): CouncilActions {
  const [busy, setBusy] = useState<CouncilAction['action'] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const stopping = useCouncilRunStore((state) => state.runs[runId]?.asked === 'stop');
  const act = useCallback(
    async (action: CouncilAction) => {
      setBusy(action.action);
      setFailure(null);
      const refused = await actOnCouncil(runId, action);
      setFailure(refused);
      setBusy(null);
      return refused;
    },
    [runId],
  );
  return { busy: busy ?? (stopping ? 'cancel' : null), failure, act };
}

const QUESTIONS = {
  cancel: {
    title: 'council.stop.title',
    description: 'council.stop.description',
    keep: 'council.stop.cancel',
    confirm: 'council.stop.confirm',
    style: 'destructive',
  },
  finish: {
    title: 'council.finish.title',
    description: 'council.finish.description',
    keep: 'council.stop.cancel',
    confirm: 'council.actions.finish',
    style: 'default',
  },
  continue: {
    title: 'council.continue.title',
    description: 'council.continue.description',
    keep: 'council.continue.cancel',
    confirm: 'council.continue.confirm',
    style: 'default',
  },
} as const;

/** The question before a step that cannot be taken back, naming what is lost, skipped or replaced by it. */
export function useCouncilConfirm(): (
  action: keyof typeof QUESTIONS,
  onConfirm: () => void,
) => void {
  const { t } = useTranslation('chat');
  return useCallback(
    (action, onConfirm) => {
      const { title, description, keep, confirm, style } = QUESTIONS[action];
      Alert.alert(t(title), t(description), [
        { text: t(keep), style: 'cancel' },
        { text: t(confirm), style, onPress: onConfirm },
      ]);
    },
    [t],
  );
}
