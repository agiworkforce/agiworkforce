import 'server-only';

import {
  CONNECTOR_OFFER_METADATA_KEY,
  OUTSIDE_CONTENT_METADATA_KEY,
  projectPersistedMessageMetadata,
  readPersistedInteractiveCards,
} from '@agiworkforce/cloud-contracts';
import type { AgentActivityState } from '@agiworkforce/client-runtime';
import type { TurnEvidenceSource } from '@agiworkforce/unified-chat/turn-evidence';
import { EXPLICIT_ARTIFACT_DERIVATION_POLICY } from '@agiworkforce/artifacts';
import { repairContinuationSeam } from '@agiworkforce/unified-chat/continuation-seam';
import { CONTINUE_GENERATION_INSTRUCTION } from '@agiworkforce/unified-chat/continue-generation';
import { managedChatIdempotencyPurpose } from '@agiworkforce/utils/managed-chat-idempotency';
import {
  AGI_WORK_MODE,
  getModelMetadataById,
  INTERACTIVE_CARDS_METADATA_KEY,
  isEffort,
  PROJECT_FILE_CITATIONS_METADATA_KEY,
  type AssistantTurnAttribution,
  type InteractiveCard,
} from '@agiworkforce/types';
import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { withoutStoredCitationMarkupRow } from '@/lib/server/stored-assistant-text';
import { logger } from '@/lib/logger';
import { registryTransportForDispatchProvider } from '@/lib/services/aggregator-routing';
import { scheduleAdTurnFacts, type AdTurnFactsInput } from '@/lib/ads';
import { isProviderWebFetchTool } from '@/lib/url-fetch/url-fetch-tool';
import { classifyAttachedSearchTool } from '@/lib/web-search/required-search';
import {
  isRoutingRedirectUrl,
  type RedirectResolutionOverrides,
} from '@/lib/web-search/web-search-tool';
import {
  applySourceUrlRedirectMap,
  resolveSourceUrlRedirectMap,
  SOURCE_URL_METADATA_KEYS,
} from '@/lib/web-search/source-url-metadata';
import { RESEARCH_OFFER_METADATA_KEY } from '@/lib/research-offer';
import { retryLockConflict } from '@/lib/server/lock-conflict-retry';
import { scheduleArtifactIndexing } from '@/app/api/chat/conversations/[id]/messages/lib/index-artifacts';
import {
  answerStaysInLine,
  answerStaysInLineSql,
  assertParentInConversation,
  conversationIsUnbranched,
  conversationReadsInLine,
  endAfterSave,
  HAS_THREAD_PARENTS_SQL,
  HOLDS_UNBRANCHED_THREAD_SQL,
  lockConversationThread,
  messageExists,
  nextMessageTimeSql,
  resolveAnsweredParentId,
  resolveThreadEnd,
  setActiveLeaf,
  stampLinearParents,
} from '@/app/api/chat/conversations/[id]/messages/lib/message-thread';
import type {
  CitationOffsets,
  PersistedTurnCitation,
  PersistedTurnCodeExecution,
  PersistedTurnGeneratedFile,
  PersistedTurnSource,
} from './assistant-turn-sources';
import type { PersistedTurnResearch } from './assistant-turn-research';
import type { ProcessedRequest } from './request-processor';
import { recordExternalResourceReferences } from '@/lib/server/external-resource-references';
import { ASSISTANT_CONTENT_EDIT_METADATA_KEY } from '@agiworkforce/cloud-contracts';
import {
  ASSISTANT_CONTENT_PRESERVED_METADATA_SQL,
  SERVER_ASSISTANT_CONTENT_WRITE_ALLOWED_SQL,
} from '@/lib/server/assistant-content-edits';
import { isJsonObject, jsonbObjectSql, mergeJsonbObjectSql } from '@/lib/server/jsonb-object-merge';
import { cancelledResearchPlanKeptSql } from '@/lib/server/server-owned-message-metadata';
import { STOPPED_ASSISTANT_TURN_FINISH_REASON } from './stopped-run-turn';

/** The reader went away first: a Stop, or a connection that dropped. */
export const TRUNCATED_ASSISTANT_TURN_REASON = 'stream_cancelled';
/** The turn itself failed: the provider reported or threw an error, or never finished. */
export const FAILED_ASSISTANT_TURN_REASON = 'stream_failed';

export type AssistantTurnTruncationReason =
  typeof TRUNCATED_ASSISTANT_TURN_REASON | typeof FAILED_ASSISTANT_TURN_REASON;

// A stopped turn keeps the text the reader had when they pressed Stop. The run
// goes on generating until it reads the stop, so its own write of the same turn
// lands later and longer. Only a write that continued the stored text and ran
// to its end replaces it.
const STOPPED_TURN_KEPT_SQL = `(web_messages.metadata ->> 'finishReason' = '${STOPPED_ASSISTANT_TURN_FINISH_REASON}'
          and not $12::boolean)`;

// A leg that failed or was left before its first word has nothing to put over
// an answer that is already saved.
const SAVED_TEXT_KEPT_SQL = `(btrim(excluded.content) = '' and btrim(web_messages.content) <> '')`;

// A Continue reuses the failed leg's message id, and the `||` merge keeps every
// key the incoming write leaves out. A write that finished whole, with a finish
// reason that is not a failure, therefore drops the stored failure first; its
// own streamError, if it carries one, still lands. A write that names no finish
// reason proves nothing (a leg parked on an approval leaves it to the client),
// so it leaves the stored failure in place.
const INCOMING_TURN_METADATA_SQL = jsonbObjectSql('excluded.metadata');
const FINISHED_TURN_PRIOR_METADATA_SQL = `(case when ${INCOMING_TURN_METADATA_SQL} ->> 'truncated' = 'false'
            and ${INCOMING_TURN_METADATA_SQL} ->> 'finishReason' is not null
            and ${INCOMING_TURN_METADATA_SQL} ->> 'finishReason' <> 'error'
          then ${jsonbObjectSql('web_messages.metadata')} - 'streamError'
          else web_messages.metadata end)`;

