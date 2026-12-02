import { describe, expect, it } from 'vitest';
import {
  cloudCodeChangeTotals,
  cloudCodeStepKind,
  cloudCodeStepSentence,
  cloudCodeTurnSummary,
  type CloudCodeAgentStep,
  type CloudCodeStepChange,
} from '../index';

function change(over: Partial<CloudCodeStepChange> = {}): CloudCodeStepChange {
  return { path: 'hello.py', kind: 'wrote', added: 12, removed: null, diff: '', ...over };
}

function step(over: Partial<CloudCodeAgentStep> = {}): CloudCodeAgentStep {
  return { index: 1, toolName: 'run_command', label: null, output: '', isError: false, ...over };
}

const WRITE = step({
  toolName: 'write_file',
  label: 'write_file hello.py',
  output: 'Wrote /home/user/hello.py',
  change: change(),
});
const RUN = step({
  index: 2,
  label: 'python3 hello.py',
  output: '0\n1\n1\n[exit 0]',
});

describe('cloudCodeStepKind', () => {
  it('names the tools the agent runs and none it does not', () => {
    expect(cloudCodeStepKind('write_file')).toBe('write');
    expect(cloudCodeStepKind('run_command')).toBe('command');
    expect(cloudCodeStepKind('execute_code')).toBe('command');
    expect(cloudCodeStepKind('shell')).toBeNull();
  });
});

describe('cloudCodeStepSentence', () => {
  it('says what a file step did to the file', () => {
    expect(cloudCodeStepSentence(WRITE)).toBe('Wrote hello.py');
    expect(
      cloudCodeStepSentence(step({ toolName: 'write_file', change: change({ kind: 'created' }) })),
    ).toBe('Created hello.py');
  });

  it('says a command showed its output only when it printed something', () => {
    expect(cloudCodeStepSentence(RUN)).toBe('Ran python3 hello.py and showed its output');
    expect(cloudCodeStepSentence(step({ label: 'mkdir out', output: '[exit 0]' }))).toBe(
      'Ran mkdir out',
    );
  });

  it('says a failed command failed', () => {
    expect(
      cloudCodeStepSentence(step({ label: 'make', output: 'oops\n[exit 2]', isError: true })),
    ).toBe('Ran make, which failed');
  });

  it('names a read and falls through for a tool it does not know', () => {
    expect(cloudCodeStepSentence(step({ toolName: 'read_file', label: 'read_file a/b.ts' }))).toBe(
      'Read a/b.ts',
    );
    expect(cloudCodeStepSentence(step({ toolName: 'apply_patch' }))).toBeNull();
  });
});

describe('cloudCodeTurnSummary', () => {
  it('folds a write and a command into one line', () => {
    expect(cloudCodeTurnSummary([WRITE, RUN])).toBe('Wrote hello.py, ran a command');
  });

  it('counts commands and names at most two files', () => {
    const second = step({
      index: 3,
      toolName: 'edit_file',
      label: 'edit_file b.py',
      change: change({ path: 'b.py', kind: 'edited', added: 1, removed: 1 }),
    });
    expect(cloudCodeTurnSummary([WRITE, second, RUN, { ...RUN, index: 4 }])).toBe(
      'Changed hello.py and b.py, ran 2 commands',
    );
    const third = { ...second, index: 5, change: change({ path: 'c.py', kind: 'edited' }) };
    expect(cloudCodeTurnSummary([WRITE, second, third])).toBe('Changed 3 files');
  });

  it('is null for no steps and counts a tool it does not know', () => {
    expect(cloudCodeTurnSummary([])).toBeNull();
    expect(cloudCodeTurnSummary([step({ toolName: 'apply_patch' })])).toBe('Used a tool');
  });
});

describe('cloudCodeChangeTotals', () => {
  it('adds the lines of every changed file and ignores a count nobody reported', () => {
    const edit = step({
      change: change({ path: 'b.py', kind: 'edited', added: 3, removed: 2 }),
    });
    const unknown = step({ change: change({ path: 'c.py', added: null }) });
    expect(cloudCodeChangeTotals([WRITE, edit, unknown, RUN])).toEqual({
      files: 3,
      added: 15,
      removed: 2,
    });
  });
});
