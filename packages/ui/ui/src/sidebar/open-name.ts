'use client';

import { useSyncExternalStore } from 'react';

/** `typed` is null until the person writes; until then the field shows the title as it is now. */
export interface OpenName {
  id: string;
  typed: string | null;
}

/**
 * The name being edited, kept outside the row: every page builds the list anew, and the first press
 * of a double press opens a page. The row that takes over goes on with the field and its words.
 */
let openName: OpenName | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const readOpenName = () => openName;

export function setOpenName(next: OpenName | null): void {
  openName = next;
  listeners.forEach((listener) => listener());
}

export function useOpenName(id: string): OpenName | null {
  return useSyncExternalStore(
    subscribe,
    () => (openName?.id === id ? openName : null),
    () => null,
  );
}
