import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOUCH_TARGET_CLASS } from '@agiworkforce/ui';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useCouncilPanelStore } from '@/features/council';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { useResearchPanelStore } from '../../stores/research-panel-store';
import { ChatSidePanel } from './ChatSidePanel';
import { SidePanelButton } from './SidePanelButton';
import { useSidePanelStore } from './side-panel-store';
import { useDropMissingFiles, useSidePanel, type SidePanelControls } from './use-side-panel';

type PreviewModule = typeof import('../artifacts/ArtifactPreview');
type ResearchModule = typeof import('../research/ResearchPanel');
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../artifacts/ArtifactPreview', async (importOriginal) => ({
  ...(await importOriginal<PreviewModule>()),
  ArtifactPreview: ({ artifact }: { artifact: { title?: string } }) => (
    <div data-testid="artifact-preview">{artifact.title}</div>
  ),
}));
vi.mock('../research/ResearchPanel', async (importOriginal) => ({
  ...(await importOriginal<ResearchModule>()),
  ResearchPanel: () => <p>research page</p>,
}));
vi.mock('@/features/council/components/CouncilPanel', () => ({
  CouncilPanel: () => <p>council page</p>,
}));

const CHAT = '3b9d6f2e-8c4a-4e1b-9a7d-5f2c8e6b1a3d';
const OTHER_CHAT = '5e0c1a52-7b1f-4c0a-8f6e-0c9a1d2b3e4f';

const shown = { panel: null as SidePanelControls | null };

function Page({ chat, coversChat = false }: { chat: string | null; coversChat?: boolean }) {
  const controls = useSidePanel({ enabled: true, conversationId: chat });
  useDropMissingFiles(chat);
  useEffect(() => {
    shown.panel = controls;
  }, [controls]);
  return (
    <div data-testid="row">
      {controls.open && !coversChat ? null : <SidePanelButton panel={controls} />}
      <ChatSidePanel
        panel={controls}
        coversChat={coversChat}
        messages={[]}
        sideChatParentId={chat}
        project={null}
        agent={null}
        browser={false}
        research={{}}
        researchWindow={null}
        onRequestEdits={() => true}
        onWriteFirst={() => undefined}
      />
    </div>
  );
}

function addFile(id: string, title: string, chat = CHAT) {
  useArtifactsStore
    .getState()
    .addArtifactForMessage(
      `message-${id}`,
      { id, type: 'html', language: 'html', title, content: `<p>${title}</p>` },
      chat,
    );
}

function openFile(id: string) {
  act(() => {
    useArtifactsStore.getState().selectArtifact(id);
    useArtifactsStore.getState().setPanelOpen(true);
  });
}

const panel = () => screen.queryByRole('complementary', { name: 'Side panel' });
const tabNames = () => screen.queryAllByRole('tab').map((tab) => tab.textContent);
const shownTab = () => screen.getByRole('tab', { selected: true }).textContent;

beforeEach(() => {
  localStorage.clear();
  useSidePanelStore.getState().reset();
  useArtifactsStore.getState().reset();
  useResearchPanelStore.getState().reset();
  useCouncilPanelStore.setState({ panelOpen: false, runId: null, view: 'progress', agentId: null });
  useChatStore.setState({ activeConversationId: CHAT });
  addFile('alpha', 'Alpha');
  addFile('beta', 'Beta');
});
afterEach(cleanup);

