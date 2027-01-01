'use client';

import { useEffect, useRef } from 'react';
import {
  canMessageCouncil,
  type CouncilAgent,
  type CouncilRun,
} from '@agiworkforce/cloud-contracts';
import {
  AgiMark,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Skeleton,
  useConfirmAction,
  useUiTranslation,
} from '@agiworkforce/ui';
import { MarkdownContent } from '@agiworkforce/unified-chat';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { toUserMessage } from '@/lib/user-error-message';
import { cn } from '@shared/lib/utils';

import { useCouncilActions } from '../hooks/use-council-actions';
import { useCouncilAgent } from '../hooks/use-council-agent';
import { useCouncilIsHere } from '../hooks/use-council-run';
import { AGENT_STATUS_NAME, memberName, say, TASK_STATUS_NAME } from '../lib/council-copy';
import { formatShare, formatTokens } from '../lib/council-format';
import { useCouncilPanelStore } from '../stores/council-panel-store';
import { CouncilMessageBox } from './CouncilMessageBox';
import { CouncilModelMark } from './CouncilModelMark';
import { CouncilMessageRow } from './CouncilProgressView';
import { CouncilSection } from './CouncilSection';

function AgentStatusWord({ agent, live }: { agent: CouncilAgent; live: boolean }) {
  const { t } = useUiTranslation('chat');
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 text-xs',
        agent.status === 'failed'
          ? 'text-danger-text'
          : agent.status === 'working'
            ? 'text-[var(--chat-text-primary)]'
            : 'text-[var(--chat-text-secondary)]',
      )}
    >
      {agent.status === 'working' && live ? (
        <AgiMark size={12} spinning aria-hidden="true" />
      ) : null}
      {say(t, AGENT_STATUS_NAME[agent.status])}
    </span>
  );
}

