'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { Lock, Settings2 } from 'lucide-react';
import { Button, Skeleton, Spinner } from '@agiworkforce/ui';
import {
  AGENT_CATALOG,
  PERSONAL_ASSISTANT_ENTRY,
  agentCatalogCreateRequest,
  agentRunLabelFor,
  findAgentCatalogCopy,
  type AgentCatalogEntry,
  type CloudAgentRun,
  type ManagedCloudAgent,
} from '@agiworkforce/cloud-contracts';
import { AgentStatusPill } from '@agiworkforce/unified-chat';

import { webSignInHref } from '@/features/marketing/components/system/nav';
import { toUserMessage } from '@/lib/user-error-message';
import { agentsApi, type AgentsApi } from '../services/agents-client';
import {
  AGENTS_HREF,
  NEW_AGENT_HREF,
  agentEditHref,
  agentStateLabel,
  agentThreadHref,
  isAssistant,
} from '../lib/agent-display';
import {
  currentRosterAccount,
  useAgentRosterStore,
  useRosterSession,
} from '../stores/agent-roster-store';
import { AgentAvatar } from './AgentAvatar';

const IMPORT_ACCEPT = '.md,text/markdown';
/** Templates stay under the roster until the person has this many agents of their own. */
const TEMPLATES_SHOWN_BELOW = 4;

function runName(run: CloudAgentRun): string {
  return run.conversationPreview ?? run.conversationTitle ?? 'A task';
}

/**
 * The roster row's second line: what the agent is doing now, or what it last
 * finished, read from its newest run. Only an agent the person has talked to
 * has runs, so the others make no request.
 */
function useAgentNowLine(agent: ManagedCloudAgent, api: AgentsApi): string | null {
  const [line, setLine] = useState<string | null>(null);
  const hasThread = Boolean(agent.threadConversationId);
  const presence = agent.presence;

  useEffect(() => {
    if (!hasThread) {
      setLine(null);
      return;
    }
    let cancelled = false;
    api
      .runs(agent.id, 1)
      .then(([run]) => {
        if (cancelled) return;
        if (!run) {
          setLine(null);
          return;
        }
        const label = agentRunLabelFor(run.workState ?? run.state);
        const age = formatDistanceToNow(new Date(run.updatedAt), { addSuffix: true });
        setLine(
          label === 'working' || label === 'needs_input' || label === 'paused'
            ? `Now: ${runName(run)}`
            : `Last: ${runName(run)} · ${age}`,
        );
      })
      .catch(() => {
        if (!cancelled) setLine(null);
      });
    return () => {
      cancelled = true;
    };
  }, [agent.id, api, hasThread, presence]);

  return line;
}

function AgentRosterRow({ agent, api }: { agent: ManagedCloudAgent; api: AgentsApi }) {
  const now = useAgentNowLine(agent, api);
  const subtitle = agent.description || agentStateLabel(agent);
  return (
    <li className="group relative flex min-w-0 items-center gap-3 rounded-xl px-3 py-3 hover:bg-[var(--chat-surface-hover)]">
      <AgentAvatar icon={agent.icon} accentColor={agent.accentColor} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            href={agentThreadHref(agent)}
            className="truncate rounded-sm text-base font-medium text-foreground after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[var(--chat-focus-ring)]"
          >
            {agent.name}
          </Link>
          {agent.presence && agent.presence !== 'idle' ? (
            <AgentStatusPill status={agent.presence} />
          ) : null}
        </div>
        <p className="truncate text-sm text-muted-foreground">{now ?? subtitle}</p>
      </div>
      {agent.isOwner ? (
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="relative z-[var(--z-control)] h-9 w-9 shrink-0 p-0 pointer-coarse:h-11 pointer-coarse:w-11"
        >
          <Link href={agentEditHref(agent.id)} aria-label={`Settings for ${agent.name}`}>
            <Settings2 className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      ) : null}
    </li>
  );
}

