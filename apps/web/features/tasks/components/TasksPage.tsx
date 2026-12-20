'use client';

import { useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { TasksPage as SharedTasksPage, type TasksTransport } from '@agiworkforce/unified-chat';
import { useChatStore, PENDING_CONVERSATION_KEY } from '@shared/stores/web-chat-store';
import { createWebCloudTasksClient, setWebCloudTaskArchived } from '../services/cloud-tasks-client';
import { handOffConversationSend } from '@agiworkforce/client-runtime';
import { routinePromptFromGoal } from '@/features/schedules/lib/schedule-form';
import { scheduleFromPromptHref } from '@/features/schedules/components/schedule-from-turn';
import { useAgentRosterStore } from '@/features/agents/stores/agent-roster-store';

const RUN_QUERY_PARAM = 'run';
const AGENT_QUERY_PARAM = 'agent';

export function TasksPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const linkedRunId = searchParams.get(RUN_QUERY_PARAM);
  const linkedAgentId = searchParams.get(AGENT_QUERY_PARAM);
  // The app shell keeps the roster current; a second poller here would read it twice while busy.
  const roster = useAgentRosterStore((state) => state.agents);
  const agents = useMemo(
    () => (roster ?? []).map((agent) => ({ id: agent.id, name: agent.name })),
    [roster],
  );

  // Held apart from the transport so the memo below may rebuild freely: the
  // shared page keys its fetching on `transport.client`, so a stable client
  // means a new transport object never re-runs the run query.
  const client = useMemo(() => createWebCloudTasksClient(), []);

  // Subscribed, not read through getState(): the conversation list loads
  // independently of the run list, and a snapshot taken on first render leaves
  // every row stranded on its fallback title when conversations arrive second.
  const conversations = useChatStore((state) => state.conversations);

  const titleByConversationId = useMemo(() => {
    const map = new Map<string, string>();
    for (const conversation of conversations) map.set(conversation.id, conversation.title);
    return map;
  }, [conversations]);

  const transport = useMemo<TasksTransport>(
    () => ({
      client,
      openConversation: (conversationId) => router.push(`/chat/${conversationId}`),
      shareConversation: (conversationId) => router.push(`/chat/${conversationId}?share=true`),
      conversationTitle: (conversationId) => titleByConversationId.get(conversationId),
      notifyError: (message) => toast.error(message),
      startWork: () => {
        const store = useChatStore.getState();
        store.setComposerToggles({ workMode: 'agiwork' }, PENDING_CONVERSATION_KEY);
        router.push('/chat');
      },
      setRunArchived: (runId, archived) => setWebCloudTaskArchived(runId, archived),
      sendAsNewMessage: (conversationId, text) => {
        handOffConversationSend(conversationId, text);
        router.push(`/chat/${conversationId}`);
      },
      rerunWork: (goal) => {
        const store = useChatStore.getState();
        store.setDraftContent(goal.goal, PENDING_CONVERSATION_KEY);
        store.setComposerToggles(
          {
            workMode: 'agiwork',
            agiWorkScope: {
              constraints: goal.constraints ?? '',
              deliverable: goal.deliverable ?? '',
              excludedTools: goal.excludedTools ?? [],
            },
          },
          PENDING_CONVERSATION_KEY,
        );
        router.push('/chat');
        toast.success(
          'Loaded this session’s goal, constraints and deliverable into a new Work chat. Edit them if you like, then send to run it again.',
        );
      },
      saveAsRoutine: (goal) => {
        router.push(scheduleFromPromptHref(routinePromptFromGoal(goal)));
      },
    }),
    [client, router, titleByConversationId],
  );

  return (
    <SharedTasksPage
      transport={transport}
      initialRunId={linkedRunId}
      agents={agents}
      initialAgentId={linkedAgentId}
    />
  );
}
