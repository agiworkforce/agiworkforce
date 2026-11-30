import {
  AGENT_PRESENCES,
  agentPresenceText,
  agentRunLabelText,
  type AgentPresence,
  type AgentRunLabel,
} from '@agiworkforce/cloud-contracts';
import type { AgentTaskState } from '@agiworkforce/types/protocol';
import { cn } from '../../lib/utils';
import { TASK_TONE_BADGE_CLASS, type TaskStateTone } from '../tasks/task-display';

export type AgentStatus = AgentPresence | AgentRunLabel;

// Done, Failed and Stopped are run outcomes the contract words through a run
// state; one state per label is enough to ask it for the word.
const OUTCOME_STATE = {
  done: 'completed',
  failed: 'failed',
  stopped: 'cancelled',
} as const satisfies Partial<Record<AgentRunLabel, AgentTaskState>>;

const TONE: Record<AgentStatus, TaskStateTone> = {
  working: 'active',
  needs_input: 'attention',
  ready_for_review: 'attention',
  paused: 'attention',
  idle: 'muted',
  done: 'success',
  failed: 'danger',
  stopped: 'muted',
};

export function agentStatusText(status: AgentStatus): string {
  if ((AGENT_PRESENCES as readonly string[]).includes(status)) {
    return agentPresenceText(status as AgentPresence);
  }
  return agentRunLabelText(OUTCOME_STATE[status as keyof typeof OUTCOME_STATE]);
}

export interface AgentStatusPillProps {
  status: AgentStatus;
  /** Replaces the contract's word, as "Partly done" does for a partial run. */
  text?: string;
  className?: string;
}

export function AgentStatusPill({ status, text, className }: AgentStatusPillProps) {
  const word = text ?? agentStatusText(status);
  return (
    <span
      data-status={status}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-medium',
        TASK_TONE_BADGE_CLASS[TONE[status]],
        className,
      )}
    >
      <span aria-hidden className="h-2 w-2 rounded-full bg-current" />
      <span className="sr-only">Status: </span>
      {word}
    </span>
  );
}