// parent_id is absent from the on-conflict set-list for the same reason it is
// in INSERT_MESSAGE_SQL: lineage is decided once, by the insert that created
// the row. A retry re-asserts the payload, never the tree.
const insertAssistantTurnSql = (conversationFilter: string): string => `insert into web_messages
         (id, conversation_id, role, content, model, provider, input_tokens, output_tokens, metadata, parent_id, created_at)
       select $1::uuid, c.id, 'assistant', $3::text, $4::text, $5::text,
              $6::integer, $7::integer,
              $8::jsonb - '${ASSISTANT_CONTENT_EDIT_METADATA_KEY}', $11::uuid,
              ${nextMessageTimeSql('c.id')}
         from public.web_conversations c
        where c.id = $2::uuid
          and c.user_id = $9
          and c.organization_id is not distinct from $10::uuid
          and c.deleted_at is null
          ${conversationFilter}
       on conflict (id) do update
          set content = case when ${STOPPED_TURN_KEPT_SQL} or ${SAVED_TEXT_KEPT_SQL}
                then web_messages.content else excluded.content end,
              model = excluded.model,
              provider = excluded.provider,
              input_tokens = excluded.input_tokens,
              output_tokens = excluded.output_tokens,
              metadata = case when ${STOPPED_TURN_KEPT_SQL}
                then ${mergeJsonbObjectSql(
                  mergeJsonbObjectSql(
                    'web_messages.metadata',
                    ASSISTANT_CONTENT_PRESERVED_METADATA_SQL,
                  ),
                  `jsonb_build_object('finishReason', '${STOPPED_ASSISTANT_TURN_FINISH_REASON}'::text, 'truncated', true)`,
                )}
                else ${mergeJsonbObjectSql(FINISHED_TURN_PRIOR_METADATA_SQL, ASSISTANT_CONTENT_PRESERVED_METADATA_SQL)} end
                || ${cancelledResearchPlanKeptSql('web_messages')}
        where web_messages.conversation_id = excluded.conversation_id
          and ${SERVER_ASSISTANT_CONTENT_WRITE_ALLOWED_SQL}`;

export const INSERT_ASSISTANT_TURN_SQL = insertAssistantTurnSql('');

/** Writes nothing once the chat has versions, however recently: see the fragment's owner. */
const INSERT_UNBRANCHED_ASSISTANT_TURN_SQL = insertAssistantTurnSql(HOLDS_UNBRANCHED_THREAD_SQL);

// Both scoped through web_conversations for the same reason the insert is: the
// claimed RLS role is the first gate, this join is the second, and a row whose
// conversation this user does not own matches nothing rather than erroring.
const SELECT_ASSISTANT_TURN_METADATA_SQL = `select m.metadata
         from web_messages m
         join public.web_conversations c on c.id = m.conversation_id
        where m.id = $1::uuid
          and c.id = $2::uuid
          and c.user_id = $3
          and c.organization_id is not distinct from $4::uuid
          and c.deleted_at is null
          and m.deleted_at is null
        limit 1`;

// The patch is computed from a read taken before a network wait, so it lands
// only while the citation keys still hold exactly what that read saw; a save
// that landed in between is re-read and patched instead of overwritten.
const PATCH_ASSISTANT_TURN_SOURCE_URLS_SQL = `update web_messages m
          set metadata = ${mergeJsonbObjectSql('m.metadata', '$4::jsonb')}
         from public.web_conversations c
        where m.id = $1::uuid
          and m.conversation_id = c.id
          and c.id = $2::uuid
          and c.user_id = $3
          and c.organization_id is not distinct from $5::uuid
          and c.deleted_at is null
          and m.deleted_at is null
          and m.metadata -> '${SOURCE_URL_METADATA_KEYS[0]}' is not distinct from $6::jsonb
          and m.metadata -> '${SOURCE_URL_METADATA_KEYS[1]}' is not distinct from $7::jsonb`;

const SOURCE_URL_PATCH_ATTEMPTS = 3;

// The client's save replaces the row's metadata whole, and it may land before
// or after this one. Its copy of the steps and sources was folded from the same
// events, so it is only replaced when it is older: missing, from another
// attempt at this message, or folded from fewer of the run's events. The test
// runs in the statement, so a client save that commits first is the row it reads.
// `m.metadata` is the stored row, `$4` the rebuilt activity, `$5` its sources.
const STALE_TURN_ACTIVITY_SQL = `(
  jsonb_typeof(m.metadata -> 'agentActivity') is distinct from 'object'
  or (m.metadata -> 'agentActivity' ->> 'turnId') is distinct from ($4::jsonb ->> 'turnId')
  or (case when jsonb_typeof(m.metadata -> 'agentActivity' -> 'lastSequence') = 'number'
        then (m.metadata -> 'agentActivity' ->> 'lastSequence')::numeric
        else -1 end) < ($4::jsonb ->> 'lastSequence')::numeric
)`;

const MISSING_SEARCH_RESULTS_SQL = `(
  coalesce(jsonb_typeof(m.metadata -> 'searchResults'), 'null') = 'null'
  or m.metadata -> 'searchResults' = '[]'::jsonb
)`;

/** Exported for the PostgreSQL test that holds both save orders to it. */
export const STREAM_EVIDENCE_METADATA_SQL = mergeJsonbObjectSql(
  'm.metadata',
  `(case when ${STALE_TURN_ACTIVITY_SQL}
        then jsonb_build_object('agentActivity', $4::jsonb)
        else '{}'::jsonb end)
   || (case when $5::jsonb is not null
             and (${STALE_TURN_ACTIVITY_SQL} or ${MISSING_SEARCH_RESULTS_SQL})
        then jsonb_build_object('searchResults', $5::jsonb)
        else '{}'::jsonb end)`,
);

const PATCH_ASSISTANT_TURN_STREAM_EVIDENCE_SQL = `update web_messages m
          set metadata = ${STREAM_EVIDENCE_METADATA_SQL}
         from public.web_conversations c
        where m.id = $1::uuid
          and m.conversation_id = c.id
          and c.id = $2::uuid
          and c.user_id = $3
          and c.organization_id is not distinct from $6::uuid
          and c.deleted_at is null
          and m.deleted_at is null`;

export type AssistantTurnOrigin = Pick<
  ProcessedRequest,
  'requestId' | 'conversationId' | 'requestedModel' | 'usedFallback' | 'fallbackReason'
> &
  Partial<
    Pick<
      ProcessedRequest,
      | 'organizationId'
      | 'provider'
      | 'conversationIsTemporary'
      | 'assistantMessageId'
      | 'assistantParentId'
      | 'userMessageId'
      | 'projectSources'
      | 'researchOffer'
      | 'connectorOffer'
      | 'routeLane'
      | 'routePlanId'
      | 'resolvedSlot'
      | 'resolvedTaskType'
      | 'servingHarnessId'
      | 'movedFromModel'
      | 'movedReason'
      | 'selectedModel'
      | 'retries'
      | 'toolExecutionObserved'
      | 'llmRequest'
      | 'requestedEffort'
      | 'chatRequest'
      | 'assistantContinuationSeed'
      | 'assistantContentEditRevision'
      | 'chatSurface'
      | 'killSwitchSubject'
      | 'subscriptionTier'
      | 'workModeResolution'
      | 'agentTurn'
      | 'cloudHost'
      | 'researchMode'
      | 'googleUserData'
      | 'untrustedContextPresent'
      | 'turnAttachments'
      | 'largeFileTurn'
      | 'healthSpaceProjectId'
      | 'memoryInContext'
      | 'memoryCitations'
      | 'pastChatSources'
      | 'sensitiveContextPresent'
      | 'zeroDataRetentionOnly'
      | 'noTrainingOnly'
      | 'globalPrivacyControl'
    >
  >;

