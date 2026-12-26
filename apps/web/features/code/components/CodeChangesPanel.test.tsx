import { SANDBOX_MAX_AGE_MS } from '@/lib/e2b/reclaim-schedule';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CloudCodeApiError } from '@agiworkforce/cloud-contracts';
import type { CloudCodeSession } from '@agiworkforce/types';
import { CodeChangesPanel, type CodeChangesPanelProps } from './CodeChangesPanel';

const session = {
  id: 'session-1',
  title: 'Fibonacci numbers script',
  repositoryUrl: null,
  networkAccess: 'none',
  runtimeId: null,
  extraHosts: [],
  state: 'ready',
  workspacePath: '/home/user',
  workingBranch: null,
  baseBranch: null,
  pullRequestUrl: null,
  pullRequestNumber: null,
  archivedAt: null,
  contextInputTokens: 6_000,
  contextOutputTokens: 2_000,
} as unknown as CloudCodeSession;

const turns = [
  {
    id: 'turn-1',
    turnId: 'turn-1',
    at: '2026-11-30T10:00:00.000Z',
    goal: 'Create hello.py',
    mode: 'agent',
    stopReason: 'done',
    finalMessage: 'Done',
    errorMessage: null,
    retryable: false,
    steps: [
      {
        index: 1,
        toolName: 'write_file',
        label: 'write_file hello.py',
        output: '',
        isError: false,
      },
      {
        index: 2,
        toolName: 'run_command',
        label: 'python3 hello.py',
        output: '0\n1\n1\n[exit 0]',
        isError: false,
      },
    ],
  },
] as CodeChangesPanelProps['turns'];

function renderPanel(overrides: Partial<CodeChangesPanelProps> = {}) {
  const props: CodeChangesPanelProps = {
    session,
    entries: [],
    turns,
    runtimes: [],
    contextWindow: 80_000,
    outputPaths: ['hello.py'],
    onOpenFile: vi.fn(),
    onAddRepository: vi.fn(),
    canRun: true,
    committing: false,
    commitNotice: null,
    running: false,
    wide: false,
    changes: null,
    changesLoading: false,
    pullRequestBusy: false,
    onToggleWide: vi.fn(),
    onCommit: vi.fn(),
    onDiscard: vi.fn(),
    onRunCommand: vi.fn(),
    onRefreshChanges: vi.fn(),
    onCreatePullRequest: vi.fn(),
    onLoadPullRequestStatus: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<CodeChangesPanel {...props} />);
  return props;
}

describe('CodeChangesPanel, how long the session keeps its files', () => {
  const KEPT_HOURS = SANDBOX_MAX_AGE_MS / 3_600_000;
  const push = `Push what you want to keep. Files you have not pushed are deleted after ${KEPT_HOURS} hours without use.`;
  const download = `Download what you want to keep. This session's files are deleted after ${KEPT_HOURS} hours without use.`;

  it('names the way to keep them that the session has', () => {
    renderPanel();
    expect(screen.getByText(download)).toBeInTheDocument();
    expect(screen.queryByText(push)).not.toBeInTheDocument();
  });

  it('asks for a push when the session has a repository', () => {
    renderPanel({
      session: {
        ...session,
        repositoryUrl: 'https://github.com/acme/widgets',
      } as CloudCodeSession,
    });
    expect(screen.getByText(push)).toBeInTheDocument();
    expect(screen.queryByText(download)).not.toBeInTheDocument();
  });

  it('says nothing once the session is closed and its files are gone', () => {
    renderPanel({ session: { ...session, state: 'closed' } as CloudCodeSession });
    expect(screen.queryByText(download)).not.toBeInTheDocument();
  });
});

