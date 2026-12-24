import type { ReactNode } from 'react';

/**
 * Marks a page as AGI Code. The token block in design-tokens/src/chat.css reads
 * the attribute from <html>, so menus and dialogs portalled under <body> take
 * the same look as the page that opened them.
 */
export function CodeLook({ children }: { children: ReactNode }) {
  return (
    <div data-code-look="" className="contents">
      {children}
    </div>
  );
}
