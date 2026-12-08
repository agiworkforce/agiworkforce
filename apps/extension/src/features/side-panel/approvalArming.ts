// Input the person was already giving when an approval appears must not
// answer it, so a button that grants something waits this long before it acts.
export const APPROVAL_ARMING_DELAY_MS = 600;

/** Starts the delay for one approval; the result reports whether it has passed. */
export function startApprovalArming(): () => boolean {
  let armed = false;
  setTimeout(() => {
    armed = true;
  }, APPROVAL_ARMING_DELAY_MS);
  return () => armed;
}
