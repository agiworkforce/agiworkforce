import {
  agentPresenceText,
  type AgentPresence,
  type ManagedCloudAgent,
} from '@agiworkforce/cloud-contracts';
import { resolveProjectIcon } from '@agiworkforce/ui';
import type { AppNavAgentPin } from '@shared/components/layout/app-nav-items';

import { agentThreadHref, isAssistant } from './agent-display';

/** Agents after the assistant that the sidebar lists, newest thread first. */
const RECENT_AGENT_PINS = 3;

const INDICATOR_TONE: Record<
  Exclude<AgentPresence, 'idle'>,
  NonNullable<AppNavAgentPin['indicator']>['tone']
> = {
  working: 'info',
  needs_input: 'attention',
  ready_for_review: 'attention',
  paused: 'muted',
};

function pinOf(agent: ManagedCloudAgent): AppNavAgentPin {
  const presence = agent.presence ?? 'idle';
  return {
    id: `agent:${agent.id}`,
    label: agent.name,
    icon: resolveProjectIcon(agent.icon),
    href: agentThreadHref(agent),
    threadPath: agent.threadConversationId ? `/chat/${agent.threadConversationId}` : null,
    ...(presence === 'idle'
      ? {}
      : { indicator: { label: agentPresenceText(presence), tone: INDICATOR_TONE[presence] } }),
  };
}

/**
 * The sidebar rows under New chat: the person's assistant first, then up to
 * three other agents they have a thread with, most recently changed first.
 */
export function agentNavPins(agents: readonly ManagedCloudAgent[] | null): AppNavAgentPin[] {
  if (!agents) return [];
  const usable = agents.filter((agent) => agent.status !== 'retired');
  const assistant = usable.find(isAssistant);
  const recent = usable
    .filter((agent) => agent !== assistant && agent.threadConversationId)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    .slice(0, RECENT_AGENT_PINS);
  return [...(assistant ? [assistant] : []), ...recent].map(pinOf);
}
