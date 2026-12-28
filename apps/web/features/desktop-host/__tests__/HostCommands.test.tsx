import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DesktopRuntimeError,
  type HostBridge,
  type HostCommand,
} from '@agiworkforce/local-runtime-contract';
import { Sidebar } from '@agiworkforce/ui';
import { useUIStore } from '@shared/stores/layout-store';
import { onAppCommand } from '@shared/lib/app-commands';
import { useChatStore } from '@shared/stores/web-chat-store';
import type { QueuedFollowUp } from '@features/chat/lib/queued-follow-ups';
import { PageFindBar } from '../components/PageFindBar';
import { useHostCommands } from '../hooks/use-host-commands';

const { pickWorkspaceRoot, toast } = vi.hoisted(() => ({
  pickWorkspaceRoot: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));

vi.mock('sonner', () => ({ toast }));

vi.mock('../lib/runtime-client', () => ({
  pickWorkspaceRoot,
}));

let deliver: ((command: HostCommand) => void) | null = null;
let released = 0;

function fakeHost(): HostBridge {
  return {
    platform: 'electron-darwin',
    appVersion: '1.2.0',
    onHostCommand: (callback: (command: HostCommand) => void) => {
      deliver = callback;
      return () => {
        released += 1;
        deliver = null;
      };
    },
  } as unknown as HostBridge;
}

function Harness({ host }: { host: HostBridge | null }) {
  useHostCommands(host);
  return (
    <>
      <p>alpha beta alpha</p>
      <PageFindBar />
    </>
  );
}

beforeEach(() => {
  deliver = null;
  released = 0;
  pickWorkspaceRoot.mockReset();
  toast.mockReset();
  toast.error.mockReset();
  useUIStore.getState().setSidebarCollapsed(false);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('host commands', () => {
  it('collapses and restores the sidebar the page already owns', () => {
    render(<Harness host={fakeHost()} />);

    deliver?.('toggle-sidebar');
    expect(useUIStore.getState().sidebarCollapsed).toBe(true);

    deliver?.('toggle-sidebar');
    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
  });

  it('saves the chat name being written and folds the list, as Command B does', async () => {
    const onRename = vi.fn();
    function List() {
      const collapsed = useUIStore((state) => state.sidebarCollapsed);
      const setCollapsed = useUIStore((state) => state.setSidebarCollapsed);
      return (
        <Sidebar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed(!collapsed)}
          sessions={[{ id: 'chat-1', title: 'Harbor plan', updatedAt: new Date().toISOString() }]}
          onNewChat={vi.fn()}
          onOpenSearch={vi.fn()}
          onDelete={vi.fn()}
          onSelect={vi.fn()}
          onRename={onRename}
        />
      );
    }
    render(
      <>
        <Harness host={fakeHost()} />
        <List />
      </>,
    );
    fireEvent.click(screen.getByLabelText('More options for Harbor plan'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    fireEvent.input(screen.getByRole('textbox', { name: 'Chat name' }), {
      target: { value: 'Harbor budget' },
    });

    await act(async () => deliver?.('toggle-sidebar'));

    expect(onRename).toHaveBeenCalledExactlyOnceWith('chat-1', 'Harbor budget');
    expect(useUIStore.getState().sidebarCollapsed).toBe(true);
    expect(screen.queryByRole('textbox', { name: 'Chat name' })).toBeNull();
  });

  it('delegates the sidebar toggle to a surface that owns its sidebar', () => {
    const toggle = vi.fn();
    const stop = onAppCommand('toggle-sidebar', toggle);
    try {
      render(<Harness host={fakeHost()} />);
      deliver?.('toggle-sidebar');

      expect(toggle).toHaveBeenCalledTimes(1);
      expect(useUIStore.getState().sidebarCollapsed).toBe(false);
    } finally {
      stop();
    }
  });

  it('asks the page to open a side chat through the command the pane listens for', () => {
    const opened = vi.fn();
    const stop = onAppCommand('toggle-side-chat', opened);
    render(<Harness host={fakeHost()} />);

    deliver?.('toggle-side-chat');

    expect(opened).toHaveBeenCalledTimes(1);
    stop();
  });

  it('starts and stops a performance trace from the public window command', () => {
    performance.clearMarks('agi-desktop-trace-start');
    performance.clearMeasures('agi-desktop-trace');
    render(<Harness host={fakeHost()} />);

    deliver?.('start-performance-trace');
    expect(performance.getEntriesByName('agi-desktop-trace-start', 'mark')).toHaveLength(1);
    expect(performance.getEntriesByName('agi-desktop-trace', 'measure')).toHaveLength(0);

    deliver?.('start-performance-trace');
    expect(performance.getEntriesByName('agi-desktop-trace-start', 'mark')).toHaveLength(0);
    expect(performance.getEntriesByName('agi-desktop-trace', 'measure').length).toBeGreaterThan(0);
    performance.clearMeasures('agi-desktop-trace');
  });

  it('asks the page to open a new tab through the command the pane listens for', () => {
    const opened = vi.fn();
    const stop = onAppCommand('new-tab', opened);
    render(<Harness host={fakeHost()} />);

    deliver?.('new-tab');

    expect(opened).toHaveBeenCalledTimes(1);
    stop();
  });

  it('asks the page to focus the composer through the command the pane listens for', () => {
    const opened = vi.fn();
    const stop = onAppCommand('focus-follow-up', opened);
    render(<Harness host={fakeHost()} />);

    deliver?.('focus-follow-up');

    expect(opened).toHaveBeenCalledTimes(1);
    stop();
  });

  it('asks the page to close the tabs to the right through the command the tab strip listens for', () => {
    const opened = vi.fn();
    const stop = onAppCommand('close-tabs-to-the-right', opened);
    render(<Harness host={fakeHost()} />);

    deliver?.('close-tabs-to-the-right');

    expect(opened).toHaveBeenCalledTimes(1);
    stop();
  });

  it('asks the page to close the other tabs through the command the tab strip listens for', () => {
    const opened = vi.fn();
    const stop = onAppCommand('close-other-tabs', opened);
    render(<Harness host={fakeHost()} />);

    deliver?.('close-other-tabs');

    expect(opened).toHaveBeenCalledTimes(1);
    stop();
  });

  it('asks the page to show the file tree through the command the pane listens for', () => {
    const opened = vi.fn();
    const stop = onAppCommand('toggle-files', opened);
    render(<Harness host={fakeHost()} />);

    deliver?.('toggle-files');

    expect(opened).toHaveBeenCalledTimes(1);
    stop();
  });

  it('asks the page to show the terminal through the command the pane listens for', () => {
    const opened = vi.fn();
    const stop = onAppCommand('toggle-terminal', opened);
    render(<Harness host={fakeHost()} />);

    deliver?.('toggle-terminal');

    expect(opened).toHaveBeenCalledTimes(1);
    stop();
  });

  it('opens the feedback dialog through the command the surfaces listen for', () => {
    const opened = vi.fn();
    const stop = onAppCommand('open-feedback', opened);
    render(<Harness host={fakeHost()} />);

    deliver?.('send-feedback');

    expect(opened).toHaveBeenCalledTimes(1);
    stop();
  });

  it('opens the shortcut sheet through the command the surfaces listen for', () => {
    const opened = vi.fn();
    const stop = onAppCommand('open-shortcuts', opened);
    render(<Harness host={fakeHost()} />);

    deliver?.('show-keyboard-shortcuts');

    expect(opened).toHaveBeenCalledTimes(1);
    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
    stop();
  });

  it.each([
    ['find', 'find'],
    ['open-search', 'open-search'],
    ['previous-chat', 'previous-chat'],
    ['next-chat', 'next-chat'],
    ['new-temporary-chat', 'new-temporary-chat'],
  ] as const)('turns the %s menu command into the %s app command', (command, appCommand) => {
    const answered = vi.fn();
    const stop = onAppCommand(appCommand, answered);
    render(<Harness host={fakeHost()} />);

    deliver?.(command);

    expect(answered).toHaveBeenCalledTimes(1);
    stop();
  });

  it('tells every running turn to stop, and holds the messages that would start new ones', () => {
    const stopped = vi.fn();
    const release = onAppCommand('stop-running-turns', stopped);
    const waiting: QueuedFollowUp = {
      id: 'q1',
      args: { content: 'and then this' } as unknown as QueuedFollowUp['args'],
      toolsLabel: null,
      invertFollowUp: false,
    };
    useChatStore.getState().setQueuedFollowUps('chat-1', () => [waiting]);
    render(<Harness host={fakeHost()} />);

    deliver?.('stop-running-turns');

    expect(stopped).toHaveBeenCalledTimes(1);
    expect(useChatStore.getState().queuedFollowUpsByConversation['chat-1']).toEqual([
      { ...waiting, held: true },
    ]);
    useChatStore.getState().setQueuedFollowUps('chat-1', () => []);
    release();
  });

  it('ignores a command from a newer shell instead of opening the shortcut sheet', () => {
    const opened = vi.fn();
    const stop = onAppCommand('open-shortcuts', opened);
    render(<Harness host={fakeHost()} />);

    deliver?.('open-the-pod-bay-doors' as HostCommand);

    expect(opened).not.toHaveBeenCalled();
    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
    stop();
  });

  it('subscribes to nothing in a browser', () => {
    render(<Harness host={null} />);

    expect(deliver).toBeNull();
  });

  it('asks the page to open New Project without creating one', async () => {
    const open = vi.fn();
    const stop = onAppCommand('new-project', open);
    render(<Harness host={fakeHost()} />);

    await act(async () => {
      deliver?.('new-project');
    });

    expect(open).toHaveBeenCalledTimes(1);
    stop();
  });

  it('opens Find on the page the window is showing', async () => {
    render(<Harness host={fakeHost()} />);

    await act(async () => {
      deliver?.('find');
    });
    const field = await screen.findByRole('textbox', { name: 'Find in page' });
    expect(field).toBeTruthy();
  });

  it('approves the folder File > Open Folder asks for and shows its name', async () => {
    pickWorkspaceRoot.mockResolvedValue({ id: 'root-1', name: 'Notes', path: '/work/notes' });
    render(<Harness host={fakeHost()} />);

    await act(async () => {
      deliver?.('open-folder');
    });

    expect(pickWorkspaceRoot).toHaveBeenCalledWith('folder');
    expect(toast).toHaveBeenCalledWith('Folder open: Notes');
  });

  it('leaves the window unchanged when the folder dialog is cancelled', async () => {
    pickWorkspaceRoot.mockRejectedValue(
      new DesktopRuntimeError({ code: 'cancelled', message: 'No folder was chosen.' }),
    );
    render(<Harness host={fakeHost()} />);

    await act(async () => {
      deliver?.('open-folder');
    });

    await waitFor(() => expect(pickWorkspaceRoot).toHaveBeenCalledWith('folder'));
    expect(toast).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('says why a folder was not taken', async () => {
    const message = 'Choose a folder inside your home folder.';
    pickWorkspaceRoot.mockRejectedValue(
      new DesktopRuntimeError({ code: 'invalid-arguments', message }),
    );
    render(<Harness host={fakeHost()} />);

    await act(async () => {
      deliver?.('open-folder');
    });

    expect(toast.error).toHaveBeenCalledWith(message);
    expect(toast).not.toHaveBeenCalled();
  });

  it('releases the subscription when it unmounts', () => {
    const view = render(<Harness host={fakeHost()} />);

    view.unmount();

    expect(released).toBe(1);
    expect(deliver).toBeNull();
  });
});
