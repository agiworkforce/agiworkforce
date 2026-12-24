import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CloudCodeAgentStep } from '@agiworkforce/types';
import type { CodeTranscriptItem } from '@agiworkforce/cloud-contracts';
import { CodeChangeChip } from './CodeChangeChip';
import { CodeTranscriptBody } from './CodeTranscript';
import { CodeTurnSteps } from './CodeTurnSteps';

vi.mock('@/lib/hooks/useTTS', () => ({
  useTTS: () => ({ isSpeaking: false, isSupported: false, speak: vi.fn(), stop: vi.fn() }),
}));

const CONTENT = Array.from({ length: 12 }, (_, line) => `print(${line})`);

const WRITE: CloudCodeAgentStep = {
  index: 1,
  toolName: 'write_file',
  label: 'write_file hello.py',
  output: 'Wrote /home/user/hello.py',
  isError: false,
  change: {
    path: 'hello.py',
    kind: 'wrote',
    added: 12,
    removed: null,
    diff: ['@@ +1,12 @@', ...CONTENT.map((line) => `+${line}`)].join('\n'),
  },
};
const RUN: CloudCodeAgentStep = {
  index: 2,
  toolName: 'run_command',
  label: 'python3 hello.py',
  output: '0\n1\n1\n[exit 0]',
  isError: false,
};

describe('CodeTurnSteps', () => {
  it('folds a turn into one line that opens into a verb, an object and a result', async () => {
    const user = userEvent.setup();
    render(<CodeTurnSteps steps={[WRITE, RUN]} durationMs={134_000} verbose={false} />);

    const fold = screen.getByRole('button', { name: 'Worked for 2m 14s' });
    expect(fold).toHaveAccessibleDescription('Wrote hello.py, ran a command');
    expect(screen.queryByText('python3 hello.py')).not.toBeInTheDocument();

    await user.click(fold);
    expect(screen.getByRole('button', { name: /^Wrote\s*hello\.py\s*12 added/ })).toBeVisible();
    expect(screen.getByRole('button', { name: /^Ran\s*python3 hello\.py/ })).toBeVisible();
  });

  it.each([
    [null, 'Worked'],
    [0, 'Worked for less than a second'],
    [999, 'Worked for less than a second'],
    [3_900_000, 'Worked for 1h 5m'],
  ])('says %s milliseconds as "%s"', (durationMs, label) => {
    render(<CodeTurnSteps steps={[RUN]} durationMs={durationMs} verbose={false} />);
    expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
  });

  it('keeps a failed step in view while the turn is folded', async () => {
    const user = userEvent.setup();
    const failed = {
      ...RUN,
      index: 3,
      label: 'pnpm test',
      output: 'boom\n[exit 1]',
      isError: true,
    };
    render(<CodeTurnSteps steps={[WRITE, failed]} verbose={false} />);

    const row = screen.getByRole('button', { name: /^Ran\s*pnpm test\s*Failed, exit code 1/ });
    expect(screen.queryByText('hello.py')).not.toBeInTheDocument();
    await user.click(row);
    expect(screen.getByText('boom')).toBeInTheDocument();
  });

  it('opens a file step to its diff and a command step to what it printed', async () => {
    const user = userEvent.setup();
    const onOpenFile = vi.fn();
    render(<CodeTurnSteps steps={[WRITE, RUN]} verbose onOpenFile={onOpenFile} />);

    expect(screen.getByText('+print(11)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open hello.py' }));
    expect(onOpenFile).toHaveBeenCalledWith('hello.py');
    expect(screen.queryByText(/\[exit 0\]/)).not.toBeInTheDocument();
  });
});

const WRITE_KEPT: CloudCodeAgentStep = {
  ...WRITE,
  change: { ...WRITE.change!, undoable: true },
};

