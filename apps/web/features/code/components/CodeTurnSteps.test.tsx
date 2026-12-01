import { render, screen, within } from '@testing-library/react';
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
  it('folds a turn into one line that opens into plain steps', async () => {
    const user = userEvent.setup();
    render(<CodeTurnSteps steps={[WRITE, RUN]} verbose={false} />);

    const summary = screen.getByRole('button', { name: /Wrote hello\.py, ran a command/ });
    expect(summary).toHaveTextContent('+12');
    expect(screen.queryByText('python3 hello.py')).not.toBeInTheDocument();

    await user.click(summary);
    expect(screen.getByRole('button', { name: /^Wrote hello\.py\s*\+12/ })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Ran python3 hello\.py and showed its output/ }),
    ).toBeInTheDocument();
  });

  it('opens a file step to its diff and a command step to what it printed', async () => {
    const user = userEvent.setup();
    const onOpenFile = vi.fn();
    render(<CodeTurnSteps steps={[WRITE, RUN]} verbose onOpenFile={onOpenFile} />);

    expect(screen.getByText('+print(11)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open hello.py' }));
    expect(onOpenFile).toHaveBeenCalledWith('hello.py');

    expect(screen.getByText(/\$ python3 hello\.py/)).toBeInTheDocument();
    expect(screen.queryByText(/\[exit 0\]/)).not.toBeInTheDocument();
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
    await user.click(within(chip).getByRole('button', { name: 'hello.py' }));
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

  it('keeps the raw rows for steps the plain-verb table does not know', () => {
    const local: CloudCodeAgentStep = {
      index: 0,
      toolName: 'shell',
      label: 'ls -la',
      output: 'total 0',
      isError: false,
    };
    render(
      <CodeTranscriptBody
        {...base}
        items={[{ kind: 'steps', id: 's', at: '1', steps: [local] }]}
      />,
    );

    expect(screen.getByRole('button', { name: 'ls -la' })).toBeInTheDocument();
    expect(screen.queryByTestId('code-turn-steps')).not.toBeInTheDocument();
  });
});
