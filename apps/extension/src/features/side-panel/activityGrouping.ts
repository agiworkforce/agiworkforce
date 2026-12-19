import type { AgentActivityEntry } from '@agiworkforce/client-runtime';

/**
 * A run that searched the web twenty times used to list twenty rows with the same
 * title, which tells the reader nothing. Consecutive finished steps that share a
 * title are shown as one row that counts them and, for searches, lists what was
 * searched. The shared web timeline keeps its own rows; this only shapes the panel.
 */
export type ActivityItem =
  | { readonly kind: 'entry'; readonly entry: AgentActivityEntry }
  | {
      readonly kind: 'group';
      readonly entries: readonly AgentActivityEntry[];
      readonly summary: string;
      readonly count: number;
      readonly queries: readonly string[];
      readonly search: boolean;
    };

const MAX_QUERY_CHARS = 120;

const PAST: ReadonlyMap<string, string> = new Map([
  ['Searching', 'Searched'],
  ['Reading', 'Read'],
  ['Fetching', 'Read'],
  ['Opening', 'Opened'],
  ['Looking', 'Looked'],
  ['Browsing', 'Browsed'],
  ['Checking', 'Checked'],
]);

/** "Searching the web" becomes "Searched the web" once the step has finished. */
export function finishedSummary(summary: string): string {
  const [first = '', ...rest] = summary.split(' ');
  const past = PAST.get(first);
  return past ? [past, ...rest].join(' ') : summary;
}

type Step = Extract<AgentActivityEntry, { kind: 'tool' | 'progress' }>;

function isStep(entry: AgentActivityEntry): entry is Step {
  return (entry.kind === 'tool' || entry.kind === 'progress') && entry.summary.trim().length > 0;
}

/** What a search tool step searched for, when the run said. */
export function searchQuery(entry: AgentActivityEntry): string | undefined {
  if (entry.kind !== 'tool' || entry.category !== 'web-search') return undefined;
  const input = entry.input;
  const fromInput =
    input !== null && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)['query']
      : undefined;
  const raw = typeof fromInput === 'string' ? fromInput : entry.query;
  const query = raw?.replace(/\s+/gu, ' ').trim();
  if (!query) return undefined;
  return query.length > MAX_QUERY_CHARS ? `${query.slice(0, MAX_QUERY_CHARS - 1)}…` : query;
}

/** How long a finished step took, when its own timestamps say. */
export function stepDurationMs(entry: AgentActivityEntry): number | undefined {
  if (entry.kind === 'tool' && entry.elapsedMs !== undefined) return entry.elapsedMs;
  if ((entry.kind === 'tool' || entry.kind === 'progress') && entry.completedAtMs !== undefined)
    return Math.max(0, entry.completedAtMs - entry.startedAtMs);
  return undefined;
}

export function groupRepeatedSteps(entries: readonly AgentActivityEntry[]): ActivityItem[] {
  const items: ActivityItem[] = [];
  let index = 0;
  while (index < entries.length) {
    const first = entries[index]!;
    let end = index + 1;
    if (isStep(first) && first.status === 'completed') {
      while (end < entries.length) {
        const next = entries[end]!;
        if (!isStep(next) || next.status !== 'completed' || next.summary !== first.summary) break;
        end += 1;
      }
    }
    if (end - index < 2) {
      items.push({ kind: 'entry', entry: first });
    } else {
      const run = entries.slice(index, end);
      const tools = run.filter((entry) => entry.kind === 'tool');
      const queries = tools
        .map(searchQuery)
        .filter((query): query is string => query !== undefined);
      items.push({
        kind: 'group',
        entries: run,
        summary: isStep(first) ? first.summary : '',
        count: tools.length > 0 ? tools.length : run.length,
        queries,
        search: tools.some((entry) => entry.kind === 'tool' && entry.category === 'web-search'),
      });
    }
    index = end;
  }
  return items;
}
