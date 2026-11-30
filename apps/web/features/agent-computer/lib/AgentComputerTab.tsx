import type { ReactNode } from 'react';
import type { ManagedCloudAgent } from '@agiworkforce/cloud-contracts';

import { AgentComputerView, type AgentComputerViewProps } from '../components/AgentComputerView';

export function agentComputerHref(agentId: string): string {
  return `/chat/computer/${encodeURIComponent(agentId)}`;
}

/**
 * The computer view for an agent, or nothing for an agent whose environment is
 * not `computer`. The AgentPanel shows its Computer tab only when it is given
 * this content, and the computer page shows its notice when there is none.
 */
export function agentComputerTab(
  agent: Pick<ManagedCloudAgent, 'id' | 'name' | 'environment'>,
  view: Pick<AgentComputerViewProps, 'continueRun' | 'api' | 'connect'> = {},
): ReactNode | undefined {
  if (agent.environment !== 'computer') return undefined;
  return <AgentComputerView agentId={agent.id} agentName={agent.name} {...view} />;
}
