import { describe, expect, it } from 'vitest';
import type { CloudCodeAgentStep } from '@agiworkforce/types';
import type { CodeTranscriptItem } from '@agiworkforce/cloud-contracts';
import { CODE_NEXT_STEP_COPY, codeNextStepSuggestion } from './code-next-step';

const WROTE: CloudCodeAgentStep = {
  index: 1,
  toolName: 'write_file',
  label: 'write_file hello.py',
  output: 'Wrote hello.py',
  isError: false,
  change: { path: 'hello.py', kind: 'wrote', added: 12, removed: null, diff: '' },
};

function turn(steps: CloudCodeAgentStep[], stopReason: 'done' | 'error' = 'done') {
  const items: CodeTranscriptItem[] = [
    { kind: 'task', id: 't', at: '1', text: 'go', mode: 'agent' },
    { kind: 'steps', id: 's', at: '1', steps },
    {
      kind: 'reply',
      id: 'r',
      at: '1',
      text: 'done',
      stopReason,
      retryGoal: null,
      retryMode: 'agent',
    },
  ];
  return items;
}

const REPO = { repositoryUrl: 'https://github.com/acme/app' };
const NO_REPO = { repositoryUrl: null };

describe('codeNextStepSuggestion', () => {
  it('offers a commit for a change in a session with a repository', () => {
    expect(codeNextStepSuggestion(turn([WROTE]), REPO, false)).toBe(CODE_NEXT_STEP_COPY.commit);
  });

  it('offers an explanation, not a commit, where there is no repository', () => {
    expect(codeNextStepSuggestion(turn([WROTE]), NO_REPO, false)).toBe(CODE_NEXT_STEP_COPY.explain);
  });

  it('offers a fix when the last command failed', () => {
    const failed: CloudCodeAgentStep = {
      index: 2,
      toolName: 'run_command',
      label: 'pytest',
      output: '1 failed\n[exit 1]',
      isError: true,
    };
    expect(codeNextStepSuggestion(turn([WROTE, failed]), REPO, false)).toBe(
      CODE_NEXT_STEP_COPY.fix,
    );
  });

  it('offers nothing once the turn committed, changed nothing, failed or is still running', () => {
    const commit: CloudCodeAgentStep = {
      index: 2,
      toolName: 'run_command',
      label: 'git commit -m "add hello"',
      output: '[exit 0]',
      isError: false,
    };
    expect(codeNextStepSuggestion(turn([WROTE, commit]), REPO, false)).toBeNull();
    expect(codeNextStepSuggestion(turn([]), REPO, false)).toBeNull();
    expect(codeNextStepSuggestion(turn([WROTE], 'error'), REPO, false)).toBeNull();
    expect(codeNextStepSuggestion(turn([WROTE]), REPO, true)).toBeNull();
    expect(codeNextStepSuggestion(turn([WROTE]), null, false)).toBeNull();
  });

  it('reads only the last turn', () => {
    const later: CodeTranscriptItem[] = [
      ...turn([WROTE]),
      { kind: 'task', id: 't2', at: '2', text: 'explain', mode: 'agent' },
    ];
    expect(codeNextStepSuggestion(later, REPO, false)).toBeNull();
  });
});
