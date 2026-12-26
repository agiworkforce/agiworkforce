'use client';

import { useAgents } from '../lib/queries';
import { useConsoleAction } from '../lib/useConsoleAction';
import type { ImprovementViewer } from '../lib/viewer';
import { AgentCard } from './AgentCard';
import { LoadError, Loading, StaleNotice } from './ConsoleParts';

export function Agents({ viewer }: { viewer: ImprovementViewer }) {
  const agents = useAgents();
  const action = useConsoleAction();
  if (agents.isPending) return <Loading what="AI employees" />;
  if (!agents.data) {
    return <LoadError error={agents.error} what="AI employees" onRetry={agents.refetch} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <StaleNotice show={agents.isError} />
      {action.outlet}
      {agents.data.agents.map((agent) => (
        <AgentCard key={agent.key} agent={agent} viewer={viewer} action={action} />
      ))}
    </div>
  );
}
