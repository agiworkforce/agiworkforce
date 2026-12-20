import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { usePromptTurn } from '@/src/features/onboarding/promptCoordinator';
import {
  acknowledgeLocalDataReset,
  loadPendingLocalDataReset,
  useLocalDataResetStore,
  type LocalDataResetKind,
} from '@/storage/localDataReset';

export function localDataResetCopy(kinds: readonly LocalDataResetKind[]): {
  title: string;
  body: string;
} {
  const chats = kinds.includes('chats');
  const memory = kinds.includes('memory');
  const lost =
    chats && memory ? 'Local chats and saved memories' : chats ? 'Local chats' : 'Saved memories';
  const models = memory ? ' Download on-device models again to use them.' : '';
  return {
    title: `${lost} not restored`,
    body: `${lost} from your previous device are encrypted with a key that never leaves that device, so this device starts fresh.${models}`,
  };
}

export function LocalDataResetNotice(): null {
  const pending = useLocalDataResetStore((state) => state.pending);
  const showing = useRef(false);
  // The turn is held until OK empties `pending`, so no other prompt opens over this alert.
  const myTurn = usePromptTurn('local-data-reset', pending.length > 0);

  useEffect(() => {
    loadPendingLocalDataReset();
  }, []);

  useEffect(() => {
    if (!myTurn || showing.current || pending.length === 0) return;
    showing.current = true;
    const shown = [...pending];
    const { title, body } = localDataResetCopy(shown);
    Alert.alert(
      title,
      body,
      [
        {
          text: 'OK',
          onPress: () => {
            showing.current = false;
            acknowledgeLocalDataReset(shown);
          },
        },
      ],
      { cancelable: false },
    );
  }, [myTurn, pending]);

  return null;
}
