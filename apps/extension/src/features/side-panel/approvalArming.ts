// Input the person was already giving when an approval appears must not
// answer it, so a button that grants something waits this long before it acts.
export const APPROVAL_ARMING_DELAY_MS = 600;

/**
 * Starts the delay for one approval; the result reports whether it has passed. `onArmed` runs when
 * it does, so the buttons that wait can say so (they are disabled until then) instead of ignoring a
 * press without a sign.
 */
export function startApprovalArming(onArmed?: () => void): () => boolean {
  let armed = false;
  setTimeout(() => {
    armed = true;
    onArmed?.();
  }, APPROVAL_ARMING_DELAY_MS);
  return () => armed;
}

/**
 * The buttons of a card that grant something, disabled for the arming delay and enabled when it ends,
 * so a press in that moment is refused with a sign (the button reads as disabled, and a driver that
 * waits for an enabled button waits the 600 ms) and not swallowed. `decided` ends it: a button
 * the person has already answered with is not enabled again.
 */
export function armGrantButtons(
  buttons: readonly HTMLButtonElement[],
  decided: () => boolean,
): () => boolean {
  for (const button of buttons) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
  }
  return startApprovalArming(() => {
    for (const button of buttons) {
      if (!decided()) button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  });
}
