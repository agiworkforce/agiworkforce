import { DOC_PLATFORM_LABELS, type DocPlatform } from '@/lib/support/doc-metadata';

export interface ReleaseEntry {
  date: string;
  headline: string;
  body: readonly string[];
  surfaces: readonly DocPlatform[];
}

export interface ReleaseGroup {
  /** The app the lines name, or null where a line speaks of the whole release. */
  label: string | null;
  surfaces: readonly DocPlatform[];
  lines: readonly string[];
}

const API_LABEL = 'API';
const LINE = /^([^:]+): (.+)$/u;
const MONTH_KEY = /^\d{4}-\d{2}/u;
const SPAN = /^(\d{4}-\d{2}) to (\d{4}-\d{2})$/u;

const SURFACE_BY_LABEL = new Map<string, DocPlatform>([
  ...Object.entries(DOC_PLATFORM_LABELS).map(
    ([surface, label]) => [label, surface as DocPlatform] as const,
  ),
  [API_LABEL, 'web'],
]);

/** The lines of a release under the app each one names, in the order the apps first appear. */
export function releaseGroups(entry: ReleaseEntry): readonly ReleaseGroup[] {
  const groups = new Map<string | null, { surfaces: readonly DocPlatform[]; lines: string[] }>();
  for (const line of entry.body) {
    const [, name = '', rest = ''] = LINE.exec(line) ?? [];
    const surface = SURFACE_BY_LABEL.get(name);
    const label = surface ? name : null;
    const group = groups.get(label) ?? {
      surfaces: surface ? [surface] : entry.surfaces,
      lines: [],
    };
    group.lines.push(surface ? rest : line);
    groups.set(label, group);
  }
  return [...groups].map(([label, group]) => ({ label, ...group }));
}

/** Every app a release has something to say about. */
export function releaseSurfaces(entry: ReleaseEntry): readonly DocPlatform[] {
  return [...new Set(releaseGroups(entry).flatMap((group) => group.surfaces))];
}

const monthName = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const nameOf = (key: string) => monthName.format(new Date(`${key}-01T00:00:00Z`));

export interface Month<Entry> {
  key: string;
  name: string;
  entries: readonly Entry[];
}

/** Dated entries under the month they fall in, in the order given; one that spans months stands by itself. */
export function byMonth<Entry extends { date: string }>(
  entries: readonly Entry[],
): readonly Month<Entry>[] {
  const months = new Map<string, { name: string; entries: Entry[] }>();
  for (const entry of entries) {
    const [, from, to] = SPAN.exec(entry.date) ?? [];
    const key = from && to ? `${from}-to-${to}` : (MONTH_KEY.exec(entry.date)?.[0] ?? entry.date);
    const month = months.get(key) ?? {
      name: from && to ? `${nameOf(from)} to ${nameOf(to)}` : nameOf(key),
      entries: [],
    };
    month.entries.push(entry);
    months.set(key, month);
  }
  return [...months].map(([key, month]) => ({ key, ...month }));
}
