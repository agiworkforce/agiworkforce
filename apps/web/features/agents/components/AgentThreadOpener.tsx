'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Spinner } from '@agiworkforce/ui';

import { toUserMessage } from '@/lib/user-error-message';
import { PageTitle } from '@shared/components/PaneTitle';
import { agentsApi, type AgentsApi } from '../services/agents-client';
import { AGENTS_HREF } from '../lib/agent-display';
import {
  currentRosterAccount,
  useAgentRosterStore,
  useRosterAccount,
} from '../stores/agent-roster-store';

/**
 * `/chat/agents/[id]`: opens the person's thread with the agent (creating it on
 * the first visit) and replaces itself with the thread, so Back from the
 * thread returns to wherever the person came from, not to this page. The open
 * is bound to the roster account it started under: after an account change the
 * previous account's reply is dropped and the open runs again for the new one.
 */
export function AgentThreadOpener({
  agentId,
  api = agentsApi,
}: {
  agentId: string;
  api?: AgentsApi;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const account = useRosterAccount();

  useEffect(() => {
    let cancelled = false;
    const holds = () => !cancelled && currentRosterAccount() === account;
    setError(null);
    void (async () => {
      try {
        const thread = await api.openThread(agentId);
        if (!holds()) return;
        await useAgentRosterStore
          .getState()
          .refresh(api)
          .catch(() => undefined);
        if (holds()) router.replace(`/chat/${thread.conversationId}`);
      } catch (reason) {
        if (holds()) setError(toUserMessage(reason, 'This agent could not be opened.'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [account, agentId, api, attempt, router]);

  if (error) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 py-10 sm:px-6">
        <PageTitle>This agent cannot be opened</PageTitle>
        <p role="alert" className="text-sm text-muted-foreground">
          {error}
        </p>
        <div className="mt-2 flex gap-2">
          <Button
            variant="outline"
            className="pointer-coarse:min-h-11"
            onClick={() => setAttempt((value) => value + 1)}
          >
            Try again
          </Button>
          <Button asChild variant="ghost" className="pointer-coarse:min-h-11">
            <Link href={AGENTS_HREF}>Back to Agents</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div role="status" aria-label="Opening agent" className="flex flex-1 justify-center py-16">
      <Spinner aria-hidden="true" />
    </div>
  );
}
