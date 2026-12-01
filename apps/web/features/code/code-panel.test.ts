import { describe, expect, it } from 'vitest';
import {
  agentCommands,
  buildFileTree,
  contextReading,
  sessionOutputPaths,
  sessionRelativePath,
  turnOutputPaths,
} from './code-panel';

function step(index: number, toolName: string, label: string | null, output = '', isError = false) {
  return { index, toolName, label, output, isError };
}

const turn = (steps: ReturnType<typeof step>[], id = 't1') => ({
  id,
  at: '2026-11-30T10:00:00.000Z',
  steps,
});

describe('sessionRelativePath', () => {
  it('turns a sandbox path into a workspace path', () => {
    expect(sessionRelativePath('/home/user/hello.py', '/home/user')).toBe('hello.py');
    expect(sessionRelativePath('/home/user/repo/src/a.ts', '/home/user/repo')).toBe('src/a.ts');
    expect(sessionRelativePath('./notes.md', null)).toBe('notes.md');
    expect(sessionRelativePath('docs/a.md', '/home/user')).toBe('docs/a.md');
  });
});

describe('turnOutputPaths', () => {
  it('lists files the agent wrote or edited, once, and drops deleted or failed ones', () => {
    const paths = turnOutputPaths(
      [
        turn([
          step(1, 'write_file', 'write_file hello.py'),
          step(2, 'run_command', 'python3 hello.py'),
          step(3, 'edit_file', 'edit_file hello.py'),
          step(4, 'write_file', 'write_file tmp.txt'),
          step(5, 'delete_file', 'delete_file tmp.txt'),
          step(6, 'write_file', 'write_file broken.txt', '', true),
          step(7, 'read_file', 'read_file other.txt'),
          step(8, 'write_file', null),
        ]),
      ],
      '/home/user',
    );
    expect(paths).toEqual(['hello.py']);
  });
});

describe('sessionOutputPaths', () => {
  it('adds the changed files of a repository session', () => {
    expect(
      sessionOutputPaths(
        [turn([step(1, 'write_file', 'write_file a.ts')])],
        [
          { path: 'a.ts', state: 'modified' },
          { path: 'b.ts', state: 'added' },
          { path: 'gone.ts', state: 'deleted' },
        ],
        '/home/user/repo',
      ),
    ).toEqual(['a.ts', 'b.ts']);
  });
});

describe('agentCommands', () => {
  it('reads the commands the agent ran with their output and exit code', () => {
    const commands = agentCommands([
      turn([
        step(1, 'write_file', 'write_file hello.py'),
        step(2, 'run_command', 'python3 hello.py', '0\n1\n1\n[exit 0]'),
        step(3, 'run_command', 'false', '[exit 1]'),
        step(4, 'run_command', 'sleep 1', 'partial', true),
        step(5, 'run_command', 'ls', 'a\n[exit unknown]'),
      ]),
    ]);
    expect(commands.map((command) => command.command)).toEqual([
      'python3 hello.py',
      'false',
      'sleep 1',
      'ls',
    ]);
    expect(commands[0]).toMatchObject({ output: '0\n1\n1', exitCode: 0, failed: false });
    expect(commands[1]).toMatchObject({ output: '', exitCode: 1, failed: true });
    expect(commands[2]).toMatchObject({ exitCode: null, failed: true });
    expect(commands[3]).toMatchObject({ output: 'a', exitCode: null, failed: false });
  });
});

describe('contextReading', () => {
  it('reports tokens and a clamped percent', () => {
    const session = { contextInputTokens: 8_000, contextOutputTokens: 2_000 };
    expect(contextReading(session, 100_000)).toEqual({ tokens: 10_000, percent: 10 });
    expect(contextReading(session, 5_000)).toEqual({ tokens: 10_000, percent: 100 });
    expect(contextReading(session, null)).toEqual({ tokens: 10_000, percent: null });
  });
});

describe('buildFileTree', () => {
  it('nests folders first and sorts by name', () => {
    const tree = buildFileTree(['b.txt', 'src/z.ts', 'src/a.ts', 'a.txt', 'b.txt']);
    expect(tree.map((node) => node.name)).toEqual(['src', 'a.txt', 'b.txt']);
    expect(tree[0]?.children?.map((node) => node.path)).toEqual(['src/a.ts', 'src/z.ts']);
  });
});
