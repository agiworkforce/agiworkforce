'use client';

import { useMemo, useState } from 'react';
import type {
  CouncilConfig,
  CouncilOverviewReply,
  CouncilSpendLimit,
} from '@agiworkforce/cloud-contracts';
import { interactionMode } from '@agiworkforce/types';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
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

import { SHEET_OVERLAY_QUERY, useOverlayLayout } from '@features/chat/hooks/use-overlay-dialog';
import { useModelCatalogue } from '@features/chat/lib/use-model-catalogue';
import { useModelFavourites } from '@features/chat/lib/use-model-favourites';
import { toUserMessage } from '@/lib/user-error-message';

import { useCouncilEstimate } from '../hooks/use-council-estimate';
import { useCouncilOverview } from '../hooks/use-council-overview';
import {
  fitToBounds,
  isUsableConfig,
  sameConfig,
  unnamedSeatIds,
  updateSeat,
} from '../lib/council-config';
import { textDirection } from '../lib/text-direction';
import { CouncilCustomize, sourceConfigOf } from './CouncilCustomize';
import { CouncilEstimateSummary } from './CouncilEstimateSummary';
import type { CouncilSource } from './CouncilPresetBar';
import { CouncilSeatList } from './CouncilSeatList';
import { CouncilSheetHeader } from './CouncilSheetHeader';

type Mode = 'default' | 'custom';

const NONE_FLAGGED: ReadonlySet<string> = new Set();

/** The saved or ready-made council a configuration came from, when it is still the same. */
function sourceOf(config: CouncilConfig | null, overview: CouncilOverviewReply): CouncilSource {
  const matches = (source: CouncilSource) => sameConfig(config, sourceConfigOf(source, overview));
  return (
    [
      ...overview.presets.map(({ id }): CouncilSource => ({ kind: 'preset', id })),
      ...overview.starters.map(({ id }): CouncilSource => ({ kind: 'starter', id })),
    ].find(matches) ?? { kind: 'default' }
  );
}

/** Its controls are still loading when it opens, so the dialog takes the focus, not its Close. */
function focusDialog(event: Event): void {
  event.preventDefault();
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
}

export interface CouncilSetupProps {
  /** Null for the Default Council. */
  config: CouncilConfig | null;
  objective: string;
  conversationId: string | null;
  projectId: string | null;
  /** Called once as the setup closes, with what the next message should use and where it was said to stop. */
  onClose: (config: CouncilConfig | null, limit: CouncilSpendLimit | null) => void;
  onTurnOff: () => void;
  onUpgradeRequest?: () => void;
}

/**
 * Chooses the council for the next message: the one that is ready to go, or
 * one the person builds. Closing keeps the choice, so nothing set up here is
 * lost to a click outside.
 */
