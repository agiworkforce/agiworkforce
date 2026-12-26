'use client';

import { useState } from 'react';
import { Button, EmptyState } from '@agiworkforce/ui';

import {
  TASK_GROUPS,
  type AreaPauseView,
  type TaskGroup,
} from '@/lib/improvement/console/contract';

import { pauseArea, resumeArea } from '../lib/api';
import { formatAgo } from '../lib/format';
import { TASK_GROUP_LABEL } from '../lib/labels';
import { useAreas, useTasks } from '../lib/queries';
import { useConsoleAction, type ConsoleAction } from '../lib/useConsoleAction';
import type { ImprovementViewer } from '../lib/viewer';
import {
  Choices,
  FIELD_CLASS,
  IssueLink,
  LabelledField,
  LoadError,
  Loading,
  ShowMore,
  StaleNotice,
} from './ConsoleParts';
import { TaskCard } from './TaskCard';

function PausedArea({
  pause,
  viewer,
  now,
  action,
}: {
  pause: AreaPauseView;
  viewer: ImprovementViewer;
  now: number;
  action: ConsoleAction;
}) {
  const resume = () =>
    action.confirm({
      title: `Let agents back into ${pause.area}?`,
      description:
        'Agents may start and merge work there again, as far as your settings allow. If the cause is still there, the next fix can fail the same way. You are asked to confirm it is you.',
      confirmLabel: 'Let them back in',
      onConfirm: () =>
        action.run(
          `resume:${pause.area}`,
          `Agents may work in ${pause.area} again.`,
          (withStepUp) => resumeArea(withStepUp, pause.area),
        ),
    });
  const { issueId } = pause;
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 border-t border-border py-3">
      <div className="min-w-0 flex-1 basis-56 text-sm">
        <p className="break-words font-medium">{pause.area}</p>
        <p className="break-words text-muted-foreground">{pause.reason}</p>
        <p className="text-xs text-muted-foreground">
          Stopped {formatAgo(pause.openedAt, now)}
          {issueId ? (
            <>
              {' because of '}
              <IssueLink issue={{ id: issueId, ref: pause.issueRef ?? 'a problem' }} />
            </>
          ) : null}
        </p>
      </div>
      {viewer.mayConfigure ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={action.busy !== null}
          isLoading={action.busy === `resume:${pause.area}`}
          onClick={resume}
        >
          Let agents back in
        </Button>
      ) : null}
    </li>
  );
}

function StopArea({ action }: { action: ConsoleAction }) {
  const [area, setArea] = useState('');
  const [reason, setReason] = useState('');
  const ready = area.trim() !== '' && reason.trim().length >= 3;
  return (
    <form
      className="flex flex-col gap-3 pt-3 sm:flex-row sm:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        void action
          .run('pause', `Agents are stopped in ${area.trim()}.`, () =>
            pauseArea(area.trim(), reason.trim()),
          )
          .then((saved) => {
            if (!saved) return;
            setArea('');
            setReason('');
          });
      }}
    >
      <div className="sm:w-56">
        <LabelledField label="Part of the product or app">
          {(id) => (
            <input
              id={id}
              value={area}
              maxLength={80}
              onChange={(event) => setArea(event.target.value)}
              className={FIELD_CLASS}
            />
          )}
        </LabelledField>
      </div>
      <div className="min-w-0 sm:flex-1">
        <LabelledField label="Why">
          {(id) => (
            <input
              id={id}
              value={reason}
              maxLength={600}
              onChange={(event) => setReason(event.target.value)}
              className={FIELD_CLASS}
            />
          )}
        </LabelledField>
      </div>
      <Button
        type="submit"
        size="sm"
        variant="outline"
        disabled={!ready || action.busy !== null}
        isLoading={action.busy === 'pause'}
      >
        Stop agents there
      </Button>
    </form>
  );
}

function Areas({ viewer, now }: { viewer: ImprovementViewer; now: number }) {
  const areas = useAreas();
  const action = useConsoleAction();
  return (
    <section aria-labelledby="improvement-areas" className="flex flex-col gap-2">
      <h2 id="improvement-areas" className="text-h4">
        Where agents are stopped
      </h2>
      {action.outlet}
      {areas.isPending ? (
        <Loading what="stopped areas" />
      ) : !areas.data ? (
        <LoadError error={areas.error} what="Stopped areas" onRetry={areas.refetch} />
      ) : (
        <>
          <StaleNotice show={areas.isError} />
          {areas.data.paused.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nowhere. An area stops by itself when a fix there fails or comes back.
            </p>
          ) : (
            <ul>
              {areas.data.paused.map((pause) => (
                <PausedArea
                  key={pause.area}
                  pause={pause}
                  viewer={viewer}
                  now={now}
                  action={action}
                />
              ))}
            </ul>
          )}
          {viewer.mayConfigure ? <StopArea action={action} /> : null}
        </>
      )}
    </section>
  );
}

export function Engineering({
  viewer,
  now,
  group,
  onGroup,
}: {
  viewer: ImprovementViewer;
  now: number;
  group: TaskGroup;
  onGroup: (group: TaskGroup) => void;
}) {
  const tasks = useTasks({ group });
  const action = useConsoleAction();
  return (
    <div className="flex flex-col gap-8">
      <Areas viewer={viewer} now={now} />
      <section aria-labelledby="improvement-tasks" className="flex flex-col gap-4">
        <h2 id="improvement-tasks" className="text-h4">
          Work by agents
        </h2>
        <Choices
          label="Which work"
          values={TASK_GROUPS}
          labels={TASK_GROUP_LABEL}
          counts={tasks.first?.counts}
          active={group}
          onSelect={onGroup}
        />
        {action.outlet}
        {tasks.isPending ? (
          <Loading what="work" />
        ) : !tasks.first ? (
          <LoadError error={tasks.error} what="Work by agents" onRetry={tasks.refetch} />
        ) : (
          <>
            <StaleNotice show={tasks.isError} />
            {tasks.rows.length === 0 ? (
              <EmptyState
                title={group === 'all' ? 'No engineering work yet' : 'Nothing here'}
                description="Work starts when you start it on a problem, or by itself as far as your settings allow."
              />
            ) : (
              tasks.rows.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  viewer={viewer}
                  now={now}
                  action={action}
                  namesIssue
                />
              ))
            )}
            <ShowMore
              has={tasks.hasNextPage}
              loading={tasks.isFetchingNextPage}
              onMore={tasks.fetchNextPage}
            />
          </>
        )}
      </section>
    </div>
  );
}
