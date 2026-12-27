'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useSoftKeyboardInset } from './soft-keyboard-inset';

const ColumnMovesContext = createContext(false);

/** Whether the column around the message box already moves above the phone's keyboard. */
export const useColumnMoves = () => useContext(ColumnMovesContext);

/** The notices and the message box, which move above the phone's keyboard as one. */
export function BoxColumn({ children }: { children: ReactNode }) {
  const inset = useSoftKeyboardInset();
  return (
    <ColumnMovesContext.Provider value={true}>
      <div
        className="chat-box-column"
        style={inset > 0 ? { transform: `translateY(-${inset}px)` } : undefined}
      >
        {children}
      </div>
    </ColumnMovesContext.Provider>
  );
}
