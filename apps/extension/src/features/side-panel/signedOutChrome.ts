/**
 * Signed out, the panel shows the way in and nothing else: no Recent chats, no New chat and no model
 * choice in the header (the composer is hidden by its own gate). Each of them needs an account, and a
 * button that opens a list nobody can fill is a dead end. Signing in brings them back.
 */
export const SIGNED_OUT_HIDDEN_CONTROLS: readonly string[] = [
  '#sp-history-btn',
  '#sp-new-chat-btn',
  '.sp-model-selector-wrap',
];

export function applySignedOutChrome(root: ParentNode, signedOut: boolean): void {
  for (const selector of SIGNED_OUT_HIDDEN_CONTROLS)
    for (const control of root.querySelectorAll<HTMLElement>(selector)) control.hidden = signedOut;
}