/** The `streamError` metadata key: the same shape the wire's `x_stream_error` carries. */
export interface PersistedTurnStreamError {
  message: string;
  code?: string;
  retryable?: boolean;
  retryAfterSeconds?: number;
  requestId?: string;
}

function assistantTurnTruncationReason(
  snapshot: AssistantTurnSnapshot,
): AssistantTurnTruncationReason | null {
  if (!snapshot.truncated) return null;
  if (snapshot.truncationReason) return snapshot.truncationReason;
  return snapshot.streamError || snapshot.finishReason === null || snapshot.finishReason === 'error'
    ? FAILED_ASSISTANT_TURN_REASON
    : TRUNCATED_ASSISTANT_TURN_REASON;
}

export interface AssistantTurnSnapshot {
  content: string;
  model: string;
  provider: string;
  inputTokens: number;
  outputTokens: number;
  truncated: boolean;
  finishReason?: string | null;
  fallbackReason?: string;
  /**
   * Why a turn that ended without an answer ended, under the `streamError` key
   * the client renders as an error with Retry. A failed turn with no text is
   * never stored as a reply that merely ran short.
   */
  streamError?: PersistedTurnStreamError;
  /**
   * Why a truncated turn ended. Left out, it is read from the snapshot: a
   * stored failure, or a writer that knew the stream ended without a terminal
   * finish, is a failure; anything else is the reader having gone away.
   */
  truncationReason?: AssistantTurnTruncationReason;
  /**
   * The pages this turn cited. Written under the same `searchResults` key the
   * client uses, so a reload after a failed client save renders the source
   * chips instead of an answer that looks unsourced.
   */
  sources?: readonly PersistedTurnSource[];
  /**
   * The pages the model cited, in marker order, under the same `citations` key
   * the client uses. Without it a reloaded answer renders `[n]` markers with
   * nothing behind them whenever the cited outlet was not also in the searched
   * list.
   */
  citations?: readonly PersistedTurnCitation[];
  /**
   * Where each citation arrived in the stored answer, under the same
   * `citationOffsets` key the client uses, so a `[n]` the model wrote resolves
   * to the page cited in the text it closes after a reload.
   */
  citationOffsets?: CitationOffsets;
  /**
   * What a code-execution run printed, under the same `codeExecutionResult` key
   * the client uses. Without it a reloaded answer that says "the script prints
   * 42" shows no result panel at all, so the claim has nothing behind it.
   */
  codeExecutionResult?: PersistedTurnCodeExecution;
  /**
   * The files the turn attached, under the same `generatedFiles` key the client
   * uses. The bytes are persisted on their own; this is the row that points at
   * them, so a reload keeps the charts and download chips the answer's text
   * refers to.
   */
  generatedFiles?: readonly PersistedTurnGeneratedFile[];
  interactiveCards?: readonly InteractiveCard[];
  /**
   * The Deep Research run's activity, under the same `research` key the client
   * uses, projected from the report the loop already stored. Without it a
   * reloaded research turn renders as plain prose: no phase, no elapsed time,
   * no plan steps, and no way to tell a completed run from an interrupted one.
   */
  research?: PersistedTurnResearch;
  /**
   * The steps and the numbered pages folded from the run's journal, under the
   * `agentActivity` and `searchResults` keys the client uses. A turn that
   * finished with nobody watching has no client save to carry them. Unlike the
   * keys above, these never overwrite a client copy at least as complete.
   */
  streamEvidence?: {
    agentActivity: AgentActivityState;
    searchResults: readonly TurnEvidenceSource[];
  };
  runReference?: {
    runId: string;
    runPath: string;
    lastSequence: number;
    state?: string;
  };
}

function offeredToolNames(tools: unknown): string[] {
  if (!Array.isArray(tools)) return [];
  const names = tools.map((tool) => {
    const entry = tool as { name?: unknown; function?: { name?: unknown } } | null;
    const name = entry?.function?.name ?? entry?.name;
    return typeof name === 'string' ? name : '';
  });
  return [...new Set(names.filter((name) => name.length > 0))].sort();
}

/** The metadata keys whose presence still proves a tool ran once the loop is gone. */
function evidencedToolKeys(snapshot: AssistantTurnSnapshot): string[] {
  return (
    [
      [
        'searchResults',
        Boolean(snapshot.sources?.length || snapshot.streamEvidence?.searchResults.length),
      ],
      ['citations', Boolean(snapshot.citations?.length)],
      ['codeExecutionResult', Boolean(snapshot.codeExecutionResult)],
      ['generatedFiles', Boolean(snapshot.generatedFiles?.length)],
      ['research', Boolean(snapshot.research)],
    ] as const
  )
    .filter(([, present]) => present)
    .map(([key]) => key);
}

/**
 * Written whole on every turn. The on-conflict set-list merges metadata with
 * `||`, so a field a later write leaves out keeps the earlier attempt's value.
 */
/**
 * The effort the person picked, before the plan, workspace, model or turn rule
 * lowered it, so the record never says a deeper setting ran than the one sent.
 */
function pickedEffort(processed: AssistantTurnOrigin): string | null {
  const raw = processed.chatRequest?.effort;
  return (isEffort(raw) ? raw : null) ?? processed.requestedEffort ?? null;
}

export function buildAssistantTurnAttribution(
  processed: AssistantTurnOrigin,
  snapshot: AssistantTurnSnapshot,
): AssistantTurnAttribution {
  return {
    completionStatus: snapshot.truncated ? 'truncated' : 'complete',
    requestedModel: processed.selectedModel ?? processed.requestedModel,
    servedModel: snapshot.model,
    requestedRoute: {
      lane: processed.routeLane ?? null,
      slot: processed.resolvedSlot ?? null,
      taskType: processed.resolvedTaskType ?? null,
      planId: processed.routePlanId ?? null,
    },
    servedRoute: {
      provider: snapshot.provider,
      harnessId: processed.servingHarnessId ?? null,
      usedFallback: processed.usedFallback === true,
      fallbackReason: processed.fallbackReason ?? null,
      movedFromModel: processed.movedFromModel ?? null,
      retries: Math.max(0, Math.trunc(processed.retries ?? 0)),
    },
    reasoningProfile: {
      thinking: processed.llmRequest?.thinking_mode === true,
      effort: processed.llmRequest?.effort ?? null,
      requestedEffort: pickedEffort(processed) ?? processed.llmRequest?.effort ?? null,
      budgetTokens: processed.llmRequest?.thinking?.budget_tokens ?? null,
    },
    toolInvocations: {
      offered: offeredToolNames(processed.llmRequest?.tools ?? processed.chatRequest?.tools),
      observed: processed.toolExecutionObserved === true,
      evidenced: evidencedToolKeys(snapshot),
    },
  };
}

