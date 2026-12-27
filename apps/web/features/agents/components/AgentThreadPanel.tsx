'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Settings2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Sheet, SheetContent, SheetDescription, SheetTitle } from '@agiworkforce/ui';
import {
  isCloudAgentRunSteerable,
  type CloudAgentRun,
  type ManagedCloudAgent,
  type ManagedCloudScheduleTask,
} from '@agiworkforce/cloud-contracts';
import {
  AgentPanel,
  type AgentPanelMemoryItem,
  type AgentPanelOutput,
  type AgentPanelSection,
  type AgentPanelTab,
} from '@agiworkforce/unified-chat';
import { pollWhileWatched } from '@agiworkforce/client-runtime';
import { cn } from '@shared/lib/utils';
import { useOverlayLayout } from '@features/chat/hooks/use-overlay-dialog';
import {
  SidePanelResizeHandle,
  useSidePanelWidth,
} from '@features/chat/components/SidePanelResizeHandle';
import { agentComputerTab } from '@/features/agent-computer/lib/AgentComputerTab';
import { scheduleApi } from '@/features/schedules/services/schedule-api';
import { formatFileSize } from '@/features/projects/lib/format-file-size';
import { toUserMessage } from '@/lib/user-error-message';

import { agentsApi, type AgentsApi } from '../services/agents-client';
import { agentEditHref } from '../lib/agent-display';
import { useAgentRosterStore } from '../stores/agent-roster-store';

const ACTIVITY_LIMIT = 20;
const SCHEDULE_PAGE = 100;
/** How often Activity is re-read while one of its runs is still going. */
const ACTIVE_RUN_POLL_MS = 5_000;
const LIBRARY_ITEM_HREF = '/chat/library?item=';

const LOADING = { status: 'loading' } as const;

function failed<T>(error: unknown, fallback: string, onRetry: () => void): AgentPanelSection<T> {
  return { status: 'error', message: toUserMessage(error, fallback), onRetry };
}

function runTitle(run: CloudAgentRun): string {
  return run.conversationPreview ?? run.conversationTitle ?? 'Untitled task';
}