function RosterSection({
  title,
  agents,
  api,
}: {
  title: string;
  agents: readonly ManagedCloudAgent[];
  api: AgentsApi;
}) {
  if (agents.length === 0) return null;
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <h2 className="px-3 text-sm font-medium text-muted-foreground">{title}</h2>
      <ul className="flex flex-col">
        {agents.map((agent) => (
          <AgentRosterRow key={agent.id} agent={agent} api={api} />
        ))}
      </ul>
    </section>
  );
}

function AssistantOffer({ creating, onCreate }: { creating: boolean; onCreate: () => void }) {
  return (
    <section
      aria-label="Your assistant"
      className="flex flex-col gap-4 rounded-2xl border border-border p-5 sm:flex-row sm:items-center"
    >
      <AgentAvatar
        icon={PERSONAL_ASSISTANT_ENTRY.icon}
        accentColor={PERSONAL_ASSISTANT_ENTRY.accentColor}
        size="lg"
      />
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-medium text-foreground">Your assistant</h2>
        <p className="text-sm text-muted-foreground">{PERSONAL_ASSISTANT_ENTRY.description}</p>
      </div>
      <Button
        className="shrink-0 pointer-coarse:min-h-11"
        disabled={creating}
        aria-busy={creating}
        onClick={onCreate}
      >
        {creating ? <Spinner size="sm" className="me-2" aria-hidden="true" /> : null}
        Create assistant
      </Button>
    </section>
  );
}

