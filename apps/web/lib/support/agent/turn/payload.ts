/** What the customer's messenger receives beside the reply text, built from server facts only. */

import type {
  SupportAssistantPayload,
  SupportAssistantTurnKind,
  SupportOfferedAction,
} from '@agiworkforce/cloud-contracts/support';
import type { SupportToolResult } from '@/lib/support/tools/types';
import type { RetrievedChunk, SupportCitation } from '../types';
import type { SupportAssistantTurnResult, SupportTurnPath } from '../turn-types';
import { factQuotesCheck, findingsText } from './guard';
import { MAX_VERIFIED_FACTS } from './schema';

export function verifiedFactsFrom(
  facts: readonly { label: string; value: string; runId: string }[],
  checks: readonly SupportToolResult[],
): SupportAssistantPayload['verifiedFacts'] {
  const byRun = new Map(
    checks
      .filter((check) => check.status === 'succeeded')
      .map((check) => [check.runId, findingsText(check.summary, check.findings)]),
  );
  const kept: SupportAssistantPayload['verifiedFacts'] = [];
  for (const fact of facts) {
    const text = byRun.get(fact.runId);
    if (!text || !factQuotesCheck(fact.value, text)) continue;
    kept.push({ label: fact.label.slice(0, 80), value: fact.value.slice(0, 200) });
    if (kept.length >= MAX_VERIFIED_FACTS) break;
  }
  return kept;
}

export function toOfferedAction(result: SupportToolResult): SupportOfferedAction[] {
  const card = result.proposal;
  if (!card) return [];
  return [
    {
      proposalId: card.proposalId,
      actionId: card.actionId,
      title: card.title,
      summary: card.summary,
      effects: card.effects.slice(0, 8),
      facts: (card.facts ?? []).slice(0, 8),
      reversible: card.reversible,
      expiresAt: card.expiresAt,
    },
  ];
}

/**
 * Stored as a same-site path: every corpus citation is a page of this site,
 * and a path renders correctly on whichever host serves the messenger (the
 * absolute URL carries the configured site origin, which is plain http on a
 * local server and fails the payload contract).
 */
export function toPayloadCitation(
  citation: SupportCitation,
): SupportAssistantPayload['citations'][number] {
  return {
    id: citation.chunkId || citation.docId,
    title: citation.title,
    url: sameSitePath(citation.url),
    snippet: citation.snippet,
  };
}

/** A help-article citation with the article title and its section kept apart. */
export function chunkCitation(item: RetrievedChunk): SupportAssistantPayload['citations'][number] {
  const section =
    item.chunk.heading && item.chunk.heading !== item.chunk.docTitle
      ? item.chunk.heading.slice(0, 300)
      : null;
  return {
    id: item.chunk.id,
    title: item.chunk.docTitle,
    ...(section ? { section } : {}),
    url: sameSitePath(item.citation.url),
    snippet: item.citation.snippet,
  };
}

const TURN_KIND: Readonly<Record<SupportTurnPath, SupportAssistantTurnKind>> = Object.freeze({
  answer: 'answer',
  investigate: 'answer',
  confirm: 'answer',
  ask: 'ask',
  abstain: 'abstain',
  escalate: 'escalate',
});

/** The kind of reply, so the messenger asks "did that solve it?" only after an answer. */
export function withTurnKind(result: SupportAssistantTurnResult): SupportAssistantTurnResult {
  return { ...result, payload: { ...result.payload, turn: TURN_KIND[result.trace.path] } };
}

function sameSitePath(url: string): string {
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
  } catch {
    return '/help';
  }
}

export function toolRuns(state: {
  checks: readonly SupportToolResult[];
  proposals: readonly SupportToolResult[];
}) {
  return [...state.checks, ...state.proposals].map((result) => ({
    runId: result.runId,
    tool: result.tool,
    status: result.status,
  }));
}