/**
 * True when this turn can be persisted server-side at all. Exported so callers
 * can skip building an expensive snapshot for a turn that would be dropped.
 */
export function canPersistAssistantTurn(processed: AssistantTurnOrigin): boolean {
  return Boolean(
    processed.conversationId && processed.assistantMessageId && !processed.conversationIsTemporary,
  );
}

function messageText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => {
      const typed = part as { type?: unknown; text?: unknown } | null;
      return typed?.type === 'text' && typeof typed.text === 'string' ? typed.text : '';
    })
    .join('');
}

/**
 * Whether the request continues an answer already saved under its message id,
 * read from the request alone: a Continue or tool-resume key, an edited
 * answer's seed, a history that ends after its last user message, or the
 * Continue instruction every client sends. Any one is enough, and none of them
 * proves the opposite, so false only means the request showed no sign of it.
 * It never throws: a request it cannot read counts as a continuation.
 */
export function continuesSavedAnswer(processed: AssistantTurnOrigin): boolean {
  try {
    const purpose = managedChatIdempotencyPurpose(processed.requestId);
    if (purpose === 'continue' || purpose === 'tool-resume') return true;
    if (processed.assistantContinuationSeed !== undefined) return true;
    const messages = (processed.chatRequest?.messages ?? []) as readonly unknown[];
    const roleOf = (message: unknown) => (message as { role?: unknown } | null)?.role;
    const lastUser = messages.findLastIndex((message) => roleOf(message) === 'user');
    if (
      messages
        .slice(lastUser + 1)
        .some((message) => roleOf(message) === 'assistant' || roleOf(message) === 'tool')
    ) {
      return true;
    }
    const lastUserContent = (messages[lastUser] as { content?: unknown } | undefined)?.content;
    return lastUser >= 0 && messageText(lastUserContent).trim() === CONTINUE_GENERATION_INSTRUCTION;
  } catch {
    return true;
  }
}

/**
 * Which chat-route answer path saved the turn. `json`: the snapshot holds no
 * source and no provider-run tool, so both are unknown once a tool was
 * offered. `managed`: the tool loop's turn, settled with nothing pending, or
 * any save of a continued one; the loop marks `toolExecutionObserved` on this
 * same request before any call runs and on any provider-run tool it sees, so
 * its absence shows that no tool ran.
 */
export type AdTurnFactsPath = StreamAdTurnFacts | 'json' | 'managed' | DurableAdTurnFacts;

/**
 * The single-request stream, which the loop never saw: what its provider
 * stream showed, read where the chunks were consumed, because the snapshot
 * keeps no trace of a provider-run fetch or of an inline clarify card.
 */
export interface StreamAdTurnFacts {
  path: 'stream';
  /**
   * True when the stream carried a tool call, a provider-run tool or a
   * provider's count of one; undefined when it carried a block it could not
   * read; false otherwise.
   */
  toolActivity: boolean | undefined;
  /**
   * The provider's own normal stop arrived with no error, so every signal the
   * stream sends, its closing usage counts included, was read.
   */
  closedNormally: boolean;
}

/**
 * A tool whose every run the provider stream announces, and so the stream, the
 * tool loop and the run journal all see: a function tool's call arrives as a
 * tool-use chunk, and Anthropic's server search and fetch and OpenAI's hosted
 * search arrive as a server-tool-use chunk. Google's built-in search is
 * reported only by its grounding results and a closing usage count that is
 * itself optional, so a search with neither would be invisible.
 */
function announcesEveryRun(tool: unknown): boolean {
  const fn = (tool as { function?: { name?: unknown } } | null)?.function;
  if (typeof fn?.name === 'string' && fn.name.length > 0) return true;
  if (isProviderWebFetchTool(tool)) return true;
  const searchKind = classifyAttachedSearchTool([tool]);
  return searchKind === 'anthropic-server' || searchKind === 'openai-hosted';
}

/**
 * A search-augmented model searches on every answer with no tool offered, and
 * Perplexity's adapter hands its sources over as answer text. A model the
 * catalog does not know cannot be shown not to.
 */
function modelMaySearchUnoffered(model: string): boolean {
  const capabilities = getModelMetadataById(model)?.capabilities;
  return !capabilities || (capabilities.search === true && capabilities.tools !== true);
}

/**
 * The durable workflow's first leg, or any continued leg. Its request was
 * serialized before the loop ran, so tools and sources come from the run
 * journal, read by the settle step: false only when the journal holds the
 * turn's normal close and no use.
 */
export interface DurableAdTurnFacts {
  path: 'durable';
  toolUsed: boolean | undefined;
  sourcesCited: boolean | undefined;
}

const TOOL_CALL_FINISH_REASONS: ReadonlySet<string> = new Set(['tool_calls', 'tool_use']);

function carriesNonTextPart(messages: readonly { content?: unknown }[]): boolean {
  return messages.some(
    (message) =>
      Array.isArray(message.content) &&
      message.content.some((part) => (part as { type?: unknown } | null)?.type !== 'text'),
  );
}

/**
 * The facts the server holds for this saved answer. Every fact is true, false
 * or undefined; undefined is stored as null and is ineligible, so a fact this
 * request cannot establish is never written as false. Fields the processor sets
 * only when true (`agentTurn`, `untrustedContextPresent`, the citation lists)
 * read false when absent because its return literal is their only producer.
 * `sensitiveContextPresent` is set only by Slack and scheduled runs, never on
 * this route, so it is passed only when true. `globalPrivacyControl` is
 * undefined for a request the processor did not build.
 */