describe('one side panel with its content as tabs', () => {
  it('gives each file a tab and keeps the ones already open', () => {
    render(<Page chat={CHAT} />);
    expect(panel()).toBeNull();

    openFile('alpha');
    expect(tabNames()).toEqual(['Alpha']);
    openFile('beta');
    expect(tabNames()).toEqual(['Alpha', 'Beta']);
    expect(shownTab()).toBe('Beta');
    expect(screen.getByTestId('artifact-preview')).toHaveTextContent('Beta');
  });

  it('puts research beside the files instead of in their place', () => {
    render(<Page chat={CHAT} />);
    openFile('alpha');
    act(() => useResearchPanelStore.getState().openPanel(CHAT, 'message-1', [], []));

    expect(tabNames()).toEqual(['Alpha', 'Sources']);
    expect(screen.getByText('research page')).toBeInTheDocument();
    expect(useArtifactsStore.getState().panelOpen).toBe(false);

    fireEvent.click(screen.getByRole('tab', { name: 'Alpha' }));
    expect(screen.getByTestId('artifact-preview')).toHaveTextContent('Alpha');
    expect(useResearchPanelStore.getState().panelOpen).toBe(false);
  });

  it('keeps one tab for a council that went on under a new id', () => {
    render(<Page chat={CHAT} />);
    act(() => useCouncilPanelStore.getState().open('run-1'));
    act(() => useCouncilPanelStore.getState().open('run-2', 'progress', 'run-1'));
    expect(tabNames()).toEqual(['Council']);
    expect(useCouncilPanelStore.getState()).toMatchObject({ panelOpen: true, runId: 'run-2' });
  });

  it('gives each council a tab, and leaves it with its chat', async () => {
    const { rerender } = render(<Page chat={CHAT} />);
    openFile('alpha');
    act(() => useCouncilPanelStore.getState().open('run-1', 'findings'));
    expect(tabNames()).toEqual(['Alpha', 'Council']);
    expect(await screen.findByText('council page')).toBeInTheDocument();
    expect(useArtifactsStore.getState().panelOpen).toBe(false);

    act(() => useCouncilPanelStore.getState().open('run-2'));
    expect(tabNames()).toEqual(['Alpha', 'Council', 'Council']);
    fireEvent.click(screen.getAllByRole('tab', { name: 'Council' })[0]!);
    expect(useCouncilPanelStore.getState()).toMatchObject({ panelOpen: true, runId: 'run-1' });

    fireEvent.click(screen.getByRole('tab', { name: 'Alpha' }));
    expect(useCouncilPanelStore.getState().panelOpen).toBe(false);
    fireEvent.click(screen.getAllByRole('tab', { name: 'Council' })[0]!);
    expect(useCouncilPanelStore.getState()).toMatchObject({ panelOpen: true, runId: 'run-1' });

    rerender(<Page chat={OTHER_CHAT} />);
    expect(panel()).toBeNull();
    expect(useCouncilPanelStore.getState().panelOpen).toBe(false);
    rerender(<Page chat={CHAT} />);
    expect(shownTab()).toBe('Council');
    expect(useCouncilPanelStore.getState()).toMatchObject({ panelOpen: true, runId: 'run-1' });
  });

  it('shows the neighbour when the tab on show is closed, and goes with the last one', () => {
    render(<Page chat={CHAT} />);
    openFile('alpha');
    openFile('beta');

    fireEvent.click(screen.getByRole('button', { name: 'Close Beta' }));
    expect(shownTab()).toBe('Alpha');
    fireEvent.click(screen.getByRole('button', { name: 'Close Alpha' }));
    expect(panel()).toBeNull();
    expect(useArtifactsStore.getState().panelOpen).toBe(false);
  });

  it('comes back with the same tabs from the button at the same place', () => {
    render(<Page chat={CHAT} />);
    openFile('alpha');
    openFile('beta');
    fireEvent.click(screen.getByRole('button', { name: 'Close side panel' }));
    expect(panel()).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Open side panel' }));
    expect(tabNames()).toEqual(['Alpha', 'Beta']);
    expect(shownTab()).toBe('Beta');
  });

  it('belongs to its chat', () => {
    const { rerender } = render(<Page chat={CHAT} />);
    openFile('alpha');

    act(() => useChatStore.setState({ activeConversationId: OTHER_CHAT }));
    rerender(<Page chat={OTHER_CHAT} />);
    expect(panel()).toBeNull();
    expect(useArtifactsStore.getState().panelOpen).toBe(false);

    act(() => useChatStore.setState({ activeConversationId: CHAT }));
    rerender(<Page chat={CHAT} />);
    expect(shownTab()).toBe('Alpha');
    expect(screen.getByTestId('artifact-preview')).toHaveTextContent('Alpha');
  });

  it('goes with a new chat when the first message gives it an id', () => {
    const { rerender } = render(<Page chat={null} />);
    act(() => shown.panel?.openPage('files'));
    act(() => useChatStore.setState({ streamingConversationIds: [OTHER_CHAT] }));
    rerender(<Page chat={OTHER_CHAT} />);

    expect(shownTab()).toBe('Files');
    act(() => useChatStore.setState({ streamingConversationIds: [] }));
  });

  it('drops the tab of a file that was deleted', () => {
    render(<Page chat={CHAT} />);
    openFile('alpha');
    openFile('beta');
    act(() => useArtifactsStore.getState().removeArtifact('beta'));

    expect(tabNames()).toEqual(['Alpha']);
  });

  it('keeps the width of every tab under a finger, whichever is on show', () => {
    render(<Page chat={CHAT} />);
    openFile('alpha');
    openFile('beta');
    const roomOf = (tab: HTMLElement) =>
      [...tab.classList].filter((name) => /(^|:)(p[esx]|w|min-w|max-w)-/.test(name));
    const [first, second] = screen.getAllByRole('tab');
    expect(roomOf(first!)).toEqual(roomOf(second!));
    expect(roomOf(first!)).toContain('pointer-coarse:pe-9');
    const close = screen.getByRole('button', { name: 'Close Beta' });
    for (const name of TOUCH_TARGET_CLASS.split(' ').slice(1)) expect(close).toHaveClass(name);
  });

  it('moves between tabs with the arrow keys and closes one with Delete', async () => {
    const user = userEvent.setup();
    render(<Page chat={CHAT} />);
    openFile('alpha');
    openFile('beta');

    screen.getByRole('tab', { name: 'Beta' }).focus();
    await user.keyboard('{ArrowLeft}');
    expect(shownTab()).toBe('Alpha');
    expect(screen.getByRole('tab', { name: 'Alpha' })).toHaveFocus();
    await user.keyboard('{Delete}');
    expect(tabNames()).toEqual(['Beta']);
  });
});