export function CouncilSetup({
  config,
  objective,
  conversationId,
  projectId,
  onClose,
  onTurnOff,
  onUpgradeRequest,
}: CouncilSetupProps) {
  const { t } = useUiTranslation('chat');
  const layout = useOverlayLayout(SHEET_OVERLAY_QUERY);
  const state = useCouncilOverview(true);
  const overview = state.status === 'ready' ? state.overview : null;
  const [mode, setMode] = useState<Mode>(config ? 'custom' : 'default');
  const [draft, setDraft] = useState<CouncilConfig | null>(config);
  const [picked, setPicked] = useState<CouncilSource | null>(null);
  const [flagging, setFlagging] = useState(false);

  const custom = useMemo(
    () =>
      overview ? fitToBounds(draft ?? overview.defaultCouncil.config, overview.bounds) : draft,
    [draft, overview],
  );
  const catalogue = useModelCatalogue(mode === 'custom');
  const { favouriteModelIds, toggleFavourite } = useModelFavourites();
  const estimate = useCouncilEstimate({
    enabled: overview?.available === true,
    config: mode === 'custom' ? custom : null,
    objective,
    conversationId,
    projectId,
  });
  const unnamed = useMemo(
    () => (mode === 'custom' && custom ? unnamedSeatIds(custom) : NONE_FLAGGED),
    [custom, mode],
  );

  const choice = (): CouncilConfig | null => {
    if (mode === 'default' || !custom || !overview) return mode === 'default' ? null : config;
    // Closing keeps what was set up, so a role left without a name gets the general one.
    const named = [...unnamed].reduce(
      (current, id) => updateSeat(current, id, { name: t('council.role.custom', 'Custom role') }),
      custom,
    );
    if (!isUsableConfig(named)) return config;
    return sameConfig(named, sourceConfigOf({ kind: 'default' }, overview)) ? null : named;
  };
  const close = () => onClose(choice(), estimate.limit);
  const done = () => {
    if (unnamed.size > 0) {
      setFlagging(true);
      return;
    }
    close();
  };

  const title = interactionMode('council').label;
  const description = t(
    'council.setup.description',
    'Several models plan, answer, review and decide as a team. This uses much more than one reply.',
  );

  const body =
    state.status === 'error' ? (
      <div role="alert" className="flex flex-col items-start gap-3 px-5 py-6 text-sm">
        <p>
          {toUserMessage(state.error, t('council.setup.failed', 'The council setup did not load.'))}
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={state.retry}
          className="pointer-coarse:min-h-11"
        >
          {t('council.retry', 'Try again')}
        </Button>
      </div>
    ) : !overview ? (
      <div className="space-y-3 px-5 py-5" aria-busy="true" data-testid="council-setup-loading">
        <Skeleton className="h-9 w-full" />
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-6 w-full" />
        ))}
      </div>
    ) : !overview.available ? (
      <p role="status" className="px-5 py-6 text-sm">
        {overview.unavailable?.message ??
          t('council.setup.unavailable', 'Council is not available for your account.')}
      </p>
    ) : (
      <>
        <Tabs
          dir={textDirection()}
          value={mode}
          onValueChange={(value) => setMode(value as Mode)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="px-5 pb-3 pt-4">
            <TabsList className="grid h-auto w-full grid-cols-2">
              <TabsTrigger
                value="default"
                className="h-full min-w-0 whitespace-normal pointer-coarse:min-h-10"
              >
                {t('council.setup.default', 'Default Council')}
              </TabsTrigger>
              <TabsTrigger
                value="custom"
                className="h-full min-w-0 whitespace-normal pointer-coarse:min-h-10"
              >
                {t('council.setup.customize', 'Customize Council')}
              </TabsTrigger>
            </TabsList>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 pt-1">
            <TabsContent value="default" className="mt-0">
              <CouncilSeatList
                seats={
                  mode === 'default' && estimate.reply
                    ? estimate.reply.seats
                    : overview.defaultCouncil.seats
                }
              />
            </TabsContent>
            <TabsContent value="custom" className="mt-0">
              {custom ? (
                <CouncilCustomize
                  overview={overview}
                  config={custom}
                  source={picked ?? sourceOf(config, overview)}
                  reply={estimate.reply}
                  choices={{
                    catalogue,
                    favouriteModelIds,
                    onToggleFavourite: toggleFavourite,
                    ...(onUpgradeRequest ? { onUpgradeRequest } : {}),
                  }}
                  flagged={flagging ? unnamed : NONE_FLAGGED}
                  onChange={setDraft}
                  onSource={setPicked}
                  onPresets={state.setPresets}
                />
              ) : null}
            </TabsContent>
          </div>
        </Tabs>
        <div className="shrink-0 border-t border-border/60 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <CouncilEstimateSummary estimate={estimate} />
          {flagging && unnamed.size > 0 ? (
            <p role="alert" className="mt-2 text-xs text-danger-text">
              {t('council.setup.unnamed', 'Name your custom role before you continue.')}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={onTurnOff}
              className="-ms-3 pointer-coarse:min-h-11"
            >
              {t('council.setup.turnOff', 'Turn off Council')}
            </Button>
            <Button size="sm" onClick={done} className="ms-auto pointer-coarse:min-h-11">
              {t('council.setup.done', 'Use this council')}
            </Button>
          </div>
        </div>
      </>
    );

  if (layout === 'mobile') {
    return (
      <Sheet open onOpenChange={(open) => (open ? undefined : close())}>
        <SheetContent
          side="bottom"
          hideCloseButton
          className="flex h-[92dvh] flex-col gap-0 overflow-hidden rounded-t-2xl p-0"
          data-testid="council-setup"
        >
          <CouncilSheetHeader className="ps-5">
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription className="mt-1 text-pretty">{description}</SheetDescription>
          </CouncilSheetHeader>
          {body}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent
        closeLabel={t('council.setup.close', 'Close')}
        className="flex h-[min(46rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0"
        data-testid="council-setup"
        onOpenAutoFocus={focusDialog}
      >
        <div className="px-5 pe-14 pt-5">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="mt-1.5 text-pretty">{description}</DialogDescription>
        </div>
        {body}
      </DialogContent>
    </Dialog>
  );
}
