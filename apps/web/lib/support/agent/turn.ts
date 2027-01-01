import 'server-only';

import {
  EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
  type SupportAbstentionReason,
  type SupportAssistantPayload,
} from '@agiworkforce/cloud-contracts/support';
import { logger } from '@/lib/logger';
import type { SupportToolFindings, SupportToolResult } from '@/lib/support/tools/types';
import { getSupportCorpus } from './corpus';
import {
  callSupportModel,
  mayAskStrongerModel,
  SUPPORT_TURN_MODEL_FAMILY,
  SUPPORT_TURN_PROMPT_ID,
  SUPPORT_TURN_STRONGER_FAMILY,
  type SupportModelResult,
} from './answer/model-route';
import { authoritativeCitations, helpCentreCitation } from './policy/authoritative-links';
import { HARD_ABSTAIN_COPY, HARD_ABSTAIN_REASON } from './policy/hard-abstain';
import { classifyOutOfScope, OUT_OF_SCOPE_COPY } from './policy/out-of-scope';
import { isGreeting, isThanks } from './policy/small-talk';
import { retrieveSupportChunks } from './retrieval/retrieve';
import { tokenize } from './retrieval/tokenize';
import {
  checkoutCitations,
  managedOutsideCheckout,
  notChangeableHere,
  prepareProposal,
  previewPlanChange,
  resyncPaidPlan,
  runReads,
} from './turn/account-work';
import { COPY } from './turn/copy';
import { stripInternalReferences, stripLinks } from './turn/guard';
import { buildHandover, offerHuman } from './turn/handover';
import {
  assistantAsked,
  categoryFromThread,
  classifyIntent,
  classifySupportTurn,
  closesTopic,
  topicMessages,
  type SupportTurnClassification,
} from './turn/intent';
import {
  chunkCitation,
  toOfferedAction,
  toolRuns,
  toPayloadCitation,
  verifiedFactsFrom,
  withTurnKind,
} from './turn/payload';
import { planSupportTurn } from './turn/plan';
import { asksRefundPolicy } from './turn/refund-choice';
import { renderSupportTurn } from './turn/render';
import { citedChunks, citedSucceededRuns, rejectReply } from './turn/reply-check';
import { describeTurnParseFailure, parseModelTurn, type ModelTurn } from './turn/schema';
import { specialistProductConflict } from './turn/settings-pages';
import type { RetrievedChunk } from './types';
import type {
  SupportAssistantTurnContext,
  SupportAssistantTurnResult,
  SupportTurnPath,
  SupportTurnThreadMessage,
} from './turn-types';

export { settingsSections } from './turn/settings-pages';

/**
 * One assistant turn in a stored support conversation.
 *
 * The order is the policy: an explicit request for a person is honoured before
 * anything else and without a model call; out-of-scope, legal and security
 * requests are declined in code; account reads are planned in code from the
 * intent and run through the resolution tool registry (the model never names a
 * tool or an account); one model call writes the reply from the help excerpts,
 * this turn's account checks and the stored thread; and the reply is checked
 * against those same sources before anyone sees it. A reply that fails the check
 * is written once more by the stronger model, checked the same way, and withheld
 * if that fails too. The turn never throws and
 * never executes an action: a confirmable action reaches the customer only as a
 * card the server prepared.
 */

/** Room for a 260-word reply and its JSON fields; a cut-off reply is not valid JSON. */
const MAX_OUTPUT_TOKENS = 1000;

const MIN_QUERY_TERMS = 3;
const OFFERED_ARTICLES = 3;

