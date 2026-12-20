import { isInAppPath } from '@agiworkforce/types';
import type { AgentTaskState } from '@agiworkforce/types/protocol';
import { z } from 'zod';
import type { AgentStatus } from './agents';

/**
 * What an agent is doing, in the words every app shows. The mapping from the
 * run states to those words lives here and nowhere else, so the sidebar dot,
 * the header, the roster, the task board and a push line never disagree.
 */

export const AGENT_RUN_LABELS = [
  'working',
  'needs_input',
  'ready_for_review',
  'paused',
  'done',
  'failed',
  'stopped',
] as const;
export const AgentRunLabelSchema = z.enum(AGENT_RUN_LABELS);
export type AgentRunLabel = z.infer<typeof AgentRunLabelSchema>;

/**
 * The agent's presence: derived from its runs, never stored. Done, Failed and
 * Stopped describe one run's outcome, so an agent never has them.
 */
export const AGENT_PRESENCES = [
  'working',
  'needs_input',
  'ready_for_review',
  'paused',
  'idle',
] as const;
export const AgentPresenceSchema = z.enum(AGENT_PRESENCES);
export type AgentPresence = z.infer<typeof AgentPresenceSchema>;

// Total over AgentTaskState: a state added to the run schema fails to compile
// here until it is given a word. An archived run is one the person marked
// done, so it reads as Done.
const RUN_LABEL_BY_STATE: Readonly<Record<AgentTaskState, AgentRunLabel>> = {
  queued: 'working',
  planning: 'working',
  running: 'working',
  resuming: 'working',
  awaiting_input: 'needs_input',
  awaiting_approval: 'needs_input',
  ready_for_review: 'ready_for_review',
  paused: 'paused',
  completed: 'done',
  partial: 'done',
  failed: 'failed',
  timed_out: 'failed',
  cancelled: 'stopped',
  archived: 'done',
};

const LABEL_TEXT: Readonly<Record<AgentRunLabel | AgentPresence, string>> = {
  working: 'Working',
  needs_input: 'Needs input',
  ready_for_review: 'Ready for review',
  paused: 'Paused',
  idle: 'Idle',
  done: 'Done',
  failed: 'Failed',
  stopped: 'Stopped',
};

export function agentRunLabelFor(state: AgentTaskState): AgentRunLabel {
  return RUN_LABEL_BY_STATE[state];
}

export function agentRunLabelText(state: AgentTaskState): string {
  return state === 'partial' ? 'Partly done' : LABEL_TEXT[agentRunLabelFor(state)];
}

/**
 * A reply the person asked for in the agent's thread runs as chat and is watched
 * as it streams. Its run ends in Ready for review only because every turn does,
 * so it is never a deliverable waiting for the person.
 */
export const ATTENDED_REPLY_WORK_MODE = 'chat';

interface AgentRunWords {
  workMode: string;
  state: AgentTaskState;
  workState?: AgentTaskState;
}

/** The label of one run: an attended reply that finished reads Done, never Ready for review. */
export function agentRunLabelOfRun(run: AgentRunWords): AgentRunLabel {
  const state = run.workState ?? run.state;
  return run.workMode === ATTENDED_REPLY_WORK_MODE && state === 'ready_for_review'
    ? 'done'
    : agentRunLabelFor(state);
}

export function agentRunLabelTextOfRun(run: AgentRunWords): string {
  const state = run.workState ?? run.state;
  return state === 'partial' ? 'Partly done' : LABEL_TEXT[agentRunLabelOfRun(run)];
}

export function agentLabelText(label: AgentRunLabel | AgentPresence): string {
  return LABEL_TEXT[label];
}

export function agentPresenceText(presence: AgentPresence): string {
  return LABEL_TEXT[presence];
}

// Highest first: a person's answer outranks work in progress, which outranks a
// deliverable that is only waiting to be looked at.
const PRESENCE_ORDER = ['needs_input', 'working', 'ready_for_review'] as const;

/**
 * `runStates` are the states of the agent's runs and of its schedule runs. Only
 * a run that is active counts: a run the person paused, or one that already
 * ended, leaves the agent Idle unless the agent itself is paused.
 */