/** Loads one section when `active` turns on, and again whenever `reload` is called. */
function useSection<T>(
  active: boolean,
  load: () => Promise<readonly T[]>,
  fallback: string,
): [AgentPanelSection<T>, () => void] {
  const [section, setSection] = useState<AgentPanelSection<T>>(LOADING);
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    load().then(
      (items) => {
        if (!cancelled) setSection({ status: 'ready', items });
      },
      (error: unknown) => {
        if (!cancelled) setSection(failed<T>(error, fallback, reload));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [active, attempt, fallback, load, reload]);

  return [section, reload];
}

function AgentPanelBody({
  agent,
  api,
  tab,
  onTabChange: setTab,
}: {
  agent: ManagedCloudAgent;
  api: AgentsApi;
  tab: AgentPanelTab;
  onTabChange: (tab: AgentPanelTab) => void;
}) {
  const router = useRouter();
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [usesAccountMemory, setUsesAccountMemory] = useState<boolean | undefined>(undefined);

  const loadRuns = useCallback(() => api.runs(agent.id, ACTIVITY_LIMIT), [agent.id, api]);
  const [activity, reloadActivity] = useSection<CloudAgentRun>(
    tab === 'activity',
    loadRuns,
    'Activity could not be loaded.',
  );
  const anyActive =
    activity.status === 'ready' && activity.items.some((run) => isCloudAgentRunSteerable(run));
  useEffect(() => {
    if (tab !== 'activity' || !anyActive) return;
    return pollWhileWatched(reloadActivity, {
      intervalMs: ACTIVE_RUN_POLL_MS,
      selfAdvancing: true,
    });
  }, [anyActive, reloadActivity, tab]);

  const loadUpcoming = useCallback(async () => {
    const page = await scheduleApi.listSchedules({
      limit: SCHEDULE_PAGE,
      offset: 0,
      agentId: agent.id,
    });
    return page.schedules.filter(
      (schedule: ManagedCloudScheduleTask) =>
        schedule.status === 'active' || schedule.status === 'paused',
    );
  }, [agent.id]);
  const [upcoming] = useSection<ManagedCloudScheduleTask>(
    tab === 'upcoming',
    loadUpcoming,
    'Upcoming work could not be loaded.',
  );

  const loadMemory = useCallback(async (): Promise<AgentPanelMemoryItem[]> => {
    const page = await api.memory(agent.id);
    setMemoryEnabled(page.memoryEnabled);
    setUsesAccountMemory(page.usesAccountMemory);
    return page.memories.map((memory) => ({
      id: memory.id,
      text: memory.content,
      updatedAt: memory.updatedAt,
      pinned: memory.pinned,
    }));
  }, [agent.id, api]);
  const [memory, reloadMemory] = useSection<AgentPanelMemoryItem>(
    tab === 'memory',
    loadMemory,
    'Memory could not be loaded.',
  );

  const loadOutputs = useCallback(async (): Promise<AgentPanelOutput[]> => {
    const files = await api.outputs(agent.id);
    return files.map((file) => ({
      id: file.id,
      name: file.name,
      href: `${LIBRARY_ITEM_HREF}${encodeURIComponent(file.id)}`,
      createdAt: file.createdAt,
      sizeLabel: file.byteSize > 0 ? formatFileSize(file.byteSize) : undefined,
    }));
  }, [agent.id, api]);
  const [outputs] = useSection<AgentPanelOutput>(
    tab === 'outputs',
    loadOutputs,
    'Files could not be loaded.',
  );

  const computer = useMemo(() => agentComputerTab(agent), [agent]);

  return (
    <AgentPanel
      agentName={agent.name}
      tab={tab}
      onTabChange={setTab}
      activity={activity}
      upcoming={upcoming}
      outputs={outputs}
      computer={computer}
      runTitle={runTitle}
      onOpenRun={(run) => router.push(`/tasks?run=${encodeURIComponent(run.id)}`)}
      memory={{
        section: memory,
        enabled: memoryEnabled,
        onEnabledChange: (enabled) => {
          setMemoryEnabled(enabled);
          api.updateThreadSettings(agent.id, { memoryEnabled: enabled }).then(
            (thread) => setMemoryEnabled(thread.settings.memoryEnabled),
            (error: unknown) => {
              setMemoryEnabled(!enabled);
              toast.error(toUserMessage(error, 'The memory setting could not be changed.'));
            },
          );
        },
        usesAccountMemory,
        onUsesAccountMemoryChange: (uses) => {
          setUsesAccountMemory(uses);
          api.updateThreadSettings(agent.id, { usesAccountMemory: uses }).then(
            (thread) => setUsesAccountMemory(thread.settings.usesAccountMemory),
            (error: unknown) => {
              setUsesAccountMemory(!uses);
              toast.error(toUserMessage(error, 'The account memory setting could not be changed.'));
            },
          );
        },
        onDelete: async (id) => {
          try {
            await api.deleteMemory(agent.id, id);
          } catch (error) {
            toast.error(toUserMessage(error, 'That memory could not be deleted.'));
          }
          reloadMemory();
        },
        onDeleteAll: async () => {
          try {
            await api.deleteAllMemory(agent.id);
          } catch (error) {
            toast.error(toUserMessage(error, 'The memory could not be deleted.'));
          }
          reloadMemory();
        },
      }}
      className="min-h-0 flex-1"
    />
  );
}

/**
 * The agent's right panel in its thread: what it is doing, what is coming up,
 * what it remembers, the files it made and, for an agent with one, its cloud
 * computer. A sheet on a phone, a resizable side panel on a wide screen.
 */
export function AgentThreadPanel({
  agentId,
  onClose,
  api = agentsApi,
}: {
  agentId: string;
  onClose: () => void;
  api?: AgentsApi;
}) {
  const agent = useAgentRosterStore(
    (state) => state.agents?.find((entry) => entry.id === agentId) ?? null,
  );
  const layout = useOverlayLayout();
  const panelWidth = useSidePanelWidth();
  const [tab, setTab] = useState<AgentPanelTab>('activity');
  if (!agent) return null;

  const settingsLink = agent.isOwner ? (
    <Button asChild variant="ghost" size="sm" className="h-9 gap-1.5 pointer-coarse:min-h-11">
      <Link href={agentEditHref(agent.id)}>
        <Settings2 className="h-4 w-4" aria-hidden="true" />
        Settings
      </Link>
    </Button>
  ) : null;
  const body = <AgentPanelBody agent={agent} api={api} tab={tab} onTabChange={setTab} />;

  if (layout === 'mobile') {
    return (
      <Sheet
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 p-0 sm:max-w-none"
          data-testid="agent-thread-panel"
        >
          <div className="flex min-w-0 items-center gap-2 border-b border-border/30 py-2 ps-4 pe-12">
            <SheetTitle className="min-w-0 flex-1 truncate text-base font-medium">
              {agent.name}
            </SheetTitle>
            {settingsLink}
          </div>
          <SheetDescription className="sr-only">
            What {agent.name} is doing, what is coming up, what it remembers and the files it made.
          </SheetDescription>
          <div className="flex min-h-0 flex-1 flex-col px-4 py-3">{body}</div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <aside
      className={cn(
        'relative flex min-w-[280px] shrink flex-col border-s border-[var(--chat-border-subtle)] bg-background',
        'animate-in slide-in-from-right duration-moved',
      )}
      style={{ width: layout === 'desktop' ? panelWidth : 360 }}
      aria-label={`${agent.name} panel`}
      data-testid="agent-thread-panel"
    >
      {layout === 'desktop' && <SidePanelResizeHandle label={`Resize ${agent.name} panel`} />}
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--chat-border-subtle)] ps-4 pe-2">
        <span className="min-w-0 flex-1 truncate text-base font-medium text-foreground">
          {agent.name}
        </span>
        {settingsLink}
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 pointer-coarse:h-11 pointer-coarse:w-11"
          onClick={onClose}
          aria-label={`Close ${agent.name} panel`}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col px-4 py-3">{body}</div>
    </aside>
  );
}
