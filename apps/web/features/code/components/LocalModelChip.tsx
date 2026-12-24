'use client';

import type { DeveloperSessionTrustMode } from '@agiworkforce/types/protocol';
import { useModelFavourites } from '@features/chat/lib/use-model-favourites';
import { helpArticlePath } from '@/lib/support/help-paths';
import { localModelRows, modelMaker } from '../code-models';
import {
  LOCAL_CODE_COPY,
  LOCAL_MODELS_HELP_ARTICLE,
  localModelLabel,
  localModelSetupCount,
  type LocalModelChoice,
  type LocalProviderSetup,
} from '../local-code';
import { CodeModelPanel, type CodeReasoningChoice } from './CodeModelPanel';

const ADD_LOCAL_MODEL = {
  label: LOCAL_CODE_COPY.setUpLocalModel,
  href: helpArticlePath(LOCAL_MODELS_HELP_ARTICLE),
};

export interface LocalModelChipProps {
  choices: LocalModelChoice[];
  setups: LocalProviderSetup[];
  /** Models only a new session can run, offered as that rather than as a choice. */
  elsewhere?: LocalModelChoice[];
  selected: string;
  unreachable: boolean;
  /** The boundary a turn on a model crosses, or null when the host does not say. */
  routeOf: (modelId: string) => DeveloperSessionTrustMode | null;
  /** Null where the shell cannot take a reasoning level. */
  reasoning: CodeReasoningChoice | null;
  /** A turn is running, so the model waits for it to end. */
  modelLocked: boolean;
  disabled?: boolean;
  onSelect: (modelId: string) => void;
  onNewSession?: (modelId: string) => void;
}

/** The model, its reasoning and where it runs, for a session on this computer. */
export function LocalModelChip({
  choices,
  setups,
  elsewhere = [],
  selected,
  unreachable,
  routeOf,
  reasoning,
  modelLocked,
  disabled = false,
  onSelect,
  onNewSession,
}: LocalModelChipProps) {
  const { favouriteModelIds, toggleFavourite } = useModelFavourites();
  return (
    <CodeModelPanel
      rows={localModelRows({
        choices,
        elsewhere: onNewSession === undefined ? [] : elsewhere,
        setups,
        routeOf,
        setupCount: localModelSetupCount,
      })}
      selectedId={selected}
      current={{
        label: localModelLabel(selected) ?? LOCAL_CODE_COPY.chooseModel,
        maker: modelMaker(selected).maker,
      }}
      favourites={favouriteModelIds}
      onToggleFavourite={toggleFavourite}
      onSelect={onSelect}
      onStartSession={onNewSession}
      reasoning={reasoning}
      warning={unreachable}
      modelLocked={modelLocked}
      disabled={disabled}
      add={ADD_LOCAL_MODEL}
    />
  );
}
