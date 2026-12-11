import { describe, expect, it } from 'vitest';
import {
  parseCliApprovalHistory,
  readableApprovalTarget,
  readCliApprovalHistory,
} from '../features/permissions/cliApprovalHistory';

const OUTPUT = [
  '2026-12-10T09:05:00Z  denied (user denied)  run_command  npm test',
  '2026-12-10T09:00:00Z  approved  edit_file  src/tasks.js',
  '2026-12-10T08:00:00Z  blocked by rule  run_command  rm -rf build',
  'not a decision line',
].join('\n');

describe('parseCliApprovalHistory', () => {
  it('reads the decisions the CLI prints, newest first, and skips anything else', () => {
    expect(parseCliApprovalHistory(OUTPUT)).toEqual([
      {
        timestamp: '2026-12-10T09:05:00Z',
        decision: 'denied',
        reason: 'user denied',
        toolName: 'run_command',
        target: 'npm test',
      },
      {
        timestamp: '2026-12-10T09:00:00Z',
        decision: 'approved',
        toolName: 'edit_file',
        target: 'src/tasks.js',
      },
      {
        timestamp: '2026-12-10T08:00:00Z',
        decision: 'blocked by rule',
        toolName: 'run_command',
        target: 'rm -rf build',
      },
    ]);
  });

  it('reads nothing from the CLI empty message', () => {
    expect(parseCliApprovalHistory('No approval decisions recorded yet.\n')).toEqual([]);
  });
});

describe('readCliApprovalHistory', () => {
  it('asks the resolved CLI for the history', async () => {
    const calls: Array<[string, number]> = [];
    const entries = await readCliApprovalHistory(
      { ok: true, path: '/bin/agi' },
      50,
      async (path, limit) => {
        calls.push([path, limit]);
        return OUTPUT;
      },
    );

    expect(calls).toEqual([['/bin/agi', 50]]);
    expect(entries).toHaveLength(3);
  });

  it('reports an unreadable history as unknown, not as empty', async () => {
    expect(
      await readCliApprovalHistory({ ok: false, configured: 'agi', reason: 'not-found' }, 50),
    ).toBeUndefined();
    expect(
      await readCliApprovalHistory({ ok: true, path: '/bin/agi' }, 50, async () => {
        throw new Error('spawn ENOENT');
      }),
    ).toBeUndefined();
  });
});

describe('readableApprovalTarget', () => {
  it('shows the command or file inside the tool input the CLI recorded', () => {
    expect(readableApprovalTarget('{"command":"npm test"}')).toBe('npm test');
    expect(readableApprovalTarget('{"path":"/repo/src/a.ts"}')).toBe('/repo/src/a.ts');
    expect(readableApprovalTarget('{"mode":"x","other":"first string"}')).toBe('x');
  });

  it('keeps text that is not a tool input as it is', () => {
    expect(readableApprovalTarget('rm -rf build')).toBe('rm -rf build');
    expect(readableApprovalTarget('{"count":3}')).toBe('{"count":3}');
  });
});
