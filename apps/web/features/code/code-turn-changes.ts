import {
  cloudCodeStepKind,
  type CloudCodeAgentStep,
  type CloudCodeChangeKind,
} from '@agiworkforce/types';

export interface CodeTurnFileChange {
  path: string;
  kind: CloudCodeChangeKind;
  /** Null when no step of the turn reported a count for this file. */
  added: number | null;
  removed: number | null;
}

function sum(known: number | null, next: number | null): number | null {
  return next === null ? known : (known ?? 0) + next;
}

/**
 * What a turn did to each file, one entry per path in the order it was first
 * touched. A file the turn deleted last is a deleted file whatever came before;
 * otherwise it keeps the verb of the first step that touched it.
 */
export function codeTurnFileChanges(steps: readonly CloudCodeAgentStep[]): CodeTurnFileChange[] {
  const byPath = new Map<string, CodeTurnFileChange>();
  for (const { change } of steps) {
    if (!change) continue;
    const known = byPath.get(change.path);
    if (!known) {
      byPath.set(change.path, {
        path: change.path,
        kind: change.kind,
        added: change.added,
        removed: change.removed,
      });
      continue;
    }
    byPath.set(change.path, {
      path: change.path,
      kind:
        change.kind === 'deleted' ? 'deleted' : known.kind === 'deleted' ? change.kind : known.kind,
      added: sum(known.added, change.added),
      removed: sum(known.removed, change.removed),
    });
  }
  return [...byPath.values()];
}

/**
 * The files a turn really touched: the ones it wrote or changed and the ones it
 * read. A reply links a mention only to one of these, so a link always opens a
 * file that is there.
 */
export function codeTurnTouchedPaths(steps: readonly CloudCodeAgentStep[]): string[] {
  const paths = new Set<string>();
  for (const step of steps) {
    if (step.isError) continue;
    if (step.change) {
      if (step.change.kind !== 'deleted') paths.add(step.change.path);
      continue;
    }
    if (cloudCodeStepKind(step.toolName) !== 'read') continue;
    const prefix = `${step.toolName} `;
    if (step.label?.startsWith(prefix)) paths.add(step.label.slice(prefix.length));
  }
  return [...paths];
}