function TemplateGrid({
  startingId,
  onStart,
}: {
  startingId: string | null;
  onStart: (entry: AgentCatalogEntry) => void;
}) {
  return (
    <section aria-label="Start from a template" className="flex flex-col gap-3">
      <h2 className="text-sm font-medium text-muted-foreground">Start from a template</h2>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {AGENT_CATALOG.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              disabled={startingId !== null}
              aria-busy={startingId === entry.id}
              onClick={() => onStart(entry)}
              className="flex h-full w-full items-start gap-3 rounded-xl border border-border p-3 text-start hover:bg-[var(--chat-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] disabled:cursor-default disabled:opacity-60"
            >
              <AgentAvatar icon={entry.icon} accentColor={entry.accentColor} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                  {entry.name}
                  {startingId === entry.id ? <Spinner size="sm" aria-hidden="true" /> : null}
                </span>
                <span className="block text-sm text-muted-foreground">{entry.description}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A visitor has no roster, and a skeleton would wait for one that never comes. */
function AgentsSignInRequired() {
  return (
    <section
      aria-labelledby="agents-signed-out"
      className="flex flex-col items-center gap-3 rounded-2xl border border-border px-5 py-12 text-center"
    >
      <Lock className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
      <h2 id="agents-signed-out" className="text-base font-medium text-foreground">
        Sign in to see your agents
      </h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        Your agents and their threads are safe. Sign in to see them.
      </p>
      <Button asChild size="sm" className="pointer-coarse:min-h-11">
        <a href={webSignInHref(AGENTS_HREF)}>Sign in</a>
      </Button>
    </section>
  );
}

export function AgentsPage({ api = agentsApi }: { api?: AgentsApi }) {
  const router = useRouter();
  const [creatingAssistant, setCreatingAssistant] = useState(false);
  const [startingTemplate, setStartingTemplate] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const importInput = useRef<HTMLInputElement | null>(null);

  const roster = useAgentRosterStore((store) => store.agents);
  const readError = useAgentRosterStore((store) =>
    store.agents === null && !store.inFlight ? store.error : null,
  );
  const forgotten = useAgentRosterStore((store) => store.loadedAt === 0 && !store.inFlight);
  const session = useRosterSession();
  const signedIn = session === 'signed-in';

  const readRoster = useCallback(() => {
    useAgentRosterStore
      .getState()
      .refresh(api)
      .catch(() => undefined);
  }, [api]);

  useEffect(() => {
    if (session !== 'signed-out') readRoster();
  }, [readRoster, session]);

  useEffect(() => {
    if (forgotten && signedIn) readRoster();
  }, [forgotten, readRoster, signedIn]);

  const agents = useMemo(() => roster ?? [], [roster]);
  const assistant = agents.find(isAssistant) ?? null;
  const owned = useMemo(
    () =>
      agents
        .filter((agent) => agent.isOwner)
        .sort((left, right) => Number(isAssistant(right)) - Number(isAssistant(left))),
    [agents],
  );
  const shared = agents.filter((agent) => !agent.isOwner);

  /** Opens the agent's thread; false when the account changed since `account` was taken. */
  const openThread = useCallback(
    async (agent: ManagedCloudAgent, account: number): Promise<boolean> => {
      const thread = await api.openThread(agent.id);
      if (currentRosterAccount() !== account) return false;
      useAgentRosterStore
        .getState()
        .upsert({ ...agent, threadConversationId: thread.conversationId });
      router.push(`/chat/${thread.conversationId}`);
      return true;
    },
    [api, router],
  );

  const createAssistant = async () => {
    const account = currentRosterAccount();
    setCreatingAssistant(true);
    try {
      const created = await api.createAssistant();
      if (currentRosterAccount() === account && (await openThread(created, account))) return;
    } catch (error) {
      toast.error(toUserMessage(error, 'Your assistant could not be created.'));
    }
    setCreatingAssistant(false);
  };

  const startTemplate = async (entry: AgentCatalogEntry) => {
    const account = currentRosterAccount();
    setStartingTemplate(entry.id);
    try {
      const existing = findAgentCatalogCopy(entry, agents);
      const agent = existing ?? (await api.create(agentCatalogCreateRequest(entry)));
      if (currentRosterAccount() === account && (await openThread(agent, account))) return;
    } catch (error) {
      toast.error(toUserMessage(error, `${entry.name} could not be started.`));
    }
    setStartingTemplate(null);
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    const account = currentRosterAccount();
    setImporting(true);
    try {
      const agent = await api.importMarkdown(await file.text());
      if (currentRosterAccount() === account) {
        useAgentRosterStore.getState().upsert(agent);
        toast.success(`Imported ${agent.name} as a draft.`);
        router.push(agentEditHref(agent.id));
      }
    } catch (error) {
      toast.error(toUserMessage(error, 'That file could not be imported.'));
    } finally {
      setImporting(false);
      if (importInput.current) importInput.current.value = '';
    }
  };

  const specialistCount = owned.filter((agent) => !isAssistant(agent)).length;

  return (
    <div className="min-h-full bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10 sm:px-6 max-md:pt-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-[28px] font-medium text-foreground max-md:leading-[1.2]">Agents</h1>
            <p className="text-sm text-muted-foreground">
              Agents remember your work, take on tasks and report back.
            </p>
          </div>
          {session === 'signed-out' && !roster ? null : (
            <div className="flex shrink-0 items-center gap-2">
              <input
                ref={importInput}
                type="file"
                accept={IMPORT_ACCEPT}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => void importFile(event.target.files?.[0])}
              />
              <Button
                variant="outline"
                className="pointer-coarse:min-h-11"
                disabled={importing}
                aria-busy={importing}
                onClick={() => importInput.current?.click()}
              >
                {importing ? <Spinner size="sm" className="me-2" aria-hidden="true" /> : null}
                Import
              </Button>
              <Button asChild className="pointer-coarse:min-h-11">
                <Link href={NEW_AGENT_HREF}>New agent</Link>
              </Button>
            </div>
          )}
        </header>

        {roster ? (
          <>
            {assistant ? null : (
              <AssistantOffer
                creating={creatingAssistant}
                onCreate={() => void createAssistant()}
              />
            )}
            <RosterSection title="Your agents" agents={owned} api={api} />
            <RosterSection title="Shared with you" agents={shared} api={api} />
            {specialistCount < TEMPLATES_SHOWN_BELOW ? (
              <TemplateGrid
                startingId={startingTemplate}
                onStart={(entry) => void startTemplate(entry)}
              />
            ) : null}
          </>
        ) : session === 'signed-out' ? (
          <AgentsSignInRequired />
        ) : readError ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-4">
            <p role="alert" className="text-sm text-danger-text">
              {toUserMessage(readError, 'Your agents could not be loaded.')}
            </p>
            <Button variant="outline" size="sm" onClick={readRoster}>
              Try again
            </Button>
          </div>
        ) : (
          <div role="status" aria-label="Loading agents" className="flex flex-col gap-2">
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        )}
      </div>
    </div>
  );
}
