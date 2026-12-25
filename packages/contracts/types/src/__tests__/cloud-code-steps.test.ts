import { describe, expect, it } from 'vitest';
import {
  cloudCodeChangeTotals,
  cloudCodeStepKind,
  cloudCodeStepWords,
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

describe('cloudCodeStepWords', () => {
  it('says what a file step did to the file', () => {
    expect(cloudCodeStepWords(WRITE)).toMatchObject({
      verb: 'Wrote',
      text: 'hello.py',
      isLiteral: true,
    });
    expect(
      cloudCodeStepWords(step({ toolName: 'write_file', change: change({ kind: 'created' }) })),
    ).toMatchObject({ verb: 'Created', text: 'hello.py' });
  });

  it('gives a command its first line, done and still running', () => {
    expect(cloudCodeStepWords(step({ label: 'make\nmake test' }))).toEqual({
      verb: 'Ran',
      doing: 'Running',
      text: 'make',
      isLiteral: true,
    });
    expect(cloudCodeStepWords(step({ label: null }))).toMatchObject({
      verb: 'Ran',
      text: 'a command',
      isLiteral: false,
    });
  });

  it('reads the cloud agent and the CLI the same, whether or not the label repeats the tool', () => {
    expect(cloudCodeStepWords(step({ toolName: 'read_file', label: 'read_file a/b.ts' }))).toEqual(
      cloudCodeStepWords(step({ toolName: 'read_file', label: 'a/b.ts' })),
    );
    expect(cloudCodeStepWords(step({ toolName: 'grep_files', label: 'retry' }))).toMatchObject({
      verb: 'Searched',
      text: 'retry',
    });
    expect(cloudCodeStepWords(step({ toolName: 'list_directory', label: 'src' }))).toMatchObject({
      verb: 'Listed',
      text: 'src',
    });
  });

  it('keeps the name of a tool it does not know and gives it no verb', () => {
    expect(cloudCodeStepWords(step({ toolName: 'lsp_diagnostics' }))).toEqual({
      verb: null,
      doing: null,
      text: 'lsp_diagnostics',
      isLiteral: true,
    });
    expect(
      cloudCodeStepWords(step({ toolName: 'lsp_diagnostics', label: 'Running lsp diagnostics' })),
    ).toMatchObject({ verb: null, text: 'lsp_diagnostics' });
  });
});

describe('cloudCodeTurnSummary', () => {
  it('folds a write and a command into one line', () => {
    expect(cloudCodeTurnSummary([WRITE, RUN])).toBe('Wrote hello.py, ran a command');
  });

  it('counts what was looked up on the web apart from the files', () => {
    expect(
      cloudCodeTurnSummary([
        step({ toolName: 'grep_files', label: 'retry' }),
        step({ toolName: 'web_search', label: 'backoff' }),
      ]),
    ).toBe('Looked at a file, looked on the web');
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
