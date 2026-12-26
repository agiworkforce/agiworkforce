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

/** The question before a step that ends work under way, naming what is lost or skipped by it. */
export function useCouncilConfirm(): (action: 'cancel' | 'finish', onConfirm: () => void) => void {
  const { t } = useTranslation('chat');
  return useCallback(
    (action, onConfirm) => {
      const stopping = action === 'cancel';
      Alert.alert(
        t(stopping ? 'council.stop.title' : 'council.finish.title'),
        t(stopping ? 'council.stop.description' : 'council.finish.description'),
        [
          { text: t('council.stop.cancel'), style: 'cancel' },
          {
            text: t(stopping ? 'council.stop.confirm' : 'council.actions.finish'),
            style: stopping ? 'destructive' : 'default',
            onPress: onConfirm,
          },
        ],
      );
    },
    [t],
  );
}
