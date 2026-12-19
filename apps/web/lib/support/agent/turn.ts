import 'server-only';

import {
  EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
  type SupportAbstentionReason,
  type SupportAssistantPayload,
  type SupportAssistantTurnKind,
  type SupportCaseHandover,
  type SupportOfferedAction,
} from '@agiworkforce/cloud-contracts/support';
import {
  BILLING_INTERVALS,
  BILLING_PLAN_PRICING,
  SELF_SERVE_PAID_PLAN_TIERS,
  type BillingPlanTier,
} from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import type { SupportToolFindings, SupportToolResult } from '@/lib/support/tools/types';
import { getSupportCorpus } from './corpus';
import {
  callSupportModel,
  SUPPORT_TURN_MODEL_FAMILY,
  SUPPORT_TURN_PROMPT_ID,
} from './answer/model-route';
import { authoritativeCitations, helpCentreCitation } from './policy/authoritative-links';
import {
  HARD_ABSTAIN_COPY,
  HARD_ABSTAIN_REASON,
  hardAbstainMatches,
  matchesHardAbstainRule,
} from './policy/hard-abstain';
import { measureGroundedness } from './policy/groundedness';
import {
  classifyOutOfScope,
  containsProgramSource,
  OUT_OF_SCOPE_COPY,
} from './policy/out-of-scope';
import { retrieveSupportChunks } from './retrieval/retrieve';
import { tokenize } from './retrieval/tokenize';
import {
  factQuotesCheck,
  findingsText,
  leaksInstructions,
  stateValues,
  stripInternalReferences,
  stripLinks,
  unprovenDoneClaims,
  unsupportedAccountState,
  unsupportedFigures,
} from './turn/guard';
import {
  categoryFromThread,
  classifySupportTurn,
  type SupportTurnClassification,
} from './turn/intent';
import { MAX_READS_PER_TURN, PROPOSAL_FOR_INTENT, planSupportTurn } from './turn/plan';
import { renderSupportTurn } from './turn/render';
import { describeTurnParseFailure, MAX_VERIFIED_FACTS, parseModelTurn } from './turn/schema';
import type { RetrievedChunk, SupportCitation } from './types';
import type {
  SupportAssistantTurnContext,
  SupportAssistantTurnResult,
  SupportTurnIntent,
  SupportTurnPath,
  SupportTurnRecommendation,
  SupportTurnThreadMessage,
} from './turn-types';

/**
 * One assistant turn in a stored support conversation.
 *
 * The order is the policy: an explicit request for a person is honoured before
 * anything else and without a model call; out-of-scope, legal and security
 * requests are declined in code; account reads are planned in code from the
 * intent and run through the resolution tool registry (the model never names a
 * tool or an account); one model call writes the reply from the help excerpts,
 * this turn's account checks and the stored thread; and the reply is checked
 * against those same sources before anyone sees it. The turn never throws and
 * never executes an action: a confirmable action reaches the customer only as a
 * card the server prepared.
 */

/** Room for a 260-word reply and its JSON fields; a cut-off reply is not valid JSON. */
const MAX_OUTPUT_TOKENS = 1000;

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
const MIN_QUERY_TERMS = 3;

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
const READ_TIMEOUT_MS = 8_000;

const ACCOUNT_TOOLS_FOR_FINDINGS: ReadonlySet<string> = new Set([
  'billing.transactions',
  'billing.subscription',
  'billing.payment_failures',
  'refund.eligibility',
  'account.overview',
  'billing.resync_subscription',
]);

const COPY = Object.freeze({
  humanHandover:
    "I've asked the support team to take over this conversation. A specialist will reply here, and the case status shows where it stands.",
  signInForAccount:
    'To look into your payments or your plan I need you signed in, so I can check the account the conversation belongs to. Sign in and ask again here, or ask for a person and leave an email address they can reply to.',
  accountUnchecked:
    "I couldn't check your account just now, so I won't guess about your charges or your plan. A person on the support team can look into it.",
  noSource:
    "I couldn't find a reliable answer to this in the help articles or your account, so I'm not going to guess. A person on the support team can help.",
  withheld:
    "I drafted an answer but couldn't tie everything in it to a verified source, so I'm not showing it. A person on the support team can help.",
  unavailable:
    "I can't answer right now. A person on the support team can help, or you can try again in a moment.",
  limitReached:
    'The assistant has reached its limit for now. The help articles are still open, and a person on the support team can help.',
  invalid: "I couldn't read that message. Try rephrasing it, or ask for a person.",
  featureNotFound:
    "The help articles don't describe that feature, so as far as they show, the product doesn't offer it. If you saw it somewhere in the product, tell me where, and a person on the support team can check.",
});

