import type { ComponentProps, MouseEvent } from 'react';

/** Any other press, such as one with the middle button or a modifier key, is a question to the browser. */
function isPlainPress(event: MouseEvent): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

/** A row of the list that leads to a page: a plain press goes there the way the host goes. */
export function RowLink({
  onClick,
  onOpen,
  ...props
}: ComponentProps<'a'> & { href: string; onOpen: (event: MouseEvent) => void }) {
  return (
    <a
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (!isPlainPress(event)) return;
        event.preventDefault();
        onOpen(event);
      }}
    />
  );
}
