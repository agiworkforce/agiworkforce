'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Skeleton } from '@agiworkforce/ui';
import type { ManagedCloudAgent } from '@agiworkforce/cloud-contracts';

import { AGENTS_HREF } from '@/features/agents/lib/agent-display';
import { agentsApi, type AgentsApi } from '@/features/agents/services/agents-client';
import { toUserMessage } from '@/lib/user-error-message';
import { PageTitle } from '@shared/components/PaneTitle';

import { agentComputerTab } from '../lib/AgentComputerTab';
import type { AgentComputerViewProps } from './AgentComputerView';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; agent: ManagedCloudAgent };

export interface AgentComputerPageProps extends Pick<AgentComputerViewProps, 'api' | 'connect'> {
  agentId: string;
  agents?: Pick<AgentsApi, 'get'>;
}

/** The page the Take over link opens: one agent's computer, full width. */
export function AgentComputerPage({
  agentId,
  agents = agentsApi,
  ...view
}: AgentComputerPageProps) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    let current = true;
    setState({ status: 'loading' });
    agents.get(agentId).then(
      (agent) => current && setState({ status: 'ready', agent }),
      (error: unknown) =>
        current &&
        setState({
          status: 'error',
          message: toUserMessage(error, 'The agent could not be loaded.'),
        }),
    );
    return () => {
      current = false;
    };
  }, [agentId, agents]);

  const computer = state.status === 'ready' ? agentComputerTab(state.agent, view) : undefined;

  return (
    <div className="min-h-full bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-10 sm:px-6 max-md:pt-6">
        {state.status === 'loading' ? (
          <div role="status" aria-label="Loading the computer" className="flex flex-col gap-3">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="aspect-[8/5] w-full rounded-xl" />
          </div>
        ) : state.status === 'error' ? (
          <div className="flex flex-col items-start gap-2">
            <PageTitle>This computer cannot be opened</PageTitle>
            <p role="alert" className="text-sm text-muted-foreground">
              {state.message}
            </p>
            <Button asChild variant="outline" className="mt-2 pointer-coarse:min-h-11">
              <Link href={AGENTS_HREF}>Back to agents</Link>
            </Button>
          </div>
        ) : !computer ? (
          <div className="flex flex-col gap-2">
            <PageTitle>{state.agent.name}</PageTitle>
            <p className="text-sm text-muted-foreground">
              This agent does not have a cloud computer.
            </p>
            <Button asChild variant="outline" className="mt-2 w-fit pointer-coarse:min-h-11">
              <Link href={AGENTS_HREF}>Back to agents</Link>
            </Button>
          </div>
        ) : (
          <>
            <PageTitle>{`${state.agent.name}'s computer`}</PageTitle>
            {computer}
          </>
        )}
      </div>
    </div>
  );
}
