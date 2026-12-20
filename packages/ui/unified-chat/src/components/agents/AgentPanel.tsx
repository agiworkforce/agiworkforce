import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { formatDistanceToNow } from 'date-fns';
import type { CloudAgentRun, ManagedCloudScheduleTask } from '@agiworkforce/cloud-contracts';
import { agentRunLabelOfRun, agentRunLabelTextOfRun } from '@agiworkforce/cloud-contracts';
import { safeLinkTarget } from '@agiworkforce/types';
import { Spinner, useConfirmAction, useUiTranslation } from '@agiworkforce/ui';
import { cn } from '../../lib/utils';
import type { MemoryFact } from '../../stores/memoryStore';
import { AgentStatusPill } from './AgentStatusPill';

export const AGENT_PANEL_TABS = ['activity', 'upcoming', 'memory', 'outputs', 'computer'] as const;
export type AgentPanelTab = (typeof AGENT_PANEL_TABS)[number];

/** What one tab holds. The host loads it; the panel only draws the state. */
export type AgentPanelSection<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string; onRetry?: () => void }
  | { status: 'ready'; items: readonly T[] };

export type AgentPanelMemoryItem = Pick<MemoryFact, 'id' | 'text' | 'updatedAt' | 'pinned'>;

export interface AgentPanelOutput {
  id: string;
  name: string;
  href: string;
  createdAt?: string;
  sizeLabel?: string;
}

export interface AgentPanelMemoryProps {
  section: AgentPanelSection<AgentPanelMemoryItem>;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  /** The person's choice to let this agent also read their account memory; omitted where it cannot be changed. */
  usesAccountMemory?: boolean;
  onUsesAccountMemoryChange?: (usesAccountMemory: boolean) => void;
  onDelete: (id: string) => void | Promise<void>;
  onDeleteAll: () => void | Promise<void>;
}

export interface AgentPanelProps {
  agentName: string;
  activity: AgentPanelSection<CloudAgentRun>;
  upcoming: AgentPanelSection<ManagedCloudScheduleTask>;
  memory: AgentPanelMemoryProps;
  outputs: AgentPanelSection<AgentPanelOutput>;
  /** The computer view, supplied only for an agent that has a computer. */
  computer?: ReactNode;
  /** The host's name for a run, as the task board takes it. */
  runTitle?: (run: CloudAgentRun) => string;
  onOpenRun?: (run: CloudAgentRun) => void;
  tab?: AgentPanelTab;
  onTabChange?: (tab: AgentPanelTab) => void;
  className?: string;
}

const ROW_CLASS = 'flex items-start gap-3 rounded-lg border bg-card p-3';
const BUTTON_CLASS = cn(
  'inline-flex h-9 items-center justify-center rounded-md px-3 text-sm font-medium',
  'text-muted-foreground hover:bg-muted hover:text-foreground',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
  'pointer-coarse:min-h-11 pointer-coarse:min-w-11',
);

function formatWhen(iso: string, timeZone?: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return iso;
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  };
  try {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone }).format(when);
  } catch {
    return new Intl.DateTimeFormat(undefined, options).format(when);
  }
}