describe('where the keyboard is after each step in the side panel', () => {
  const press = async (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) => {
    act(() => screen.getByRole('button', { name }).focus());
    await user.keyboard('{Enter}');
  };

  it('stands on the button at the same place when the panel opens and closes', async () => {
    const user = userEvent.setup();
    render(<Page chat={CHAT} />);
    await press(user, 'Open side panel');
    expect(screen.getByRole('button', { name: 'Close side panel' })).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Open side panel' })).toHaveFocus();
  });

  it('goes to the new tab, and to the search field for the plus', async () => {
    const user = userEvent.setup();
    render(<Page chat={CHAT} />);
    await press(user, 'Open side panel');
    await press(user, /^Files/);
    expect(screen.getByRole('tab', { name: 'Files' })).toHaveFocus();

    await press(user, 'New tab');
    expect(screen.getByRole('textbox', { name: 'Search files' })).toHaveFocus();
    await press(user, 'Open Alpha');
    expect(screen.getByRole('tab', { name: 'Alpha' })).toHaveFocus();
  });

  it('goes to the neighbour when a tab is closed', async () => {
    const user = userEvent.setup();
    render(<Page chat={CHAT} />);
    openFile('alpha');
    openFile('beta');
    await press(user, 'Close Beta');
    expect(screen.getByRole('tab', { name: 'Alpha' })).toHaveFocus();
    await user.keyboard('{Delete}');
    expect(screen.getByRole('button', { name: 'Open side panel' })).toHaveFocus();
  });

  it('leaves the caret out of a side chat that only comes forward, and puts it in one that is asked for', async () => {
    const user = userEvent.setup();
    render(<Page chat={CHAT} />);
    act(() => shown.panel!.openPage('side-chat'));
    const field = () => screen.getByRole('textbox', { name: 'Message' });
    expect(field()).toHaveFocus();
    openFile('alpha');

    await press(user, 'Close Alpha');
    expect(field()).not.toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Side chat' })).toHaveFocus();

    openFile('alpha');
    await user.click(screen.getByRole('tab', { name: 'Side chat' }));
    expect(field()).toHaveFocus();
  });

  it('stays on the button that takes the place of Full view', async () => {
    const user = userEvent.setup();
    render(<Page chat={CHAT} />);
    openFile('alpha');
    await press(user, 'Full view');
    expect(screen.getByRole('button', { name: 'Exit full view' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Full view' })).toHaveFocus();
  });

  it('is left alone when something else opens a tab', () => {
    render(<Page chat={CHAT} />);
    openFile('alpha');
    expect(document.body).toHaveFocus();
  });
});

describe('the row of tabs for a screen reader', () => {
  it('holds only tabs, and each says that Delete closes it', () => {
    render(<Page chat={CHAT} />);
    openFile('alpha');
    openFile('beta');
    const list = screen.getByRole('tablist', { name: 'Side panel' });
    const tabs = screen.getAllByRole('tab');

    expect(within(list).queryByRole('button')).toBeNull();
    expect(list.getAttribute('aria-owns')?.split(' ')).toEqual(tabs.map((tab) => tab.id));
    for (const tab of tabs) expect(tab).toHaveAttribute('aria-keyshortcuts', 'Delete');
    expect(screen.getByRole('button', { name: 'Close Beta' })).toHaveClass('h-6', 'w-6');
  });
});

describe('the files of a chat', () => {
  it('offers a new document in words while there is none', () => {
    act(() => useArtifactsStore.getState().reset());
    render(<Page chat={CHAT} />);
    act(() => shown.panel?.openPage('files'));

    expect(screen.queryByRole('textbox', { name: 'Search files' })).toBeNull();
    expect(screen.getByRole('button', { name: 'New document' })).toHaveTextContent('New document');
  });

  it('keeps the small button beside the search field once there are files', () => {
    render(<Page chat={CHAT} />);
    act(() => shown.panel?.openPage('files'));

    expect(screen.getByRole('textbox', { name: 'Search files' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New from template' })).toBeInTheDocument();
  });
});

describe('the page a new tab starts on', () => {
  it('lists what this surface has and finds a file by its name', async () => {
    const user = userEvent.setup();
    render(<Page chat={CHAT} />);
    await user.click(screen.getByRole('button', { name: 'Open side panel' }));

    const shown = within(panel()!);
    expect(shown.queryByRole('button', { name: /Browser/ })).toBeNull();
    expect(shown.getByRole('button', { name: /^Side chat/ })).toBeInTheDocument();
    expect(shown.getByRole('button', { name: 'Research reports' })).toBeInTheDocument();
    await user.type(shown.getByRole('textbox', { name: 'Search files' }), 'bet');
    expect(shown.queryByRole('button', { name: 'Open Alpha' })).toBeNull();
    await user.click(shown.getByRole('button', { name: 'Open Beta' }));

    expect(tabNames()).toEqual(['Beta']);
  });

  it('opens from the plus after the last tab', () => {
    render(<Page chat={CHAT} />);
    openFile('alpha');
    fireEvent.click(screen.getByRole('button', { name: 'New tab' }));

    expect(screen.getByRole('textbox', { name: 'Search files' })).toBeInTheDocument();
    expect(tabNames()).toEqual(['Alpha']);
    expect(screen.queryByRole('tab', { selected: true })).toBeNull();
  });

  it('says why a side chat has to wait and what to do', async () => {
    const user = userEvent.setup();
    render(<Page chat={null} />);
    await user.click(screen.getByRole('button', { name: 'Open side panel' }));
    await user.click(screen.getByRole('button', { name: /^Side chat/ }));

    expect(screen.getByText(/Send your first message/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Write a message' })).toBeInTheDocument();
  });
});

describe('the size of the side panel', () => {
  const share = () => useSidePanelStore.getState().share;
  const handle = () => screen.getByRole('separator', { name: 'Width of the side panel' });

  beforeEach(() => {
    render(<Page chat={CHAT} />);
    openFile('alpha');
    screen.getByTestId('row').getBoundingClientRect = () => new DOMRect(200, 0, 1200, 800);
  });

  function drag(clientX: number) {
    fireEvent.pointerDown(handle(), { button: 0, clientX: 800 });
    act(() => {
      window.dispatchEvent(new MouseEvent('pointermove', { clientX }));
      window.dispatchEvent(new MouseEvent('pointerup', { clientX }));
    });
  }

  it('starts at half, follows the pointer and stops when it is let go', () => {
    expect(share()).toBe(0.5);
    drag(1400 - 600);
    expect(share()).toBeCloseTo(0.5);
    drag(1400 - 480);
    expect(share()).toBeCloseTo(0.4);
    act(() => {
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 300 }));
    });
    expect(share()).toBeCloseTo(0.4);
    expect(document.body.style.getPropertyValue('user-select')).toBe('');
  });

  it('keeps 360 px for itself and 320 px for the chat', () => {
    drag(1390);
    expect(share()).toBeCloseTo(360 / 1200);
    drag(0);
    expect(share()).toBeCloseTo(880 / 1200);
  });

  it('goes back to half on a double press, and moves with the keyboard', () => {
    drag(1400 - 480);
    fireEvent.doubleClick(handle());
    expect(share()).toBe(0.5);
    fireEvent.keyDown(handle(), { key: 'ArrowLeft' });
    expect(share()).toBeCloseTo(0.52);
    fireEvent.keyDown(handle(), { key: 'ArrowRight' });
    fireEvent.keyDown(handle(), { key: 'ArrowRight' });
    expect(share()).toBeCloseTo(0.48);
  });
});

describe('the side panel with the whole room', () => {
  it('fills the chat’s place and gives it back on Escape', () => {
    render(<Page chat={CHAT} />);
    openFile('alpha');
    fireEvent.click(screen.getByRole('button', { name: 'Full view' }));
    expect(shown.panel?.fullView).toBe(true);
    expect(screen.queryByRole('separator')).toBeNull();
    expect(screen.getByRole('button', { name: 'Exit full view' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(shown.panel?.fullView).toBe(false);
    expect(shownTab()).toBe('Alpha');
  });

  it('covers a narrow chat as a dialog that keeps the keyboard and closes on Escape', () => {
    render(<Page chat={CHAT} coversChat />);
    const opener = screen.getByRole('button', { name: 'Open side panel' });
    opener.focus();
    openFile('alpha');

    const dialog = screen.getByRole('dialog', { name: 'Side panel' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Side panel' })).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('closes on Escape after a page was opened in it, wherever the focus is', async () => {
    const user = userEvent.setup();
    render(<Page chat={CHAT} coversChat />);
    const opener = screen.getByRole('button', { name: 'Open side panel' });
    await user.click(opener);
    await user.click(screen.getByRole('button', { name: /^Files/ }));
    expect(screen.getByRole('tab', { name: 'Files' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Side panel' })).toBeNull();
    expect(opener).toHaveFocus();

    await user.click(opener);
    act(() => (document.activeElement as HTMLElement).blur());
    await user.keyboard('{Tab}');
    expect(screen.getByRole('dialog', { name: 'Side panel' })).toContainElement(
      document.activeElement as HTMLElement,
    );
    act(() => (document.activeElement as HTMLElement).blur());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Side panel' })).toBeNull();
    expect(opener).toHaveFocus();
  });
});
