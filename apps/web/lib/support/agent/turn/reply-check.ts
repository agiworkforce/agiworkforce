import 'server-only';

import { BILLING_PLAN_PRICING } from '@agiworkforce/types';
import type { SupportToolResult } from '@/lib/support/tools/types';
import { getSupportCorpus } from '../corpus';
import { measureGroundedness } from '../policy/groundedness';
import { hardAbstainMatches, matchesHardAbstainRule } from '../policy/hard-abstain';
import { containsProgramSource } from '../policy/out-of-scope';
import type { SupportTurnThreadMessage } from '../turn-types';
import type { RetrievedChunk } from '../types';
import { completedActionEvents } from './account-work';
import {
  findingsText,
  leaksInstructions,
  stateValues,
  unprovenDoneClaims,
  unsupportedAccountState,
  unsupportedFigures,
} from './guard';
import type { ModelTurn } from './schema';
import { settingsSections } from './settings-pages';

/**
 * An answer about the account is conversational, so it shares less vocabulary
 * with its sources than an article answer; below this share it is mostly words
 * no source holds, which is how an invented setting or feature reads.
 */
const ACCOUNT_ANSWER_MIN_SHARE = 0.25;

const PLAN_LABELS: readonly string[] = Object.values(BILLING_PLAN_PRICING).map(
  (plan) => plan.label,
);

/**
 * Account checks name a plan by its catalog id (team_premium) and a reply by
 * its label (Team Premium): the label of every id a check names is added, so
 * a correct "you're on Team Premium" is supported by "plan_tier team_premium".
 */
function withPlanLabels(findings: readonly string[]): string[] {
  const text = findings.join('\n').toLowerCase();
  const labels = Object.entries(BILLING_PLAN_PRICING)
    .filter(([id]) => new RegExp(`\\b${id}\\b`).test(text))
    .map(([, plan]) => plan.label);
  return labels.length > 0 ? [...findings, labels.join('\n')] : [...findings];
}
/**
 * Words a reply uses to name its sources and the next step ("the help article
 * says", "the support team can confirm"). They state no product fact, so they
 * count as supported; every other word must come from a source.
 */
const REPLY_VOCABULARY =
  'help article articles support team specialist said says mentioned according earlier confirm check look see shows screen page different there here conversation reply person instead';

/**
 * The sentences of a specialist reply that are about this customer's case:
 * what they did, decided or will do. A sentence that names a settings page is
 * a product statement even when it opens with "I've checked".
 */
function caseSentences(body: string): string[] {
  return body
    .split(/(?<=[.!?;])\s+|\n+/)
    .filter((sentence) => CASE_STATEMENT.test(sentence) && settingsSections(sentence).size === 0);
}

