'use client';

/**
 * The chat runs and coding turns our servers work on for this account that this
 * browser started or followed. They go on when the page that showed them is gone,
 * so they are kept for the next page, and one page at a time looks after each.
 */
export interface ServerTurn {
  kind: 'chat' | 'code';
  /** The conversation, or the coding session. */
  id: string;
  /** The run, or the turn of the session. Missing until the server has named it. */
  runId?: string;
  /** The send that asks for the run, which is what the server knows the run by from the start. */
  requestId?: string;
  /** The run was waiting, and an answer to go on is on its way to it. */
  resumed?: boolean;
  /** What showed the turn saw it end, and the server has not said so yet. */
  ended?: boolean;
  since: number;
}

interface KnownTurn extends ServerTurn {
  /** What on this page shows the turn and can stop it. */
  owners: Set<object>;
  /** Whether this page looks after the turn once nothing on it shows the turn. */
  held: boolean;
  /** The run the chat had when a new send took its place, until the server says that one runs. */
  displaced?: ServerTurn;
  release: () => void;
}

/** `agi.` matches APP_STORAGE_KEY_PATTERNS in authentication-store.ts, so signing out removes it. */
const STORAGE_KEY = 'agi.server-turns';
const MAX_STORED_TURNS = 50;

const known = new Map<string, KnownTurn>();
const listeners = new Set<() => void>();
const goneListeners = new Set<(turn: ServerTurn) => void>();
let account: string | null = null;
let ready = false;
let stopTurn: ((turn: ServerTurn) => void) | null = null;

function keyOf({ kind, id }: Pick<ServerTurn, 'kind' | 'id'>): string {
  return `${kind}:${id}`;
}

function changed(): void {
  for (const listener of [...listeners]) listener();
}

function isServerTurn(value: unknown): value is ServerTurn {
  const turn = value as Partial<ServerTurn> | null;
  return (
    typeof turn === 'object' &&
    turn !== null &&
    (turn.kind === 'chat' || turn.kind === 'code') &&
    typeof turn.id === 'string' &&
    typeof turn.since === 'number' &&
    (turn.runId === undefined || typeof turn.runId === 'string') &&
    (turn.requestId === undefined || typeof turn.requestId === 'string')
  );
}

/** Whether two records of one chat or session are of the same run, not of one sent after it. */
function isSameTurn(one: ServerTurn, other: ServerTurn): boolean {
  return one.since === other.since && (!one.runId || !other.runId || one.runId === other.runId);
}

// Read and written whole on every call: the windows share the entry, and a copy
// held in memory would write over what another window added.
function readStored(): Map<string, ServerTurn> {
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as {
      account?: unknown;
      turns?: unknown;
    } | null;
    if (!account || stored?.account !== account || !Array.isArray(stored.turns)) return new Map();
    return new Map(stored.turns.filter(isServerTurn).map((turn) => [keyOf(turn), turn]));
  } catch {
    return new Map();
  }
}

function writeStored(turns: ReadonlyMap<string, ServerTurn>): void {
  try {
    if (turns.size === 0) window.localStorage.removeItem(STORAGE_KEY);
    else {
      const kept = [...turns.values()].slice(-MAX_STORED_TURNS);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ account, turns: kept }));
    }
  } catch {
    // Storage that refuses the write keeps the turn for this page only.
  }
}

function recordOf({ kind, id, runId, requestId, resumed, ended, since }: ServerTurn): ServerTurn {
  return {
    kind,
    id,
    since,
    ...(runId ? { runId } : {}),
    ...(requestId ? { requestId } : {}),
    ...(resumed ? { resumed } : {}),
    ...(ended ? { ended } : {}),
  };
}

function store(turn: ServerTurn): void {
  if (!account) return;
  const turns = readStored();
  const key = keyOf(turn);
  turns.delete(key);
  turns.set(key, recordOf(turn));
  writeStored(turns);
}

/** Forgets the stored turn, unless another window has sent again in the same chat since. */
function unstore(turn: ServerTurn): void {
  const turns = readStored();
  const stored = turns.get(keyOf(turn));
  if (!stored || !isSameTurn(stored, turn)) return;
  turns.delete(keyOf(turn));
  writeStored(turns);
}

