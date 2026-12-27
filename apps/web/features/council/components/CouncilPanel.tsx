'use client';

import type { CouncilOutcome, CouncilRun } from '@agiworkforce/cloud-contracts';
import type { TerminalLifecycleStatus } from '@agiworkforce/types';
import {
  Button,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useUiTranslation,
} from '@agiworkforce/ui';

import { useCouncilClock, useCouncilRun } from '../hooks/use-council-run';
import { textDirection } from '../lib/text-direction';
import { say, STAGE_ACTIVITY, type Copy } from '../lib/council-copy';
import { formatClock, formatDuration } from '../lib/council-format';
import { followCouncil } from '../stores/council-run-store';
import {
  COUNCIL_PANEL_VIEWS,
  useCouncilPanelStore,
  type CouncilPanelView,
} from '../stores/council-panel-store';
import { CouncilAgentsView } from './CouncilAgentsView';
import { CouncilControls } from './CouncilControls';
import { CouncilFindingsView } from './CouncilFindingsView';
import { CouncilProgressView } from './CouncilProgressView';
import { CouncilUsageView } from './CouncilUsageView';

const VIEW_NAME: Readonly<Record<CouncilPanelView, Copy>> = {
  progress: ['council.panel.progress', 'Progress'],
  agents: ['council.panel.agents', 'Agents'],
  findings: ['council.panel.findings', 'Findings'],
  usage: ['council.panel.usage', 'Usage'],
};

const VIEW: Readonly<Record<CouncilPanelView, (props: { run: CouncilRun }) => React.ReactNode>> = {
  progress: CouncilProgressView,
  agents: CouncilAgentsView,
  findings: CouncilFindingsView,
  usage: CouncilUsageView,
};

const OUTCOME: Readonly<
  Record<Extract<CouncilOutcome, TerminalLifecycleStatus> | 'partial', Copy>
> = {
  completed: ['council.panel.completed', 'Finished'],
  partial: ['council.panel.partial', 'Finished with gaps'],
  failed: ['council.panel.failed', 'Could not finish'],
  cancelled: ['council.panel.stopped', 'Stopped'],
};

function CouncilStatus({ run }: { run: CouncilRun }) {
  const { t } = useUiTranslation('chat');
  const seconds = useCouncilClock(run);
  const word = run.outcome
    ? say(t, OUTCOME[run.outcome])
    : run.hold
      ? t('council.panel.paused', 'Paused')
      : say(t, STAGE_ACTIVITY[run.stage]);
  return (
    <span className="flex min-w-0 gap-2 text-sm text-[var(--chat-text-secondary)]">
      <span className="truncate">{word}</span>
      <span className="shrink-0 tabular-nums">
        {run.outcome === null && !run.hold ? formatClock(seconds) : formatDuration(t, seconds)}
      </span>
    </span>
  );
}

function PanelBody({ run }: { run: CouncilRun }) {
  const { t } = useUiTranslation('chat');
  const view = useCouncilPanelStore((state) => state.view);
  const setView = useCouncilPanelStore((state) => state.setView);
  return (
    <>
      <Tabs
        dir={textDirection()}
        value={view}
        onValueChange={(value) => setView(value as CouncilPanelView)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="border-b border-[var(--chat-border-subtle)] px-2">
          <TabsList className="flex h-auto w-full justify-start overflow-x-auto bg-transparent p-0 py-1">
            {COUNCIL_PANEL_VIEWS.map((entry) => (
              <TabsTrigger
                key={entry}
                value={entry}
                className="px-2 focus-visible:ring-inset focus-visible:ring-offset-0 pointer-coarse:min-h-11"
              >
                {say(t, VIEW_NAME[entry])}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {COUNCIL_PANEL_VIEWS.map((entry) => {
          const View = VIEW[entry];
          return (
            <TabsContent
              key={entry}
              value={entry}
              className="mt-0 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 focus-visible:ring-inset focus-visible:ring-offset-0"
            >
              <View run={run} />
            </TabsContent>
          );
        })}
      </Tabs>
      <CouncilControls run={run} />
    </>
  );
}

function PanelLoading({ runId, unreachable }: { runId: string; unreachable: boolean }) {
  const { t } = useUiTranslation('chat');
  if (!unreachable) {
    return (
      <div className="space-y-3 p-4" aria-busy="true">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-5 w-2/3" />
      </div>
    );
  }
  return (
    <div role="alert" className="flex flex-col items-start gap-3 p-4 text-sm">
      <p>{t('council.live.unknown', 'The council’s progress could not be read.')}</p>
      <Button
        size="sm"
        variant="outline"
        onClick={() => followCouncil(runId)}
        className="pointer-coarse:min-h-11"
      >
        {t('council.retry', 'Try again')}
      </Button>
    </div>
  );
}

/** What a council of this chat is doing: a page of the side panel, whose tab names and closes it. */
export function CouncilPanel() {
  const { t } = useUiTranslation('chat');
  const runId = useCouncilPanelStore((state) => state.runId);
  const { run, unreachable } = useCouncilRun(runId);
  if (!runId) return null;

  return (
    <section
      className="flex min-h-0 flex-1 flex-col"
      aria-label={t('council.panel.label', 'Council panel')}
      data-testid="council-panel"
    >
      {run ? (
        <>
          <div className="flex shrink-0 items-center px-4 pt-3">
            <CouncilStatus run={run} />
          </div>
          <PanelBody run={run} />
        </>
      ) : (
        <PanelLoading runId={runId} unreachable={unreachable} />
      )}
    </section>
  );
}