function adTurnFacts(
  processed: AssistantTurnOrigin,
  userId: string,
  snapshot: AssistantTurnSnapshot,
  path: AdTurnFactsPath,
  ids: { conversationId: string; messageId: string },
  runContinuation: boolean,
): AdTurnFactsInput | null {
  const durable = typeof path === 'object' && path.path === 'durable' ? path : null;
  const stream = typeof path === 'object' && path.path === 'stream' ? path : null;
  if (!processed.chatSurface || !processed.killSwitchSubject) return null;
  if (processed.organizationId === undefined) return null;
  const continuationLeg = runContinuation || continuesSavedAnswer(processed);
  const toolEvidence =
    processed.toolExecutionObserved === true ||
    stream?.toolActivity === true ||
    evidencedToolKeys(snapshot).length > 0 ||
    TOOL_CALL_FINISH_REASONS.has(snapshot.finishReason ?? '');
  const offeredTools = processed.llmRequest ? (processed.llmRequest.tools ?? []) : undefined;
  const toolsOffered = offeredTools ? offeredTools.length > 0 : undefined;
  const searchesUnoffered = modelMaySearchUnoffered(snapshot.model);
  const unannouncedToolOffered = offeredTools?.some((tool) => !announcesEveryRun(tool)) ?? false;
  // A continued answer's earlier legs ran in other requests, so this leg's
  // evidence can show use but never its absence.
  const toolUsed =
    toolEvidence || durable?.toolUsed === true
      ? true
      : continuationLeg || searchesUnoffered || unannouncedToolOffered
        ? undefined
        : durable
          ? durable.toolUsed
          : path === 'managed' || toolsOffered === false
            ? false
            : stream?.toolActivity === false && stream.closedNormally && toolsOffered === true
              ? false
              : undefined;
  const sourceEvidence = Boolean(
    snapshot.sources?.length ||
    snapshot.citations?.length ||
    snapshot.streamEvidence?.searchResults.length ||
    snapshot.research,
  );
  const resolution = processed.workModeResolution;
  return {
    ...ids,
    userId,
    organizationId: processed.organizationId,
    surface: processed.chatSurface,
    planTier: processed.subscriptionTier ?? null,
    taskType: processed.resolvedTaskType ?? null,
    flagSubject: processed.killSwitchSubject,
    temporaryChat: processed.conversationIsTemporary,
    workMode: resolution ? resolution.resolved === AGI_WORK_MODE : undefined,
    agentTurn: Boolean(processed.agentTurn),
    cloudHost: processed.cloudHost !== undefined,
    researchMode: processed.researchMode,
    // Every durable turn carries a run reference, the default chat turn included;
    // a run the person started as Work, an agent or a cloud computer is told by
    // the processor's own facts.
    cloudRun: durable
      ? Boolean(processed.agentTurn) ||
        processed.chatRequest?.work_mode === AGI_WORK_MODE ||
        processed.cloudHost !== undefined
      : snapshot.runReference !== undefined,
    toolUsed,
    // The stream's snapshot holds every source its wire carried, but only a
    // stream read to its normal stop shows that none came.
    sourcesCited:
      sourceEvidence || durable?.sourcesCited === true
        ? true
        : continuationLeg || searchesUnoffered
          ? undefined
          : durable
            ? durable.sourcesCited
            : path === 'json' || (stream !== null && !stream.closedNormally)
              ? undefined
              : false,
    continuationLeg,
    // The registry's provider id of the route that served, the form the ads
    // classifier names its own provider in (the processor dispatches OpenRouter
    // under another key). Known only for a single leg that no failover moved
    // and no tool ran in: a tool may call another provider. Stream and JSON
    // pass the attempt the failover plan built, which counts its retries;
    // managed and durable pass the opening request, whose provider differs
    // from the snapshot's once the loop rotated to another one.
    servedProvider:
      continuationLeg ||
      toolUsed !== false ||
      (processed.retries ?? 0) > 0 ||
      snapshot.provider !== processed.provider
        ? undefined
        : registryTransportForDispatchProvider(snapshot.provider),
    globalPrivacyControl: processed.globalPrivacyControl,
    googleUserData: processed.googleUserData,
    untrustedContext: processed.untrustedContextPresent === true,
    attachmentsPresent:
      processed.turnAttachments && processed.chatRequest
        ? processed.turnAttachments.length > 0 || carriesNonTextPart(processed.chatRequest.messages)
        : undefined,
    largeFileTurn: processed.largeFileTurn !== undefined,
    projectSourcesPresent: Boolean(processed.projectSources?.length),
    healthSpace:
      processed.healthSpaceProjectId === undefined
        ? undefined
        : processed.healthSpaceProjectId !== null,
    memoryInContext: processed.memoryInContext,
    memoryCited: Boolean(processed.memoryCitations?.length),
    pastChatsCited: Boolean(processed.pastChatSources?.length),
    sensitiveContext: processed.sensitiveContextPresent === true ? true : undefined,
    zeroDataRetentionOnly: processed.zeroDataRetentionOnly,
    noTrainingOnly: processed.noTrainingOnly === true,
  };
}

/** Never awaited by the turn and never throws into it: a failure here only means no ad. */
function scheduleTurnAdFacts(...args: Parameters<typeof adTurnFacts>): void {
  try {
    const facts = adTurnFacts(...args);
    if (facts) scheduleAdTurnFacts(facts);
  } catch (error) {
    logger.error(
      {
        event: 'ads_turn_facts_not_scheduled',
        errorKind: error instanceof Error ? error.name : 'unknown',
      },
      '[ads] the turn facts were not scheduled; the turn stays ineligible',
    );
  }
}