describe('CodeChangesPanel session sections', () => {
  it('shows the environment, the context reading and the outputs without a repository', async () => {
    const user = userEvent.setup();
    const props = renderPanel();

    expect(screen.getByText('Cloud · Isolated')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Context' })).toHaveAttribute(
      'aria-valuenow',
      '10',
    );
    expect(screen.getByText('10% used')).toBeInTheDocument();
    expect(screen.getByText(/1 file changed\. No repository to push to\./)).toBeInTheDocument();
    expect(screen.queryByText(/so there is nothing to push/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open hello.py' }));
    expect(props.onOpenFile).toHaveBeenCalledWith('hello.py');
    expect(screen.getByRole('link', { name: 'Download hello.py' })).toHaveAttribute(
      'href',
      '/api/code/sessions/session-1/notebook/files/hello.py',
    );

    await user.click(screen.getByRole('button', { name: 'Add repository…' }));
    expect(props.onAddRepository).toHaveBeenCalled();
  });

  it('says under one percent for a small context reading', () => {
    renderPanel({
      session: {
        ...session,
        contextInputTokens: 250,
        contextOutputTokens: 50,
      } as CloudCodeSession,
    });
    expect(screen.getByText('Under 1% used')).toBeInTheDocument();
  });

  it('opens the environment settings read-only', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole('button', { name: 'Environment settings' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('/home/user')).toBeInTheDocument();
    expect(within(dialog).getByText(/Commands cannot reach the internet/)).toBeInTheDocument();
  });

  it('lists the commands the agent ran in the terminal, collapsed until opened', async () => {
    const user = userEvent.setup();
    renderPanel();

    await user.click(screen.getByRole('button', { name: /^Terminal/ }));
    expect(screen.queryByText('No commands have run in this session.')).not.toBeInTheDocument();
    const command = screen.getByRole('button', { name: /Show output: python3 hello.py/ });
    expect(command).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/^0\n1\n1$/)).not.toBeInTheDocument();

    await user.click(command);
    expect(command).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/0\s+1\s+1/)).toBeInTheDocument();
  });

  it('keeps the old line for a session that changed nothing', () => {
    renderPanel({ turns: [], outputPaths: [] });
    expect(
      screen.getByText('This session has no repository, so there is nothing to push.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Files this session creates or changes appear here.'),
    ).toBeInTheDocument();
  });
});

// WEB-CODE-PR-CHECKS-UNTYPED-01: every checks failure showed one fixed line, so a
// removed installation got no reconnect action and an outage no retry advice.
describe('CodeChangesPanel when the pull request checks cannot be read', () => {
  const withPullRequest = {
    ...session,
    repositoryUrl: 'https://github.com/acme/widgets',
    workingBranch: 'agi/fix',
    pullRequestUrl: 'https://github.com/acme/widgets/pull/7',
    pullRequestNumber: 7,
  } as CloudCodeSession;

  it('offers to reconnect GitHub when the installation is gone', async () => {
    renderPanel({
      session: withPullRequest,
      onLoadPullRequestStatus: vi.fn(async () => {
        throw new CloudCodeApiError(
          'The AGI app is no longer installed on GitHub for widgets. Reconnect GitHub to continue.',
          422,
          'github_reconnect_required',
        );
      }),
    });

    expect(
      await screen.findByText(
        'The AGI app is no longer installed on GitHub for widgets. Reconnect GitHub to continue.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Reconnect GitHub' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/api\/github\/install\/start\?/),
    );
  });

  it('opens the GitHub access page beside the session when access needs review', async () => {
    renderPanel({
      session: withPullRequest,
      onLoadPullRequestStatus: vi.fn(async () => {
        throw new CloudCodeApiError(
          "GitHub has not given AGI access to read widgets. Review the AGI app's access on GitHub.",
          422,
          'github_access_review_required',
        );
      }),
    });

    const link = await screen.findByRole('link', { name: 'Review GitHub access' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('passes on the wait GitHub asked for during an outage, with no reconnect action', async () => {
    renderPanel({
      session: withPullRequest,
      onLoadPullRequestStatus: vi.fn(async () => {
        throw new CloudCodeApiError(
          'GitHub is not answering right now. Try again in about 3 minutes.',
          503,
          'SERVICE_UNAVAILABLE',
        );
      }),
    });

    expect(
      await screen.findByText('GitHub is not answering right now. Try again in about 3 minutes.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Reconnect GitHub' })).not.toBeInTheDocument();
  });

  it('keeps the fixed line when the failure carries no sentence for the reader', async () => {
    renderPanel({
      session: withPullRequest,
      onLoadPullRequestStatus: vi.fn(async () => {
        throw new CloudCodeApiError('Request failed (500).', 500);
      }),
    });

    expect(await screen.findByText('Check status is unavailable')).toBeInTheDocument();
  });
});
