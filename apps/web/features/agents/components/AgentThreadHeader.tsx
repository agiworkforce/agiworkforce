'use client';

import Link from 'next/link';
import { Activity, Settings2 } from 'lucide-react';
import { agentPresenceText, type ManagedCloudAgent } from '@agiworkforce/cloud-contracts';
import { AgentHeaderControls, AgentStatusPill } from '@agiworkforce/unified-chat';
import { cn } from '@shared/lib/utils';
import { agentComputerHref } from '@/features/agent-computer/lib/agent-computer-href';

import { agentEditHref } from '../lib/agent-display';
import { AgentAvatar } from './AgentAvatar';

const HEADER_ICON_BUTTON =
  'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-[var(--chat-surface-hover)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:h-11 pointer-coarse:w-11';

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
      <span className="truncate text-base font-medium text-foreground">{agent.name}</span>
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

/** The header's trailing controls for an agent thread: Take over, Settings and the panel. */
export function AgentThreadPanelToggle({
  agent,
  open,
  onToggle,
  className,
}: {
  agent: ManagedCloudAgent;
  open: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <div className={cn('flex shrink-0 items-center gap-1', className)}>
      {agent.environment === 'computer' ? (
        <AgentHeaderControls agentName={agent.name} takeOverHref={agentComputerHref(agent.id)} />
      ) : null}
      {agent.isOwner ? (
        <Link
          href={agentEditHref(agent.id)}
          aria-label={`${agent.name} settings`}
          title="Settings"
          className={cn(HEADER_ICON_BUTTON, 'max-sm:hidden')}
        >
          <Settings2 className="h-4 w-4" aria-hidden="true" />
        </Link>
      ) : null}
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={open}
        aria-label={open ? `Close ${agent.name} panel` : `Open ${agent.name} panel`}
        title={`${agent.name} panel`}
        className={cn(
          HEADER_ICON_BUTTON,
          'gap-1.5 sm:w-auto sm:px-2.5',
          open && 'bg-[var(--chat-surface-hover)] text-foreground',
        )}
      >
        <Activity className="h-4 w-4" aria-hidden="true" />
        <span className="text-sm font-medium max-sm:sr-only">Activity</span>
      </button>
    </div>
  );
}