export async function persistAssistantTurn(params: {
  processed: AssistantTurnOrigin;
  userId: string;
  snapshot: AssistantTurnSnapshot;
  /** Passed only by the chat route's answer paths; see `AdTurnFactsPath`. */
  recordAdTurnFacts?: AdTurnFactsPath;
  /** The caller knows this save resumes an earlier leg of the same run. */
  continuationLeg?: boolean;
}): Promise<void> {
  const { processed, userId, snapshot } = params;
  const conversationId = processed.conversationId;
  const messageId = processed.assistantMessageId;
  const seed = processed.assistantContinuationSeed;
  const content =
    seed && !snapshot.content.startsWith(seed)
      ? seed + repairContinuationSeam(seed, snapshot.content)
      : snapshot.content;

  if (!conversationId) return;
  if (processed.conversationIsTemporary) return;
  if (!messageId) {
    logger.warn(
      {
        event: 'assistant_turn_not_server_persisted',
        userId,
        requestId: processed.requestId,
        conversationId,
      },
      'Assistant turn was not persisted server-side: the request carried no assistant_message_id, and inventing one would duplicate the client-saved row',
    );
    return;
  }

  const interactiveCards = readPersistedInteractiveCards({
    [INTERACTIVE_CARDS_METADATA_KEY]: snapshot.interactiveCards,
  });
  if (
    !content.trim() &&
    !snapshot.truncated &&
    !processed.projectSources?.length &&
    !snapshot.runReference &&
    !snapshot.sources?.length &&
    !snapshot.citations?.length &&
    !snapshot.codeExecutionResult &&
    !snapshot.generatedFiles?.length &&
    !snapshot.research &&
    interactiveCards.length === 0
  ) {
    return;
  }

  const truncationReason = assistantTurnTruncationReason(snapshot);
  const metadata: Record<string, unknown> = {
    artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY,
    serverPersisted: true,
    ...(processed.assistantContentEditRevision
      ? { [ASSISTANT_CONTENT_EDIT_METADATA_KEY]: processed.assistantContentEditRevision }
      : {}),
    requestId: processed.requestId,
    provider: snapshot.provider,
    routeLane: processed.routeLane ?? null,
    // Asserted on every write, never spread conditionally: a Continue reuses
    // this message id, and a key left out would keep the cancelled attempt's.
    truncated: snapshot.truncated,
    truncationReason,
    // Written only when the caller knows it: the `||` merge would let an
    // unknown reason erase the one a client already saved on this row.
    ...(snapshot.finishReason !== undefined ? { finishReason: snapshot.finishReason } : {}),
    // The keys the reader renders the move from, asserted for the same reason
    // as truncated: a second attempt that stayed on the pinned model must not
    // inherit the first attempt's disclosure.
    movedFromModel: processed.movedFromModel ?? null,
    movedReason: processed.movedFromModel ? (processed.movedReason ?? null) : null,
    // Asserted like the move: the reply's effort receipt reads these keys, and
    // the picked effort is kept only when the turn ran below it.
    appliedEffort: processed.llmRequest?.effort ?? null,
    requestedEffort:
      pickedEffort(processed) && pickedEffort(processed) !== processed.llmRequest?.effort
        ? pickedEffort(processed)
        : null,
    ...buildAssistantTurnAttribution(processed, snapshot),
    // Server-owned: a client save keeps it. Never written false, so the `||`
    // merge of a later leg cannot clear what an earlier leg read.
    ...(processed.untrustedContextPresent === true ? { [OUTSIDE_CONTENT_METADATA_KEY]: true } : {}),
    ...(snapshot.fallbackReason ? { fallbackReason: snapshot.fallbackReason } : {}),
    // Never asserted as null: readers on other surfaces treat a present key as
    // a failure. A write with no reason of its own leaves the key to the client
    // save that may know one.
    ...(snapshot.streamError ? { streamError: snapshot.streamError } : {}),
    ...(snapshot.runReference ? { cloudAgentRun: snapshot.runReference } : {}),
    // The on-conflict set-list merges with `||`, so a client save that lands
    // later overwrites this key with its own richer copy. This is the floor,
    // not a competing writer.
    ...(snapshot.sources?.length ? { searchResults: snapshot.sources } : {}),
    ...(snapshot.citations?.length ? { citations: snapshot.citations } : {}),
    ...(snapshot.citationOffsets ? { citationOffsets: snapshot.citationOffsets } : {}),
    ...(snapshot.codeExecutionResult ? { codeExecutionResult: snapshot.codeExecutionResult } : {}),
    ...(snapshot.generatedFiles?.length ? { generatedFiles: snapshot.generatedFiles } : {}),
    ...(snapshot.research ? { research: snapshot.research } : {}),
    ...(processed.projectSources?.length
      ? { [PROJECT_FILE_CITATIONS_METADATA_KEY]: processed.projectSources }
      : {}),
    // The offers travel in the headers of the first response alone, which a page that is
    // reloaded while the answer is written never sees.
    ...(processed.researchOffer ? { [RESEARCH_OFFER_METADATA_KEY]: true } : {}),
    ...(processed.connectorOffer
      ? { [CONNECTOR_OFFER_METADATA_KEY]: processed.connectorOffer }
      : {}),
  };
  if (interactiveCards.length > 0) {
    metadata[INTERACTIVE_CARDS_METADATA_KEY] = interactiveCards;
  }

  const threadScope = {
    conversationId,
    userId,
    organizationId: processed.organizationId ?? null,
  };
  const insertParams = (parentId: string | null): unknown[] => [
    messageId,
    conversationId,
    content,
    snapshot.model,
    snapshot.provider,
    Math.max(0, Math.trunc(snapshot.inputTokens)),
    Math.max(0, Math.trunc(snapshot.outputTokens)),
    JSON.stringify(metadata),
    userId,
    threadScope.organizationId,
    parentId,
    Boolean(seed) && !snapshot.truncated,
  ];

  try {
    // This runs after the response, and for a cancelled stream after the request
    // context is gone, so there is no session left for the RLS pool to bind. The
    // scope is claimed from the user id the turn itself carries, which the caller
    // resolved while the request still had one.
    const db = createClaimedUserScopedDb(getNeonDb(), {
      userId,
      organizationId: threadScope.organizationId,
    });
    const explicitParentId = processed.assistantParentId;
    // The question this turn answers. Another tab or device can have asked something else
    // since, and then the answer needs its parents to stand under its own question.
    const answeredId = explicitParentId ?? processed.userMessageId;
    const [conversation] = await db.query<{
      active_leaf_message_id: string | null;
      has_thread_parents: boolean;
      question_stored: boolean;
      answer_stays_in_line: boolean;
    }>(
      `select active_leaf_message_id, ${HAS_THREAD_PARENTS_SQL},
              exists (
                select 1
                  from public.web_messages as asked
                 where asked.id = $4::uuid
                   and asked.conversation_id = web_conversations.id
                   and asked.deleted_at is null
              ) as question_stored,
              ${answerStaysInLineSql('web_conversations.id', '$4::uuid', '$5::uuid')} as answer_stays_in_line
         from web_conversations
        where id = $1
          and user_id = $2
          and organization_id is not distinct from $3
          and deleted_at is null
        limit 1`,
      [conversationId, userId, threadScope.organizationId, answeredId ?? null, messageId],
    );

    // A conversation nobody has branched takes the single statement it always
    // has, and a conversation this request cannot see falls through it to the
    // same zero-row no-op rather than to a lock that would throw.
    const unbranched =
      (conversation?.active_leaf_message_id ?? null) === null &&
      !conversation?.has_thread_parents &&
      (!explicitParentId || conversation?.question_stored === true) &&
      (!answeredId || conversation?.answer_stays_in_line !== false);
    const affected = await retryLockConflict(async () => {
      const savedInLine = unbranched
        ? await db.execute(INSERT_UNBRANCHED_ASSISTANT_TURN_SQL, insertParams(null))
        : 0;
      return savedInLine > 0 || !conversation
        ? savedInLine
        : db.transaction(async (tx) => {
            const lockedLeafMessageId = await lockConversationThread(tx, threadScope);
            let threadEndId = lockedLeafMessageId;
            if (explicitParentId) {
              await assertParentInConversation(tx, conversationId, explicitParentId);
              if (
                lockedLeafMessageId === null &&
                (await conversationReadsInLine(tx, conversationId))
              ) {
                threadEndId = await stampLinearParents(tx, conversationId);
              }
            } else if (
              lockedLeafMessageId === null &&
              (await conversationIsUnbranched(tx, conversationId)) &&
              (!answeredId || (await answerStaysInLine(tx, conversationId, answeredId, messageId)))
            ) {
              return tx.execute(INSERT_ASSISTANT_TURN_SQL, insertParams(null));
            } else {
              threadEndId = await resolveThreadEnd(tx, conversationId, lockedLeafMessageId);
            }

            // Probed before the insert: afterwards the row exists either way,
            // and a replay is no longer distinguishable from a first write.
            const alreadyWritten = await messageExists(tx, conversationId, messageId);
            // The question this turn saved is the one it answers. The end of the path can
            // be another device's question by now.
            const askedId = processed.userMessageId;
            const ownQuestionId =
              askedId && (await messageExists(tx, conversationId, askedId)) ? askedId : null;
            const parentId =
              explicitParentId ??
              ownQuestionId ??
              (threadEndId ? await resolveAnsweredParentId(tx, conversationId, threadEndId) : null);
            const written = await tx.execute(INSERT_ASSISTANT_TURN_SQL, insertParams(parentId));

            // A replay must not drag the visible path back onto a turn the
            // reader has already moved past: a cloud agent run can settle long
            // after the client saved this same row and the conversation went on.
            if (written > 0 && !alreadyWritten) {
              threadEndId = await endAfterSave(tx, conversationId, threadEndId, messageId, 'none');
            }
            if (threadEndId !== lockedLeafMessageId) {
              await setActiveLeaf(tx, threadScope, threadEndId);
            }
            return written;
          });
    });

    // Same fire-and-forget contract as the client-save path
    // (scheduleArtifactIndexing in messages/route.ts): a discovery aid, never a
    // correctness requirement, so a failure here must never surface to the
    // turn that already completed. Gated on affected > 0, the INSERT is a
    // SELECT ... FROM web_conversations WHERE user/org match, so a mismatch
    // silently inserts nothing, and indexing a message that was never written
    // would violate web_artifact_index's FK on message_id.
    const evidence = snapshot.streamEvidence
      ? projectPersistedMessageMetadata({
          agentActivity: snapshot.streamEvidence.agentActivity,
          ...(snapshot.streamEvidence.searchResults.length > 0
            ? { searchResults: snapshot.streamEvidence.searchResults }
            : {}),
        })
      : undefined;
    if (affected > 0 && isJsonObject(evidence?.['agentActivity'])) {
      await db
        .execute(PATCH_ASSISTANT_TURN_STREAM_EVIDENCE_SQL, [
          messageId,
          conversationId,
          userId,
          JSON.stringify(evidence['agentActivity']),
          evidence['searchResults'] === undefined
            ? null
            : JSON.stringify(evidence['searchResults']),
          threadScope.organizationId,
        ])
        .catch((error: unknown) => {
          logger.warn(
            { error, userId, requestId: processed.requestId, conversationId },
            "[chat] the turn's steps and sources were not saved; its text was",
          );
        });
    }

    if (affected > 0) {
      scheduleArtifactIndexing({
        db,
        userId,
        conversationId,
        messageId,
        content,
        artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY,
      });
    }

    if (affected > 0 && params.recordAdTurnFacts) {
      scheduleTurnAdFacts(
        processed,
        userId,
        snapshot,
        params.recordAdTurnFacts,
        { conversationId, messageId },
        params.continuationLeg === true,
      );
    }

    if (affected > 0 && snapshot.sources?.length) {
      await recordExternalResourceReferences(
        db,
        { userId, organizationId: threadScope.organizationId },
        snapshot.sources.map((source) => ({
          kind: 'web_page' as const,
          provider: 'web',
          uri: source.url,
          title: source.title,
          version: source.contentVersion
            ? { kind: 'content_hash' as const, value: source.contentVersion }
            : null,
          access: 'public' as const,
        })),
      ).catch((error: unknown) => {
        logger.warn(
          { error, userId, conversationId },
          '[chat] the answer sources were not recorded',
        );
      });
    }
  } catch (error) {
    logger.error(
      {
        event: 'assistant_turn_persist_failed',
        error,
        userId,
        requestId: processed.requestId,
        conversationId,
      },
      'Assistant turn could not be persisted server-side; the client copy remains the only record',
    );
  }
}