describe('CodeChangeChip undo to how the file stood before the turn', () => {
  it('undoes a new file after naming it and saying later writes to it are lost too', async () => {
    const user = userEvent.setup();
    const onUndo = vi.fn().mockResolvedValue(true);
    render(<CodeChangeChip steps={[WRITE_KEPT]} onUndo={onUndo} undoBasis="checkpoint" />);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).not.toHaveBeenCalled();
    expect(screen.getByText('Undo the changes to hello.py?')).toBeInTheDocument();
    expect(screen.getByText(/deleted if this turn created it/)).toBeInTheDocument();
    expect(screen.getByText(/written to it after this turn is lost too/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo changes' }));
    expect(onUndo).toHaveBeenCalledWith(['hello.py']);
    expect(await screen.findByText('Undone')).toBeInTheDocument();
  });

  it('asks first, and says so, when a later turn changed the file again', async () => {
    const user = userEvent.setup();
    const onUndo = vi.fn().mockResolvedValue(true);
    render(
      <CodeChangeChip
        steps={[WRITE_KEPT]}
        onUndo={onUndo}
        undoBasis="checkpoint"
        laterEdits={['./hello.py']}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).not.toHaveBeenCalled();
    expect(screen.getByText(/hello\.py was changed again in a later turn/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('offers no Undo when a file in the turn could not be kept', () => {
    const skipped: CloudCodeAgentStep = {
      ...WRITE,
      index: 3,
      label: 'write_file logo.png',
      change: { ...WRITE.change!, path: 'logo.png' },
    };
    render(
      <CodeChangeChip steps={[WRITE_KEPT, skipped]} onUndo={vi.fn()} undoBasis="checkpoint" />,
    );

    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(screen.getByText('hello.py')).toBeInTheDocument();
  });

  it('keeps the commit wording and no kept state needed for a repository session', async () => {
    const user = userEvent.setup();
    render(<CodeChangeChip steps={[WRITE]} onUndo={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText(/last commit/)).toBeInTheDocument();
  });
});

describe('CodeChangeChip', () => {
  it('lists the file with its count and opens it', async () => {
    const user = userEvent.setup();
    const onOpenFile = vi.fn();
    render(<CodeChangeChip steps={[WRITE, RUN]} onOpenFile={onOpenFile} />);

    const chip = screen.getByRole('group', { name: 'Changes from this turn' });
    expect(within(chip).getByText('+12')).toBeInTheDocument();
    expect(within(chip).queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    await user.click(within(chip).getByRole('button', { name: /hello\.py/ }));
    expect(onOpenFile).toHaveBeenCalledWith('hello.py');
  });

  it('asks before undoing, then undoes only after the answer', async () => {
    const user = userEvent.setup();
    const onUndo = vi.fn().mockResolvedValue(true);
    render(<CodeChangeChip steps={[WRITE]} onUndo={onUndo} />);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).not.toHaveBeenCalled();
    expect(screen.getByText(/you cannot get them back/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo changes' }));
    expect(onUndo).toHaveBeenCalledWith(['hello.py']);
    expect(await screen.findByText('Undone')).toBeInTheDocument();
  });

  it('says so when the undo did not happen and offers it again', async () => {
    const user = userEvent.setup();
    const onUndo = vi.fn().mockResolvedValue(false);
    render(<CodeChangeChip steps={[WRITE]} onUndo={onUndo} confirmUndo={false} />);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: 'Could not undo' })).toBeEnabled();
  });

  it('renders nothing for a turn that changed no file', () => {
    const { container } = render(<CodeChangeChip steps={[RUN]} />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe('CodeTranscriptBody undo', () => {
  function turnItems(id: string, turnId: string, path: string): CodeTranscriptItem[] {
    const step = {
      ...WRITE_KEPT,
      change: { ...WRITE_KEPT.change!, path },
    };
    return [
      { kind: 'task', id: `${id}-task`, at: id, text: `change ${path}`, mode: 'agent' },
      { kind: 'steps', id: `${id}-steps`, at: id, steps: [step], turnId },
      {
        kind: 'reply',
        id: `${id}-reply`,
        at: id,
        text: 'Done.',
        stopReason: 'done',
        retryGoal: null,
        retryMode: 'agent',
      },
    ];
  }
  const base = {
    approvals: [],
    busy: false,
    busySince: null,
    verbose: false,
    onDecideApproval: vi.fn(),
  };

  it('names the turn to undo, and warns on the earlier turn that a later one changed the file', async () => {
    const user = userEvent.setup();
    const onUndoChanges = vi.fn().mockResolvedValue(true);
    render(
      <CodeTranscriptBody
        {...base}
        items={[...turnItems('a', 'turn-a', 'hello.py'), ...turnItems('b', 'turn-b', 'hello.py')]}
        onUndoChanges={onUndoChanges}
        undoBasis="checkpoint"
      />,
    );

    const [first, second] = screen.getAllByRole('button', { name: 'Undo' });
    await user.click(first!);
    expect(screen.getByText(/hello\.py was changed again in a later turn/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo changes' }));
    expect(onUndoChanges).toHaveBeenCalledWith(['hello.py'], 'turn-a');

    await user.click(second!);
    expect(screen.queryByText(/changed again in a later turn/)).not.toBeInTheDocument();
  });
});

describe('CodeTranscriptBody', () => {
  const items: CodeTranscriptItem[] = [
    { kind: 'task', id: 'a-task', at: '1', text: 'make hello', mode: 'agent' },
    { kind: 'steps', id: 'a-steps', at: '1', steps: [WRITE, RUN] },
    {
      kind: 'reply',
      id: 'a-reply',
      at: '1',
      text: 'I created hello.py and ran it.',
      stopReason: 'done',
      retryGoal: null,
      retryMode: 'agent',
    },
  ];
  const base = {
    items,
    approvals: [],
    busy: false,
    busySince: null,
    verbose: false,
    onDecideApproval: vi.fn(),
  };

  it('links a file the turn wrote in the reply and ends the turn with the change chip', async () => {
    const user = userEvent.setup();
    const onOpenFile = vi.fn();
    const onUndoChanges = vi.fn().mockResolvedValue(true);
    render(<CodeTranscriptBody {...base} onOpenFile={onOpenFile} onUndoChanges={onUndoChanges} />);

    const reply = screen.getByText(/I created/).closest('div') as HTMLElement;
    await user.click(within(reply).getByRole('link', { name: 'hello.py' }));
    expect(onOpenFile).toHaveBeenCalledWith('hello.py');
    expect(screen.getByRole('group', { name: 'Changes from this turn' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('shows no link and no Undo where the surface offers neither', () => {
    render(<CodeTranscriptBody {...base} />);

    expect(screen.queryByRole('link', { name: 'hello.py' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('keeps the name of a tool nobody described', async () => {
    const user = userEvent.setup();
    const local: CloudCodeAgentStep = {
      index: 0,
      toolName: 'lsp_diagnostics',
      label: null,
      output: 'no problems',
      isError: false,
    };
    render(
      <CodeTranscriptBody
        {...base}
        items={[{ kind: 'steps', id: 's', at: '1', steps: [local] }]}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Worked' }));
    expect(screen.getByRole('button', { name: 'lsp_diagnostics' })).toBeInTheDocument();
  });

  it('shows one line for a running turn and says it without the clock', async () => {
    const running: CodeTranscriptItem[] = [
      items[0]!,
      { kind: 'steps', id: 'a-steps', at: '1', steps: [WRITE, RUN], runningStep: 2 },
    ];
    render(
      <CodeTranscriptBody {...base} items={running} busy busySince={new Date().toISOString()} />,
    );

    expect(screen.getByTestId('code-live-line')).toHaveTextContent(
      /^Running\s*python3 hello\.py\s*0s/,
    );
    expect(screen.queryByRole('group', { name: 'Changes from this turn' })).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId('code-live-status')).toHaveTextContent(
        /^Running python3 hello\.py$/,
      ),
    );
  });

  it('claims no time when the clock went backwards', () => {
    const steps: CodeTranscriptItem = {
      kind: 'steps',
      id: 'a-steps',
      at: '1',
      steps: [RUN],
      startedAt: '2026-12-24T10:02:00.000Z',
      endedAt: '2026-12-24T10:01:00.000Z',
    };
    render(<CodeTranscriptBody {...base} items={[items[0]!, steps, items[2]!]} />);
    expect(screen.getByRole('button', { name: 'Worked' })).toBeInTheDocument();
  });
});
