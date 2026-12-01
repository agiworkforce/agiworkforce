import { describe, expect, it } from 'vitest';
import type { CloudCodeAgentStep, CloudCodeStepChange } from '@agiworkforce/types';
import { codeTurnFileChanges, codeTurnTouchedPaths } from './code-turn-changes';

function step(change: CloudCodeStepChange | null, over: Partial<CloudCodeAgentStep> = {}) {
  return {
    index: 1,
    toolName: 'write_file',
    label: null,
    output: '',
    isError: false,
    ...(change ? { change } : {}),
    ...over,
  } satisfies CloudCodeAgentStep;
}

function change(over: Partial<CloudCodeStepChange>): CloudCodeStepChange {
  return { path: 'a.py', kind: 'wrote', added: 1, removed: null, diff: '', ...over };
}

describe('codeTurnFileChanges', () => {
  it('adds up the steps that touched one file and keeps the first verb', () => {
    const files = codeTurnFileChanges([
      step(change({ kind: 'created', added: 10 })),
      step(change({ kind: 'edited', added: 2, removed: 1 })),
      step(change({ path: 'b.py', added: null })),
    ]);

    expect(files).toEqual([
      { path: 'a.py', kind: 'created', added: 12, removed: 1 },
      { path: 'b.py', kind: 'wrote', added: null, removed: null },
    ]);
  });

  it('calls a file the turn deleted last deleted', () => {
    const files = codeTurnFileChanges([step(change({})), step(change({ kind: 'deleted' }))]);

    expect(files[0]?.kind).toBe('deleted');
  });
});

describe('codeTurnTouchedPaths', () => {
  it('lists what was written or read and skips what failed or was deleted', () => {
    const paths = codeTurnTouchedPaths([
      step(change({})),
      step(change({ path: 'gone.py', kind: 'deleted' })),
      step(change({ path: 'bad.py' }), { isError: true }),
      step(null, { toolName: 'read_file', label: 'read_file src/x.ts' }),
      step(null, { toolName: 'run_command', label: 'ls' }),
    ]);

    expect(paths).toEqual(['a.py', 'src/x.ts']);
  });
});