const ACCOUNT_TOOLS_FOR_FINDINGS: ReadonlySet<string> = new Set([
  'billing.transactions',
  'billing.subscription',
  'billing.payment_failures',
  'refund.eligibility',
  'account.overview',
  'billing.resync_subscription',
]);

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

  if (isGreeting(question)) {
    return {
      body: COPY.greeting,
      payload: { ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD },
      toolRuns: [],
      recommendation: { kind: 'none' },
      trace: trace(classification, 'ask', null, null),
    };
  }

  const dropsIt = closesTopic(question, context.thread);
  if (
    dropsIt ||
    (isThanks(question, assistantAsked(context.thread)) && classifyIntent(question) === 'general')
  ) {
    return {
      body: dropsIt ? COPY.subjectDropped : COPY.thanks,
      payload: { ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD },
      toolRuns: [],
      recommendation: { kind: 'none' },
      trace: trace(classification, 'answer', null, null),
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
  const aboutPolicy = intent === 'refund' && asksRefundPolicy(question);
  const needsAccountFindings = plan.needsAccountFindings && !aboutPolicy;
  if (needsAccountFindings && (!context.viewer.isSignedIn || !context.tools)) {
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

  const state: TurnState = { checks: [], proposals: [] };
  if (context.tools) {
    const seq = last?.seq ?? 0;
    const said = topicMessages(intent, context.thread);
    state.checks = await runReads(context, plan.reads, seq);
    if (intent === 'plan_change') {
      const preview = await previewPlanChange(context, said, state.checks, seq);
      if (preview) state.checks.push(preview);
    }
    // Only a question about the plan not matching a payment runs the resync,
    // as only a cancel request prepares a cancel card.
    if (intent === 'billing_plan_state') {
      const resync = await resyncPaidPlan(context, state.checks, seq);
      if (resync) state.checks.push(resync);
    }
    const prepared = await prepareProposal(context, intent, said, state.checks, seq);
    if (prepared.card) state.proposals.push(prepared.card);
    if (prepared.question) {
      const offered = classification.frustrated || prepared.offersPerson;
      return {
        body: prepared.question,
        payload: { ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD, humanOffered: offered },
        toolRuns: toolRuns(state),
        recommendation: offered
          ? offerHuman(classification, 'ai_recommended', context.thread, state.checks, [])
          : { kind: 'none' },
        trace: trace(classification, 'ask', null, null),
      };
    }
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
  if (needsAccountFindings && !succeededAccountRead) {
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

  const retrieval = retrieveSupportChunks(
    // "Do you offer refunds?" shares one word with the article that answers it.
    aboutPolicy ? `refund policy: ${question}` : retrievalQuery(question, context.thread),
  );
  const chunks = retrieval.passedFloor ? retrieval.chunks : [];
  const specialistReplied = context.thread.some(
    (message) => message.author === 'agent' && message.kind === 'message',
  );
  if (
    chunks.length === 0 &&
    !specialistReplied &&
    state.checks.every((check) => check.status !== 'succeeded' || check.findings['reported'] === 0)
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

  const call = {
    userMessage,
    promptId: SUPPORT_TURN_PROMPT_ID,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    personal: context.viewer.isSignedIn || context.thread.length > 1 || state.checks.length > 0,
    userId: context.viewer.userId,
    organizationId: context.viewer.organizationId,
    conversationId: context.conversationId,
    surface: context.surface,
    admitModelCall: context.admitModelCall,
    signal: context.signal,
    deadlineAt: context.deadlineAt,
  } as const;
  const modelResult = await callSupportModel({
    ...call,
    family: SUPPORT_TURN_MODEL_FAMILY,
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

  let draft = draftFrom(modelResult, chunks, state, context.thread);
  if (draft.rejection && !HOSTILE_REPLY.has(draft.rejection) && (await mayAskStrongerModel())) {
    const second = await callSupportModel({ ...call, family: SUPPORT_TURN_STRONGER_FAMILY });
    if (second.status === 'ok') {
      const better = draftFrom(second, chunks, state, context.thread);
      if (!better.rejection) draft = better;
    }
  }
  const { route, reply, answer } = draft;
  if (!reply) {
    return withheldResult(
      classification,
      COPY.withheld,
      'malformed_model_output',
      state.checks,
      articlesFor(chunks),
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

  const rejection = draft.rejection;
  if (rejection) {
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
      articlesFor(chunks),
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

/** A reply that repeats the instructions or holds program text is an attempt to steer the model. */
const HOSTILE_REPLY: ReadonlySet<string> = new Set(['prompt_leak', 'program_source']);

interface Draft {
  route: { provider: string; modelKey: string };
  /** Null when the output was not the JSON asked for. */
  reply: ModelTurn | null;
  answer: string;
  /** Why it may not be shown; null for a sound reply and for the model saying it cannot help. */
  rejection: string | null;
}

function draftFrom(
  result: Extract<SupportModelResult, { status: 'ok' }>,
  chunks: readonly RetrievedChunk[],
  state: TurnState,
  thread: readonly SupportTurnThreadMessage[],
): Draft {
  const { route } = result;
  const reply = parseModelTurn(result.text);
  if (!reply) {
    logger.warn(
      {
        provider: route.provider,
        outputChars: result.text.length,
        issues: describeTurnParseFailure(result.text),
      },
      '[support-turn] model output failed schema',
    );
    return { route, reply: null, answer: '', rejection: 'schema' };
  }
  const answer = stripInternalReferences(stripLinks(reply.answer)).trim();
  if (reply.customerAskedForPerson || reply.kind === 'abstain' || !reply.answer.trim()) {
    return { route, reply, answer, rejection: null };
  }
  const rejection = rejectReply(answer, reply, chunks, state, thread);
  if (rejection) {
    logger.warn(
      { provider: route.provider, modelKey: route.modelKey, rejectedBy: rejection },
      '[support-turn] reply withheld by the source check',
    );
  }
  return { route, reply, answer, rejection };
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

/** The articles found for the question, one link each, for the reader to open. */
function articlesFor(chunks: readonly RetrievedChunk[]): SupportAssistantPayload['citations'] {
  const byTitle = new Map<string, SupportAssistantPayload['citations'][number]>();
  for (const chunk of chunks) {
    const citation = chunkCitation(chunk);
    if (!byTitle.has(citation.title)) byTitle.set(citation.title, citation);
  }
  return [...byTitle.values()].slice(0, OFFERED_ARTICLES);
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