/** A specialist sentence about this customer's case rather than about the product. */
const CASE_STATEMENT =
  /\b(?:i|we)(?:'ve| have| will|'ll| am|'m| asked| sent| checked| refunded| reviewed| escalated)\b|\byour (?:case|ticket|request|refund|invoice|account|payment|subscription|plan)\b/i;
/**
 * Why this reply may not be shown, or null when every claim in it stands on this turn's
 * sources: the excerpts it cites, the account checks, the prepared cards, the stored events
 * and what a specialist said about this case.
 */
export function rejectReply(
  answer: string,
  reply: ModelTurn,
  chunks: readonly RetrievedChunk[],
  state: { checks: readonly SupportToolResult[]; proposals: readonly SupportToolResult[] },
  thread: readonly SupportTurnThreadMessage[],
): string | null {
  if (containsProgramSource(answer)) return 'program_source';
  if (leaksInstructions(answer)) return 'prompt_leak';

  const cited = citedChunks(reply.citedChunkIds, chunks);
  const succeeded = state.checks.filter((check) => check.status === 'succeeded');
  const citedRuns = citedSucceededRuns(reply.citedRunIds, state.checks);
  const specialist = thread
    .filter((message) => message.author === 'agent' && message.kind === 'message')
    .map((message) => message.body);
  // A specialist's statement about this case (what they did, decided or will
  // do) settles it, so an answer that repeats it needs no article. A general
  // product statement does not: where an article covers the question the answer
  // must cite the article, so a specialist's mistake about the product is never
  // repeated as fact.
  const caseStatements = specialist.flatMap(caseSentences);
  const restatesSpecialist =
    (chunks.length === 0 ? specialist : caseStatements).length > 0 &&
    measureGroundedness(answer, [
      ...(chunks.length === 0 ? specialist : caseStatements),
      ...thread.filter((message) => message.author === 'user').map((message) => message.body),
      REPLY_VOCABULARY,
    ]).verdict === 'grounded';
  if (
    reply.kind === 'answer' &&
    cited.length === 0 &&
    citedRuns.length === 0 &&
    !restatesSpecialist
  ) {
    return 'no_citation';
  }

  const events = [
    ...thread.filter((message) => message.kind === 'event'),
    ...completedActionEvents(state.checks),
  ];
  const sources = [
    ...cited.flatMap((item) => [item.chunk.text, item.chunk.headingPath]),
    ...succeeded.map((check) => findingsText(check.summary, check.findings)),
    ...state.proposals.flatMap((proposal) =>
      proposal.proposal
        ? [
            proposal.proposal.title,
            proposal.proposal.summary,
            ...proposal.proposal.effects,
            ...(proposal.proposal.facts ?? []).flatMap((fact) => [fact.label, fact.value]),
          ]
        : [],
    ),
    ...events.flatMap((event) => [event.body, ...eventFacts(event.payload)]),
    ...specialist,
  ];

  // A legal or security statement is withheld unless the cited sources make the
  // same kind of statement: "check the status page for an incident" repeats a
  // troubleshooting article, while a claim about compliance or a breach that no
  // source makes is the drift this check exists for.
  for (const match of hardAbstainMatches(answer)) {
    if (match.category !== 'legal' && match.category !== 'security') continue;
    if (sources.some((source) => matchesHardAbstainRule(source, match.pattern))) continue;
    return `hard_${match.category}:${match.pattern.source.slice(0, 40)}`;
  }

  if (unsupportedFigures(answer, sources).length > 0) return 'unsupported_figure';

  // A settings page named in a reply must be one a source names: a wrong page
  // ("change renewals in Settings, Account") reads as authoritative and sends
  // the customer the wrong way. The cited articles, and the other sections of
  // the same articles, the checks and the thread are the sources.
  const citedDocs = new Set(cited.map((item) => item.chunk.docId));
  const corpus = getSupportCorpus();
  const articleChunks = corpus.available
    ? corpus.chunks.filter((chunk) => citedDocs.has(chunk.docId)).map((chunk) => chunk.text)
    : [];
  const pathSources = [...sources, ...articleChunks].join('\n');
  const namedPages = settingsSections(pathSources);
  for (const page of settingsSections(answer)) {
    if (!namedPages.has(page)) return `unsupported_ui_path:${page}`;
  }

  const findings = succeeded.map((check) => findingsText(check.summary, check.findings));
  const states = stateValues(succeeded.map((check) => check.findings));
  const unproven = unprovenDoneClaims(answer, events, states, PLAN_LABELS, {
    specialists: specialist,
    sources,
  });
  if (unproven.length > 0) {
    // The family and verb only, never the reply text, so the log stays free of customer content.
    const claim = unproven[0]!;
    return `unrecorded_action:${claim.family}:${claim.text.split(' ').at(-1) ?? ''}`;
  }

  const unverified = unsupportedAccountState(answer, PLAN_LABELS, withPlanLabels(findings));
  // The plan or status phrase only, so the log names what was unsupported.
  if (unverified.length > 0) return `unverified_state:${unverified[0]!.slice(0, 60)}`;

  if (reply.kind === 'answer') {
    const grounding = measureGroundedness(answer, [
      ...sources,
      ...thread.filter((message) => message.author === 'user').map((message) => message.body),
      REPLY_VOCABULARY,
    ]);
    if (grounding.verdict === 'off_topic') return 'off_topic';
    // An account answer is conversational about verified findings, so the share
    // of help-article vocabulary does not measure it; the figure, action and
    // fact checks above do. An answer from articles alone must stay grounded.
    if (citedRuns.length === 0 && !restatesSpecialist && grounding.verdict !== 'grounded') {
      return 'ungrounded';
    }
    if (citedRuns.length > 0 && grounding.share < ACCOUNT_ANSWER_MIN_SHARE) return 'ungrounded';
  }
  return null;
}

function eventFacts(payload: unknown): string[] {
  const facts = (payload as { facts?: unknown } | undefined)?.facts;
  if (!Array.isArray(facts)) return [];
  return facts.flatMap((fact) =>
    fact && typeof fact === 'object'
      ? [
          String((fact as { label?: unknown }).label ?? ''),
          String((fact as { value?: unknown }).value ?? ''),
        ]
      : [],
  );
}

export function citedSucceededRuns(
  ids: readonly string[],
  checks: readonly SupportToolResult[],
): SupportToolResult[] {
  return checks.filter((check) => check.status === 'succeeded' && ids.includes(check.runId));
}

export function citedChunks(
  ids: readonly string[],
  chunks: readonly RetrievedChunk[],
): RetrievedChunk[] {
  const byId = new Map(chunks.map((item) => [item.chunk.id, item]));
  const seen = new Set<string>();
  const cited: RetrievedChunk[] = [];
  for (const id of ids) {
    const item = byId.get(id);
    if (!item || seen.has(id)) continue;
    seen.add(id);
    cited.push(item);
  }
  return cited;
}
