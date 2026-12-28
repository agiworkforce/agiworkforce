/**
 * A new chat asked for from another page takes a moment to arrive, seconds on a slow line, and the
 * person writes on at once. Until its message box is there an unseen field holds the keyboard, and
 * the box takes over what stands in it.
 */
const IDLE_MS = 30_000;

/** Where a message box takes the keyboard by itself; elsewhere that would open the keys on screen. */
export const COMPOSER_AUTOFOCUS_MEDIA_QUERY = '(min-width: 768px) and (pointer: fine)';

const INPUT_METHOD_KEY_CODE = 229;

interface TypedAhead {
  field: HTMLTextAreaElement;
  stop: () => void;
}

let current: TypedAhead | null = null;
/** What a press let go of, until it is over: a press on New chat asks for the box again. */
let letGoByPress = '';

function takesTheKeyboard(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia(COMPOSER_AUTOFOCUS_MEDIA_QUERY).matches
  );
}

export function catchTypedAhead(label: string): void {
  if (typeof document === 'undefined' || !takesTheKeyboard()) return;
  const before = current ? current.field.value : letGoByPress;
  current?.stop();
  const field = document.createElement('textarea');
  field.value = before;
  field.setAttribute('aria-label', label);
  Object.assign(field.style, {
    position: 'fixed',
    insetBlockStart: '0',
    insetInlineStart: '0',
    inlineSize: '1px',
    blockSize: '1px',
    padding: '0',
    border: '0',
    opacity: '0',
    pointerEvents: 'none',
    resize: 'none',
  });
  const listeners = new AbortController();
  const { signal } = listeners;
  const stop = (): void => {
    if (current?.field === field) current = null;
    clearTimeout(timer);
    listeners.abort();
    field.remove();
  };
  let timer = setTimeout(stop, IDLE_MS);
  field.addEventListener(
    'input',
    () => {
      clearTimeout(timer);
      timer = setTimeout(stop, IDLE_MS);
    },
    { signal },
  );
  field.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.keyCode === INPUT_METHOD_KEY_CODE) return;
      if (event.key === 'Tab' || event.key === 'Escape') stop();
      // The message goes when the person sends it from the box, where it can be read first.
      if (event.key === 'Enter' && !event.shiftKey) event.preventDefault();
    },
    { signal },
  );
  field.addEventListener(
    'blur',
    () => {
      if (document.activeElement !== field) stop();
    },
    { signal },
  );
  const letGo = (): void => {
    letGoByPress = field.value;
    stop();
    const press = new AbortController();
    const forget = (): void => {
      press.abort();
      setTimeout(() => {
        letGoByPress = '';
      });
    };
    // The menu of a right click takes the press over, and no pointerup follows.
    for (const end of ['pointerup', 'pointercancel', 'contextmenu']) {
      window.addEventListener(end, forget, { capture: true, signal: press.signal });
    }
  };
  window.addEventListener('pointerdown', letGo, { capture: true, signal });
  document.body.append(field);
  current = { field, stop };
  field.focus({ preventScroll: true });
  field.setSelectionRange(before.length, before.length);
}

/** What was written since, or null when nobody asked for a new chat from another page. */
export function takeTypedAhead(): string | null {
  if (!current) return null;
  const { field, stop } = current;
  const { value } = field;
  stop();
  return value;
}
