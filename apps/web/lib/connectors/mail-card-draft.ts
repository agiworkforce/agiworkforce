import type { MailDraft } from '@agiworkforce/cloud-contracts';

import { GMAIL_CONNECTOR_ID } from '@/lib/connectors/gmail-actions';

/**
 * Gmail's own draft tools, as the answer's tool timeline names them. Their results carry the
 * draft's `id`, its recipients and its subject (the Gmail MCP server's output schema, read
 * 2026-12-19).
 */
const GMAIL_DRAFT_TOOLS: ReadonlySet<string> = new Set(['create_draft', 'update_draft']);
const COMPLETED = 'completed';
const MAX_DRAFT_ID_CHARS = 200;

interface DraftCandidate {
  id: string;
  recipients: string[];
  subject: string;
}

function toolNameOf(entry: Record<string, unknown>): string | null {
  const name = typeof entry['name'] === 'string' ? entry['name'] : '';
  const qualified = /^mcp__([^_].*?)__(.+)$/.exec(name);
  if (qualified) return qualified[1] === GMAIL_CONNECTOR_ID ? (qualified[2] ?? null) : null;
  return entry['connectorId'] === GMAIL_CONNECTOR_ID ? name : null;
}

function addressesOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const address =
      typeof item === 'string'
        ? item
        : item && typeof item === 'object'
          ? (item as Record<string, unknown>)['email']
          : null;
    return typeof address === 'string' ? [address.trim().toLowerCase()] : [];
  });
}

function candidateFrom(result: unknown): DraftCandidate | null {
  if (typeof result !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(result);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const draft = parsed as Record<string, unknown>;
  const id = draft['id'];
  if (typeof id !== 'string' || id.trim() === '' || id.length > MAX_DRAFT_ID_CHARS) return null;
  return {
    id,
    recipients: addressesOf(draft['toRecipients']),
    subject: typeof draft['subject'] === 'string' ? draft['subject'].trim().toLowerCase() : '',
  };
}

function sameRecipients(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((address) => right.includes(address));
}

/**
 * The Gmail draft an email card in this answer stands for, read from the answer's own record of
 * the Gmail draft tools it ran. One draft in the answer is that card's draft; with several, the
 * one whose subject or recipients match the card, if exactly one does. Anything else is no
 * link, and the card sends a new message as before.
 */
export function gmailDraftIdForCard(
  metadata: Record<string, unknown> | null,
  draft: MailDraft,
): string | null {
  const tools = metadata?.['tools'];
  if (!Array.isArray(tools)) return null;
  const byId = new Map<string, DraftCandidate>();
  for (const entry of tools) {
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as Record<string, unknown>;
    const tool = toolNameOf(record);
    if (!tool || !GMAIL_DRAFT_TOOLS.has(tool) || record['status'] !== COMPLETED) continue;
    const candidate = candidateFrom(record['result']);
    if (candidate) byId.set(candidate.id, candidate);
  }
  const candidates = [...byId.values()];
  if (candidates.length <= 1) return candidates[0]?.id ?? null;
  const subject = draft.subject.trim().toLowerCase();
  const recipients = draft.to.map((address) => address.trim().toLowerCase());
  const matching = candidates.filter(
    (candidate) =>
      (candidate.subject !== '' && candidate.subject === subject) ||
      (candidate.recipients.length > 0 && sameRecipients(candidate.recipients, recipients)),
  );
  return matching.length === 1 ? (matching[0]?.id ?? null) : null;
}
