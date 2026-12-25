import { useEffect, useSyncExternalStore } from 'react';
import { act } from '@testing-library/react-native';

let focused = true;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function setFocused(next: boolean): void {
  act(() => {
    focused = next;
    listeners.forEach((listener) => listener());
  });
}

/** Leaves the screen and comes back to it, as the drawer does: without unmounting it. */
export function leaveAndReturn(): void {
  setFocused(false);
  setFocused(true);
}

export function useControlledFocusEffect(effect: () => void | (() => void)): void {
  const isFocused = useSyncExternalStore(subscribe, () => focused);
  useEffect(() => (isFocused ? effect() : undefined), [effect, isFocused]);
}
