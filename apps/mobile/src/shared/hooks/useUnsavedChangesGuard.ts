import { useCallback, useEffect, useState } from 'react';
import { usePreventRemove } from 'expo-router/react-navigation';
import { Alert } from 'react-native';

export function confirmDiscardChanges(onDiscard: () => void): void {
  Alert.alert('Discard changes?', 'You have unsaved changes.', [
    { text: 'Discard', style: 'destructive', onPress: onDiscard },
    { text: 'Keep Editing', style: 'cancel' },
  ]);
}

// expo-router ships its own copy of React Navigation; hooks imported from
// @react-navigation/native read a different context and throw at render.
// A drawer screen is never removed on Back, so the screen's own cancel and
// back controls must go through the returned function as well.
export function useUnsavedChangesGuard(dirty: boolean): (leave: () => void) => void {
  const [discarded, setDiscarded] = useState(false);
  useEffect(() => {
    if (!dirty) setDiscarded(false);
  }, [dirty]);

  const disablePrevention = usePreventRemove(dirty && !discarded, ({ repeat }) => {
    confirmDiscardChanges(() => {
      setDiscarded(true);
      repeat();
    });
  });

  return useCallback(
    (leave: () => void) => {
      if (!dirty) {
        leave();
        return;
      }
      confirmDiscardChanges(() => {
        setDiscarded(true);
        disablePrevention();
        leave();
      });
    },
    [dirty, disablePrevention],
  );
}
