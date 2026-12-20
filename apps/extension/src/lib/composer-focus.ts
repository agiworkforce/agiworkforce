const keyboardModality = new WeakMap<Document, { keyboard: boolean }>();

const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta']);

function modalityFor(doc: Document): { keyboard: boolean } {
  let state = keyboardModality.get(doc);
  if (state) return state;
  const created = { keyboard: false };
  doc.addEventListener(
    'keydown',
    (event) => {
      if (!MODIFIER_KEYS.has(event.key)) created.keyboard = true;
    },
    true,
  );
  doc.addEventListener(
    'pointerdown',
    () => {
      created.keyboard = false;
    },
    true,
  );
  keyboardModality.set(doc, created);
  state = created;
  return state;
}

/**
 * A text field always matches :focus-visible, so the composer's keyboard ring would show on every
 * focus, including the panel focusing it after a click or on open. The ring is kept for focus that
 * follows a key press, the rule browsers use for :focus-visible on other controls; any other focus
 * marks the field with data-pointer-focus.
 */
export function trackComposerPointerFocus(input: HTMLTextAreaElement): void {
  const modality = modalityFor(input.ownerDocument);
  input.addEventListener('pointerdown', () => input.setAttribute('data-pointer-focus', ''));
  input.addEventListener('focus', () => {
    input.toggleAttribute('data-pointer-focus', !modality.keyboard);
  });
  input.addEventListener('blur', () => input.removeAttribute('data-pointer-focus'));
}