/** The driver hands back jsonb as a parsed object, but a text column as a string. */
function asMetadataRecord(value: unknown): Record<string, unknown> | null {
  const parsed = (() => {
    if (typeof value !== 'string') return value;
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  })();
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : null;
}

/**
 * Replace the routing-provider redirects on an already-written turn with the
 * publisher URLs they point at.
 *
 * A plain grounded turn has no ingestion hop: its sources go from the provider
 * frame through the assembler to the client untouched, so the href persisted
 * with the row is Google's `grounding-api-redirect` link, which expires. The
 * research path resolves this while it ingests; here there is nothing to ingest,
 * and resolution is a network call that must not sit between the last token and
 * `[DONE]`. So the row is written first with the URLs the turn arrived with, and
 * this runs once the stream is closed and rewrites them in place.
 *
 * `sources` and `citations` are the wire evidence, and they are only the gate: a
 * turn that cited no redirect costs neither a read nor a network call. What is
 * rewritten is whatever the row actually holds by then, because the client's own
 * richer save may already have landed on top of the server's copy and must not
 * be replaced by it.
 *
 * It is not the only writer that resolves: the client's save merges into the
 * same row and a slow or retried one can land after this, so the message write
 * path resolves too. Whichever of the two writes lands last stores publisher
 * URLs.
 *
 * A URL that cannot be resolved keeps the redirect it had: that link is dead
 * only once it expires, while an invented or emptied href is dead immediately.
 */