/** Takes over what another window wrote about a turn nothing on this page shows. */
function refresh(turn: KnownTurn, { runId, requestId, resumed, ended, since }: ServerTurn): void {
  Object.assign(turn, { runId, requestId, resumed, ended, since });
}

/** Goes back to the run a send did not replace after all. False when it took no run's place. */
function bringBackDisplaced(turn: KnownTurn): boolean {
  const { displaced } = turn;
  if (!displaced) return false;
  delete turn.displaced;
  refresh(turn, displaced);
  store(turn);
  return true;
}

function drop(key: string): void {
  const turn = known.get(key);
  if (!turn) return;
  known.delete(key);
  turn.release();
}

/** Another window settled the turn, so whatever this page still shows of it is out of date. */
function dropSettledElsewhere(key: string): void {
  const turn = known.get(key);
  drop(key);
  if (!turn || turn.ended) return;
  for (const listener of [...goneListeners]) listener(turn);
}

/**
 * Takes the turn for this page, now or once the page that has it is gone. A page
 * that loads or closes loses its locks, which is what hands its turns on.
 * Resolves when it is known whether another page has the turn.
 */
function hold(turn: KnownTurn): Promise<void> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  const key = keyOf(turn);
  const take = (): void => {
    if (known.get(key) !== turn) return;
    turn.held = true;
    const stored = readStored().get(key);
    if (turn.owners.size > 0) {
      if (!stored) store(turn);
    } else if (stored) refresh(turn, stored);
    else dropSettledElsewhere(key);
    changed();
  };
  if (!locks) {
    take();
    return Promise.resolve();
  }
  const name = `${STORAGE_KEY}:${key}`;
  const queue = new AbortController();
  const released = new Promise<void>((resolve) => {
    turn.release = () => {
      queue.abort();
      resolve();
    };
  });
  return new Promise((answered) => {
    const wait = (): void => {
      if (queue.signal.aborted) return;
      locks
        .request(name, { signal: queue.signal }, () => {
          take();
          return released;
        })
        .catch(() => undefined);
    };
    locks
      .request(name, { ifAvailable: true }, (lock) => {
        if (lock) take();
        answered();
        return lock ? released : undefined;
      })
      .then(() => {
        if (!turn.held) wait();
      })
      .catch(() => answered());
  });
}

function adopt(turn: ServerTurn, owner?: object): Promise<void> {
  const entry: KnownTurn = {
    ...turn,
    owners: new Set(owner ? [owner] : []),
    held: false,
    release: () => undefined,
  };
  known.set(keyOf(turn), entry);
  if (!account) return Promise.resolve();
  if (owner) store(entry);
  return hold(entry);
}

function onStored(event: StorageEvent): void {
  if (event.key !== null && event.key !== STORAGE_KEY) return;
  const stored = readStored();
  for (const [key, turn] of [...known]) {
    if (turn.owners.size > 0) continue;
    const written = stored.get(key);
    if (written) refresh(turn, written);
    else dropSettledElsewhere(key);
  }
  for (const [key, turn] of stored) {
    if (!known.has(key)) void adopt(turn);
  }
  changed();
}

/** Opens the turns of an account, or of nobody. Until then no page can say that nothing works. */
export async function openServerTurns(accountId: string | null): Promise<void> {
  account = accountId;
  if (accountId) {
    window.addEventListener('storage', onStored);
    const answers: Promise<void>[] = [];
    for (const turn of known.values()) {
      store(turn);
      answers.push(hold(turn));
    }
    for (const [key, turn] of readStored()) {
      if (!known.has(key)) answers.push(adopt(turn));
    }
    await Promise.all(answers);
    if (account !== accountId) return;
  }
  ready = true;
  changed();
}

/** Lets go of the account's turns and leaves them stored for the next page. */
export function closeServerTurns(): void {
  if (typeof window !== 'undefined') window.removeEventListener('storage', onStored);
  account = null;
  ready = false;
  for (const key of [...known.keys()]) drop(key);
  changed();
}

export function serverTurnsReady(): boolean {
  return ready;
}

/** Whether this page looks after server turns at all, which only the desktop shell asks for. */
export function serverTurnsOpen(): boolean {
  return account !== null;
}

