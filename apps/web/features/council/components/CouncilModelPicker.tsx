'use client';

import { useMemo, useState } from 'react';
import type { CouncilResolvedSeat, CouncilSeat } from '@agiworkforce/cloud-contracts';
import { evaluateModelEnvironment, type ModelEnvironment } from '@agiworkforce/types';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  Skeleton,
  useUiTranslation,
} from '@agiworkforce/ui';
import { Check, ChevronDown, Scale } from '@agiworkforce/icons';

import { ModelCatalogue } from '@features/chat/components/Composer/ModelCatalogue';
import { ProviderLogo } from '@features/chat/components/Composer/ProviderLogo';
import type { ModelCatalogueState } from '@features/chat/lib/use-model-catalogue';
import { cn } from '@shared/lib/utils';

export interface CouncilModelChoices {
  catalogue: ModelCatalogueState;
  favouriteModelIds: readonly string[];
  onToggleFavourite: (modelId: string) => void;
  onUpgradeRequest?: () => void;
}

const NO_RECENT_MODELS: readonly string[] = [];

function environmentLock(requiresEnvironment: string): { locked: boolean; reason?: string } {
  const result = evaluateModelEnvironment(requiresEnvironment as ModelEnvironment, undefined);
  return result.selectable
    ? { locked: false }
    : { locked: true, ...(result.reason ? { reason: result.reason } : {}) };
}

/** One seat's model: a model the person names, or the council's own choice for the role. */
export function CouncilModelPicker({
  seat,
  resolved,
  seatName,
  choices,
  onSelect,
}: {
  seat: CouncilSeat;
  resolved: CouncilResolvedSeat | undefined;
  seatName: string;
  choices: CouncilModelChoices;
  onSelect: (model: string | null) => void;
}) {
  const { t } = useUiTranslation('chat');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { catalogue } = choices;

  /** Only a model that writes text can hold a seat, and a router would hide which one did. */
  const entries = useMemo(
    () =>
      catalogue.entries.filter(
        (entry) =>
          !entry.isRouter &&
          entry.capabilities.imageOutput !== true &&
          entry.capabilities.videoOutput !== true &&
          entry.capabilities.audioOutput !== true,
      ),
    [catalogue.entries],
  );
  const developers = useMemo(() => {
    const keys = new Set(entries.map((entry) => entry.developer));
    return catalogue.developers.filter((developer) => keys.has(developer.key));
  }, [catalogue.developers, entries]);

  const chosen = seat.model !== null;
  const current = resolved && (resolved.model === seat.model || !chosen) ? resolved : undefined;
  const entry = chosen
    ? catalogue.entries.find((candidate) => candidate.id === seat.model)
    : undefined;
  const name = current?.modelName ?? entry?.displayName ?? null;
  const maker = current?.maker ?? entry?.developer;
  const autoLabel = t('council.model.auto', 'Chosen for you');

  const choose = (model: string | null) => {
    onSelect(model);
    setOpen(false);
    setQuery('');
  };

  return (
    // Modal, because a list inside a dialog does not scroll under the wheel otherwise.
    <Popover modal open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('council.model.change', 'Model for {{seat}}: {{model}}', {
            seat: seatName,
            model: chosen ? (name ?? '') : autoLabel,
          })}
          className="flex min-h-9 w-full min-w-0 items-center gap-2 rounded-md px-2 py-1 text-start text-sm transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center">
            {maker ? (
              <ProviderLogo providerKey={maker} size={16} />
            ) : (
              <Scale className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            )}
          </span>
          <span className="min-w-0 flex-1">
            {name ? (
              <span className="block truncate text-foreground">{name}</span>
            ) : chosen ? (
              <Skeleton className="h-4 w-24" />
            ) : null}
            {chosen ? null : (
              <span
                className={cn('block truncate text-muted-foreground', name ? 'text-xs' : 'text-sm')}
              >
                {autoLabel}
              </span>
            )}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="flex h-[min(28rem,var(--radix-popover-content-available-height))] w-[min(36rem,calc(100vw-1rem))] flex-col overflow-hidden p-0"
      >
        <button
          type="button"
          onClick={() => choose(null)}
          aria-pressed={!chosen}
          className="flex min-h-12 shrink-0 items-center gap-2.5 border-b border-[var(--chat-border)] px-4 py-2 text-start transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)]"
        >
          <Scale className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-foreground">{autoLabel}</span>
            <span className="block text-xs text-muted-foreground">
              {t('council.model.autoDetail', 'The council picks a model that fits the role.')}
            </span>
          </span>
          {chosen ? null : <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
        </button>
        <ModelCatalogue
          entries={entries}
          developers={developers}
          status={catalogue.status}
          onRetry={catalogue.retry}
          favouriteModelIds={choices.favouriteModelIds}
          recentModelIds={NO_RECENT_MODELS}
          selectedModelId={seat.model ?? ''}
          query={query}
          onQueryChange={setQuery}
          onSelect={choose}
          onToggleFavourite={choices.onToggleFavourite}
          {...(choices.onUpgradeRequest ? { onUpgradeRequest: choices.onUpgradeRequest } : {})}
          onBack={() => setOpen(false)}
          isEnvironmentLocked={environmentLock}
          {...(maker ? { initialDeveloperKey: maker } : {})}
        />
      </PopoverContent>
    </Popover>
  );
}
