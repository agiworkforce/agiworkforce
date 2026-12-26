'use client';

import { useRef } from 'react';
import type { CouncilRun } from '@agiworkforce/cloud-contracts';
import { interactionMode } from '@agiworkforce/types';
import {
  Button,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useUiTranslation,
} from '@agiworkforce/ui';
import { X } from 'lucide-react';

import {
  SidePanelResizeHandle,
  useSidePanelWidth,
} from '@features/chat/components/SidePanelResizeHandle';
import { dockedPanelStyle, useRoomToDock } from '@features/chat/components/useRoomToDock';
import { useOverlayLayout } from '@features/chat/hooks/use-overlay-dialog';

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
import { CouncilSheetHeader } from './CouncilSheetHeader';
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

function CouncilStatus({ run }: { run: CouncilRun }) {
  const { t } = useUiTranslation('chat');
  const seconds = useCouncilClock(run);
  const word =
    run.outcome === 'completed'
      ? t('council.panel.completed', 'Finished')
      : run.outcome === 'partial'
        ? t('council.panel.partial', 'Finished with gaps')
        : run.outcome === 'failed'
          ? t('council.panel.failed', 'Could not finish')
          : run.outcome === 'cancelled'
            ? t('council.panel.stopped', 'Stopped')
            : run.hold
              ? t('council.panel.paused', 'Paused')
              : say(t, STAGE_ACTIVITY[run.stage]);
  return (
    <span className="flex min-w-0 gap-1 text-sm text-[var(--chat-text-secondary)]">
      <span className="truncate">{word}</span>
      <span className="shrink-0 tabular-nums">
        {`· ${run.outcome === null && !run.hold ? formatClock(seconds) : formatDuration(t, seconds)}`}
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
          <TabsList className="flex h-auto w-full justify-start gap-1 overflow-x-auto rounded-none bg-transparent p-0">
            {COUNCIL_PANEL_VIEWS.map((entry) => (
              <TabsTrigger
                key={entry}
                value={entry}
                className="min-h-10 rounded-none border-b-2 border-transparent px-2 text-[var(--chat-text-secondary)] focus-visible:ring-inset focus-visible:ring-offset-0 data-[state=active]:border-[var(--chat-text-primary)] data-[state=active]:bg-transparent data-[state=active]:text-[var(--chat-text-primary)] data-[state=active]:shadow-none pointer-coarse:min-h-11"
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

/**
 * The council beside its chat: progress, agents, findings and usage. A sheet
 * where there is no room beside the chat, a resizable side panel where there is.
 */
export function CouncilPanel() {
  const { t } = useUiTranslation('chat');
  const runId = useCouncilPanelStore((state) => state.runId);
  const close = useCouncilPanelStore((state) => state.close);
  const { run, unreachable } = useCouncilRun(runId);
  const layout = useOverlayLayout();
  const panelWidth = useSidePanelWidth();
  // Measures the row the panel would dock in, which a sheet is not part of.
  const rowProbe = useRef<HTMLDivElement>(null);
  const roomToDock = useRoomToDock(rowProbe, true);
  if (!runId) return null;

  const title = interactionMode('council').label;
  const body = run ? (
    <PanelBody run={run} />
  ) : (
    <PanelLoading runId={runId} unreachable={unreachable} />
  );
  const covering = layout === 'mobile' || (layout === 'desktop' && !roomToDock);

  return (
    <>
      <div ref={rowProbe} hidden />
      {covering ? (
        <Sheet open onOpenChange={(open) => (open ? undefined : close())}>
          <SheetContent
            side="right"
            hideCloseButton
            className="flex w-full flex-col gap-0 p-0 sm:max-w-[30rem]"
            data-testid="council-panel"
          >
            <CouncilSheetHeader className="ps-4">
              <span className="flex min-w-0 items-baseline gap-2">
                <SheetTitle className="shrink-0 text-base font-medium">{title}</SheetTitle>
                {run ? <CouncilStatus run={run} /> : null}
              </span>
            </CouncilSheetHeader>
            <SheetDescription className="sr-only">
              {t(
                'council.panel.description',
                'What the council is doing, who takes part, what it found and what it has used.',
              )}
            </SheetDescription>
            {body}
          </SheetContent>
        </Sheet>
      ) : (
        <aside
          className="relative flex min-w-[280px] shrink flex-col border-s border-[var(--chat-border-subtle)] bg-background animate-in slide-in-from-right duration-moved"
          style={dockedPanelStyle(panelWidth)}
          aria-label={t('council.panel.label', 'Council panel')}
          data-testid="council-panel"
        >
          <SidePanelResizeHandle label={t('council.panel.resize', 'Resize the council panel')} />
          <div className="flex h-12 shrink-0 items-center gap-2 ps-4 pe-2">
            <span className="shrink-0 text-base font-medium text-[var(--chat-text-primary)]">
              {title}
            </span>
            <span className="flex min-w-0 flex-1">{run ? <CouncilStatus run={run} /> : null}</span>
            <Button
              variant="ghost"
              size="icon"
              onClick={close}
              aria-label={t('council.panel.close', 'Close the council panel')}
              className="h-9 w-9 shrink-0 pointer-coarse:h-11 pointer-coarse:w-11"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          {body}
        </aside>
      )}
    </>
  );
}
