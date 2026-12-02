import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CloudAgentRun, ManagedCloudScheduleTask } from '@agiworkforce/cloud-contracts';
import { AgentPanel, type AgentPanelProps } from '../AgentPanel';

afterEach(cleanup);

const NOW = '2026-11-30T09:00:00.000Z';

function run(id: string, overrides: Partial<CloudAgentRun> = {}): CloudAgentRun {
  return {
    id,
    userId: 'user-1',
    requestId: `request-${id}`,
    conversationId: null,
    originSurface: 'web',
    workMode: 'agiwork',
    state: 'running',
    provider: 'openai',
    model: 'fixture-task-model',
    lastEventSequence: 1,
    cancellationRequestedAt: null,
    completedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function schedule(overrides: Partial<ManagedCloudScheduleTask> = {}): ManagedCloudScheduleTask {
  return {
    id: 's1',
    userId: 'user-1',
    name: 'Monday brief',
    description: null,
    scheduleType: 'cron',
    cronExpression: '0 9 * * 1',
    executeAt: null,
    intervalMs: null,
    timezone: 'UTC',
    isEnabled: true,
    expiresAt: null,
    maxExecutions: null,
    executionCount: 0,
    actionType: 'agent',
    actionConfig: null,
    prompt: 'Brief me',
    model: null,
    status: 'active',
    lastExecutedAt: null,
    nextExecutionAt: '2026-12-07T09:00:00.000Z',
    lastError: null,
    metadata: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function props(overrides: Partial<AgentPanelProps> = {}): AgentPanelProps {
  return {
    agentName: 'Research assistant',
    activity: { status: 'ready', items: [] },
    upcoming: { status: 'ready', items: [] },
    memory: {
      section: { status: 'ready', items: [] },
      enabled: true,
      onEnabledChange: vi.fn(),
      onDelete: vi.fn(),
      onDeleteAll: vi.fn(),
    },
    outputs: { status: 'ready', items: [] },
    ...overrides,
  };
}

describe('AgentPanel tabs', () => {
  it('offers Activity, Upcoming, Memory and Outputs, and Computer only when supplied', () => {
    const { rerender } = render(<AgentPanel {...props()} />);
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Activity',
      'Upcoming',
      'Memory',
      'Outputs',
    ]);

    rerender(<AgentPanel {...props({ computer: <p>Computer view</p> })} />);
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Activity',
      'Upcoming',
      'Memory',
      'Outputs',
      'Computer',
    ]);
  });

  it('opens on Activity and names the panel for the tab', () => {
    render(<AgentPanel {...props()} />);

    expect(screen.getByRole('tab', { name: 'Activity' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(screen.getByRole('tabpanel', { name: 'Activity' })).toBeTruthy();
  });

  it('moves with the arrow keys, Home and End, and keeps one tab stop', async () => {
    const user = userEvent.setup();
    render(<AgentPanel {...props({ computer: <p>Computer view</p> })} />);

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Activity' }));
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Upcoming' }));
    expect(screen.getByRole('tabpanel', { name: 'Upcoming' })).toBeTruthy();
    await user.keyboard('{End}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Computer' }));
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Activity' }));
    await user.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Computer' }));
    await user.keyboard('{Home}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Activity' }));

    const stops = screen.getAllByRole('tab').filter((tab) => tab.getAttribute('tabindex') === '0');
    expect(stops).toHaveLength(1);
  });

  it('tabs from the tab list into the panel content', async () => {
    const user = userEvent.setup();
    render(
      <AgentPanel
        {...props({
          activity: { status: 'ready', items: [run('r1', { conversationTitle: 'Brief' })] },
        })}
        onOpenRun={vi.fn()}
      />,
    );

    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Brief' }));
  });

  it('reports the chosen tab and follows a controlled one', () => {
    const onTabChange = vi.fn();
    const { rerender } = render(<AgentPanel {...props({ tab: 'outputs', onTabChange })} />);
    expect(screen.getByRole('tab', { name: 'Outputs' }).getAttribute('aria-selected')).toBe('true');

    fireEvent.click(screen.getByRole('tab', { name: 'Memory' }));
    expect(onTabChange).toHaveBeenCalledWith('memory');
    expect(screen.getByRole('tab', { name: 'Outputs' }).getAttribute('aria-selected')).toBe('true');

    rerender(<AgentPanel {...props({ tab: 'memory', onTabChange })} />);
    expect(screen.getByRole('tab', { name: 'Memory' }).getAttribute('aria-selected')).toBe('true');
  });

  it('falls back to Activity when asked for a Computer tab it has no content for', () => {
    render(<AgentPanel {...props({ tab: 'computer' })} />);

    expect(screen.getByRole('tab', { name: 'Activity' }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('shows a focus ring and 44px targets on a coarse pointer', () => {
    render(<AgentPanel {...props()} />);

    for (const tab of screen.getAllByRole('tab')) {
      expect(tab.className).toContain('focus-visible:ring-2');
      expect(tab.className).toContain('pointer-coarse:min-h-11');
      expect(tab.className).not.toMatch(/text-(xs|caption)/);
    }
  });

  it('renders the computer content the host supplies', () => {
    render(<AgentPanel {...props({ tab: 'computer', computer: <p>Computer view</p> })} />);

    expect(screen.getByText('Computer view')).toBeTruthy();
  });
});

describe('AgentPanel sections', () => {
  it('reads a finished reply the person watched as Done, and background work as Ready for review', () => {
    const runs = [
      run('r1', { conversationTitle: 'A reply', workMode: 'chat', state: 'ready_for_review' }),
      run('r2', { conversationTitle: 'A delegated task', state: 'ready_for_review' }),
    ];
    render(<AgentPanel {...props({ activity: { status: 'ready', items: runs } })} />);

    expect(screen.getByText('Done')).toBeTruthy();
    expect(screen.getByText('Ready for review')).toBeTruthy();
  });

  it('lists runs with their status word and opens one', () => {
    const onOpenRun = vi.fn();
    const runs = [
      run('r1', { conversationTitle: 'Competitor brief', state: 'awaiting_approval' }),
      run('r2', { conversationTitle: 'Pricing check', state: 'partial' }),
    ];
    render(<AgentPanel {...props({ activity: { status: 'ready', items: runs }, onOpenRun })} />);

    expect(screen.getByText('Needs input')).toBeTruthy();
    expect(screen.getByText('Partly done')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Competitor brief' }));
    expect(onOpenRun).toHaveBeenCalledWith(runs[0]);
  });

  it('names runs the way the host does, because an agent can run in one conversation', () => {
    const runs = [
      run('r1', { conversationTitle: 'Agent thread' }),
      run('r2', { conversationTitle: 'Agent thread' }),
    ];
    render(
      <AgentPanel
        {...props({
          activity: { status: 'ready', items: runs },
          runTitle: (item) => `Run ${item.id}`,
        })}
      />,
    );

    expect(screen.getByText('Run r1')).toBeTruthy();
    expect(screen.getByText('Run r2')).toBeTruthy();
    expect(screen.queryByText('Agent thread')).toBeNull();
  });

  it('shows the next run of a schedule and says when one is paused', () => {
    render(
      <AgentPanel
        {...props({
          tab: 'upcoming',
          upcoming: {
            status: 'ready',
            items: [schedule(), schedule({ id: 's2', name: 'Old digest', status: 'paused' })],
          },
        })}
      />,
    );

    const next = screen.getByText('Monday brief').parentElement as HTMLElement;
    expect(next.textContent).toContain('Next:');
    expect(next.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-07T09:00:00.000Z');
    expect((screen.getByText('Old digest').parentElement as HTMLElement).textContent).toContain(
      'Paused',
    );
  });

  it('lists outputs as links, newest first as given', () => {
    render(
      <AgentPanel
        {...props({
          tab: 'outputs',
          outputs: {
            status: 'ready',
            items: [
              { id: 'f1', name: 'brief.pdf', href: '/files/f1', sizeLabel: '1.2 MB' },
              { id: 'f2', name: 'notes.md', href: '/files/f2' },
            ],
          },
        })}
      />,
    );

    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['brief.pdf', 'notes.md']);
    expect(links[0]?.getAttribute('href')).toBe('/files/f1');
  });

  it.each([
    ['activity', 'No runs yet.'],
    ['upcoming', 'Nothing scheduled.'],
    ['memory', 'Nothing saved.'],
    ['outputs', 'No files yet.'],
  ] as const)('says the %s tab is empty in one line', (tab, line) => {
    render(<AgentPanel {...props({ tab })} />);

    expect(screen.getByText(line)).toBeTruthy();
  });

  it('shows a spinner while a tab loads', () => {
    render(<AgentPanel {...props({ activity: { status: 'loading' } })} />);

    expect(screen.getByLabelText('Loading')).toBeTruthy();
  });

  it('shows the error and retries', () => {
    const onRetry = vi.fn();
    render(
      <AgentPanel
        {...props({
          outputs: { status: 'error', message: 'Could not load files.', onRetry },
          tab: 'outputs',
        })}
      />,
    );

    expect(screen.getByRole('alert').textContent).toContain('Could not load files.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('AgentPanel memory', () => {
  const items = [
    { id: 'm1', text: 'Prefers short briefs', updatedAt: NOW },
    { id: 'm2', text: 'Works in Berlin time', updatedAt: NOW },
  ];

  function memoryProps(overrides: Partial<AgentPanelProps['memory']> = {}): AgentPanelProps {
    return props({
      tab: 'memory',
      memory: {
        section: { status: 'ready', items },
        enabled: true,
        onEnabledChange: vi.fn(),
        onDelete: vi.fn(),
        onDeleteAll: vi.fn(),
        ...overrides,
      },
    });
  }

  it('lists the saved items', () => {
    render(<AgentPanel {...memoryProps()} />);

    expect(screen.getByText('Prefers short briefs')).toBeTruthy();
    expect(screen.getByText('Works in Berlin time')).toBeTruthy();
  });

  it('switches memory off and says what that means in one line', () => {
    const onEnabledChange = vi.fn();
    const { rerender } = render(<AgentPanel {...memoryProps({ onEnabledChange })} />);

    const toggle = screen.getByRole('switch', { name: 'Use memory' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);
    expect(onEnabledChange).toHaveBeenCalledWith(false);

    rerender(<AgentPanel {...memoryProps({ enabled: false })} />);
    expect(screen.getByRole('switch', { name: 'Use memory' }).getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(screen.getByText(/Memory is off/)).toBeTruthy();
  });

  it('lets the person choose whether the agent also uses their account memory', () => {
    const onUsesAccountMemoryChange = vi.fn();
    const { rerender } = render(
      <AgentPanel {...memoryProps({ usesAccountMemory: true, onUsesAccountMemoryChange })} />,
    );

    const toggle = screen.getByRole('switch', { name: 'Use my account memory' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(toggle.getAttribute('aria-describedby')).toBeTruthy();
    expect(
      screen.getByText('Also lets Research assistant read what you saved in your account memory.'),
    ).toBeTruthy();
    fireEvent.click(toggle);
    expect(onUsesAccountMemoryChange).toHaveBeenCalledWith(false);

    rerender(
      <AgentPanel {...memoryProps({ usesAccountMemory: false, onUsesAccountMemoryChange })} />,
    );
    expect(
      screen.getByRole('switch', { name: 'Use my account memory' }).getAttribute('aria-checked'),
    ).toBe('false');
  });

  it('offers the account memory choice only while memory is on and the host can change it', () => {
    const onUsesAccountMemoryChange = vi.fn();
    const { rerender } = render(<AgentPanel {...memoryProps()} />);
    expect(screen.queryByRole('switch', { name: 'Use my account memory' })).toBeNull();

    rerender(
      <AgentPanel
        {...memoryProps({ enabled: false, usesAccountMemory: true, onUsesAccountMemoryChange })}
      />,
    );
    expect(screen.queryByRole('switch', { name: 'Use my account memory' })).toBeNull();
  });

  it('confirms before deleting one item, then deletes that item', async () => {
    const onDelete = vi.fn();
    render(<AgentPanel {...memoryProps({ onDelete })} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete memory: Prefers short briefs' }));
    expect(onDelete).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('cannot be undone');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith('m1'));
  });

  it('confirms before deleting everything, and says what is kept', async () => {
    const onDeleteAll = vi.fn();
    render(<AgentPanel {...memoryProps({ onDeleteAll })} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete all memory' }));
    expect(onDeleteAll).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('All 2 saved items are deleted');
    expect(dialog.textContent).toContain('Your account memory is kept');
    expect(dialog.textContent).toContain('cannot be undone');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete all' }));
    await waitFor(() => expect(onDeleteAll).toHaveBeenCalledTimes(1));
  });

  it('counts one saved item in the singular', async () => {
    render(
      <AgentPanel
        {...memoryProps({
          section: { status: 'ready', items: [items[0] as (typeof items)[number]] },
        })}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete all memory' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('The saved item is deleted');
    expect(dialog.textContent).not.toContain('All 1');
  });

  it('deletes nothing when the person cancels', async () => {
    const onDelete = vi.fn();
    render(<AgentPanel {...memoryProps({ onDelete })} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete memory: Prefers short briefs' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('offers no Delete all for an empty list', () => {
    render(<AgentPanel {...memoryProps({ section: { status: 'ready', items: [] } })} />);

    expect(screen.queryByRole('button', { name: 'Delete all memory' })).toBeNull();
  });

  it('gives its controls a focus ring and 44px targets on a coarse pointer', () => {
    render(<AgentPanel {...memoryProps()} />);

    for (const control of [
      screen.getByRole('switch', { name: 'Use memory' }),
      screen.getByRole('button', { name: 'Delete memory: Prefers short briefs' }),
      screen.getByRole('button', { name: 'Delete all memory' }),
    ]) {
      expect(control.className).toContain('focus-visible:ring-2');
      expect(control.className).toContain('pointer-coarse:min-h-11');
    }
  });
});
