import { describe, expect, it } from 'vitest';
import { cloudCodeStepKind } from '@agiworkforce/types';
import { EDIT_FILE_TOOL, WRITE_FILE_TOOL } from '@/lib/e2b/execution-tool-names';
import { CLOUD_CODE_DELETE_FILE_TOOL } from '../cloud-code-result';
import { agentStepChange } from '../cloud-code-step-change';

const OK = { output: 'Wrote /home/user/hello.py', isError: false };

describe('agentStepChange', () => {
  it('counts the lines a write put in the file and carries them as a diff', () => {
    const content = Array.from({ length: 12 }, (_, line) => `print(${line})`).join('\n') + '\n';
    const change = agentStepChange(WRITE_FILE_TOOL, { path: 'hello.py', content }, OK);

    expect(change).toMatchObject({ path: 'hello.py', kind: 'wrote', added: 12, removed: null });
    expect(change?.diff.split('\n')[0]).toBe('@@ +1,12 @@');
    expect(change?.diff.split('\n')).toHaveLength(13);
    expect(change?.diff).toContain('+print(11)');
  });

  it('counts an edit by the lines it replaced and the lines it put in', () => {
    const change = agentStepChange(
      EDIT_FILE_TOOL,
      { path: 'a.ts', old_text: 'one\ntwo', new_text: 'one\ntwo\nthree' },
      { output: 'Edited a.ts  +3 -2', isError: false },
    );

    expect(change).toMatchObject({ kind: 'edited', added: 3, removed: 2 });
    expect(change?.diff).toContain('-one\n-two\n+one\n+two\n+three');
  });

  it('cuts a long diff with a note and keeps the full count', () => {
    const content = Array.from({ length: 450 }, (_, line) => `line ${line}`).join('\n');
    const change = agentStepChange(WRITE_FILE_TOOL, { path: 'big.txt', content }, OK);

    expect(change?.added).toBe(450);
    expect(change?.diff.split('\n')).toHaveLength(302);
    expect(change?.diff.endsWith(' … 150 more lines')).toBe(true);
  });

  it('reads a runtime that reports only that a file was added, updated or deleted', () => {
    expect(
      agentStepChange(WRITE_FILE_TOOL, { path: 'n.ts' }, { output: 'add', isError: false }),
    ).toEqual({ path: 'n.ts', kind: 'created', added: null, removed: null, diff: '' });
    expect(
      agentStepChange(WRITE_FILE_TOOL, { path: 'n.ts' }, { output: 'update', isError: false }),
    ).toMatchObject({ kind: 'edited', added: null });
    expect(
      agentStepChange(
        CLOUD_CODE_DELETE_FILE_TOOL,
        { path: 'n.ts' },
        { output: 'delete', isError: false },
      ),
    ).toMatchObject({ kind: 'deleted' });
  });

  it('reports nothing for a failed write, a command or arguments it cannot read', () => {
    const args = { path: 'hello.py', content: 'x' };
    expect(agentStepChange(WRITE_FILE_TOOL, args, { output: 'denied', isError: true })).toBeNull();
    expect(agentStepChange('run_command', { command: 'ls' }, OK)).toBeNull();
    expect(agentStepChange(WRITE_FILE_TOOL, 'hello.py', OK)).toBeNull();
    expect(agentStepChange(WRITE_FILE_TOOL, { content: 'x' }, OK)).toBeNull();
  });

  it('uses tool names the shared step table also knows', () => {
    expect(cloudCodeStepKind(WRITE_FILE_TOOL)).toBe('write');
    expect(cloudCodeStepKind(EDIT_FILE_TOOL)).toBe('edit');
    expect(cloudCodeStepKind(CLOUD_CODE_DELETE_FILE_TOOL)).toBe('delete');
  });
});
