import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApprovalSession } from '../cli/ApprovalSession';
import { HelpDesk } from '../cli/HelpDesk';
import { CodeChoice, CodePanel } from '../docs/CodePanel';
import { EndpointIndex } from '../docs/EndpointIndex';
import { LocalMachine } from '../local/LocalMachine';
import { DiffReview } from '../vscode/DiffReview';

vi.mock('@/features/site/components/Window', () => ({
  Window: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
});

describe('the approval prompt', () => {
  it('moves with the arrow keys and writes the file only when the answer allows it', () => {
    render(<ApprovalSession label="Session" home="CLI" />);
    const yes = screen.getByRole('button', { name: 'Yes' });
    expect(screen.getByText(/Run it this once/)).toBeInTheDocument();
    fireEvent.keyDown(yes, { key: 'ArrowRight' });
    expect(screen.getByText(/Skip this call/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(screen.getByText(/as it was/)).toBeInTheDocument();
    expect(screen.queryByText(/Updated src\/greet\.ts/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ask again' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Yes' }), { key: 'y' });
    expect(screen.getByText(/Updated src\/greet\.ts/)).toBeInTheDocument();
  });

  it('takes the next key at once, however soon it is pressed after an answer', () => {
    render(<ApprovalSession label="Session" home="CLI" />);
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    const again = screen.getByRole('button', { name: 'Ask again' });
    expect(again).toHaveFocus();
    fireEvent.click(again);
    expect(screen.getByRole('button', { name: 'Yes' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'y' });
    expect(screen.getByText(/Updated src\/greet\.ts/)).toBeInTheDocument();
  });

  it('answers No on Escape, as the command line does', () => {
    render(<ApprovalSession label="Session" home="CLI" />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Yes' }), { key: 'Escape' });
    expect(screen.getByText(/as it was/)).toBeInTheDocument();
  });
});

describe('the help desk', () => {
  it('prints the help of a command that is chosen or typed', () => {
    render(<HelpDesk label="Subcommands" />);
    fireEvent.click(screen.getByRole('tab', { name: /^review/ }));
    expect(within(screen.getByRole('tabpanel')).getByText('--post')).toBeInTheDocument();
    const input = screen.getByRole('textbox', { name: 'Type a command to read its help' });
    expect(input).toHaveValue('agi review -h');
    fireEvent.change(input, { target: { value: 'agi resume -h' } });
    fireEvent.submit(input.closest('form')!);
    expect(within(screen.getByRole('tabpanel')).getByText('--teleport')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'agi nonsense' } });
    fireEvent.submit(input.closest('form')!);
    expect(screen.getByRole('alert')).toHaveTextContent('only prints help');
  });
});

describe('the local commands', () => {
  it('takes the runtime and model the visitor names', () => {
    render(
      <LocalMachine
        opening={null}
        setupTitle={<h2 id="agi-local-setup-title">Setup</h2>}
        runtimes={[
          {
            id: 'one',
            label: 'One',
            url: 'http://localhost:1',
            fetch: 'one pull <model>',
            fetchNote: 'Pull',
            start: 'agi --provider one --model <model>',
          },
          {
            id: 'two',
            label: 'Two',
            url: 'http://localhost:2',
            fetch: null,
            fetchNote: 'Load',
            start: 'agi --provider two --model <model>',
          },
        ]}
      />,
    );
    fireEvent.change(screen.getByLabelText(/model’s name/), { target: { value: 'my-model' } });
    fireEvent.click(screen.getByRole('button', { name: 'one pull my-model Copy' }));
    expect(writeText).toHaveBeenCalledWith('one pull my-model');
    fireEvent.click(screen.getByRole('radio', { name: 'Two' }));
    expect(
      screen.getByRole('button', { name: 'agi --provider two --model my-model Copy' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /pull/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: /Network/ }));
    expect(screen.getByText(/The network is off/)).toBeInTheDocument();
  });
});

describe('reviewing a diff', () => {
  it('accepts, rejects and restores each change', () => {
    render(<DiffReview />);
    expect(screen.getByText('2 of 2 to review')).toBeInTheDocument();
    const comparison = screen.getByRole('group', { name: 'greet.ts, proposed change' });
    expect(comparison).toHaveTextContent('const trimmed = name.trim();');
    fireEvent.click(screen.getByRole('button', { name: '+1 \u22121, show change' }));
    expect(comparison).toHaveTextContent("join('\\n')");
    fireEvent.click(screen.getAllByRole('button', { name: 'Accept' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(screen.getByText('Nothing left to review')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'greet.ts, proposed change' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Restore Discarded Changes' }));
    expect(screen.getByText('1 of 2 to review')).toBeInTheDocument();
  });
});

describe('code examples', () => {
  const tabs = [
    { label: 'Python', language: 'python', code: 'import os\nprint(1)' },
    { label: 'TypeScript', language: 'typescript', code: 'const a = 1;', note: 'A note.' },
  ] as const;

  it('copies the chosen language, says so, and carries the choice to the next example', async () => {
    render(
      <CodeChoice>
        <CodePanel tabs={tabs} title="First" />
        <CodePanel tabs={tabs} title="Second" />
      </CodeChoice>,
    );
    const first = screen.getByRole('figure', { name: 'First' });
    const second = screen.getByRole('figure', { name: 'Second' });
    fireEvent.keyDown(within(first).getByRole('tab', { name: 'Python' }), { key: 'End' });
    expect(within(second).getByRole('tab', { name: 'TypeScript' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(first).getByRole('tabpanel')).toHaveTextContent('const a = 1;');
    fireEvent.click(within(first).getByRole('button', { name: 'Copy' }));
    expect(writeText).toHaveBeenCalledWith('const a = 1;');
    expect(await within(first).findByText('Copied to clipboard')).toBeInTheDocument();
  });
});

describe('the endpoint index', () => {
  it('narrows to what is typed', () => {
    render(
      <EndpointIndex
        groups={[
          {
            name: 'Inference',
            endpoints: [
              { method: 'GET', path: '/api/a', summary: 'List', credential: 'API key' },
              { method: 'POST', path: '/api/b', summary: 'Create', credential: 'Session token' },
            ],
          },
        ]}
      />,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Find an endpoint'), { target: { value: 'post' } });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
  });
});
