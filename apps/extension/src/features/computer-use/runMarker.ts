import { COMPUTER_USE_RUN_ID_PATTERN } from './runOwnership';

export const COMPUTER_USE_RUN_MARKER_KEY = 'agi_cu_run_in_progress';
export const WORKER_RESTARTED_REASON = 'worker_restarted';
const MAX_MARKED_TABS = 64;

export interface ComputerUseRunMarker {
  runId: string;
  runGeneration: number;
  tabIds: number[];
  groupedTabId?: number;
}

export interface RunMarkerStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface LostRunCleanup {
  stopInputWatch(tabId: number): Promise<unknown>;
  detachDebugger(tabId: number): Promise<unknown>;
  ungroupTab(tabId: number): Promise<unknown>;
  announce(marker: ComputerUseRunMarker): void;
}

function sessionArea(): RunMarkerStorage {
  return {
    get: (key) => chrome.storage.session.get(key) as Promise<Record<string, unknown>>,
    set: (items) => chrome.storage.session.set(items),
    remove: (key) => chrome.storage.session.remove(key),
  };
}

let queue: Promise<unknown> = Promise.resolve();

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => undefined);
  return next;
}

function isTabId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function parseComputerUseRunMarker(value: unknown): ComputerUseRunMarker | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  const runId = candidate['runId'];
  const runGeneration = candidate['runGeneration'];
  const tabIds = candidate['tabIds'];
  const groupedTabId = candidate['groupedTabId'];
  if (typeof runId !== 'string' || !COMPUTER_USE_RUN_ID_PATTERN.test(runId)) return null;
  if (typeof runGeneration !== 'number' || !Number.isSafeInteger(runGeneration)) return null;
  if (!Array.isArray(tabIds) || tabIds.length === 0 || !tabIds.every(isTabId)) return null;
  return {
    runId,
    runGeneration,
    tabIds: [...new Set(tabIds)].slice(0, MAX_MARKED_TABS),
    ...(isTabId(groupedTabId) ? { groupedTabId } : {}),
  };
}

/** Parallel tasks each keep one entry; the oldest falls off past this many. */
const MAX_MARKED_RUNS = 8;

/** The stored runs: the current `{ runs: [...] }` list, or a single marker written by an earlier build. */
function parseMarkers(value: unknown): ComputerUseRunMarker[] {
  if (value && typeof value === 'object' && !Array.isArray(value) && 'runs' in value) {
    const runs = (value as { runs?: unknown }).runs;
    if (!Array.isArray(runs)) return [];
    const parsed: ComputerUseRunMarker[] = [];
    for (const entry of runs) {
      const marker = parseComputerUseRunMarker(entry);
      if (marker && !parsed.some((existing) => existing.runId === marker.runId))
        parsed.push(marker);
    }
    return parsed.slice(-MAX_MARKED_RUNS);
  }
  const legacy = parseComputerUseRunMarker(value);
  return legacy ? [legacy] : [];
}

async function readMarkers(storage: RunMarkerStorage): Promise<ComputerUseRunMarker[]> {
  const stored = await storage.get(COMPUTER_USE_RUN_MARKER_KEY);
  return parseMarkers(stored?.[COMPUTER_USE_RUN_MARKER_KEY]);
}

async function writeMarkers(
  storage: RunMarkerStorage,
  runs: readonly ComputerUseRunMarker[],
): Promise<void> {
  if (runs.length === 0) await storage.remove(COMPUTER_USE_RUN_MARKER_KEY);
  else await storage.set({ [COMPUTER_USE_RUN_MARKER_KEY]: { runs: runs.slice(-MAX_MARKED_RUNS) } });
}

export function markComputerUseRunStarted(
  marker: ComputerUseRunMarker,
  storage: RunMarkerStorage = sessionArea(),
): Promise<void> {
  return serialized(async () => {
    const others = (await readMarkers(storage)).filter((run) => run.runId !== marker.runId);
    await writeMarkers(storage, [...others, marker]);
  });
}

export function markComputerUseRunTab(
  runId: string,
  tabId: number,
  grouped = false,
  storage: RunMarkerStorage = sessionArea(),
): Promise<void> {
  return serialized(async () => {
    if (!isTabId(tabId)) return;
    const runs = await readMarkers(storage);
    const index = runs.findIndex((run) => run.runId === runId);
    if (index < 0) return;
    const marker = runs[index]!;
    runs[index] = {
      ...marker,
      tabIds: [...new Set([...marker.tabIds, tabId])].slice(0, MAX_MARKED_TABS),
      ...(grouped ? { groupedTabId: tabId } : {}),
    };
    await writeMarkers(storage, runs);
  });
}

export function markComputerUseRunEnded(
  runId: string,
  storage: RunMarkerStorage = sessionArea(),
): Promise<void> {
  return serialized(async () => {
    const runs = await readMarkers(storage);
    if (!runs.some((run) => run.runId === runId)) return;
    await writeMarkers(
      storage,
      runs.filter((run) => run.runId !== runId),
    );
  });
}

/**
 * Markers found when the worker starts belong to runs that died with the previous worker: no run
 * survives its worker. Each run's tabs are released and its panel is told at once instead of
 * waiting on a watchdog.
 */
export function recoverLostComputerUseRun(
  cleanup: LostRunCleanup,
  storage: RunMarkerStorage = sessionArea(),
): Promise<ComputerUseRunMarker[]> {
  return serialized(async () => {
    const stored = await storage.get(COMPUTER_USE_RUN_MARKER_KEY);
    if (stored?.[COMPUTER_USE_RUN_MARKER_KEY] === undefined) return [];
    await storage.remove(COMPUTER_USE_RUN_MARKER_KEY);
    const markers = parseMarkers(stored[COMPUTER_USE_RUN_MARKER_KEY]);
    const attempt = (step: () => Promise<unknown>): Promise<unknown> =>
      Promise.resolve().then(step);
    for (const marker of markers) {
      const { groupedTabId } = marker;
      await Promise.allSettled([
        ...marker.tabIds.flatMap((tabId) => [
          attempt(() => cleanup.stopInputWatch(tabId)),
          attempt(() => cleanup.detachDebugger(tabId)),
        ]),
        ...(groupedTabId === undefined ? [] : [attempt(() => cleanup.ungroupTab(groupedTabId))]),
      ]);
      cleanup.announce(marker);
    }
    return markers;
  });
}