export async function runSupportAssistantTurn(
  context: SupportAssistantTurnContext,
): Promise<SupportAssistantTurnResult> {
  try {
    return withTurnKind(await runTurn(context));
  } catch (error) {
    logger.error(
      {
        error: error instanceof Error ? error.message : String(error),
        at: error instanceof Error ? error.stack?.split('\n').slice(1, 4).join(' | ') : undefined,
      },
      '[support-turn] unexpected failure',
    );
    return withTurnKind(
      withheldResult(
        { intent: 'general', category: 'other', priority: 'normal', frustrated: false },
        COPY.unavailable,
        'model_unavailable',
        [],
        [],
        null,
        'unexpected_failure',
        context.thread,
      ),
    );
  }
}

interface TurnState {
  classification: SupportTurnClassification;
  checks: SupportToolResult[];
  proposals: SupportToolResult[];
}

async function runTurn(context: SupportAssistantTurnContext): Promise<SupportAssistantTurnResult> {
  const last = context.thread.at(-1);
  const question = last?.author === 'user' && last.kind === 'message' ? last.body.trim() : '';
  if (!question) {
    return withheldResult(
      { intent: 'general', category: 'other', priority: 'normal', frustrated: false },
      COPY.invalid,
      'no_relevant_source',
      [],
      [],
      null,
      'no_customer_message',
      context.thread,
      false,
    );
  }

  const classification = classifySupportTurn(question, context.thread);
  const { intent } = classification;

  if (intent === 'human_request') {
    return {
      body: COPY.humanHandover,
      payload: { ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD },
      toolRuns: [],
      recommendation: {
        kind: 'escalate_now',
        reason: 'user_requested',
        category: classification.category,
        priority: classification.priority,
        handover: buildHandover(context.thread, [], []),
      },
      trace: trace(classification, 'escalate', null, null),
    };
  }

  if (classifyOutOfScope(question)) {
    return {
      body: OUT_OF_SCOPE_COPY,
      payload: { ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD, abstention: 'out_of_scope' },
      toolRuns: [],
      recommendation: { kind: 'none' },
      trace: trace(classification, 'abstain', null, 'out_of_scope'),
    };
  }

  if (intent === 'legal' || intent === 'security') {
    const category = intent;
    return {
      body: HARD_ABSTAIN_COPY[category],
      payload: {
        ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
        abstention: HARD_ABSTAIN_REASON[category],
        citations: authoritativeCitations(category).map(toPayloadCitation),
        humanOffered: true,
      },
      toolRuns: [],
      recommendation: offerHuman(classification, 'ai_unable', context.thread, [], []),
      trace: trace(classification, 'abstain', null, `hard_abstain_${category}`),
    };
  }

  const plan = planSupportTurn(intent);
  if (plan.needsAccountFindings && (!context.viewer.isSignedIn || !context.tools)) {
    return {
      body: COPY.signInForAccount,
      payload: {
        ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
        abstention: 'hard_abstain_billing',
        citations: authoritativeCitations('billing').map(toPayloadCitation),
        humanOffered: true,
      },
      toolRuns: [],
      recommendation: offerHuman(classification, 'ai_unable', context.thread, [], []),
      trace: trace(classification, 'ask', null, 'signed_out'),
    };
  }

  const corpus = getSupportCorpus();
  if (!corpus.available) {
    logger.error({ reason: corpus.reason }, '[support-turn] corpus unavailable');
    return withheldResult(
      classification,
      COPY.unavailable,
      'corpus_unavailable',
      [],
      [],
      null,
      'corpus_unavailable',
      context.thread,
    );
  }

  const state: TurnState = { classification, checks: [], proposals: [] };
  if (context.tools && context.viewer.isSignedIn) {
    state.checks = await runReads(context, plan.reads, last?.seq ?? 0);
    if (intent === 'plan_change') {
      const preview = await previewPlanChange(context, question, state.checks, last?.seq ?? 0);
      if (preview) state.checks.push(preview);
    }
    // Only a question about the plan not matching a payment runs the resync,
    // as only a cancel request prepares a cancel card.
    if (intent === 'billing_plan_state') {
      const resync = await resyncPaidPlan(context, state.checks, last?.seq ?? 0);
      if (resync) state.checks.push(resync);
    }
    const proposal = await prepareProposal(context, intent, question, state.checks, last?.seq ?? 0);
    if (proposal) state.proposals.push(proposal);
  }

  const managedElsewhere = managedOutsideCheckout(intent, state.checks);
  if (managedElsewhere) {
    return {
      body: managedElsewhere,
      payload: {
        ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
        turn: 'answer',
        humanOffered: true,
      },
      toolRuns: toolRuns(state),
      recommendation: offerHuman(classification, 'ai_unable', context.thread, state.checks, []),
      trace: trace(classification, 'investigate', null, null),
    };
  }

  const succeededAccountRead = state.checks.some(
    (check) => check.status === 'succeeded' && ACCOUNT_TOOLS_FOR_FINDINGS.has(check.tool),
  );
  if (plan.needsAccountFindings && !succeededAccountRead) {
    return withheldResult(
      classification,
      COPY.accountUnchecked,
      'hard_abstain_billing',
      state.checks,
      [],
      null,
      'account_unchecked',
      context.thread,
    );
  }

  const retrieval = retrieveSupportChunks(retrievalQuery(question, context.thread));
  const chunks = retrieval.passedFloor ? retrieval.chunks : [];
  const specialistReplied = context.thread.some(
    (message) => message.author === 'agent' && message.kind === 'message',
  );
  if (
    chunks.length === 0 &&
    !specialistReplied &&
    state.checks.every((check) => check.status !== 'succeeded')
  ) {
    return withheldResult(
      classification,
      COPY.noSource,
      'no_relevant_source',
      state.checks,
      [],
      null,
      'no_source',
      context.thread,
    );
  }

  const userMessage = renderSupportTurn({
    question,
    thread: context.thread,
    chunks,
    checks: state.checks,
    proposals: state.proposals,
    page: context.page,
    signedIn: context.viewer.isSignedIn,
    frustrated: classification.frustrated,
    intentHint: intent.replace(/_/g, ' '),
  });

  const modelResult = await callSupportModel({
    userMessage,
    promptId: SUPPORT_TURN_PROMPT_ID,
    family: SUPPORT_TURN_MODEL_FAMILY,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    personal: context.viewer.isSignedIn || context.thread.length > 1 || state.checks.length > 0,
    userId: context.viewer.userId,
    organizationId: context.viewer.organizationId,
    surface: context.surface,
    admitModelCall: context.admitModelCall,
    signal: context.signal,
  });
  if (modelResult.status !== 'ok') {
    const limit = modelResult.reason === 'limit_reached';
    return withheldResult(
      classification,
      limit ? COPY.limitReached : COPY.unavailable,
      'model_unavailable',
      state.checks,
      limit ? [toPayloadCitation(helpCentreCitation())] : [],
      modelResult.route,
      `model_${modelResult.reason}`,
      context.thread,
    );
  }
  const route = modelResult.route;

  const reply = parseModelTurn(modelResult.text);
  if (!reply) {
    logger.warn(
      {
        provider: route.provider,
        outputChars: modelResult.text.length,
        issues: describeTurnParseFailure(modelResult.text),
      },
      '[support-turn] model output failed schema',
    );
    return withheldResult(
      classification,
      COPY.withheld,
      'malformed_model_output',
      state.checks,
      [],
      route,
      'schema',
      context.thread,
    );
  }

  if (reply.customerAskedForPerson) {
    return {
      body: COPY.humanHandover,
      payload: { ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD },
      toolRuns: toolRuns(state),
      recommendation: {
        kind: 'escalate_now',
        reason: 'user_requested',
        category:
          classification.category === 'other'
            ? categoryFromThread(context.thread)
            : classification.category,
        priority: classification.priority,
        handover: buildHandover(context.thread, state.checks, []),
      },
      trace: trace(classification, 'escalate', route, null),
    };
  }

  if (reply.kind === 'abstain' || reply.answer.trim().length === 0) {
    const abstainReason = reply.abstainReason.trim().toLowerCase();
    // A model that calls a question about a product control "out of scope"
    // after the articles were searched means it found no such feature: the
    // request passed the code's own scope check, so it is a product question.
    const askedAboutAControl = FEATURE_QUESTION.test(question.toLowerCase());
    const featureNotFound =
      abstainReason === 'feature_not_found' ||
      (abstainReason === 'out_of_scope' && askedAboutAControl);
    if (intent === 'case_status') {
      const history = state.checks.find(
        (check) => check.tool === 'support.prior_conversations' && check.status === 'succeeded',
      );
      if (history) {
        return {
          body: caseHistoryReply(history.findings),
          payload: { ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD, turn: 'answer', humanOffered: true },
          toolRuns: toolRuns(state),
          recommendation: offerHuman(
            classification,
            'ai_recommended',
            context.thread,
            state.checks,
            [],
          ),
          trace: trace(classification, 'investigate', route, null),
        };
      }
    }
    if (featureNotFound && chunks.length > 0) {
      // The articles were searched and describe no such feature: saying so is
      // an answer, and offering it as a guess would be the fabrication.
      return {
        body: COPY.featureNotFound,
        payload: {
          ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
          turn: 'answer',
          citations: [helpCentreCitation()].map(toPayloadCitation),
        },
        toolRuns: toolRuns(state),
        recommendation: { kind: 'none' },
        trace: trace(classification, 'answer', route, null),
      };
    }
    const outOfScope = abstainReason === 'out_of_scope';
    if (outOfScope) {
      return {
        body: OUT_OF_SCOPE_COPY,
        payload: { ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD, abstention: 'out_of_scope' },
        toolRuns: toolRuns(state),
        recommendation: { kind: 'none' },
        trace: trace(classification, 'abstain', route, 'model_out_of_scope'),
      };
    }
    return withheldResult(
      classification,
      COPY.noSource,
      'no_relevant_source',
      state.checks,
      [],
      route,
      'model_abstained',
      context.thread,
    );
  }

  const answer = stripInternalReferences(stripLinks(reply.answer)).trim();
  const rejection = rejectReply(answer, reply, chunks, state, context.thread);
  if (rejection) {
    logger.warn(
      { provider: route.provider, rejectedBy: rejection, intent },
      '[support-turn] reply withheld by the source check',
    );
    const history =
      intent === 'case_status'
        ? state.checks.find(
            (check) => check.tool === 'support.prior_conversations' && check.status === 'succeeded',
          )
        : undefined;
    if (history) {
      // A case-status reply the checks would not support is replaced by what
      // the support-history check itself says, not by an abstention.
      return {
        body: caseHistoryReply(history.findings),
        payload: { ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD, turn: 'answer', humanOffered: true },
        toolRuns: toolRuns(state),
        recommendation: offerHuman(
          classification,
          'ai_recommended',
          context.thread,
          state.checks,
          [],
        ),
        trace: trace(classification, 'investigate', route, rejection),
      };
    }
    return withheldResult(
      classification,
      COPY.withheld,
      'unverifiable_citation',
      state.checks,
      [],
      route,
      rejection,
      context.thread,
    );
  }

  const citations = citedChunks(reply.citedChunkIds, chunks).map(chunkCitation);
  const verifiedFacts = verifiedFactsFrom(reply.verifiedFacts, state.checks);
  const offeredActions = reply.kind === 'answer' ? state.proposals.flatMap(toOfferedAction) : [];
  const knowledgeConflict =
    reply.knowledgeConflict || specialistProductConflict(context.thread, chunks);
  const humanOffered =
    reply.recommendHuman ||
    knowledgeConflict ||
    notChangeableHere(intent, state.checks) ||
    classification.frustrated ||
    state.checks.some(
      (check) => check.status === 'refused' && check.findings['offer_a_person'] === true,
    );

  const path: SupportTurnPath =
    reply.kind === 'ask'
      ? 'ask'
      : offeredActions.length > 0
        ? 'confirm'
        : citedSucceededRuns(reply.citedRunIds, state.checks).length > 0
          ? 'investigate'
          : 'answer';

  return {
    body: answer,
    payload: {
      // withTurnKind sets the kind from the path; 'answer' only satisfies the type here.
      turn: 'answer',
      citations: [...checkoutCitations(state.checks), ...citations].slice(0, 8),
      abstention: null,
      offeredActions,
      humanOffered,
      verifiedFacts,
    },
    toolRuns: toolRuns(state),
    recommendation: humanOffered
      ? offerHuman(
          classification,
          reply.recommendHuman ? 'ai_unable' : 'ai_recommended',
          context.thread,
          state.checks,
          verifiedFacts,
        )
      : { kind: 'none' },
    trace: trace(classification, path, route, null, knowledgeConflict),
  };
}

