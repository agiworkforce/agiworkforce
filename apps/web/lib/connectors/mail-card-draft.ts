import type { MailDraft } from '@agiworkforce/cloud-contracts';

import { GMAIL_CONNECTOR_ID } from '@/lib/connectors/gmail-actions';

/**
 * Gmail's own draft tools, as the answer's tool timeline names them. Their results carry the
 * draft's `id` first, then its thread, recipients and subject (the Gmail MCP server's output
 * schema, read 2026-12-19).
 */
const GMAIL_DRAFT_TOOLS: ReadonlySet<string> = new Set(['create_draft', 'update_draft']);
const COMPLETED = 'completed';
const MAX_DRAFT_ID_CHARS = 200;

/**
 * A stored tool row keeps the connector's reply as the model saw it: inside the MCP envelope
 * (an opening tag, one line of notice, then the reply) and cut to the stored-metadata limit,
 * so the JSON is usually incomplete.
 */
const MCP_ENVELOPE = /^<mcp_tool_result\b[^>]*>\n[^\n]*\n/u;
const MCP_ENVELOPE_CLOSE = /\n?<\/mcp_tool_result>\s*$/u;
/** The id as the first key of the reply, which is where a cut reply still has it. */
const LEADING_DRAFT_ID = /^\s*\{\s*"id"\s*:\s*"([A-Za-z0-9_-]+)"/u;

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

function recordOf(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function replyOf(result: unknown): string | null {
  if (typeof result !== 'string') return null;
  return MCP_ENVELOPE.test(result)
    ? result.replace(MCP_ENVELOPE, '').replace(MCP_ENVELOPE_CLOSE, '')
    : result;
}

function parsedReply(reply: string): Record<string, unknown> | null {
  try {
    return recordOf(JSON.parse(reply));
  } catch {
    return null;
  }
}

function subjectOf(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/**
 * The draft one completed Gmail draft call made. The id comes from the reply; recipients and
 * subject come from the reply when it is whole and from the call's own arguments when it was
 * cut before them.
 */
function candidateFrom(entry: Record<string, unknown>): DraftCandidate | null {
  const reply = replyOf(entry['result']);
  if (reply === null) return null;
  const draft = parsedReply(reply);
  const id = draft ? draft['id'] : LEADING_DRAFT_ID.exec(reply)?.[1];
  if (typeof id !== 'string' || id.trim() === '' || id.length > MAX_DRAFT_ID_CHARS) return null;
  const asked = recordOf(entry['parameters']);
  const recipients = addressesOf(draft?.['toRecipients']);
  const subject = subjectOf(draft?.['subject']);
  return {
    id,
    recipients: recipients.length > 0 ? recipients : addressesOf(asked?.['to']),
    subject: subject !== '' ? subject : subjectOf(asked?.['subject']),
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
    const candidate = candidateFrom(record);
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
