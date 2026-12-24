import type { DeveloperSessionTrustMode } from '@agiworkforce/types/protocol';
import { getModelMetadata } from '@shared/config/llm';
import { isAutoModeModelId } from '@agiworkforce/types';
import {
  LOCAL_MODEL_NOT_OFFERED_HEADING,
  LOCAL_MODEL_SETUP_HEADING,
  LOCAL_MODEL_UPGRADE_HEADING,
  localProviderLabel,
  type LocalFailureAction,
  type LocalModelChoice,
  type LocalProviderSetup,
} from './local-code';

/** The maker a row belongs to when no catalog entry names one: a model pulled onto this computer. */
export const DEVICE_MAKER = 'device';

/** The maker key of the account's own routes, which is drawn as the AGI mark. */
export const ACCOUNT_MAKER = 'managed_cloud';

export const CODE_MODELS_COPY = {
  panel: 'Choose a model',
  search: 'Search models',
  makers: 'Model makers',
  models: 'Models',
  favourites: 'Favourites',
  deviceMaker: 'On this computer',
  noMatches: 'No model matches that search.',
  startsNewSession: 'Starts a new session',
  lockedWhileRunning: 'The model can change when this turn ends.',
  autoGuidance: 'Picks a model for each message',
  autoCodingModel: (model: string): string => `Uses ${model} for coding`,
  cloudReasoning: 'In the cloud, each model sets its own reasoning.',
  noReasoning: 'This model has no reasoning levels.',
  signInNeeded: (maker: string): string => `This computer is not signed in to ${maker} yet.`,
  addFavourite: (model: string): string => `Add ${model} to favourites`,
  removeFavourite: (model: string): string => `Remove ${model} from favourites`,
  pick: 'Pick a row',
  move: 'Move',
  changeColumn: 'Change column',
} as const;

/** Where a model runs, in the words every row and the message box say it. */
export const CODE_ROUTE_LABELS: Record<DeveloperSessionTrustMode, string> = {
  managed: 'Cloud',
  byok: 'Your key',
  local: 'Local',
  unknown: 'Unverified',
};

export interface CodeModelRow {
  key: string;
  /** Null on a row that stands for a whole route this computer cannot reach yet. */
  modelId: string | null;
  label: string;
  maker: string;
  makerLabel: string;
  route: DeveloperSessionTrustMode | null;
  hint?: string;
  badge?: string;
  /** Why the row cannot be picked, and the step that changes it. */
  blocked?: { reason: string; offer: LocalFailureAction };
  /** The open session cannot switch to it, so picking it starts another one. */
  startsSession?: boolean;
}

export interface CodeModelMaker {
  key: string;
  label: string;
  ready: boolean;
}

export function modelMaker(modelId: string): { maker: string; makerLabel: string } {
  if (isAutoModeModelId(modelId)) {
    return { maker: ACCOUNT_MAKER, makerLabel: localProviderLabel(ACCOUNT_MAKER) ?? ACCOUNT_MAKER };
  }
  const provider = getModelMetadata(modelId)?.provider;
  return provider
    ? { maker: provider, makerLabel: localProviderLabel(provider) ?? provider }
    : { maker: DEVICE_MAKER, makerLabel: CODE_MODELS_COPY.deviceMaker };
}

function setupReason(setup: LocalProviderSetup): string {
  if (setup.offer?.kind === 'upgrade') return LOCAL_MODEL_UPGRADE_HEADING;
  if (setup.reason === 'plan') return LOCAL_MODEL_NOT_OFFERED_HEADING;
  return setup.offer?.kind === 'copy'
    ? CODE_MODELS_COPY.signInNeeded(setup.label)
    : LOCAL_MODEL_SETUP_HEADING;
}

/** The rows for a session on this computer: what it can run, what needs a new session, then what needs setup. */
export function localModelRows({
  choices,
  elsewhere,
  setups,
  routeOf,
  setupCount,
}: {
  choices: readonly LocalModelChoice[];
  elsewhere: readonly LocalModelChoice[];
  setups: readonly LocalProviderSetup[];
  routeOf: (modelId: string) => DeveloperSessionTrustMode | null;
  setupCount: (setup: LocalProviderSetup) => string;
}): CodeModelRow[] {
  const model = (choice: LocalModelChoice, startsSession: boolean): CodeModelRow => ({
    key: choice.id,
    modelId: choice.id,
    label: choice.label,
    ...modelMaker(choice.id),
    route: routeOf(choice.id),
    ...(isAutoModeModelId(choice.id) ? { hint: CODE_MODELS_COPY.autoGuidance } : {}),
    ...(startsSession ? { hint: CODE_MODELS_COPY.startsNewSession, startsSession: true } : {}),
  });
  return [
    ...choices.map((choice) => model(choice, false)),
    ...elsewhere.map((choice) => model(choice, true)),
    ...setups.map((setup) => ({
      key: `setup:${setup.provider}:${setup.reason}:${setup.offer?.kind ?? 'none'}`,
      modelId: null,
      label: setup.label,
      maker: setup.provider,
      makerLabel: setup.label,
      route: null,
      badge: setupCount(setup),
      blocked: { reason: setupReason(setup), offer: setup.offer },
    })),
  ].sort((a, b) => Number(rowIsAuto(b)) - Number(rowIsAuto(a)));
}

export function rowIsAuto(row: CodeModelRow): boolean {
  return row.modelId !== null && isAutoModeModelId(row.modelId);
}

/** The makers the rows name, in row order. Auto belongs to no maker. */
export function modelMakers(rows: readonly CodeModelRow[]): CodeModelMaker[] {
  const makers = new Map<string, CodeModelMaker>();
  for (const row of rows) {
    if (rowIsAuto(row)) continue;
    const known = makers.get(row.maker);
    if (known) known.ready ||= row.blocked === undefined;
    else {
      makers.set(row.maker, {
        key: row.maker,
        label: row.makerLabel,
        ready: row.blocked === undefined,
      });
    }
  }
  return [...makers.values()];
}

/**
 * The rows one view lists. A search reads every maker. The first view holds
 * Auto, the model in use and the starred ones; until something is starred it
 * holds what the caller suggests, so it is never an empty page.
 */
export function visibleModelRows({
  rows,
  maker,
  query,
  favourites,
  selectedId,
  suggested,
}: {
  rows: readonly CodeModelRow[];
  /** Null for the first view. */
  maker: string | null;
  query: string;
  favourites: readonly string[];
  selectedId: string;
  /** Row keys to show first when nothing is starred. Absent, every row is. */
  suggested?: ReadonlySet<string>;
}): CodeModelRow[] {
  const needle = query.trim().toLowerCase();
  if (needle !== '') {
    return rows.filter((row) => `${row.label} ${row.makerLabel}`.toLowerCase().includes(needle));
  }
  if (maker !== null) return rows.filter((row) => rowIsAuto(row) || row.maker === maker);
  const starred = new Set(favourites);
  const hasStarred = rows.some((row) => row.modelId !== null && starred.has(row.modelId));
  return rows.filter((row) => {
    if (rowIsAuto(row) || row.modelId === selectedId) return true;
    if (hasStarred) return row.modelId !== null && starred.has(row.modelId);
    return suggested === undefined || suggested.has(row.key);
  });
}
