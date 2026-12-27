/**
 * The list in a drawer starts with the button that closes it. Focus on that
 * button opens its tooltip over New chat, so the drawer takes the focus itself
 * and Tab goes on from there.
 */
export function focusDrawerItself(event: Event): void {
  event.preventDefault();
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
}