export function agentPresenceFor(
  runStates: readonly AgentTaskState[],
  agentStatus: AgentStatus,
): AgentPresence {
  if (agentStatus === 'paused') return 'paused';
  if (agentStatus === 'retired') return 'idle';
  const held: ReadonlySet<AgentRunLabel> = new Set(runStates.map(agentRunLabelFor));
  return PRESENCE_ORDER.find((presence) => held.has(presence)) ?? 'idle';
}

export const AGENT_NOTIFY_LEVELS = ['all', 'needs_me', 'off'] as const;
export const AgentNotifyLevelSchema = z.enum(AGENT_NOTIFY_LEVELS);
export type AgentNotifyLevel = z.infer<typeof AgentNotifyLevelSchema>;

/**
 * One person's choices for one agent. They live on that person's thread row,
 * never in the agent's config, because a builder must not decide what another
 * member's notifications or memory do.
 */
export const AgentThreadSettingsSchema = z.object({
  notifyLevel: AgentNotifyLevelSchema,
  memoryEnabled: z.boolean(),
  usesAccountMemory: z.boolean(),
});
export type AgentThreadSettings = z.infer<typeof AgentThreadSettingsSchema>;

export const DEFAULT_AGENT_THREAD_SETTINGS: AgentThreadSettings = {
  notifyLevel: 'needs_me',
  memoryEnabled: true,
  usesAccountMemory: true,
};

export const AgentThreadSettingsUpdateSchema = AgentThreadSettingsSchema.partial().strict();
export type AgentThreadSettingsUpdate = z.infer<typeof AgentThreadSettingsUpdateSchema>;

export const AgentThreadResponseSchema = z.object({
  agentId: z.string().uuid(),
  conversationId: z.string().uuid(),
  settings: AgentThreadSettingsSchema,
});
export type AgentThreadResponse = z.infer<typeof AgentThreadResponseSchema>;

export const AGENT_THREAD_CARD_KINDS = ['result', 'update', 'question', 'delegated'] as const;
export const AgentThreadCardKindSchema = z.enum(AGENT_THREAD_CARD_KINDS);
export type AgentThreadCardKind = z.infer<typeof AgentThreadCardKindSchema>;

export const AGENT_THREAD_CARD_TITLE_MAX_CHARS = 200;
export const AGENT_THREAD_CARD_SUMMARY_MAX_CHARS = 1_000;
export const AGENT_THREAD_CARD_LINK_MAX_CHARS = 500;

/**
 * The one card an agent's thread shows for a result, update, question or
 * delegated task. A card names the run or schedule run it reports, so a writer
 * can post it once per source and kind. `link` is an in-app path, never a URL.
 */
export const AgentThreadCardSchema = z.object({
  kind: AgentThreadCardKindSchema,
  source: z.discriminatedUnion('type', [
    z.object({ type: z.literal('run'), runId: z.string().uuid() }),
    z.object({ type: z.literal('schedule_run'), scheduleRunId: z.string().uuid() }),
  ]),
  title: z.string().trim().min(1).max(AGENT_THREAD_CARD_TITLE_MAX_CHARS),
  summary: z.string().trim().max(AGENT_THREAD_CARD_SUMMARY_MAX_CHARS),
  status: AgentRunLabelSchema,
  link: z.string().max(AGENT_THREAD_CARD_LINK_MAX_CHARS).refine(isInAppPath),
});
export type AgentThreadCard = z.infer<typeof AgentThreadCardSchema>;

/**
 * The message metadata key a thread card is stored under: a message's
 * `metadata[AGENT_THREAD_CARD_METADATA_KEY]` is one `AgentThreadCard`. The web
 * server's card writer is the only writer; every surface that renders a thread
 * reads a card back with `readAgentThreadCard`.
 */
export const AGENT_THREAD_CARD_METADATA_KEY = 'agentThreadCard';

/** The card a message carries, or null for any other message or a malformed card. */
export function readAgentThreadCard(metadata: unknown): AgentThreadCard | null {
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) return null;
  const parsed = AgentThreadCardSchema.safeParse(
    (metadata as Record<string, unknown>)[AGENT_THREAD_CARD_METADATA_KEY],
  );
  return parsed.success ? parsed.data : null;
}
