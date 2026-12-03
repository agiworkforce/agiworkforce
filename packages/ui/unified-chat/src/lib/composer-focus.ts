import type { FocusEvent, PointerEvent } from 'react';

export const composerFocusEvents = {
  onPointerDownCapture(event: PointerEvent<HTMLElement>) {
    if (event.target instanceof Element) {
      event.target.closest('[data-composer-textarea]')?.setAttribute('data-pointer-focus', '');
    }
  },
  /**
   * Focus the app gives the composer by itself (on load, after a send) is not
   * keyboard navigation, so it is marked like a pointer focus: no keyboard ring
   * until the person tabs in. The mark clears on blur.
   */
  markAutomaticFocus(container: Element | null) {
    container?.querySelector('[data-composer-textarea]')?.setAttribute('data-pointer-focus', '');
  },
  onBlurCapture(event: FocusEvent<HTMLElement>) {
    event.target.removeAttribute('data-pointer-focus');
  },
};