/** Something on this page shows the turn and stops it itself. */
export function attendServerTurn(turn: Omit<ServerTurn, 'since' | 'ended'>, owner: object): void {
  const entry = known.get(keyOf(turn));
  if (!entry) {
    void adopt({ ...turn, since: Date.now() }, owner);
    changed();
    return;
  }
  if (!turn.runId || turn.resumed || (entry.runId && entry.runId !== turn.runId)) {
    if (!turn.runId && entry.runId && !entry.ended) entry.displaced = recordOf(entry);
    entry.since = Math.max(Date.now(), entry.since + 1);
    delete entry.runId;
    delete entry.requestId;
  }
  if (turn.runId) {
    entry.runId = turn.runId;
    delete entry.displaced;
  }
  if (turn.requestId) entry.requestId = turn.requestId;
  entry.resumed = turn.resumed === true;
  entry.owners.add(owner);
  entry.ended = false;
  store(entry);
  changed();
}

/**
 * What showed the turn is gone, or saw it end. Our servers have the last word on
 * that, except where they already answered that they run nothing for it.
 */
export function leaveServerTurn(
  turn: Pick<ServerTurn, 'kind' | 'id'>,
  owner: object,
  { sawEnd, ranNothing = false }: { sawEnd: boolean; ranNothing?: boolean },
): void {
  const key = keyOf(turn);
  const entry = known.get(key);
  if (!entry?.owners.delete(owner) || entry.owners.size > 0) return;
  if (!account) drop(key);
  else if (ranNothing) {
    if (!bringBackDisplaced(entry)) {
      unstore(entry);
      drop(key);
    }
  } else if (sawEnd) {
    entry.ended = true;
    const stored = readStored().get(key);
    if (stored && isSameTurn(stored, entry)) store(entry);
  }
  changed();
}

/**
 * Whether the server still works on a turn nothing on this page shows, looked after
 * here or by another window. Its end is heard of here either way.
 */
export function isLeftOnServer(turn: Pick<ServerTurn, 'kind' | 'id'>): boolean {
  const entry = known.get(keyOf(turn));
  return account !== null && entry !== undefined && entry.owners.size === 0 && !entry.ended;
}

/** The turns only this page looks after. */
export function unattendedServerTurns(): (ServerTurn & { running: boolean })[] {
  return [...known.values()]
    .filter((turn) => turn.held && turn.owners.size === 0)
    .map((turn) => ({ ...recordOf(turn), running: !turn.ended }));
}

export function isUnattendedServerTurn({ kind, id, since }: ServerTurn): boolean {
  const entry = known.get(keyOf({ kind, id }));
  return entry !== undefined && entry.held && entry.owners.size === 0 && entry.since === since;
}

export function confirmServerTurnRunning(turn: ServerTurn, runId?: string): void {
  const entry = known.get(keyOf(turn));
  if (!entry || entry.since !== turn.since) return;
  if ((!runId || entry.runId === runId) && !entry.ended) return;
  if (runId) {
    entry.runId = runId;
    delete entry.displaced;
  }
  entry.ended = false;
  const stored = readStored().get(keyOf(turn));
  if (!stored || isSameTurn(stored, entry)) store(entry);
  changed();
}

/** The turn is over. Gives the earlier run of the chat that goes on instead, when there is one. */
export function settleServerTurn(turn: ServerTurn): ServerTurn | null {
  const key = keyOf(turn);
  const entry = known.get(key);
  if (entry?.since !== turn.since) return null;
  const earlier = bringBackDisplaced(entry) ? recordOf(entry) : null;
  if (!earlier) {
    unstore(turn);
    drop(key);
  }
  changed();
  return earlier;
}

/** Stops a turn nothing on this page shows. False when this page does not look after it. */
export function stopServerTurn({ kind, id }: Pick<ServerTurn, 'kind' | 'id'>): boolean {
  const entry = known.get(keyOf({ kind, id }));
  if (!stopTurn || !entry?.held || entry.owners.size > 0) return false;
  stopTurn(entry);
  return true;
}

export function onStopServerTurn(stop: (turn: ServerTurn) => void): () => void {
  stopTurn = stop;
  return () => {
    if (stopTurn === stop) stopTurn = null;
  };
}

export function onServerTurnsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Hears of a turn this page showed last that another window found to have ended. */
export function onServerTurnGone(listener: (turn: ServerTurn) => void): () => void {
  goneListeners.add(listener);
  return () => {
    goneListeners.delete(listener);
  };
}