function rejectReply(
  answer: string,
  reply: NonNullable<ReturnType<typeof parseModelTurn>>,
  chunks: readonly RetrievedChunk[],
  state: TurnState,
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
  const unproven = unprovenDoneClaims(answer, events, states, PLAN_LABELS);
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

async function runReads(
  context: SupportAssistantTurnContext,
  reads: readonly string[],
  seq: number,
): Promise<SupportToolResult[]> {
  const tools = context.tools;
  if (!tools) return [];
  const offered = new Set(tools.definitions().map((definition) => definition.name));
  const planned = reads.filter((name) => offered.has(name)).slice(0, MAX_READS_PER_TURN);
  const results = await Promise.all(
    planned.map((name) => invokeBounded(context, name, {}, idempotencyKey(seq, name))),
  );
  return results.filter((result): result is SupportToolResult => result !== null);
}

async function invokeBounded(
  context: SupportAssistantTurnContext,
  name: string,
  input: Record<string, unknown>,
  key: string,
): Promise<SupportToolResult | null> {
  const tools = context.tools;
  if (!tools) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      tools.invoke(name, input, { idempotencyKey: key }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), READ_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    logger.warn(
      { tool: name, error: error instanceof Error ? error.message : String(error) },
      '[support-turn] tool call failed',
    );
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function idempotencyKey(seq: number, tool: string): string {
  return `turn-${seq}-${tool}`;
}

/**
 * A confirmable card, prepared only when the customer's own message asked for
 * the action and the account checks show it can be done here. The card is the
 * server's; the model only describes it.
 */
async function prepareProposal(
  context: SupportAssistantTurnContext,
  intent: SupportTurnIntent,
  question: string,
  checks: readonly SupportToolResult[],
  seq: number,
): Promise<SupportToolResult | null> {
  const tools = context.tools;
  if (!tools) return null;
  const offered = new Set(tools.definitions().map((definition) => definition.name));
  const subscription = checks.find(
    (check) => check.tool === 'billing.subscription' && check.status === 'succeeded',
  )?.findings;

  if (intent === 'cancel') {
    const name = PROPOSAL_FOR_INTENT.cancel;
    if (!name || !offered.has(name) || !subscription) return null;
    if (subscription['changeable_here'] !== true || subscription['cancel_at_period_end'] === true) {
      return null;
    }
    if (!['active', 'trialing'].includes(String(subscription['status']))) return null;
    return okProposal(await invokeBounded(context, name, {}, idempotencyKey(seq, name)));
  }

  if (intent === 'refund') {
    const name = 'refund.request';
    if (!offered.has(name)) return null;
    const eligibility = checks.find(
      (check) => check.tool === 'refund.eligibility' && check.status === 'succeeded',
    )?.findings;
    const reason = refundReason(question);
    if (!eligibility || !reason) return null;
    const rows = Object.values(eligibility)
      .filter(Array.isArray)
      .flat()
      .filter((row) => typeof row['ref'] === 'string');
    const candidates = rows.filter(
      (row) => row['outcome'] === 'automatic' || row['outcome'] === 'review',
    );
    if (candidates.length !== 1) return null;
    const chargeRef = String(candidates[0]?.['ref']);
    return okProposal(
      await invokeBounded(
        context,
        name,
        { chargeRef, reason },
        idempotencyKey(seq, `${name}.${chargeRef}`),
      ),
    );
  }

  return null;
}

const RESYNC_SUBSCRIPTION = 'billing.resync_subscription';

/**
 * A paid, unrefunded plan payment on an account that has no active plan is the
 * signature of a payment the webhook never applied. The resync tool fixes
 * exactly that and nothing else: it reads the provider, applies only a paid plan
 * that is the same or higher, never charges or lowers access, and reads the plan
 * back, so it runs without a card. The turn then reports the verified plan, or
 * the tool's refusal with a person offered, never generic advice.
 */
async function resyncPaidPlan(
  context: SupportAssistantTurnContext,
  checks: readonly SupportToolResult[],
  seq: number,
): Promise<SupportToolResult | null> {
  const tools = context.tools;
  if (
    !tools ||
    !tools.definitions().some((definition) => definition.name === RESYNC_SUBSCRIPTION)
  ) {
    return null;
  }
  const subscription = checks.find(
    (check) => check.tool === 'billing.subscription' && check.status === 'succeeded',
  )?.findings;
  const transactions = checks.find(
    (check) => check.tool === 'billing.transactions' && check.status === 'succeeded',
  )?.findings;
  if (!subscription || !transactions) return null;
  const hasActivePlan =
    subscription['entitled'] === true &&
    ['active', 'trialing'].includes(String(subscription['status']));
  if (hasActivePlan) return null;
  const payments = Array.isArray(transactions['payments']) ? transactions['payments'] : [];
  const paidPlan = payments.some(
    (row) =>
      row['kind'] === 'plan' &&
      row['status'] === 'paid' &&
      (row['refunded'] === null || row['refunded'] === undefined),
  );
  if (!paidPlan) return null;
  return invokeBounded(context, RESYNC_SUBSCRIPTION, {}, idempotencyKey(seq, RESYNC_SUBSCRIPTION));
}

/**
 * An action this turn ran and verified counts as completion evidence, as its
 * stored event would; the event the tool posts is not yet in the thread the
 * turn read.
 */
function completedActionEvents(
  checks: readonly SupportToolResult[],
): { eventType: string; body: string; payload: unknown; kind: 'event' }[] {
  return checks
    .filter((check) => check.tool === RESYNC_SUBSCRIPTION && check.status === 'succeeded')
    .map((check) => ({
      eventType: 'action_completed',
      body: check.summary,
      kind: 'event' as const,
      payload: { actionId: check.tool, outcome: 'ok', facts: [] },
    }));
}

const PLAN_CHANGE_PREVIEW = 'subscription.plan_change_preview';

/**
 * The price and effect of a plan change the customer named, as a read: an
 * upgrade completes in checkout, so the turn shows the preview and the
 * checkout page, never a card that changes the plan.
 */
async function previewPlanChange(
  context: SupportAssistantTurnContext,
  question: string,
  checks: readonly SupportToolResult[],
  seq: number,
): Promise<SupportToolResult | null> {
  const tools = context.tools;
  if (
    !tools ||
    !tools.definitions().some((definition) => definition.name === PLAN_CHANGE_PREVIEW)
  ) {
    return null;
  }
  const subscription = checks.find(
    (check) => check.tool === 'billing.subscription' && check.status === 'succeeded',
  )?.findings;
  if (!subscription) return null;
  const plan = namedPaidPlan(question);
  const interval = namedInterval(question) ?? knownInterval(subscription['billing_interval']);
  if (!plan || !interval) return null;
  return invokeBounded(
    context,
    PLAN_CHANGE_PREVIEW,
    { plan, billingInterval: interval },
    idempotencyKey(seq, `${PLAN_CHANGE_PREVIEW}.${plan}.${interval}`),
  );
}

/** The checkout or billing page a successful preview names, as a citation the customer can open. */
function checkoutCitations(
  checks: readonly SupportToolResult[],
): SupportAssistantPayload['citations'] {
  return checks.flatMap((check) => {
    const url = check.findings['checkout_url'];
    if (check.tool !== PLAN_CHANGE_PREVIEW || check.status !== 'succeeded') return [];
    if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//')) return [];
    return [{ id: `checkout:${check.runId}`, title: 'Change your plan', url }];
  });
}

function okProposal(result: SupportToolResult | null): SupportToolResult | null {
  return result && result.status === 'succeeded' && result.proposal ? result : null;
}

function namedPaidPlan(question: string): BillingPlanTier | null {
  const text = ` ${question.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  const matches = (SELF_SERVE_PAID_PLAN_TIERS as readonly BillingPlanTier[])
    .map((tier) => ({
      tier,
      label: BILLING_PLAN_PRICING[tier].label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim(),
    }))
    .filter(({ label }) => label && text.includes(` ${label} `))
    .sort((a, b) => b.label.length - a.label.length);
  return matches[0]?.tier ?? null;
}

function namedInterval(question: string): string | null {
  const text = question.toLowerCase();
  if (/\b(yearly|annual|annually|per year|a year)\b/.test(text)) return 'yearly';
  if (/\b(monthly|per month|a month)\b/.test(text)) return 'monthly';
  return null;
}

function knownInterval(value: unknown): string | null {
  return typeof value === 'string' && (BILLING_INTERVALS as readonly string[]).includes(value)
    ? value
    : null;
}

/** The refund reason the customer stated, never one the assistant invents. */
function refundReason(question: string): string | null {
  const text = question.toLowerCase();
  if (/\b(charged twice|double charge|duplicate|two charges|twice)\b/.test(text)) {
    return 'duplicate_charge';
  }
  if (
    /\b(don'?t recogni[sz]e|unrecogni[sz]ed|didn'?t authori[sz]e|not me|unauthori[sz]ed)\b/.test(
      text,
    )
  ) {
    return 'unrecognized_charge';
  }
  if (/\b(by accident|by mistake|accidental|didn'?t mean to|mistakenly)\b/.test(text)) {
    return 'accidental_purchase';
  }
  if (/\b(withdraw|withdrawal|cooling[- ]off)\b/.test(text)) return 'statutory_withdrawal';
  if (/\b(doesn'?t work|does not work|broken|bug|not working|technical)\b/.test(text)) {
    return 'technical_problem';
  }
  if (/\b(not what i expected|not as (described|expected)|disappointed)\b/.test(text)) {
    return 'not_as_expected';
  }
  return null;
}

/**
 * A short follow-up ("which menu was that again?") carries too few terms to
 * retrieve on, so it is joined with the customer's previous message and the
 * latest specialist reply, whose subject it continues.
 */
function retrievalQuery(question: string, thread: readonly SupportTurnThreadMessage[]): string {
  if (tokenize(question).length > MIN_QUERY_TERMS) return question;
  const earlier = [...thread].slice(0, -1).reverse();
  const customer = earlier.find(
    (message) => message.author === 'user' && message.kind === 'message',
  );
  const specialist = earlier.find((message) => message.author === 'agent');
  return [customer?.body, specialist?.body, question].filter(Boolean).join(' ');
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

const SETTINGS_SECTION = /\bsettings(?:\s*(?:,\s*)?then\s+|\s*,\s*|\s*>\s*|\s*->\s*)([a-z]+)/g;

/** "Settings, the Billing page": the page is the word between the article and the noun. */
const ARTICLE_THEN_SECTION = /^\s+([a-z]+)\s+(?:page|tab|section|menu|panel|screen|area)\b/;

/**
 * Words that follow "Settings," in ordinary prose and name no page: "In
 * Settings, you can see your usage" points at Settings, not at a page called
 * "you". A real page name is never one of these.
 */
const NOT_A_SECTION: ReadonlySet<string> = new Set([
  'a',
  'also',
  'an',
  'and',
  'as',
  'at',
  'but',
  'choose',
  'click',
  'find',
  'for',
  'from',
  'go',
  'i',
  'if',
  'in',
  'is',
  'it',
  'look',
  'no',
  'not',
  'on',
  'open',
  'or',
  'press',
  'scroll',
  'select',
  'so',
  'tap',
  'that',
  'the',
  'then',
  'there',
  'these',
  'this',
  'those',
  'to',
  'under',
  'we',
  'where',
  'which',
  'with',
  'you',
  'your',
]);

/** The settings pages a text points at ("Settings, Billing", "Settings, then Usage"), lowercased. */
export function settingsSections(text: string): Set<string> {
  const sections = new Set<string>();
  const lower = text.toLowerCase();
  for (const match of lower.matchAll(SETTINGS_SECTION)) {
    const word = match[1];
    if (!word) continue;
    if (!NOT_A_SECTION.has(word)) {
      sections.add(word);
      continue;
    }
    if (word === 'the' || word === 'your') {
      const after = lower.slice((match.index ?? 0) + match[0].length);
      const named = ARTICLE_THEN_SECTION.exec(after)?.[1];
      if (named && !NOT_A_SECTION.has(named)) sections.add(named);
    }
  }
  return sections;
}

/**
 * A specialist's general product statement that a help article contradicts:
 * today, the place a control lives ("Settings, Account" where the article on
 * the same subject says "Settings, Privacy"). Case statements are never
 * checked; they are about this customer, not the product. A positive result is
 * a knowledge-gap signal for the desk and makes the reply offer the team.
 */
export function specialistProductConflict(
  thread: readonly SupportTurnThreadMessage[],
  chunks: readonly RetrievedChunk[],
): boolean {
  for (const message of thread) {
    if (message.author !== 'agent' || message.kind !== 'message') continue;
    // Every sentence that names a settings page is a product statement, even
    // inside a case update ("I've checked: open Settings, then Account").
    const claimed = settingsSections(message.body);
    if (claimed.size === 0) continue;
    const subject = new Set(
      tokenize(message.body).filter((token) => token !== 'setting' && token !== 'settings'),
    );
    for (const item of chunks) {
      const documented = settingsSections(item.chunk.text);
      if (documented.size === 0) continue;
      const shared = tokenize(item.chunk.text).filter((token) => subject.has(token)).length;
      if (shared < 2) continue;
      if (![...claimed].some((section) => documented.has(section))) return true;
    }
  }
  return false;
}

/**
 * A cancel or plan change the customer cannot make here, and that no store
 * handles (an organization seat, or a plan support set up by hand), needs a
 * person; the reply offers one whatever the model decided.
 */
function notChangeableHere(
  intent: SupportTurnIntent,
  checks: readonly SupportToolResult[],
): boolean {
  if (intent !== 'cancel' && intent !== 'plan_change') return false;
  const subscription = checks.find(
    (check) => check.tool === 'billing.subscription' && check.status === 'succeeded',
  )?.findings;
  if (!subscription || subscription['changeable_here'] !== false) return false;
  return ['manual', 'organization_seat'].includes(String(subscription['subscription_source']));
}

/**
 * A cancel or plan change for a subscription that was not bought through the
 * web checkout or an app store (an organization seat, or a plan the support
 * team set up) cannot be made by the customer here, and a model asked to
 * explain it tends to send them to Settings anyway. The turn answers from the
 * check itself and hands the change to a person.
 */
function managedOutsideCheckout(
  intent: SupportTurnIntent,
  checks: readonly SupportToolResult[],
): string | null {
  if (!notChangeableHere(intent, checks)) return null;
  const subscription = checks.find(
    (check) => check.tool === 'billing.subscription' && check.status === 'succeeded',
  )?.findings;
  const label =
    typeof subscription?.['plan_label'] === 'string' ? subscription['plan_label'] : null;
  const plan = label ? `your ${label} plan` : 'your plan';
  const change = intent === 'cancel' ? 'cancelled' : 'changed';
  return subscription?.['subscription_source'] === 'organization_seat'
    ? `I checked your account: ${plan} comes from your organization, so it can't be ${change} from your own settings. An administrator of your organization can change it, or a person on the support team can help.`
    : `I checked your account: ${plan} was set up by our team rather than bought through checkout or an app store, so it can't be ${change} from Settings. A person on the support team can do it for you.`;
}

/** A question about how to use a product control, as opposed to general work. */
const FEATURE_QUESTION =
  /\b(button|setting|settings|feature|option|menu|toggle|mode|switch|tab|panel|page|integration)\b/;

/**
 * A case-status question the model would not answer, answered from the
 * support-history check itself: the counts it read and where each case's status
 * is shown. It names no case the check did not return.
 */
function caseHistoryReply(findings: SupportToolFindings): string {
  const earlier =
    typeof findings['earlier_conversations'] === 'number' ? findings['earlier_conversations'] : 0;
  const open = typeof findings['open_cases'] === 'number' ? findings['open_cases'] : 0;
  if (earlier === 0) {
    return "I checked your support history and found no earlier support conversations on this account, so I can't see a case to report on. If you were given a reference, a person on the support team can look it up.";
  }
  const conversations =
    earlier === 1 ? '1 earlier support conversation' : `${earlier} earlier support conversations`;
  const cases =
    open === 0
      ? 'none has an open case'
      : open === 1
        ? '1 has an open case'
        : `${open} have an open case`;
  return `I checked your support history: you have ${conversations}, and ${cases}. Each conversation shows its case status in the support messenger. If you were given a reference I can't match here, a person on the support team can look it up.`;
}

function citedSucceededRuns(
  ids: readonly string[],
  checks: readonly SupportToolResult[],
): SupportToolResult[] {
  return checks.filter((check) => check.status === 'succeeded' && ids.includes(check.runId));
}

function citedChunks(ids: readonly string[], chunks: readonly RetrievedChunk[]): RetrievedChunk[] {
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

function verifiedFactsFrom(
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

function toOfferedAction(result: SupportToolResult): SupportOfferedAction[] {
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
function toPayloadCitation(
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
function chunkCitation(item: RetrievedChunk): SupportAssistantPayload['citations'][number] {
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
function withTurnKind(result: SupportAssistantTurnResult): SupportAssistantTurnResult {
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

function toolRuns(state: Pick<TurnState, 'checks' | 'proposals'>) {
  return [...state.checks, ...state.proposals].map((result) => ({
    runId: result.runId,
    tool: result.tool,
    status: result.status,
  }));
}

function buildHandover(
  thread: readonly SupportTurnThreadMessage[],
  checks: readonly SupportToolResult[],
  verifiedFacts: SupportAssistantPayload['verifiedFacts'],
): Partial<SupportCaseHandover> {
  const customer = thread
    .filter((message) => message.author === 'user' && message.kind === 'message')
    .map((message) => message.body.trim())
    .filter(Boolean);
  const issue = customer.slice(-3).join('\n').slice(0, 2_000);
  const findings = [
    ...verifiedFacts,
    ...checks
      .filter((check) => check.summary)
      .map((check) => ({ label: check.tool.slice(0, 80), value: check.summary.slice(0, 200) })),
  ].slice(0, 20);
  const stepsTried = thread
    .filter((message) => message.author === 'ai' && message.kind === 'message')
    .slice(-5)
    .map((message) => message.body.replace(/\s+/g, ' ').trim().slice(0, 300))
    .filter(Boolean);
  return { issue, findings, stepsTried };
}

function offerHuman(
  classification: SupportTurnClassification,
  reason: 'ai_unable' | 'ai_recommended',
  thread: readonly SupportTurnThreadMessage[],
  checks: readonly SupportToolResult[],
  verifiedFacts: SupportAssistantPayload['verifiedFacts'],
): SupportTurnRecommendation {
  return {
    kind: 'offer_human',
    reason,
    category: classification.category,
    priority: classification.priority,
    handover: buildHandover(thread, checks, verifiedFacts),
  };
}

function withheldResult(
  classification: SupportTurnClassification,
  body: string,
  abstention: SupportAbstentionReason,
  checks: readonly SupportToolResult[],
  citations: SupportAssistantPayload['citations'],
  route: { provider: string; modelKey: string } | null,
  rejectedBy: string,
  thread: readonly SupportTurnThreadMessage[],
  humanOffered = true,
): SupportAssistantTurnResult {
  return {
    body,
    payload: {
      ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
      abstention,
      citations,
      humanOffered,
    },
    toolRuns: toolRuns({ checks: [...checks], proposals: [] }),
    recommendation: humanOffered
      ? offerHuman(classification, 'ai_unable', thread, checks, [])
      : { kind: 'none' },
    trace: trace(classification, 'abstain', route, rejectedBy),
  };
}

function trace(
  classification: SupportTurnClassification,
  path: SupportTurnPath,
  route: { provider: string; modelKey: string } | null,
  rejectedBy: string | null,
  knowledgeConflict = false,
): SupportAssistantTurnResult['trace'] {
  return {
    intent: classification.intent,
    path,
    frustrated: classification.frustrated,
    route,
    rejectedBy,
    knowledgeConflict,
  };
}
