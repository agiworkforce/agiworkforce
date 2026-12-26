import { redactAuditedSecrets } from '@/lib/security/secrets-audit';
import { redactWithPolicy } from '@agiworkforce/utils/secret-redaction';
import type {
  HandoffAttemptedAction,
  HandoffCitation,
  HandoffTranscriptTurn,
} from '@agiworkforce/cloud-contracts/support';

export const MAX_TRANSCRIPT_TURNS = 200;
export const MAX_TRANSCRIPT_CHARS = 60_000;
export const MAX_TURN_CHARS = 8_000;
export const MAX_ATTEMPTED_ACTIONS = 50;
export const MAX_CITATIONS = 25;
// Secret patterns are unanchored and scan quadratically on long token runs, so the text they
// see is bounded first; the margin keeps a secret straddling the turn cap fully redactable.
const REDACTION_SCAN_MARGIN_CHARS = 4_096;

export function redactTranscriptText(value: string): string {
  return redactWithPolicy(value, 'content');
}

/**
 * What a customer typed into a report or a form, as staff lists and case titles keep it.
 * The transcript policy names only some providers' keys; the audited patterns add cloud
 * keys, source-host tokens and database addresses with a password.
 */
export function redactReportText(value: string): string {
  return redactAuditedSecrets(redactTranscriptText(value));
}

function clampTurnText(value: string): string {
  const scanLimit = MAX_TURN_CHARS + REDACTION_SCAN_MARGIN_CHARS;
  const redacted = redactTranscriptText(
    value.length > scanLimit ? value.slice(0, scanLimit) : value,
  );
  if (redacted.length <= MAX_TURN_CHARS) return redacted;
  return `${redacted.slice(0, MAX_TURN_CHARS)}… [truncated]`;
}

export interface NormalizedTranscript {
  turns: HandoffTranscriptTurn[];
  droppedTurns: number;
}

export function normalizeTranscript(turns: HandoffTranscriptTurn[]): NormalizedTranscript {
  let dropped = 0;
  let retained = turns;
  if (retained.length > MAX_TRANSCRIPT_TURNS) {
    dropped += retained.length - MAX_TRANSCRIPT_TURNS;
    retained = retained.slice(-MAX_TRANSCRIPT_TURNS);
  }

  // The character budget is spent before redaction, not after. Clamping every
  // retained turn first put 200 turns through the scanner to keep 60,000
  // characters, so the per-turn bound above held while the per-request work did
  // not.
  const withinBudget: HandoffTranscriptTurn[] = [];
  let budget = MAX_TRANSCRIPT_CHARS;
  for (let index = retained.length - 1; index >= 0; index -= 1) {
    if (budget <= 0) {
      dropped += index + 1;
      break;
    }
    const turn = retained[index]!;
    withinBudget.unshift(turn);
    budget -= Math.min(turn.content.length, MAX_TURN_CHARS);
  }

  let working = withinBudget.map((turn) => ({
    role: turn.role,
    content: clampTurnText(turn.content),
    at: turn.at,
  }));

  let total = working.reduce((sum, turn) => sum + turn.content.length, 0);
  while (total > MAX_TRANSCRIPT_CHARS && working.length > 1) {
    const [oldest, ...rest] = working;
    total -= oldest!.content.length;
    working = rest;
    dropped += 1;
  }

  return { turns: working, droppedTurns: dropped };
}

export function normalizeAttemptedActions(
  actions: HandoffAttemptedAction[] | undefined,
): HandoffAttemptedAction[] {
  if (!actions?.length) return [];
  return actions.slice(-MAX_ATTEMPTED_ACTIONS).map((action) => ({
    action: redactTranscriptText(action.action).slice(0, 200),
    outcome: action.outcome,
    ...(action.detail ? { detail: redactTranscriptText(action.detail).slice(0, 1_000) } : {}),
    at: action.at,
  }));
}

export function normalizeCitations(citations: HandoffCitation[] | undefined): HandoffCitation[] {
  if (!citations?.length) return [];
  return citations.slice(0, MAX_CITATIONS).map((citation) => ({
    title: redactTranscriptText(citation.title).slice(0, 300),
    url: redactTranscriptText(citation.url).slice(0, 2_000),
  }));
}

export function normalizeSummary(summary: string): string {
  return redactTranscriptText(summary).slice(0, 1_000);
}