function SectionState<T>({
  section,
  empty,
  children,
}: {
  section: AgentPanelSection<T>;
  empty: string;
  children: (items: readonly T[]) => ReactNode;
}) {
  const { t } = useUiTranslation('chat');
  if (section.status === 'loading') {
    return (
      <div className="flex justify-center py-6">
        <Spinner aria-label={t('agent.panel.loading', 'Loading')} />
      </div>
    );
  }
  if (section.status === 'error') {
    return (
      <div role="alert" className="flex flex-col items-start gap-2 text-sm text-danger-text">
        <p>{section.message}</p>
        {section.onRetry ? (
          <button type="button" className={BUTTON_CLASS} onClick={section.onRetry}>
            {t('agent.panel.retry', 'Try again')}
          </button>
        ) : null}
      </div>
    );
  }
  if (section.items.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return <>{children(section.items)}</>;
}

function ActivityTab({
  section,
  runTitle,
  onOpenRun,
}: {
  section: AgentPanelSection<CloudAgentRun>;
  runTitle?: (run: CloudAgentRun) => string;
  onOpenRun?: (run: CloudAgentRun) => void;
}) {
  const { t } = useUiTranslation('chat');
  return (
    <SectionState section={section} empty={t('agent.panel.activityEmpty', 'No runs yet.')}>
      {(runs) => (
        <ul className="flex flex-col gap-2">
          {runs.map((run) => {
            const title =
              runTitle?.(run) ??
              run.conversationTitle ??
              run.conversationPreview ??
              t('agent.panel.untitledRun', 'Untitled task');
            return (
              <li key={run.id} className={ROW_CLASS}>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  {onOpenRun ? (
                    <button
                      type="button"
                      onClick={() => onOpenRun(run)}
                      className={cn(
                        'min-w-0 break-words rounded-md text-start text-sm font-medium text-foreground',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        'pointer-coarse:min-h-11',
                      )}
                    >
                      {title}
                    </button>
                  ) : (
                    <span className="break-words text-sm font-medium text-foreground">{title}</span>
                  )}
                  <time dateTime={run.updatedAt} className="text-sm text-muted-foreground">
                    {formatDistanceToNow(new Date(run.updatedAt), { addSuffix: true })}
                  </time>
                </div>
                <AgentStatusPill
                  status={agentRunLabelOfRun(run)}
                  text={agentRunLabelTextOfRun(run)}
                />
              </li>
            );
          })}
        </ul>
      )}
    </SectionState>
  );
}

function UpcomingTab({ section }: { section: AgentPanelSection<ManagedCloudScheduleTask> }) {
  const { t } = useUiTranslation('chat');
  return (
    <SectionState section={section} empty={t('agent.panel.upcomingEmpty', 'Nothing scheduled.')}>
      {(schedules) => (
        <ul className="flex flex-col gap-2">
          {schedules.map((schedule) => {
            const paused = schedule.status === 'paused';
            return (
              <li key={schedule.id} className={cn(ROW_CLASS, 'flex-col gap-1')}>
                <span className="break-words text-sm font-medium text-foreground">
                  {schedule.name}
                </span>
                <span className="text-sm text-muted-foreground">
                  {paused ? (
                    t('agent.panel.schedulePaused', 'Paused')
                  ) : schedule.nextExecutionAt ? (
                    <>
                      {t('agent.panel.next', 'Next')}:{' '}
                      <time dateTime={schedule.nextExecutionAt}>
                        {formatWhen(schedule.nextExecutionAt, schedule.timezone)}
                      </time>
                    </>
                  ) : (
                    t('agent.panel.noNext', 'No next run')
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </SectionState>
  );
}

function MemorySwitch({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { t } = useUiTranslation('chat');
  const labelId = useId();
  const hintId = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 flex-col">
        <span id={labelId} className="text-sm font-medium text-foreground">
          {label}
        </span>
        {hint ? (
          <span id={hintId} className="text-sm text-muted-foreground">
            {hint}
          </span>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={hint ? hintId : undefined}
        onClick={() => onChange(!checked)}
        className={cn(
          'inline-flex h-9 min-w-16 shrink-0 items-center justify-center rounded-full border px-3 text-sm font-medium',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          'pointer-coarse:min-h-11',
          checked ? 'bg-foreground text-background' : 'text-muted-foreground',
        )}
      >
        {checked ? t('agent.panel.on', 'On') : t('agent.panel.off', 'Off')}
      </button>
    </div>
  );
}

function MemoryTab({ agentName, memory }: { agentName: string; memory: AgentPanelMemoryProps }) {
  const { t, plural } = useUiTranslation('chat');
  const { confirm, dialog } = useConfirmAction();
  const count = memory.section.status === 'ready' ? memory.section.items.length : 0;
  const { usesAccountMemory, onUsesAccountMemoryChange } = memory;
  return (
    <div className="flex flex-col gap-3">
      <MemorySwitch
        label={t('agent.panel.memorySwitch', 'Use memory')}
        checked={memory.enabled}
        onChange={memory.onEnabledChange}
      />
      {memory.enabled && usesAccountMemory !== undefined && onUsesAccountMemoryChange ? (
        <MemorySwitch
          label={t('agent.panel.accountMemorySwitch', 'Use my account memory')}
          hint={t(
            'agent.panel.accountMemoryHint',
            'Also lets {{name}} read what you saved in your account memory.',
            { name: agentName },
          )}
          checked={usesAccountMemory}
          onChange={onUsesAccountMemoryChange}
        />
      ) : null}
      {memory.enabled ? null : (
        <p className="text-sm text-muted-foreground">
          {t('agent.panel.memoryOff', 'Memory is off. The agent neither reads nor saves memory.')}
        </p>
      )}
      <SectionState section={memory.section} empty={t('agent.panel.memoryEmpty', 'Nothing saved.')}>
        {(items) => (
          <ul className="flex flex-col gap-2">
            {items.map((item) => (
              <li key={item.id} className={cn(ROW_CLASS, 'items-center')}>
                <p className="min-w-0 flex-1 break-words text-sm text-foreground">{item.text}</p>
                <button
                  type="button"
                  className={BUTTON_CLASS}
                  aria-label={t('agent.panel.deleteMemoryItem', 'Delete memory: {{text}}', {
                    text: item.text,
                  })}
                  onClick={() =>
                    confirm({
                      title: t('agent.panel.deleteMemoryTitle', 'Delete this memory?'),
                      description: t(
                        'agent.panel.deleteMemoryDescription',
                        '{{name}} never uses it again. This cannot be undone.',
                        { name: agentName },
                      ),
                      confirmLabel: t('agent.panel.deleteMemoryConfirm', 'Delete'),
                      destructive: true,
                      onConfirm: () => memory.onDelete(item.id),
                    })
                  }
                >
                  {t('agent.panel.delete', 'Delete')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </SectionState>
      {count > 0 ? (
        <button
          type="button"
          className={cn(BUTTON_CLASS, 'w-fit')}
          onClick={() =>
            confirm({
              title: t('agent.panel.deleteAllTitle', "Delete all of {{name}}'s memory?", {
                name: agentName,
              }),
              description: plural('agent.panel.deleteAllDescription', count, {
                one: 'The saved item is deleted and never used again. Your account memory is kept. This cannot be undone.',
                other:
                  'All {{count}} saved items are deleted and never used again. Your account memory is kept. This cannot be undone.',
              }),
              confirmLabel: t('agent.panel.deleteAllConfirm', 'Delete all'),
              destructive: true,
              onConfirm: memory.onDeleteAll,
            })
          }
        >
          {t('agent.panel.deleteAll', 'Delete all memory')}
        </button>
      ) : null}
      {dialog}
    </div>
  );
}

function OutputsTab({ section }: { section: AgentPanelSection<AgentPanelOutput> }) {
  const { t } = useUiTranslation('chat');
  return (
    <SectionState section={section} empty={t('agent.panel.outputsEmpty', 'No files yet.')}>
      {(files) => (
        <ul className="flex flex-col gap-2">
          {files.map((file) => {
            const href = safeLinkTarget(file.href);
            return (
              <li key={file.id} className={cn(ROW_CLASS, 'items-center')}>
                {href ? (
                  <a
                    href={href}
                    className={cn(
                      'min-w-0 flex-1 break-words rounded-md text-sm font-medium text-foreground underline underline-offset-4',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      'pointer-coarse:min-h-11',
                    )}
                  >
                    {file.name}
                  </a>
                ) : (
                  <span className="min-w-0 flex-1 break-words text-sm font-medium text-foreground">
                    {file.name}
                  </span>
                )}
                {file.createdAt ? (
                  <time
                    dateTime={file.createdAt}
                    className="shrink-0 text-sm text-muted-foreground"
                  >
                    {formatDistanceToNow(new Date(file.createdAt), { addSuffix: true })}
                  </time>
                ) : null}
                {file.sizeLabel ? (
                  <span className="shrink-0 text-sm text-muted-foreground">{file.sizeLabel}</span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </SectionState>
  );
}

export function AgentPanel({
  agentName,
  activity,
  upcoming,
  memory,
  outputs,
  computer,
  runTitle,
  onOpenRun,
  tab,
  onTabChange,
  className,
}: AgentPanelProps) {
  const { t } = useUiTranslation('chat');
  const baseId = useId();
  const [ownTab, setOwnTab] = useState<AgentPanelTab>('activity');
  const tabRefs = useRef(new Map<AgentPanelTab, HTMLButtonElement>());

  const labels: Record<AgentPanelTab, string> = {
    activity: t('agent.panel.tabActivity', 'Activity'),
    upcoming: t('agent.panel.tabUpcoming', 'Upcoming'),
    memory: t('agent.panel.tabMemory', 'Memory'),
    outputs: t('agent.panel.tabOutputs', 'Outputs'),
    computer: t('agent.panel.tabComputer', 'Computer'),
  };
  const tabs = AGENT_PANEL_TABS.filter((id) => id !== 'computer' || computer !== undefined);
  const requested = tab ?? ownTab;
  const selected = tabs.includes(requested) ? requested : 'activity';

  const select = (next: AgentPanelTab, focus: boolean) => {
    if (tab === undefined) setOwnTab(next);
    onTabChange?.(next);
    if (focus) tabRefs.current.get(next)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, current: AgentPanelTab) => {
    const index = tabs.indexOf(current);
    let next: AgentPanelTab | undefined;
    if (event.key === 'Home') next = tabs[0];
    else if (event.key === 'End') next = tabs[tabs.length - 1];
    else if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length];
    else if (event.key === 'ArrowLeft') next = tabs[(index - 1 + tabs.length) % tabs.length];
    if (!next) return;
    event.preventDefault();
    select(next, true);
  };

  return (
    <section
      aria-label={t('agent.panel.label', '{{name}} panel', { name: agentName })}
      className={cn('flex min-h-0 flex-col gap-3', className)}
    >
      <div
        role="tablist"
        aria-label={t('agent.panel.tabs', 'Agent sections')}
        className="flex gap-1 overflow-x-auto border-b"
      >
        {tabs.map((id) => (
          <button
            key={id}
            ref={(node) => {
              if (node) tabRefs.current.set(id, node);
              else tabRefs.current.delete(id);
            }}
            type="button"
            role="tab"
            id={`${baseId}-tab-${id}`}
            aria-selected={selected === id}
            aria-controls={`${baseId}-panel-${id}`}
            tabIndex={selected === id ? 0 : -1}
            onClick={() => select(id, false)}
            onKeyDown={(event) => onKeyDown(event, id)}
            className={cn(
              'h-10 shrink-0 border-b-2 px-3 text-sm font-medium',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              'pointer-coarse:min-h-11',
              selected === id
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {labels[id]}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${baseId}-panel-${selected}`}
        aria-labelledby={`${baseId}-tab-${selected}`}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {selected === 'activity' ? (
          <ActivityTab section={activity} runTitle={runTitle} onOpenRun={onOpenRun} />
        ) : null}
        {selected === 'upcoming' ? <UpcomingTab section={upcoming} /> : null}
        {selected === 'memory' ? <MemoryTab agentName={agentName} memory={memory} /> : null}
        {selected === 'outputs' ? <OutputsTab section={outputs} /> : null}
        {selected === 'computer' ? computer : null}
      </div>
    </section>
  );
}
