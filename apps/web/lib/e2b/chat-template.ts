export const E2B_CHAT_TEMPLATE_ENV = 'AGI_E2B_CHAT_TEMPLATE';
export const OFFICE_SANDBOX_SKILLS_ENV = 'AGI_OFFICE_SANDBOX_SKILLS';

export function e2bChatTemplate(): string | null {
  return process.env[E2B_CHAT_TEMPLATE_ENV]?.trim() || null;
}

/**
 * Whether a turn that creates a file also gets the code sandbox, so the
 * document skill builds, renders and checks the file there. On by default once
 * the office template is configured; `0` turns it off.
 */
export function officeTurnsUseSandbox(): boolean {
  return e2bChatTemplate() !== null && process.env[OFFICE_SANDBOX_SKILLS_ENV]?.trim() !== '0';
}
