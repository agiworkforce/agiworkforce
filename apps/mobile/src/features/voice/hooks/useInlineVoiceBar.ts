import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

export function useFocusBoundVisibility(conversationKey: string) {
  const [openFor, setOpenFor] = useState<string | null>(null);
  const focusedRef = useRef(false);
  const everFocusedRef = useRef(false);
  const pendingOpenRef = useRef<string | null>(null);

  // A screen pushed with a one-time voice start asks to open before its first
  // focus event has run; that request waits for the first focus. Once the
  // screen has been focused, an open while it is blurred is refused outright.
  const setVisible = useCallback(
    (next: boolean) => {
      if (next && !focusedRef.current) {
        if (!everFocusedRef.current) pendingOpenRef.current = conversationKey;
        return;
      }
      pendingOpenRef.current = null;
      setOpenFor(next ? conversationKey : null);
    },
    [conversationKey],
  );

  // The cleanup runs on blur and again whenever the key changes, so the surface
  // never outlives the screen focus or the conversation it was opened for.
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      everFocusedRef.current = true;
      if (pendingOpenRef.current === conversationKey) setOpenFor(conversationKey);
      pendingOpenRef.current = null;
      return () => {
        focusedRef.current = false;
        setOpenFor((openKey) => (openKey === conversationKey ? null : openKey));
      };
    }, [conversationKey]),
  );

  return [openFor === conversationKey, setVisible] as const;
}