export async function patchAssistantTurnSourceUrls(params: {
  processed: ProcessedRequest;
  userId: string;
  sources?: readonly PersistedTurnSource[] | undefined;
  citations?: readonly PersistedTurnCitation[] | undefined;
  overrides?: RedirectResolutionOverrides;
}): Promise<void> {
  const { processed, userId, sources, citations, overrides } = params;
  const conversationId = processed.conversationId;
  const messageId = processed.assistantMessageId;
  if (!canPersistAssistantTurn(processed) || !conversationId || !messageId) return;

  const citedARedirect = [...(sources ?? []), ...(citations ?? [])].some((entry) =>
    isRoutingRedirectUrl(entry.url),
  );
  if (!citedARedirect) return;

  const organizationId = processed.organizationId ?? null;
  try {
    const db = createClaimedUserScopedDb(getNeonDb(), { userId, organizationId });
    const [row] = await db.query<{ metadata: unknown }>(SELECT_ASSISTANT_TURN_METADATA_SQL, [
      messageId,
      conversationId,
      userId,
      organizationId,
    ]);
    let stored = asMetadataRecord(row?.metadata);
    if (!stored) return;

    const publisherUrlByRedirect = await resolveSourceUrlRedirectMap(stored, overrides ?? {});
    if (!publisherUrlByRedirect) return;

    for (let attempt = 0; attempt < SOURCE_URL_PATCH_ATTEMPTS; attempt += 1) {
      const snapshot: Record<string, unknown> = stored;
      const patch = applySourceUrlRedirectMap(snapshot, publisherUrlByRedirect);
      if (!patch) return;

      const written = await db.execute(PATCH_ASSISTANT_TURN_SOURCE_URLS_SQL, [
        messageId,
        conversationId,
        userId,
        JSON.stringify(patch),
        organizationId,
        ...SOURCE_URL_METADATA_KEYS.map((key) =>
          snapshot[key] === undefined ? null : JSON.stringify(snapshot[key]),
        ),
      ]);
      if (written > 0) return;

      const [latest] = await db.query<{ metadata: unknown }>(SELECT_ASSISTANT_TURN_METADATA_SQL, [
        messageId,
        conversationId,
        userId,
        organizationId,
      ]);
      stored = asMetadataRecord(latest?.metadata);
      if (!stored) return;
    }
    logger.warn(
      {
        event: 'assistant_turn_citation_patch_contended',
        userId,
        requestId: processed.requestId,
        conversationId,
      },
      'The turn kept changing while its citation URLs were patched; the latest save keeps its own URLs',
    );
  } catch (error) {
    logger.error(
      {
        event: 'assistant_turn_citation_patch_failed',
        error,
        userId,
        requestId: processed.requestId,
        conversationId,
      },
      'Resolved citation URLs could not be written; the persisted turn keeps the provider redirects',
    );
  }
}

const SELECT_ASSISTANT_TURN_SQL = `select m.content, m.model, m.metadata
         from web_messages m
         join public.web_conversations c on c.id = m.conversation_id
        where m.id = $1::uuid
          and c.id = $2::uuid
          and c.user_id = $3
          and c.organization_id is not distinct from $4::uuid
          and c.deleted_at is null
          and m.role = 'assistant'
          and m.deleted_at is null
        limit 1`;

export interface PersistedAssistantTurn {
  content: string;
  model: string;
  truncated: boolean;
  truncationReason: string | null;
  /** The finish the turn was stored with; `stopped` is a Stop, from whichever tab. */
  finishReason: string | null;
  /** Why a truncated turn failed, as the reader was or would have been told live. */
  streamError: PersistedTurnStreamError | null;
}

const STORED_STREAM_ERROR_MAX_CHARS = 2000;
const STORED_STREAM_ERROR_FIELD_MAX_CHARS = 200;

function storedText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  return value.length > max ? value.slice(0, max) : value;
}

/**
 * The column is also written by client saves, and older rows hold a bare
 * string, so the stored failure is read field by field and bounded.
 */
function readStoredStreamError(value: unknown): PersistedTurnStreamError | null {
  if (typeof value === 'string') {
    const message = storedText(value, STORED_STREAM_ERROR_MAX_CHARS);
    return message ? { message } : null;
  }
  if (!isJsonObject(value)) return null;
  const message = storedText(value['message'], STORED_STREAM_ERROR_MAX_CHARS);
  if (!message) return null;
  const code = storedText(value['code'], STORED_STREAM_ERROR_FIELD_MAX_CHARS);
  const requestId = storedText(value['requestId'], STORED_STREAM_ERROR_FIELD_MAX_CHARS);
  const retryable = value['retryable'];
  const retryAfterSeconds = value['retryAfterSeconds'];
  return {
    message,
    ...(code ? { code } : {}),
    ...(typeof retryable === 'boolean' ? { retryable } : {}),
    ...(typeof retryAfterSeconds === 'number' &&
    Number.isFinite(retryAfterSeconds) &&
    retryAfterSeconds >= 0
      ? { retryAfterSeconds }
      : {}),
    ...(requestId ? { requestId } : {}),
  };
}

/**
 * The server's copy of a turn, for a client whose connection dropped before the
 * stream finished. It is the floor the resume replays from, never a second writer.
 */
export async function readPersistedAssistantTurn(params: {
  userId: string;
  organizationId: string | null;
  conversationId: string;
  messageId: string;
}): Promise<PersistedAssistantTurn | null> {
  const { userId, organizationId, conversationId, messageId } = params;
  const db = createClaimedUserScopedDb(getNeonDb(), { userId, organizationId });
  const [row] = await db.query<{ content: string | null; model: string | null; metadata: unknown }>(
    SELECT_ASSISTANT_TURN_SQL,
    [messageId, conversationId, userId, organizationId],
  );
  if (!row) return null;

  const metadata = asMetadataRecord(row.metadata) ?? {};
  const completionStatus = metadata['completionStatus'];
  // A row written before the status key existed is read from the flag it did write.
  const truncated =
    completionStatus === undefined
      ? metadata['truncated'] === true
      : completionStatus === 'truncated';
  const truncationReason =
    truncated && typeof metadata['truncationReason'] === 'string'
      ? metadata['truncationReason']
      : null;
  const { content } = withoutStoredCitationMarkupRow({
    role: 'assistant',
    content: row.content ?? '',
  });
  const finishReason = storedText(metadata['finishReason'], STORED_STREAM_ERROR_FIELD_MAX_CHARS);
  return {
    content,
    model: row.model ?? '',
    truncated,
    truncationReason,
    finishReason: finishReason ?? null,
    streamError: readStoredStreamError(metadata['streamError']),
  };
}

export function extractAssistantTextDelta(value: Uint8Array): string {
  const text = new TextDecoder().decode(value);
  let out = '';
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
    try {
      const payload = JSON.parse(line.slice(6)) as {
        choices?: Array<{ delta?: { content?: unknown } }>;
      };
      for (const choice of payload.choices ?? []) {
        if (typeof choice.delta?.content === 'string') out += choice.delta.content;
      }
    } catch {
      // Non-JSON/custom SSE lines carry no assistant prose.
    }
  }
  return out;
}

export function wireFinishReason(events: readonly unknown[]): string | null {
  let reason: string | null = null;
  for (const event of events) {
    const choices = (event as { choices?: unknown } | null)?.choices;
    if (!Array.isArray(choices)) continue;
    for (const choice of choices) {
      const value = (choice as { finish_reason?: unknown } | null)?.finish_reason;
      if (typeof value === 'string' && value.length > 0) reason = value;
    }
  }
  return reason;
}

export function extractAssistantFinishReason(value: Uint8Array): string | null {
  const events: unknown[] = [];
  for (const rawLine of new TextDecoder().decode(value).split('\n')) {
    const line = rawLine.trim();
    if (!line.startsWith('data: ') || !line.includes('"finish_reason"')) continue;
    try {
      events.push(JSON.parse(line.slice(6)));
    } catch {
      continue;
    }
  }
  return wireFinishReason(events);
}
