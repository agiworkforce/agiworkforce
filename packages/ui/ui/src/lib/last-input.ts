let lastInputWasKey = true;

if (typeof document !== 'undefined') {
  document.addEventListener('keydown', () => (lastInputWasKey = true), true);
  document.addEventListener('pointerdown', () => (lastInputWasKey = false), true);
}

/** Whether the person last used the keyboard, so focus that code moves can draw its ring only then. */
export function wasLastInputKey(): boolean {
  return lastInputWasKey;
}
