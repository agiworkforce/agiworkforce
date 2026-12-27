'use client';

import { agentPresenceText, type ManagedCloudAgent } from '@agiworkforce/cloud-contracts';
import { AgentHeaderControls, AgentStatusPill } from '@agiworkforce/unified-chat';
import { agentComputerHref } from '@/features/agent-computer/lib/agent-computer-href';

import { AgentAvatar } from './AgentAvatar';

/**
 * The agent's identity where a chat shows its title: avatar, name and status.
 * The status opens the agent panel, the place that explains it.
 */
export function AgentThreadHeader({
  agent,
  panelOpen,
  onTogglePanel,
}: {
  agent: ManagedCloudAgent;
  panelOpen: boolean;
  onTogglePanel: () => void;
}) {
  const presence = agent.presence ?? 'idle';
  return (
    <div className="flex min-w-0 items-center gap-2" data-testid="agent-thread-header">
      <AgentAvatar icon={agent.icon} accentColor={agent.accentColor} size="sm" />
      <span className="truncate text-[14px] font-[550] leading-5 text-[var(--chat-text-primary)]">
        {agent.name}
      </span>
      {presence === 'idle' ? null : (
        <button
          type="button"
          onClick={onTogglePanel}
          aria-expanded={panelOpen}
          aria-label={`${agentPresenceText(presence)}. ${panelOpen ? 'Close' : 'Open'} ${agent.name} panel`}
          className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
        >
          <AgentStatusPill status={presence} />
        </button>
      )}
    </div>
  );
}

/** Taking over the computer of an agent that has one, from the header of its thread. */
export function AgentThreadTakeOver({ agent }: { agent: ManagedCloudAgent }) {
  return agent.environment === 'computer' ? (
    <AgentHeaderControls agentName={agent.name} takeOverHref={agentComputerHref(agent.id)} />
  ) : null;
}