function AgentRow({ run, agent }: { run: CouncilRun; agent: CouncilAgent }) {
  const { t } = useUiTranslation('chat');
  const openAgent = useCouncilPanelStore((state) => state.openAgent);
  const place = [
    agent.team,
    agent.isLead && agent.team ? t('council.agent.lead', 'team lead') : null,
  ].filter(Boolean);
  return (
    <li>
      <button
        type="button"
        onClick={() => openAgent(agent.id)}
        className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-start transition-colors hover:bg-[var(--chat-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11"
      >
        <CouncilModelMark model={agent.model} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-[var(--chat-text-primary)]">
            {memberName(t, agent)}
          </span>
          <span className="block truncate text-xs text-[var(--chat-text-secondary)]">
            {[agent.modelName, ...place].join(', ')}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <AgentStatusWord agent={agent} live={run.outcome === null && run.hold === null} />
          {agent.sharePercent > 0 ? (
            <span className="text-xs tabular-nums text-[var(--chat-text-secondary)]">
              {formatShare(t, agent.sharePercent)}
            </span>
          ) : null}
        </span>
        <ChevronRight
          className="h-4 w-4 shrink-0 text-[var(--chat-text-muted)]"
          aria-hidden="true"
        />
      </button>
    </li>
  );
}

function AgentControls({ run, agent }: { run: CouncilRun; agent: CouncilAgent }) {
  const { t } = useUiTranslation('chat');
  const { busy, act } = useCouncilActions(run.id);
  const { confirm, dialog } = useConfirmAction();
  const over = agent.status === 'done' || agent.status === 'failed' || agent.status === 'cancelled';
  if (run.outcome !== null || over) return null;
  const name = memberName(t, agent);
  const held = agent.pausing || agent.status === 'paused';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p
        role="status"
        className={cn(
          'basis-full text-sm text-[var(--chat-text-secondary)]',
          !agent.pausing && 'sr-only',
        )}
      >
        {agent.pausing ? t('council.asked.pause', 'Pauses once the running work is done.') : null}
      </p>
      <Button
        size="sm"
        variant="outline"
        disabled={busy !== null}
        onClick={() =>
          void act({ action: held ? 'resume_agent' : 'pause_agent', agentId: agent.id })
        }
        className="pointer-coarse:min-h-11"
      >
        {agent.pausing
          ? t('council.actions.keepWorking', 'Keep going')
          : held
            ? t('council.actions.resume', 'Resume')
            : t('council.actions.pause', 'Pause')}
      </Button>
      {/* No council can decide without its adjudicator, so only the whole council stops. */}
      {agent.function === 'adjudicator' ? null : (
        <Button
          size="sm"
          variant="ghost"
          disabled={busy !== null}
          onClick={() =>
            confirm({
              title: t('council.agent.stopTitle', 'Stop {{agent}}?', { agent: name }),
              description: t(
                'council.agent.stopDetail',
                "Its answer in progress stays unfinished, and the council goes on without it. This can't be undone.",
              ),
              confirmLabel: t('council.agent.stopConfirm', 'Stop agent'),
              cancelLabel: t('council.stop.cancel', 'Keep going'),
              onConfirm: () => act({ action: 'cancel_agent', agentId: agent.id }),
            })
          }
          className="text-danger-text pointer-coarse:min-h-11"
        >
          {t('council.actions.stop', 'Stop')}
        </Button>
      )}
      {dialog}
    </div>
  );
}

function AgentConversation({ run, agent }: { run: CouncilRun; agent: CouncilAgent }) {
  const { t } = useUiTranslation('chat');
  const { reply, error, retry } = useCouncilAgent(run, agent.id);
  if (!reply) {
    return error ? (
      <div role="alert" className="space-y-2 text-sm">
        <p>
          {toUserMessage(
            error,
            t('council.agent.failed', 'This agent’s conversation did not load.'),
          )}
        </p>
        <Button size="sm" variant="outline" onClick={retry} className="pointer-coarse:min-h-11">
          {t('council.retry', 'Try again')}
        </Button>
      </div>
    ) : (
      <div className="space-y-2" aria-busy="true">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  return (
    <>
      {reply.turns.length === 0 ? (
        <p className="text-sm text-[var(--chat-text-secondary)]">
          {t('council.agent.nothingYet', 'This agent has not started yet.')}
        </p>
      ) : (
        reply.turns.map((turn) => (
          <CouncilSection key={turn.taskId} title={turn.title}>
            <p className="-mt-1.5 mb-2 text-xs text-[var(--chat-text-secondary)]">
              {say(t, TASK_STATUS_NAME[turn.status])}
              {turn.note && !(turn.status === 'cancelled' && turn.output) ? `. ${turn.note}` : ''}
            </p>
            {turn.assignment ? (
              <Collapsible>
                <CollapsibleTrigger className="group flex min-h-8 items-center gap-1 rounded-md text-xs font-medium text-[var(--chat-text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11">
                  <ChevronRight
                    className="h-3.5 w-3.5 transition-transform group-data-[state=open]:rotate-90"
                    aria-hidden="true"
                  />
                  {t('council.agent.assignment', 'What it was asked')}
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <p
                    dir="auto"
                    className="mb-2 whitespace-pre-line break-words border-s border-[var(--chat-border)] ps-3 text-sm text-[var(--chat-text-secondary)]"
                  >
                    {turn.assignment}
                  </p>
                </CollapsibleContent>
              </Collapsible>
            ) : null}
            {turn.output ? (
              <div
                dir="auto"
                className="prose prose-sm max-w-none break-words text-sm dark:prose-invert"
              >
                <MarkdownContent content={turn.output} footnoteScope={turn.taskId} />
              </div>
            ) : null}
          </CouncilSection>
        ))
      )}
      {reply.artifacts.length > 0 ? (
        <CouncilSection title={t('council.agent.artifacts', 'Shared documents')}>
          <ul>
            {reply.artifacts.map((artifact) => (
              <li key={`${artifact.id}-${artifact.version}`}>
                <Collapsible>
                  <CollapsibleTrigger className="group flex min-h-8 w-full items-center gap-1.5 rounded-md text-start text-sm text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11">
                    <ChevronRight
                      className="h-3.5 w-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-90"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 truncate">{artifact.name}</span>
                    <span className="shrink-0 text-xs text-[var(--chat-text-secondary)]">
                      {t('council.agent.version', 'version {{version}}', {
                        version: artifact.version,
                      })}
                    </span>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div
                      dir="auto"
                      className="prose prose-sm max-w-none break-words text-sm dark:prose-invert"
                    >
                      <MarkdownContent content={artifact.content} footnoteScope={artifact.id} />
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              </li>
            ))}
          </ul>
        </CouncilSection>
      ) : null}
      {reply.messages.length > 0 ? (
        <CouncilSection title={t('council.agent.messages', 'Messages')}>
          <ul className="space-y-3">
            {reply.messages.map((message) => (
              <CouncilMessageRow key={message.id} run={run} message={message} />
            ))}
          </ul>
        </CouncilSection>
      ) : null}
    </>
  );
}

function AgentDetail({ run, agent }: { run: CouncilRun; agent: CouncilAgent }) {
  const { t } = useUiTranslation('chat');
  const openAgent = useCouncilPanelStore((state) => state.openAgent);
  const here = useCouncilIsHere(run);
  const facts = [
    // A call that was stopped sends no counts.
    ...(agent.tokens.input + agent.tokens.output > 0
      ? [
          t('council.agent.tokens', '{{input}} input tokens, {{output}} output', {
            input: formatTokens(agent.tokens.input),
            output: formatTokens(agent.tokens.output),
          }),
        ]
      : []),
    t('council.agent.share', '{{share}} of this council', {
      share: formatShare(t, agent.sharePercent),
    }),
  ];
  // The button that opened this went away with the list, and focus must not go with it.
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) back.current?.focus();
  }, []);
  return (
    <div className="space-y-5" data-testid="council-agent">
      <button
        ref={back}
        type="button"
        onClick={() => openAgent(null)}
        className="-ms-1.5 flex min-h-8 items-center gap-1 rounded-md pe-2 text-sm text-[var(--chat-text-secondary)] transition-colors hover:text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        {t('council.agent.back', 'All agents')}
      </button>
      <div className="space-y-2">
        <div className="flex items-center gap-2.5">
          <CouncilModelMark model={agent.model} size={20} />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-medium text-[var(--chat-text-primary)]">
              {memberName(t, agent)}
            </h3>
            <p className="truncate text-sm text-[var(--chat-text-secondary)]">{agent.modelName}</p>
          </div>
          <AgentStatusWord agent={agent} live={run.outcome === null && run.hold === null} />
        </div>
        {agent.replacedModelName ? (
          <p className="text-sm text-[var(--chat-text-secondary)]">
            {t('council.agent.replaced', 'Stands in for {{model}}, which could not answer.', {
              model: agent.replacedModelName,
            })}
          </p>
        ) : null}
        {agent.responsibility ? (
          <p className="text-sm text-[var(--chat-text-primary)]">{agent.responsibility}</p>
        ) : null}
        <p className="text-xs text-[var(--chat-text-secondary)]">{`${facts.join('. ')}.`}</p>
        {here ? <AgentControls run={run} agent={agent} /> : null}
      </div>
      <AgentConversation run={run} agent={agent} />
      {here &&
      canMessageCouncil(run) &&
      agent.status !== 'failed' &&
      agent.status !== 'cancelled' ? (
        <CouncilSection
          title={t('council.agent.messageTitle', 'Message {{agent}}', {
            agent: memberName(t, agent),
          })}
        >
          <CouncilMessageBox run={run} agentId={agent.id} />
        </CouncilSection>
      ) : null}
    </div>
  );
}

/** Everyone who takes part, and one agent's own conversation when it is opened. */
export function CouncilAgentsView({ run }: { run: CouncilRun }) {
  const agentId = useCouncilPanelStore((state) => state.agentId);
  const { t } = useUiTranslation('chat');
  const agent = agentId ? run.agents.find((candidate) => candidate.id === agentId) : undefined;
  const list = useRef<HTMLUListElement>(null);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    const last = opened.current;
    opened.current = agentId;
    if (agentId !== null || last === null || document.activeElement !== document.body) return;
    const row = run.agents.findIndex((candidate) => candidate.id === last);
    list.current?.children[row]?.querySelector('button')?.focus();
  }, [agentId, run.agents]);
  if (agent) return <AgentDetail key={agent.id} run={run} agent={agent} />;
  return (
    <ul ref={list} aria-label={t('council.panel.agents', 'Agents')} className="-mx-2 space-y-0.5">
      {run.agents.map((member) => (
        <AgentRow key={member.id} run={run} agent={member} />
      ))}
    </ul>
  );
}
