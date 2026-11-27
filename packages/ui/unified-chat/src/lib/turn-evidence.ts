/**
 * @file What a turn's agent events say it did: the steps it took and the pages
 * it read, folded from the same envelopes the journal keeps.
 *
 * The browser folds each envelope as it arrives, live and on replay, and the
 * server folds the run's journal when the turn finishes with nobody watching.
 * Both call this, so a reloaded answer shows the steps and sources a watched
 * one would have saved, and the two cannot drift into different answers.
 */

import {
  applyAgentActivityEvent,
  finishAgentActivityLocally,
  withoutGenerationProgress,
  type AgentActivityState,
  type FinishAgentActivityLocallyOptions,
} from '@agiworkforce/client-runtime';
import type { AgentEventEnvelope } from '@agiworkforce/types';

import { displaySourceSnippet, mergeNumberedSearchResults } from './message-sources';
import { toUserMessage } from './network-error';

/** One page a `source-list` event named, in the shape a message stores. */
export interface TurnEvidenceSource {
  url: string;
  title: string;
  snippet: string;
  /** The number the model was shown this page under, when the event carried it. */
  position?: number;
}

export interface TurnEvidence<S extends { url: string; position?: number } = TurnEvidenceSource> {
  agentActivity: AgentActivityState | undefined;
  searchResults: readonly S[];
}

const WORKFLOW_STEP_FAILURE_PATTERN =
  /^(?:Fatal|Retryable)?Error:\s*Step\s+"[^"]*"\s+failed after \d+ retr(?:y|ies):\s*([\s\S]+)$/i;

const AGENT_ERROR_FALLBACK_MESSAGE =
  'The response failed. Try again, or start a new chat if this keeps happening.';

function humanizeAgentErrorMessage(rawMessage: string): string {
  const trimmed = rawMessage.trim();
  const stepFailure = WORKFLOW_STEP_FAILURE_PATTERN.exec(trimmed)?.[1]?.trim();
  return toUserMessage(new Error(stepFailure || trimmed), AGENT_ERROR_FALLBACK_MESSAGE);
}

function humanizeAgentEventEnvelope(envelope: AgentEventEnvelope): AgentEventEnvelope {
  if (envelope.event.type !== 'error') return envelope;
  return {
    ...envelope,
    event: { ...envelope.event, message: humanizeAgentErrorMessage(envelope.event.message) },
  };
}

function collapseDuplicateAgentActivityErrors(activity: AgentActivityState): AgentActivityState {
  const errorEntryIndexes = activity.entries.reduce<number[]>((indexes, entry, index) => {
    if (entry.kind === 'error') indexes.push(index);
    return indexes;
  }, []);
  if (errorEntryIndexes.length <= 1) return activity;
  const keepIndex = errorEntryIndexes[errorEntryIndexes.length - 1];
  return {
    ...activity,
    entries: activity.entries.filter(
      (entry, index) => entry.kind !== 'error' || index === keepIndex,
    ),
  };
}

/** The pages a `source-list` event names, or none for any other event. */
function sourceListSearchResults(event: AgentEventEnvelope['event']): TurnEvidenceSource[] {
  if (event.type !== 'source-list') return [];
  return event.sources.map((source) => ({
    url: source.url,
    title: source.title || source.url,
    snippet: displaySourceSnippet(source.snippet),
    ...(typeof source.position === 'number' ? { position: source.position } : {}),
  }));
}

/**
 * Folds one envelope into a turn's evidence. The search list is returned as the
 * same array when the event added nothing to it, so a caller can tell a change
 * from a no-op by identity.
 */
export function applyTurnEvidenceEvent<S extends { url: string; position?: number }>(
  evidence: TurnEvidence<S>,
  envelope: AgentEventEnvelope,
): TurnEvidence<S | TurnEvidenceSource> & { agentActivity: AgentActivityState } {
  const incoming = sourceListSearchResults(envelope.event);
  let searchResults: readonly (S | TurnEvidenceSource)[] = evidence.searchResults;
  if (incoming.length > 0) {
    const merged = mergeNumberedSearchResults<S | TurnEvidenceSource>(
      evidence.searchResults,
      incoming,
    );
    const unchanged =
      merged.length === evidence.searchResults.length &&
      merged.every((source, index) => source === evidence.searchResults[index]);
    if (!unchanged) searchResults = merged;
  }
  return {
    searchResults,
    agentActivity: collapseDuplicateAgentActivityErrors(
      applyAgentActivityEvent(evidence.agentActivity, humanizeAgentEventEnvelope(envelope)),
    ),
  };
}

/** Folds a run's envelopes, in sequence order, from nothing. */
export function foldTurnEvidence(
  envelopes: readonly AgentEventEnvelope[],
): TurnEvidence<TurnEvidenceSource> {
  let evidence: TurnEvidence<TurnEvidenceSource> = { agentActivity: undefined, searchResults: [] };
  for (const envelope of envelopes) {
    evidence = applyTurnEvidenceEvent(evidence, envelope);
  }
  return evidence;
}

/**
 * A turn whose stream ended without a terminal event still reads as running.
 * The stream ending is itself the end, so the steps are closed the way the
 * turn ended; an activity the events already finished is left as it is.
 */
export function finishOpenTurnActivity(
  activity: AgentActivityState,
  options: FinishAgentActivityLocallyOptions,
): AgentActivityState {
  if (activity.status !== 'running') return activity;
  return finishAgentActivityLocally(
    { ...activity, entries: withoutGenerationProgress(activity.entries) },
    options,
  );
}
