let pressed = false;

/** Marks what happens until this event is handled as a press in the side panel or on its button. */
export function markPanelPress(): void {
  pressed = true;
  setTimeout(() => {
    pressed = false;
  });
}

/** Whether a press in the panel removed the control that had the focus. */
export function panelPressLostFocus(): boolean {
  const focused = document.activeElement;
  return pressed && (focused === null || focused === document.body);
}
