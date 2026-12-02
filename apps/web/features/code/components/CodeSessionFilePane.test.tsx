import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudCodeSession } from '@agiworkforce/types';
import type { CodeFilePane } from '../hooks/use-code-file-pane';
import { SessionFileError } from '../services/cloud-code-files';
import { CodeSessionFilePane } from './CodeSessionFilePane';

type CloudCodeFilesModule = typeof import('../services/cloud-code-files');

const files = vi.hoisted(() => ({
  readSessionFile: vi.fn(),
  listSessionFilePaths: vi.fn(),
}));

vi.mock('../services/cloud-code-files', async (importOriginal) => ({
  ...(await importOriginal<CloudCodeFilesModule>()),
  readSessionFile: files.readSessionFile,
  listSessionFilePaths: files.listSessionFilePaths,
}));

const session = {
  id: 'session-1',
  state: 'ready',
  workspacePath: '/home/user',
} as CloudCodeSession;

function paneState(overrides: Partial<CodeFilePane> = {}): CodeFilePane {
  return {
    tabs: ['hello.py'],
    active: 'hello.py',
    treeOpen: false,
    expanded: false,
    visible: true,
    openFile: vi.fn(),
    selectTab: vi.fn(),
    closeTab: vi.fn(),
    setTreeOpen: vi.fn(),
    setExpanded: vi.fn(),
    close: vi.fn(),
    ...overrides,
  };
}

function renderPane(pane: CodeFilePane, extra: Partial<{ turnRunning: boolean }> = {}) {
  return render(
    <CodeSessionFilePane
      session={session}
      pane={pane}
      outputPaths={['hello.py']}
      revision="r1"
      turnRunning={extra.turnRunning ?? false}
    />,
  );
}

describe('CodeSessionFilePane', () => {
  beforeEach(() => {
    files.readSessionFile.mockReset();
    files.listSessionFilePaths.mockReset();
    files.listSessionFilePaths.mockResolvedValue(['hello.py', 'notes.md', '.bashrc']);
    window.localStorage.clear();
  });

  it('shows a read-only file with line numbers and a tab per open file', async () => {
    files.readSessionFile.mockResolvedValue({ kind: 'text', text: 'print(1)\nprint(2)\n' });
    renderPane(paneState({ tabs: ['hello.py', 'notes.md'] }));

    expect(await screen.findByText('Read-only')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'hello.py', selected: true })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'notes.md', selected: false })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('region')).toHaveTextContent('print(2)'));
    expect(files.readSessionFile).toHaveBeenCalledWith('session-1', 'hello.py', expect.anything());
  });

  it('opens the file tree from the plus button and lists the session files without dotfiles', async () => {
    const user = userEvent.setup();
    files.readSessionFile.mockResolvedValue({ kind: 'text', text: 'x' });
    const pane = paneState();
    const { rerender } = renderPane(pane);

    await user.click(screen.getByRole('button', { name: 'Open file tree' }));
    expect(pane.setTreeOpen).toHaveBeenCalledWith(true);

    rerender(
      <CodeSessionFilePane
        session={session}
        pane={paneState({ treeOpen: true })}
        outputPaths={['hello.py']}
        revision="r1"
        turnRunning={false}
      />,
    );
    const tree = await screen.findByRole('navigation', { name: 'Files' });
    expect(await within(tree).findByText('notes.md')).toBeInTheDocument();
    expect(within(tree).queryByText('.bashrc')).not.toBeInTheDocument();
  });

  it('waits for the running turn instead of reading the sandbox', async () => {
    renderPane(paneState(), { turnRunning: true });
    expect(
      await screen.findByText('Files open when the current task finishes.'),
    ).toBeInTheDocument();
    expect(files.readSessionFile).not.toHaveBeenCalled();
  });

  it('says so when the session is busy and offers another try', async () => {
    const user = userEvent.setup();
    files.readSessionFile
      .mockRejectedValueOnce(new SessionFileError(409))
      .mockResolvedValueOnce({ kind: 'text', text: 'ok' });
    renderPane(paneState());

    expect(
      await screen.findByText('Files open when the current task finishes.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('region')).toHaveTextContent('ok'));
  });

  it('offers a download for a file that is not text', async () => {
    files.readSessionFile.mockResolvedValue({ kind: 'binary' });
    renderPane(paneState());
    expect(await screen.findByText(/Download it to view it/)).toBeInTheDocument();
  });

  it('expands, closes tabs and closes the pane', async () => {
    const user = userEvent.setup();
    files.readSessionFile.mockResolvedValue({ kind: 'text', text: 'x' });
    const pane = paneState();
    renderPane(pane);

    await user.click(screen.getByRole('button', { name: 'Expand to full width' }));
    expect(pane.setExpanded).toHaveBeenCalledWith(true);
    await user.click(screen.getByRole('button', { name: 'Close hello.py' }));
    expect(pane.closeTab).toHaveBeenCalledWith('hello.py');
    await user.click(screen.getByRole('button', { name: 'Close file pane' }));
    expect(pane.close).toHaveBeenCalled();
  });
});
