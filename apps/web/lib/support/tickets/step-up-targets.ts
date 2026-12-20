/**
 * What a step-up proof is bound to for the desk's irreversible actions. The browser
 * asks for the proof with the same target the route then requires, so a proof minted
 * for one refund decision or one recovery cannot be replayed on another: changing the
 * decision, the amount, the recovery action or the new email needs a fresh proof.
 * Runs in the browser and on the server (Web Crypto in both).
 */

/** A refund decision: the request, approve or decline, and the amount (null: the assessed amount). */
export function refundDecisionStepUpTarget(input: {
  requestId: string;
  decision: 'approve' | 'decline';
  amountCents: number | null;
}): string {
  const amount = input.decision === 'decline' ? 'none' : (input.amountCents ?? 'assessed');
  return `${input.requestId}:${input.decision}:${amount}`;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * An account recovery: the case, the action and, for a new sign-in email, a digest of
 * that address (the target is stored with the proof, so the address itself is not).
 */
export async function recoveryStepUpTarget(input: {
  ticketId: string;
  action: string;
  email?: string | undefined;
}): Promise<string> {
  const base = `${input.ticketId}:${input.action}`;
  const email = input.email?.trim().toLowerCase();
  return email ? `${base}:${await sha256Hex(email)}` : base;
}
