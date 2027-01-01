import type { AgentEvent } from '@agiworkforce/types/protocol';
import type { PersistedResearchReport } from '@/lib/services/research-report-service';

/**
 * A turn's journal events that show a tool at work. Any tool event counts as use: a call the model
 * only drafted (`tool-use-start`, `caller-tools-requested`) included, as do a provider-run tool, a
 * changed or attached file and an approval, input or device request.
 */
export const TOOL_ACTIVITY_EVENT_TYPES: ReadonlySet<string> = new Set([
  'tool-use-start',
  'caller-tools-requested',
  'server-tool-use',
  'server-tool-result',
  'tool-execution-queued',
  'tool-execution-start',
  'tool-execution-end',
  'command-started',
  'file-changed',
  'turn-diff',
  'artifact-produced',
  'approval-requested',
  'input-requested',
  'device-step-requested',
]);

/** Whether an event gave the person something to keep. Reasoning alone is not an answer. */
export function eventDelivers(event: AgentEvent): boolean {
  if (event.type === 'text-delta') return event.delta.trim().length > 0;
  return event.type === 'source-list' || TOOL_ACTIVITY_EVENT_TYPES.has(event.type);
}

export function eventCarriesReasoning(event: AgentEvent): boolean {
  return event.type === 'reasoning-delta' && event.delta.length > 0;
}

/** Tools the provider ran inside its own turn leave no event, only a count. */
export function providerRanTool(usage: {
  readonly webSearchRequests?: number | undefined;
  readonly webFetchRequests?: number | undefined;
  readonly hostedCodeExecution?: unknown;
}): boolean {
  return (
    (usage.webSearchRequests ?? 0) > 0 ||
    (usage.webFetchRequests ?? 0) > 0 ||
    usage.hostedCodeExecution !== undefined
  );
}

/**
 * A research run that failed with no source and no report. Its failure reaches the chat as text, so
 * the events alone would read as an answer.
 */
export function researchDeliveredNothing(
  report: Pick<PersistedResearchReport, 'status' | 'content' | 'sourcesConsulted'>,
): boolean {
  return (
    report.status === 'failed' &&
    report.sourcesConsulted === 0 &&
    report.content.trim().length === 0
  );
}
