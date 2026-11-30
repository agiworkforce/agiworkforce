'use client';

import { useMemo, useRef } from 'react';
import { Monitor } from 'lucide-react';
import { Button, Spinner } from '@agiworkforce/ui';

import { createWebCloudTasksClient } from '@/features/tasks/services/cloud-tasks-client';

import { useAgentComputer } from '../hooks/use-agent-computer';
import type {
  AgentComputerApi,
  ConnectRfb,
  ContinueOutcome,
} from '../lib/agent-computer-controller';
import { createAgentComputerApi } from '../services/agent-computer-client';
import { continueAgentRun } from '../services/continue-agent-run';
import { connectNoVnc } from './novnc-rfb';

export interface AgentComputerViewProps {
  agentId: string;
  agentName: string;
  /**
   * Resumes the run that waits for control to come back. A host that can start
   * a turn in the agent's thread passes its own; the default steers a working
   * run and otherwise asks the person to write to the thread.
   */
  continueRun?: () => Promise<ContinueOutcome>;
  /** Replaces the network and the noVNC client; tests only. */
  api?: () => AgentComputerApi;
  connect?: ConnectRfb;
  className?: string;
}

const NOTICE_CLASS = 'text-sm text-muted-foreground';

export function AgentComputerView({
  agentId,
  agentName,
  continueRun,
  api,
  connect = connectNoVnc,
  className,
}: AgentComputerViewProps) {
  const target = useRef<HTMLDivElement>(null);
  const defaults = useMemo(
    () => ({
      api: () => createAgentComputerApi(agentId),
      continueRun: () => continueAgentRun(agentId, createWebCloudTasksClient()),
    }),
    [agentId],
  );
  const { state, open, take, giveBack } = useAgentComputer(agentId, target, {
    api: api ?? defaults.api,
    connect,
    continueRun: continueRun ?? defaults.continueRun,
  });

  const person = state.holder === 'person';
  const opening = state.phase === 'opening';
  const status = opening
    ? 'Opening the computer'
    : person
      ? `You have control. ${agentName} waits until you return it.`
      : state.connected
        ? `Watching ${agentName}. You can take over at any time.`
        : 'Not connected';

  return (
    <section aria-label={`${agentName} computer`} className={className}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="flex min-w-0 items-center gap-2 text-sm text-foreground">
            {opening ? (
              <Spinner size="sm" aria-hidden="true" />
            ) : (
              <Monitor aria-hidden className="h-4 w-4 shrink-0" />
            )}
            <span className="min-w-0 break-words">{status}</span>
          </p>
          {person ? (
            <Button className="pointer-coarse:min-h-11" disabled={state.busy} onClick={giveBack}>
              Return control
            </Button>
          ) : (
            <Button
              variant="outline"
              className="pointer-coarse:min-h-11"
              disabled={state.busy || !state.connected}
              onClick={take}
            >
              Take over
            </Button>
          )}
        </div>

        {state.error ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
            <p className="min-w-0 break-words">{state.error}</p>
            {!state.connected && !person ? (
              <Button
                variant="outline"
                size="sm"
                className="pointer-coarse:min-h-11"
                onClick={open}
              >
                Try again
              </Button>
            ) : null}
          </div>
        ) : null}
        {state.warning ? <p className={NOTICE_CLASS}>{state.warning}</p> : null}
        {state.continuation === 'sending' ? (
          <p role="status" className={NOTICE_CLASS}>{`Telling ${agentName} to carry on.`}</p>
        ) : null}
        {state.continuation === 'sent' ? (
          <p role="status" className={NOTICE_CLASS}>{`${agentName} is carrying on.`}</p>
        ) : null}
        {state.continuation === 'needs-message' ? (
          <p role="status" className={NOTICE_CLASS}>
            {`Control is back with ${agentName}. Send it a message in its thread to carry on.`}
          </p>
        ) : null}
        {state.continuation === 'failed' ? (
          <p role="alert" className="text-sm text-danger">
            {`Control is back with ${agentName}, but it could not be told to carry on. Send it a message in its thread.`}
          </p>
        ) : null}

        <div
          ref={target}
          className="aspect-[8/5] w-full overflow-hidden rounded-xl border border-border bg-muted focus-within:ring-2 focus-within:ring-ring"
        />
      </div>
    </section>
  );
}
