import {
  BILLING_PLAN_PRICING,
  canUseBillingPlanCapability,
  modelsCatalog,
  type BillingPlanTier,
} from '@agiworkforce/types';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onePixelPng } from '@features/chat/lib/__tests__/picture-fixtures';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CLOSED_BROWSER_PANE,
  DEVELOPER_RUNTIME_CAPABILITIES,
  DesktopRuntimeError,
  type DeveloperRuntimeCapability,
  type DeveloperRuntimeModels,
  type DeveloperSessionEvent,
  type LocalDeveloperSession,
} from '@agiworkforce/local-runtime-contract';
import { IME_PROCESSING_KEY_CODE } from '@agiworkforce/unified-chat/ime-composition';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { emitAppCommand, onAppCommand } from '@shared/lib/app-commands';
import {
  LOCAL_CODE_COPY,
  LOCAL_FAILURE_ACTION_LABELS,
  LOCAL_MODEL_UPGRADE_HEADING,
  localCloudModelsPlanLine,
  withPlanModelVerdicts,
} from '../local-code';
import { CODE_MODELS_COPY, CODE_ROUTE_LABELS } from '../code-models';
import { MESSAGE_INPUT_LABEL } from '@features/chat/components/Composer/ComposerInput';
import { CODE_COPY } from '../code-surface';

const readDeveloperSession = vi.fn();
const startDeveloperTurn = vi.fn();
const steerDeveloperTurn = vi.fn();
const interruptDeveloperTurn = vi.fn();
const answerDeveloperApproval = vi.fn();
const answerDeveloperUserInput = vi.fn();
const listWorkspaceFiles = vi.fn();
const deleteDeveloperThread = vi.fn();
const forkDeveloperThread = vi.fn();
const compactDeveloperThread = vi.fn();
const cancelDeveloperThreadSummary = vi.fn();
const archiveDeveloperThread = vi.fn();
const takeOverDeveloperThread = vi.fn();
const browserPaneSupported = vi.fn();
const openBrowserPane = vi.fn();
const hideBrowserPane = vi.fn();
const listeners = new Set<(rootId: string, event: DeveloperSessionEvent) => void>();
let capabilities: ReadonlySet<DeveloperRuntimeCapability> = new Set(DEVELOPER_RUNTIME_CAPABILITIES);
const capabilityReads: unknown[] = [];

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn() }),
  usePathname: () => '/code',
}));

vi.mock('@/features/desktop-host', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readDeveloperSession,
  startDeveloperTurn,
  steerDeveloperTurn,
  interruptDeveloperTurn,
  answerDeveloperApproval,
  answerDeveloperUserInput,
  listWorkspaceFiles,
  deleteDeveloperThread,
  forkDeveloperThread,
  compactDeveloperThread,
  cancelDeveloperThreadSummary,
  archiveDeveloperThread,
  takeOverDeveloperThread,
  browserPaneSupported,
  cancelLocalCommand: vi.fn(),
  readWorkspaceText: vi.fn(),
  startLocalCommand: vi.fn(),
  openWorkspaceInEditor: vi.fn(async () => true),
  useDeveloperCapabilities: (refreshKey?: unknown) => {
    capabilityReads.push(refreshKey);
    return capabilities;
  },
  onDeveloperSessionEvent: (listener: (rootId: string, event: DeveloperSessionEvent) => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
}));
type RuntimeClientModule = typeof import('@/features/desktop-host/lib/runtime-client');
vi.mock('@/features/desktop-host/lib/runtime-client', async (importOriginal) => ({
  ...(await importOriginal<RuntimeClientModule>()),
  openBrowserPane,
  hideBrowserPane,
}));

const { LocalSessionPanel } = await import('./LocalSessionPanel');
const { forgetLocalSession } = await import('../local-session-memory');

const MODE_KEY = 'agi.code.local.agentMode.thread-1';
const CYCLE_KEYS = '{Control>}{Shift>}M{/Shift}{/Control}';

const session: LocalDeveloperSession = {
  id: 'thread-1',
  rootId: 'root-1',
  title: 'Fix the build',
  cwd: '/work/qa-project',
  model: null,
  provider: null,
  trustMode: 'local',
  status: 'idle',
  createdAt: '2026-10-10T10:00:00Z',
  updatedAt: '2026-10-10T10:05:00Z',
  origin: 'desktop',
};

const runtime: DeveloperRuntimeModels = {
  models: [],
  hostModels: [],
  defaultModelId: null,
  defaultAgentMode: 'ask',
  defaultReasoningEffort: null,
  managedSignedIn: false,
};

function renderPanel(
  extra: Partial<
    Pick<
      Parameters<typeof LocalSessionPanel>[0],
      | 'group'
      | 'onForked'
      | 'session'
      | 'runtimeModels'
      | 'planTier'
      | 'cliProgram'
      | 'onNewSessionWith'
      | 'onRename'
      | 'initialPrompt'
      | 'onPromptSent'
    >
  > = {},
  reactStrictMode = false,
) {
  return render(
    <LocalSessionPanel
      session={session}
      group={{ name: 'qa-project', branch: 'main', sessions: [session] }}
      runtimeModels={runtime}
      verbose={false}
      onClose={vi.fn()}
      {...extra}
    />,
    { reactStrictMode },
  );
}

function send(event: DeveloperSessionEvent) {
  act(() => {
    for (const listener of listeners) listener('root-1', event);
  });
}

function composer() {
  return within(screen.getByTestId('local-code-composer'));
}

function modelButton(model = '') {
  return composer().getByRole('button', {
    name: (name) => name.startsWith(`${CODE_COPY.modelControl}: ${model}`),
  });
}

async function openSessionActions(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: CODE_COPY.sessionMenu }));
  return within(await screen.findByRole('menu'));
}

async function chooseSessionAction(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click((await openSessionActions(user)).getByRole('menuitem', { name }));
}

async function startRunningTurn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(composer().getByRole('textbox'), 'long job{Enter}');
  await waitFor(() => expect(startDeveloperTurn).toHaveBeenCalled());
  send({ type: 'turn-started', threadId: 'thread-1', turnId: 'turn-1' });
}

beforeEach(() => {
  vi.clearAllMocks();
  forgetLocalSession('root-1', 'thread-1');
  window.localStorage.clear();
  useSettingsStore.setState({ codeFollowUpQueueMode: 'steer' });
  capabilities = new Set(DEVELOPER_RUNTIME_CAPABILITIES);
  capabilityReads.length = 0;
  readDeveloperSession.mockResolvedValue({
    session,
    messages: [],
    truncated: false,
    activeTurn: null,
  });
  startDeveloperTurn.mockResolvedValue({ turnId: 'turn-1' });
  steerDeveloperTurn.mockResolvedValue({ turnId: 'turn-1' });
  answerDeveloperApproval.mockResolvedValue(true);
  answerDeveloperUserInput.mockResolvedValue(true);
  listWorkspaceFiles.mockResolvedValue([]);
  browserPaneSupported.mockResolvedValue(false);
  openBrowserPane.mockResolvedValue(CLOSED_BROWSER_PANE);
  hideBrowserPane.mockResolvedValue(CLOSED_BROWSER_PANE);
});

it('explains a stopped turn read from disk and clears the notice after a follow-up starts', async () => {
  const user = userEvent.setup();
  readDeveloperSession.mockResolvedValue({
    session: { ...session, status: 'failed' },
    messages: [{ role: 'user', text: 'Inspect the failing build' }],
    truncated: false,
    activeTurn: null,
  });
  renderPanel();

  expect(await screen.findByText('Inspect the failing build')).toBeVisible();
  const notice = await screen.findByText('The previous turn stopped early. You can continue here.');
  expect(notice.closest('[role="status"]')).toBeTruthy();
  await startRunningTurn(user);
  expect(notice).not.toBeInTheDocument();
  expect(startDeveloperTurn).toHaveBeenCalledWith(
    expect.objectContaining({ threadId: session.id, text: 'long job' }),
  );
});

it('uses the saved transcript status instead of a stale failed row in the sidebar', async () => {
  renderPanel({ session: { ...session, status: 'failed' } });
  await waitFor(() => expect(composer().getByRole('textbox')).toBeEnabled());

  expect(screen.queryByText('The previous turn stopped early. You can continue here.')).toBeNull();
});

describe('the Local session side panel', () => {
  it('reopens Browser with the address still being typed after a collapse', async () => {
    browserPaneSupported.mockResolvedValue(true);
    const user = userEvent.setup();
    renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Browser' }));
    const address = screen.getByRole('textbox', { name: 'Web address' });
    await user.type(address, 'http://localhost:3000/next');
    const sidePanel = screen.getByRole('button', { name: 'Side panel' });
    await user.click(sidePanel);
    expect(sidePanel).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('textbox', { name: 'Web address' })).toBeNull();
    expect(hideBrowserPane).toHaveBeenCalled();

    await user.click(sidePanel);
    expect(screen.getByRole('textbox', { name: 'Web address' })).toHaveValue(
      'http://localhost:3000/next',
    );
    expect(screen.queryByRole('complementary', { name: 'Panel shortcuts' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Close browser' }));
    await user.click(sidePanel);
    expect(screen.getByRole('complementary', { name: 'Panel shortcuts' })).toBeVisible();
  });
});

describe('the first prompt from the Code home composer', () => {
  it('starts once when React replays the session effects', async () => {
    const onPromptSent = vi.fn();
    renderPanel(
      {
        initialPrompt: {
          message: { text: 'Read the project README', images: [], contextFiles: [] },
          pictures: [],
        },
        onPromptSent,
      },
      true,
    );

    await waitFor(() =>
      expect(startDeveloperTurn).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'Read the project README' }),
      ),
    );
    expect(onPromptSent).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('local-queued-message')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: LOCAL_CODE_COPY.emptySessionHeading })).toBeNull();
  });
});

describe('the empty local session', () => {
  it('leaves the step count to the Local runtime even when it supports a turn limit', async () => {
    const user = userEvent.setup();
    renderPanel({ runtimeModels: { ...runtime, features: { maxTurns: true, memory: false } } });

    expect(composer().queryByRole('button', { name: /Steps per task/iu })).toBeNull();
    await user.type(composer().getByRole('textbox'), 'Read the project README{Enter}');

    await waitFor(() => expect(startDeveloperTurn).toHaveBeenCalledTimes(1));
    const input = startDeveloperTurn.mock.calls[0]?.[0];
    expect(input).toEqual(expect.objectContaining({ text: 'Read the project README' }));
    expect(input).not.toHaveProperty('maxTurns');
  });

  it('places a suggested task in the focused composer and waits for Send', async () => {
    const user = userEvent.setup();
    renderPanel();

    const suggestion = await screen.findByRole('button', { name: LOCAL_CODE_COPY.exploreProject });
    expect(
      screen.getByRole('heading', { name: LOCAL_CODE_COPY.emptySessionHeading }),
    ).toBeVisible();
    expect(composer().getByRole('button', { name: LOCAL_CODE_COPY.send })).toBeDisabled();
    await user.click(suggestion);

    const input = composer().getByRole('textbox', { name: MESSAGE_INPUT_LABEL });
    expect(input).toHaveFocus();
    expect(input).toHaveValue(LOCAL_CODE_COPY.exploreProjectPrompt);
    expect(startDeveloperTurn).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: LOCAL_CODE_COPY.findTests })).toBeNull();

    await user.click(composer().getByRole('button', { name: LOCAL_CODE_COPY.send }));
    expect(startDeveloperTurn).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ text: LOCAL_CODE_COPY.exploreProjectPrompt }),
    );
    expect(screen.queryByRole('heading', { name: LOCAL_CODE_COPY.emptySessionHeading })).toBeNull();
  });

  it('lets the user retry a failed transcript read without sending their draft', async () => {
    const user = userEvent.setup();
    readDeveloperSession.mockRejectedValueOnce(new Error('Could not open the local transcript'));
    renderPanel();

    expect(await screen.findByText('Could not open the local transcript')).toBeVisible();
    expect(screen.queryByRole('heading', { name: LOCAL_CODE_COPY.emptySessionHeading })).toBeNull();
    const input = composer().getByRole('textbox');
    await user.type(input, 'Keep my draft{Enter}');
    expect(composer().getByRole('button', { name: LOCAL_CODE_COPY.send })).toBeDisabled();
    expect(startDeveloperTurn).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Retry loading chat' }));

    await waitFor(() =>
      expect(composer().getByRole('button', { name: LOCAL_CODE_COPY.send })).toBeEnabled(),
    );
    expect(input).toHaveValue('Keep my draft');
    expect(startDeveloperTurn).not.toHaveBeenCalled();
  });
});

it('keeps the proposed title in the header until the rename succeeds', async () => {
  const user = userEvent.setup();
  const onRename = vi
    .fn<(title: string) => Promise<string | null>>()
    .mockResolvedValueOnce(LOCAL_CODE_COPY.renameFailed)
    .mockResolvedValueOnce(null);
  renderPanel({ onRename });

  const title = screen.getByRole('button', { name: 'Rename: Fix the build' });
  await user.click(title);
  const input = screen.getByRole('textbox', { name: 'Chat name' });
  await user.clear(input);
  await user.type(input, 'Release build{Enter}');

  expect(await screen.findByRole('alert')).toHaveTextContent(LOCAL_CODE_COPY.renameFailed);
  expect(input).toHaveValue('Release build');
  expect(input).toHaveFocus();
  expect(onRename).toHaveBeenCalledExactlyOnceWith('Release build');
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('button', { name: 'Rename: Fix the build' })).toHaveFocus();
  expect(onRename).toHaveBeenCalledTimes(2);
});

describe('Show Terminal on the public window', () => {
  it('opens the terminal pane when the View menu command arrives', () => {
    const setTerminalState = vi.fn();
    window.agiHost = hostBridgeStub({ setTerminalState });
    renderPanel();

    const button = screen.getByRole('button', { name: 'Terminal panel' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(setTerminalState).toHaveBeenCalledWith({ available: true, open: false });

    act(() => {
      emitAppCommand('toggle-terminal');
    });

    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(setTerminalState).toHaveBeenCalledWith({ available: true, open: true });
    delete window.agiHost;
  });
});

describe('local session capabilities', () => {
  // The shell narrows its list only after the CLI's handshake, which the load
  // itself starts, so the list is read again once the load has finished.
  it('reads the capabilities again once the session has loaded', async () => {
    let finishLoad: (value: unknown) => void = () => undefined;
    readDeveloperSession.mockReturnValue(
      new Promise((resolve) => {
        finishLoad = resolve;
      }),
    );
    renderPanel();
    await waitFor(() => expect(readDeveloperSession).toHaveBeenCalled());
    const keysWhileLoading = new Set(capabilityReads);

    await act(async () => {
      finishLoad({ session, messages: [], truncated: false, activeTurn: null });
    });

    await waitFor(() =>
      expect(capabilityReads.some((key) => !keysWhileLoading.has(key))).toBe(true),
    );
  });
});

describe('local session permissions', () => {
  it('names the posture on every turn, and remembers it for the thread', async () => {
    const user = userEvent.setup();
    renderPanel();

    await user.click(composer().getByRole('button', { name: 'Permissions: Ask first' }));
    await user.click(await screen.findByRole('menuitemradio', { name: /^Plan/ }));
    await user.type(composer().getByRole('textbox'), 'look{Enter}');

    await waitFor(() =>
      expect(startDeveloperTurn).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'look', agentMode: 'plan' }),
      ),
    );
    expect(window.localStorage.getItem(MODE_KEY)).toBe('plan');
  });

  // The shell confirms Bypass in its own dialog before the first such turn, so
  // the page asks nothing of its own and only names the posture on the turn.
  it('leaves confirming bypass to the shell, names it on the turn, and never saves it', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(MODE_KEY, 'auto');
    renderPanel();

    await user.click(composer().getByRole('button', { name: 'Permissions: Edit and run' }));
    await user.click(await screen.findByRole('menuitemradio', { name: /^Bypass permissions/ }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(startDeveloperTurn).not.toHaveBeenCalled();

    await user.type(composer().getByRole('textbox'), 'go{Enter}');

    await waitFor(() =>
      expect(startDeveloperTurn).toHaveBeenCalledWith(
        expect.objectContaining({ agentMode: 'bypass' }),
      ),
    );
    expect(window.localStorage.getItem(MODE_KEY)).toBe('auto');
  });

  it('puts the picker and the message back when bypass is declined in the shell', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(MODE_KEY, 'auto');
    startDeveloperTurn.mockRejectedValueOnce(
      new DesktopRuntimeError({
        code: 'cancelled',
        message: 'The turn was not sent with Bypass permissions.',
      }),
    );
    renderPanel();

    await user.click(composer().getByRole('button', { name: 'Permissions: Edit and run' }));
    await user.click(await screen.findByRole('menuitemradio', { name: /^Bypass permissions/ }));
    await user.type(composer().getByRole('textbox'), 'delete the build folder{Enter}');

    expect(
      await composer().findByRole('button', { name: 'Permissions: Edit and run' }),
    ).toBeInTheDocument();
    expect(composer().getByRole('textbox')).toHaveValue('delete the build folder');
    expect(screen.getByText(/Bypass permissions was not allowed/)).toBeInTheDocument();
    expect(screen.queryByText(/It is at the head of the queue/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.type(composer().getByRole('textbox'), '{Enter}');
    await waitFor(() => expect(startDeveloperTurn).toHaveBeenCalledTimes(2));
    expect(startDeveloperTurn).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: 'delete the build folder', agentMode: 'auto' }),
    );
  });

  it('steps Ask first, Edit and run, Plan on Ctrl+Shift+M in the message box, sends it, and never reaches bypass', async () => {
    const user = userEvent.setup();
    renderPanel();
    const box = composer().getByRole('textbox');
    await user.click(box);

    await user.keyboard(CYCLE_KEYS);
    expect(
      composer().getByRole('button', { name: 'Permissions: Edit and run' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Permissions: Edit and run')).toBeInTheDocument();
    expect(box).toHaveFocus();
    expect(box).toHaveValue('');

    await user.keyboard(CYCLE_KEYS);
    expect(composer().getByRole('button', { name: 'Permissions: Plan' })).toBeInTheDocument();
    await user.keyboard(CYCLE_KEYS);
    expect(composer().getByRole('button', { name: 'Permissions: Ask first' })).toBeInTheDocument();
    await user.keyboard(CYCLE_KEYS);

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(window.localStorage.getItem(MODE_KEY)).toBe('auto');
    await user.type(box, 'go{Enter}');
    await waitFor(() =>
      expect(startDeveloperTurn).toHaveBeenCalledWith(
        expect.objectContaining({ agentMode: 'auto' }),
      ),
    );
  });

  it('leaves Shift+Tab to move focus back out of the message box', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(composer().getByRole('textbox'));

    await user.keyboard('{Shift>}{Tab}{/Shift}');

    expect(composer().getByRole('textbox')).not.toHaveFocus();
    expect(composer().getByRole('button', { name: 'Permissions: Ask first' })).toBeInTheDocument();
    expect(window.localStorage.getItem(MODE_KEY)).toBeNull();
  });

  it('names the shortcut on the permissions control', () => {
    renderPanel();

    expect(composer().getByRole('button', { name: 'Permissions: Ask first' })).toHaveAttribute(
      'title',
      expect.stringContaining('Ctrl+Shift+M'),
    );
  });

  it('does nothing on the shortcut when the CLI cannot take a posture', async () => {
    capabilities = new Set(
      DEVELOPER_RUNTIME_CAPABILITIES.filter((capability) => capability !== 'agent_mode'),
    );
    const user = userEvent.setup();
    renderPanel();
    await user.click(composer().getByRole('textbox'));

    await user.keyboard(CYCLE_KEYS);

    expect(window.localStorage.getItem(MODE_KEY)).toBeNull();
  });
});

describe('summarizing a local session', () => {
  it('asks first, naming what is replaced, then summarizes and reloads the transcript', async () => {
    compactDeveloperThread.mockResolvedValue({
      threadId: 'thread-1',
      compacted: true,
      messagesSummarized: 12,
      tokensBefore: 48_000,
      tokensAfter: 9_000,
    });
    const user = userEvent.setup();
    renderPanel();
    await waitFor(() => expect(readDeveloperSession).toHaveBeenCalledTimes(1));

    await chooseSessionAction(user, 'Summarize conversation');
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('You still see every message here');
    expect(dialog).toHaveTextContent('cannot be undone');
    expect(dialog).toHaveTextContent('can no longer be rewound to');
    expect(compactDeveloperThread).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Summarize' }));

    await waitFor(() =>
      expect(compactDeveloperThread).toHaveBeenCalledWith({
        rootId: 'root-1',
        threadId: 'thread-1',
      }),
    );
    expect(
      await screen.findByText('Summarized the conversation, from about 48K to 9K tokens.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(readDeveloperSession).toHaveBeenCalledTimes(2));
  });

  it('can be cancelled while it runs, and then says the conversation is unchanged', async () => {
    let stop: (reason: Error) => void = () => undefined;
    compactDeveloperThread.mockReturnValue(
      new Promise((_resolve, reject) => {
        stop = reject;
      }),
    );
    cancelDeveloperThreadSummary.mockImplementation(async () => {
      stop(new Error('Summarizing this session was stopped. Nothing in it changed.'));
      return true;
    });
    const user = userEvent.setup();
    renderPanel();
    await waitFor(() => expect(readDeveloperSession).toHaveBeenCalledTimes(1));

    await chooseSessionAction(user, 'Summarize conversation');
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Summarize' }),
    );
    expect(await screen.findByText('Summarizing the conversation')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(cancelDeveloperThreadSummary).toHaveBeenCalledWith('root-1', 'thread-1');
    expect(
      await screen.findByText('Summarizing was cancelled. The conversation is unchanged.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Summarizing the conversation')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(readDeveloperSession).toHaveBeenCalledTimes(1);
  });

  it('changes nothing when the summary is declined', async () => {
    const user = userEvent.setup();
    renderPanel();

    await chooseSessionAction(user, 'Summarize conversation');
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(compactDeveloperThread).not.toHaveBeenCalled();
  });

  it('is not offered by a CLI that cannot summarize a session', async () => {
    capabilities = new Set(
      DEVELOPER_RUNTIME_CAPABILITIES.filter((capability) => capability !== 'thread_compact'),
    );
    renderPanel();
    await waitFor(() => expect(readDeveloperSession).toHaveBeenCalled());

    expect(
      (await openSessionActions(userEvent.setup())).queryByRole('menuitem', {
        name: 'Summarize conversation',
      }),
    ).toBeNull();
  });
});

describe('branching a local session from a turn', () => {
  const forked: LocalDeveloperSession = { ...session, id: 'thread-2', title: 'Fix the build' };

  beforeEach(() => {
    readDeveloperSession.mockResolvedValue({
      session,
      messages: [
        { role: 'user', text: 'first ask', turnId: 'turn-1' },
        { role: 'assistant', text: 'done', turnId: 'turn-1' },
        { role: 'user', text: 'second ask', turnId: 'turn-2' },
        { role: 'assistant', text: 'also done', turnId: 'turn-2' },
      ],
      truncated: false,
      activeTurn: null,
    });
  });

  it('starts a new session through the chosen turn and opens it', async () => {
    forkDeveloperThread.mockResolvedValue(forked);
    const onForked = vi.fn();
    const user = userEvent.setup();
    renderPanel({ onForked });

    const branches = await screen.findAllByRole('button', { name: 'Branch from here' });
    expect(branches).toHaveLength(2);
    await user.click(branches[0] as HTMLElement);

    await waitFor(() => expect(onForked).toHaveBeenCalledWith(forked));
    expect(forkDeveloperThread).toHaveBeenCalledWith({
      rootId: 'root-1',
      threadId: 'thread-1',
      throughTurnId: 'turn-1',
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('says so when the branch could not be made, and stays on this session', async () => {
    forkDeveloperThread.mockRejectedValue(new Error('boom'));
    const onForked = vi.fn();
    const user = userEvent.setup();
    renderPanel({ onForked });

    const [first] = await screen.findAllByRole('button', { name: 'Branch from here' });
    await user.click(first as HTMLElement);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onForked).not.toHaveBeenCalled();
  });

  it('is not offered by a CLI that cannot cut the copy at a turn, or in a worktree', async () => {
    capabilities = new Set(
      DEVELOPER_RUNTIME_CAPABILITIES.filter((capability) => capability !== 'thread_fork'),
    );
    const { unmount } = renderPanel({ onForked: vi.fn() });
    await screen.findByText('first ask');
    expect(screen.queryByRole('button', { name: 'Branch from here' })).toBeNull();
    unmount();

    capabilities = new Set(DEVELOPER_RUNTIME_CAPABILITIES);
    renderPanel({
      onForked: vi.fn(),
      group: {
        name: 'qa-project',
        branch: 'main',
        sessions: [session],
        worktree: {
          id: '0a1b2c3d',
          rootId: 'root-1',
          path: '/work/qa-worktree',
          label: null,
          start: { kind: 'ref', name: 'HEAD' },
          baseCommit: 'abc',
          createdAt: '2026-10-10T10:00:00Z',
          threadId: 'thread-1',
          pinned: false,
          active: true,
          missing: false,
          setupScript: null,
          setupExitCode: null,
          setupRanAt: null,
        },
      },
    });
    await screen.findByText('first ask');
    expect(screen.queryByRole('button', { name: 'Branch from here' })).toBeNull();
  });
});

describe('local session follow-ups', () => {
  it('steers Enter into the running turn and queues Cmd+Shift+Enter', async () => {
    const user = userEvent.setup();
    renderPanel();
    await startRunningTurn(user);

    const textbox = composer().getByRole('textbox');
    expect(textbox).toBeEnabled();
    expect(textbox).toHaveAccessibleDescription(/Press .+Enter to queue this follow-up/);
    await user.type(textbox, 'use the other file{Enter}');
    await waitFor(() =>
      expect(steerDeveloperTurn).toHaveBeenCalledWith({
        rootId: 'root-1',
        threadId: 'thread-1',
        turnId: 'turn-1',
        text: 'use the other file',
      }),
    );

    await user.type(textbox, 'then run the tests');
    await user.keyboard('{Control>}{Meta>}{Shift>}{Enter}{/Shift}{/Meta}{/Control}');

    const queue = await screen.findByTestId('local-queue');
    expect(queue).toHaveTextContent('then run the tests');
    expect(steerDeveloperTurn).toHaveBeenCalledTimes(1);
  });

  it('lets a queued message be edited and removed before it is sent', async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ codeFollowUpQueueMode: 'queue' });
    renderPanel();
    await startRunningTurn(user);

    const textbox = composer().getByRole('textbox');
    expect(textbox).toHaveAccessibleDescription(/Press .+Enter to send to the running turn/);
    await user.type(textbox, 'first draft{Enter}');
    const row = await screen.findByTestId('local-queued-message');
    await user.click(within(row).getByRole('button', { name: 'Edit' }));
    const field = within(row).getByRole('textbox', { name: 'Queued message' });
    await user.clear(field);
    await user.type(field, 'second draft');
    await user.click(within(row).getByRole('button', { name: 'Save' }));
    expect(row).toHaveTextContent('second draft');

    await user.click(within(row).getByRole('button', { name: 'Remove' }));
    expect(screen.queryByTestId('local-queue')).not.toBeInTheDocument();
    expect(steerDeveloperTurn).not.toHaveBeenCalled();
  });
});

describe('sending a failed turn again', () => {
  const FAILED = {
    type: 'turn-finished',
    threadId: 'thread-1',
    turnId: 'turn-9',
    outcome: 'failed',
    response: '',
    failure: {
      code: 'unknown',
      message: 'The model did not answer in time.',
      provider: null,
      action: 'retry',
      retryable: true,
    },
    inputTokens: 0,
    outputTokens: 0,
  } as const;

  it('resends what was asked in a turn this page did not start, from the stored conversation', async () => {
    const user = userEvent.setup();
    readDeveloperSession.mockResolvedValue({
      session,
      messages: [
        { role: 'user', text: 'an older ask', turnId: 'turn-8' },
        { role: 'assistant', text: 'done', turnId: 'turn-8' },
        { role: 'user', text: 'asked from the terminal', turnId: 'turn-9' },
      ],
      truncated: false,
      activeTurn: { turnId: 'turn-9', partialResponse: '', approvals: [], questions: [] },
    });
    renderPanel();
    await waitFor(() => expect(readDeveloperSession).toHaveBeenCalled());
    await screen.findByText('asked from the terminal');

    send(FAILED);
    await user.click(await screen.findByRole('button', { name: 'Send it again' }));

    await waitFor(() =>
      expect(startDeveloperTurn).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'asked from the terminal' }),
      ),
    );
  });

  it('offers no resend when this page never saw what was asked', async () => {
    renderPanel();
    await waitFor(() => expect(readDeveloperSession).toHaveBeenCalled());

    send({ type: 'turn-started', threadId: 'thread-1', turnId: 'turn-9' });
    send(FAILED);

    expect(await screen.findByText(/did not answer in time/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send it again' })).not.toBeInTheDocument();
  });
});

describe('local session keys', () => {
  it('does not send on the Enter that confirms an IME word', async () => {
    const user = userEvent.setup();
    renderPanel();
    const textbox = composer().getByRole('textbox');
    await user.type(textbox, 'nihon');

    fireEvent.keyDown(textbox, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(textbox, { key: 'Enter', keyCode: 229 });

    expect(startDeveloperTurn).not.toHaveBeenCalled();
    expect(textbox).toHaveValue('nihon');

    fireEvent.keyDown(textbox, { key: 'Enter' });
    await waitFor(() => expect(startDeveloperTurn).toHaveBeenCalledTimes(1));
  });

  it('sends once when Enter is pressed again before the composer has cleared', async () => {
    const user = userEvent.setup();
    renderPanel();
    const textbox = composer().getByRole('textbox');
    await user.type(textbox, 'ship it');

    fireEvent.keyDown(textbox, { key: 'Enter' });
    fireEvent.keyDown(textbox, { key: 'Enter' });

    await waitFor(() => expect(startDeveloperTurn).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(textbox).toHaveValue(''));
    expect(startDeveloperTurn).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/queued to send after it/)).not.toBeInTheDocument();
  });

  it('stops the running turn on Escape and keeps what it did', async () => {
    const user = userEvent.setup();
    renderPanel();
    await startRunningTurn(user);

    const textbox = composer().getByRole('textbox');
    textbox.focus();
    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(interruptDeveloperTurn).toHaveBeenCalledWith('root-1', 'thread-1', 'turn-1'),
    );
    expect(composer().getByRole('button', { name: 'Stop' })).toHaveAttribute(
      'aria-keyshortcuts',
      'Escape',
    );
  });

  it('takes queued messages back into an empty message box on ArrowUp', async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ codeFollowUpQueueMode: 'queue' });
    renderPanel();
    await startRunningTurn(user);

    const textbox = composer().getByRole('textbox');
    await user.type(textbox, 'first{Enter}');
    await user.type(textbox, 'second{Enter}');
    expect(await screen.findAllByTestId('local-queued-message')).toHaveLength(2);

    await user.keyboard('{ArrowUp}');

    expect(textbox).toHaveValue('first\nsecond');
    expect(screen.queryByTestId('local-queue')).not.toBeInTheDocument();
  });
});

describe('local session approvals', () => {
  const approval = {
    type: 'approval-requested',
    threadId: 'thread-1',
    turnId: 'turn-1',
    requestId: 'ask-1',
    kind: 'Exec',
    summary: 'Run the build',
    detail: '',
    command: 'pnpm build',
    riskLevel: 'high',
    reversible: false,
  } as const satisfies DeveloperSessionEvent;

  it('offers only allow and deny on a shell that reads nothing else', async () => {
    const user = userEvent.setup();
    capabilities = new Set(
      DEVELOPER_RUNTIME_CAPABILITIES.filter((capability) => capability !== 'approval_decisions'),
    );
    renderPanel();
    await startRunningTurn(user);
    send(approval);

    const card = within(await screen.findByTestId('local-approval'));
    expect(card.getAllByRole('button')).toEqual([
      card.getByRole('button', { name: 'Deny' }),
      card.getByRole('button', { name: 'Allow once' }),
      card.getByRole('button', { name: 'More answers' }),
    ]);
    await user.click(card.getByRole('button', { name: 'More answers' }));
    expect(await screen.findAllByRole('menuitem')).toHaveLength(1);
  });

  it('asks in the place of the message box and gives the box back to say what to change', async () => {
    const user = userEvent.setup();
    renderPanel();
    await startRunningTurn(user);
    const textbox = screen.getByRole('textbox');
    send(approval);

    const card = await screen.findByTestId('local-approval');
    expect(screen.getByTestId('local-code-composer')).toContainElement(card);
    expect(textbox).not.toBeVisible();

    await user.click(within(card).getByRole('button', { name: 'More answers' }));
    await user.click(await screen.findByRole('menuitem', { name: LOCAL_CODE_COPY.approvalWrite }));
    expect(textbox).toBeVisible();
    await waitFor(() => expect(textbox).toHaveFocus());
    expect(screen.getByTestId('local-approval')).toBeVisible();
    expect(screen.getByRole('button', { name: LOCAL_CODE_COPY.stop })).toBeVisible();
  });

  it('never hides a message the person already typed when a question arrives', async () => {
    const user = userEvent.setup();
    renderPanel();
    await startRunningTurn(user);
    const textbox = screen.getByRole('textbox');
    await user.type(textbox, 'Use tabs');
    send(approval);

    expect(await screen.findByTestId('local-approval')).toBeVisible();
    expect(textbox).toBeVisible();
    expect(textbox).toHaveValue('Use tabs');
  });

  it('shows the command and the folder, and answers while the turn waits', async () => {
    const user = userEvent.setup();
    renderPanel();
    await startRunningTurn(user);
    send(approval);

    const card = await screen.findByTestId('local-approval');
    expect(within(card).getByRole('button', { name: 'Allow once' })).toBeEnabled();
    expect(card).toHaveTextContent('pnpm build');
    expect(card).toHaveTextContent('Runs in qa-project.');
    expect(card).not.toHaveTextContent(/risk/i);
    expect(card).toHaveTextContent('Cannot be undone');

    await user.click(within(card).getByRole('button', { name: 'More answers' }));
    await user.click(await screen.findByRole('menuitem', { name: /Deny and stop/ }));
    expect(answerDeveloperApproval).toHaveBeenCalledWith({
      rootId: 'root-1',
      threadId: 'thread-1',
      turnId: 'turn-1',
      requestId: 'ask-1',
      decision: 'deny_and_stop',
    });
  });

  it('offers no always-allow rule for a command the CLI proposed none for', async () => {
    const user = userEvent.setup();
    renderPanel();
    await startRunningTurn(user);
    send(approval);

    const card = await screen.findByTestId('local-approval');
    expect(within(card).getByRole('button', { name: 'Allow once' })).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'More answers' }));
    await screen.findByRole('menuitem', { name: /Allow for this chat/ });
    expect(screen.queryByRole('menuitem', { name: /Always allow/ })).toBeNull();
  });

  it('answers a question the agent asks for approval with the option chosen', async () => {
    const user = userEvent.setup();
    renderPanel();
    await startRunningTurn(user);
    send({
      ...approval,
      requestId: 'ask-2',
      summary: 'The agent has a question',
      command: null,
      riskLevel: null,
      reversible: null,
      question: { question: 'Which suite?', options: ['unit', 'e2e'] },
    });

    const prompt = await screen.findByRole('group', { name: 'Which suite?' });
    expect(screen.queryByTestId('local-approval')).not.toBeInTheDocument();
    await user.click(within(prompt).getByRole('button', { name: 'e2e' }));

    expect(answerDeveloperApproval).toHaveBeenCalledWith({
      rootId: 'root-1',
      threadId: 'thread-1',
      turnId: 'turn-1',
      requestId: 'ask-2',
      decision: 'approve_once',
      note: 'e2e',
    });
  });

  it('allows the command for this session from Allow for this session', async () => {
    const user = userEvent.setup();
    renderPanel();
    await startRunningTurn(user);
    send(approval);

    const card = await screen.findByTestId('local-approval');
    await user.click(within(card).getByRole('button', { name: 'More answers' }));
    await user.click(await screen.findByRole('menuitem', { name: /Allow for this chat/ }));
    await waitFor(() =>
      expect(answerDeveloperApproval).toHaveBeenCalledWith(
        expect.objectContaining({
          rootId: 'root-1',
          threadId: 'thread-1',
          turnId: 'turn-1',
          requestId: 'ask-1',
          decision: 'approve_for_session',
        }),
      ),
    );
  });

  it('confirms an always-allow rule, naming the command it lets run everywhere', async () => {
    const user = userEvent.setup();
    renderPanel();
    await startRunningTurn(user);
    send({ ...approval, proposedCommandPrefix: ['pnpm', 'build'] });

    const card = await screen.findByTestId('local-approval');
    await user.click(within(card).getByRole('button', { name: 'More answers' }));
    await user.click(await screen.findByRole('menuitem', { name: /Always allow/ }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('starts with "pnpm build"');
    expect(dialog).toHaveTextContent('in every folder on this computer');
    expect(answerDeveloperApproval).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Always allow' }));
    await waitFor(() =>
      expect(answerDeveloperApproval).toHaveBeenCalledWith(
        expect.objectContaining({
          decision: 'always_allow_command',
          commandPrefix: ['pnpm', 'build'],
        }),
      ),
    );
  });
});

describe('local session questions', () => {
  const asked = {
    type: 'user-input-requested',
    threadId: 'thread-1',
    turnId: 'turn-1',
    requestId: 'q-1',
    question: 'Which branch should I push to?',
  } as const satisfies DeveloperSessionEvent;

  it('shows the question mid-turn and sends the typed answer', async () => {
    const user = userEvent.setup();
    renderPanel();
    await startRunningTurn(user);
    send(asked);

    const card = await screen.findByTestId('local-question');
    expect(card).toHaveTextContent('Which branch should I push to?');
    await user.type(within(card).getByRole('textbox', { name: 'Your answer' }), 'main');
    await user.click(within(card).getByRole('button', { name: 'Send answer' }));

    expect(answerDeveloperUserInput).toHaveBeenCalledWith({
      rootId: 'root-1',
      threadId: 'thread-1',
      turnId: 'turn-1',
      requestId: 'q-1',
      answer: 'main',
    });
  });

  it('shows the options the agent offered and sends the answers by question', async () => {
    const user = userEvent.setup();
    renderPanel();
    await startRunningTurn(user);
    send({
      ...asked,
      questions: [
        {
          id: 'q1',
          question: 'Which branch should I push to?',
          options: [{ label: 'main' }, { label: 'dev' }],
          multiSelect: false,
        },
      ],
    });

    const card = await screen.findByTestId('local-question');
    await user.click(within(card).getByRole('radio', { name: 'dev' }));
    expect(answerDeveloperUserInput).not.toHaveBeenCalled();
    await user.click(within(card).getByRole('button', { name: 'Send answer' }));

    expect(answerDeveloperUserInput).toHaveBeenCalledWith({
      rootId: 'root-1',
      threadId: 'thread-1',
      turnId: 'turn-1',
      requestId: 'q-1',
      answer: null,
      answers: { q1: ['dev'] },
    });
  });

  it('shows a question that was already waiting when the session was opened', async () => {
    readDeveloperSession.mockResolvedValue({
      session,
      messages: [],
      truncated: false,
      activeTurn: {
        turnId: 'turn-live',
        partialResponse: '',
        approvals: [],
        questions: [{ requestId: 'q-1', question: 'Which branch should I push to?' }],
      },
    });
    renderPanel();

    const card = await screen.findByTestId('local-question');
    expect(card).toHaveTextContent('Which branch should I push to?');
  });

  it('skips a question as no answer, and drops the card once the CLI says so', async () => {
    const user = userEvent.setup();
    renderPanel();
    await startRunningTurn(user);
    send(asked);

    const card = await screen.findByTestId('local-question');
    await user.click(within(card).getByRole('button', { name: 'Skip' }));
    expect(answerDeveloperUserInput).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: 'q-1', answer: null }),
    );

    send({
      type: 'user-input-answered',
      threadId: 'thread-1',
      turnId: 'turn-1',
      requestId: 'q-1',
      cancelled: true,
    });
    expect(screen.queryByTestId('local-question')).not.toBeInTheDocument();
  });
});

describe('local session changes', () => {
  it.each([
    {
      format: 'Git',
      path: 'src/a.ts',
      header: 'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@',
    },
    {
      format: 'CLI',
      path: '/work/qa-project/src/a.ts',
      header: '--- a//work/qa-project/src/a.ts\n+++ b//work/qa-project/src/a.ts',
    },
  ])(
    'renders a $format turn diff and keeps it after the turn completes',
    async ({ path, header }) => {
      const user = userEvent.setup();
      renderPanel();
      await startRunningTurn(user);

      send({
        type: 'turn-diff',
        threadId: 'thread-1',
        turnId: 'turn-1',
        unifiedDiff: `${header}\n-old\n+new`,
        paths: [path],
      });
      const stored = await readDeveloperSession();
      readDeveloperSession.mockClear();
      readDeveloperSession.mockResolvedValue({
        ...stored,
        messages: [
          { role: 'user', text: 'change a', turnId: 'turn-1' },
          { role: 'assistant', text: 'done', turnId: 'turn-1' },
        ],
      });
      send({
        type: 'turn-finished',
        threadId: 'thread-1',
        turnId: 'turn-1',
        outcome: 'completed',
        response: 'done',
        failure: null,
        inputTokens: 0,
        outputTokens: 0,
      });

      await waitFor(() => expect(readDeveloperSession).toHaveBeenCalledTimes(1));
      expect(await screen.findByText('done')).toBeVisible();
      const changes = await screen.findByRole('group', { name: 'Changes from this turn' });
      expect(changes).toHaveTextContent('Changed 1 file');
      expect(changes).not.toHaveTextContent('/work/qa-project');
      const file = within(changes).getByRole('button', { name: /src\/a\.ts/u });
      expect(changes).not.toHaveTextContent('+new');
      await user.click(file);
      expect(file).toHaveAttribute('aria-expanded', 'true');
      expect(changes).toHaveTextContent('+new');
      expect(screen.getAllByRole('group', { name: 'Changes from this turn' })).toHaveLength(1);
    },
  );
});

describe('local session attachments', () => {
  it('sends files picked from the folder as context, by path', async () => {
    const user = userEvent.setup();
    listWorkspaceFiles.mockImplementation(async (_rootId: string, path: string) =>
      path === ''
        ? [
            { name: 'src', path: 'src', kind: 'directory', sizeBytes: 0, modifiedAtMs: 0 },
            { name: 'README.md', path: 'README.md', kind: 'file', sizeBytes: 9, modifiedAtMs: 0 },
          ]
        : [{ name: 'a.ts', path: 'src/a.ts', kind: 'file', sizeBytes: 9, modifiedAtMs: 0 }],
    );
    renderPanel();

    await user.click(composer().getByRole('button', { name: 'Add a file from this folder' }));
    await user.click(await screen.findByRole('menuitem', { name: 'src' }));
    await user.click(await screen.findByRole('menuitem', { name: 'a.ts' }));
    expect(composer().getByText('src/a.ts')).toBeInTheDocument();

    await user.type(composer().getByRole('textbox'), 'explain{Enter}');
    await waitFor(() =>
      expect(startDeveloperTurn).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'explain', contextFiles: ['src/a.ts'] }),
      ),
    );
  });

  it('queues a follow-up that has a folder file attached, rather than steering it without the file', async () => {
    const user = userEvent.setup();
    listWorkspaceFiles.mockResolvedValue([
      { name: 'README.md', path: 'README.md', kind: 'file', sizeBytes: 9, modifiedAtMs: 0 },
    ]);
    renderPanel();
    await startRunningTurn(user);

    await user.click(composer().getByRole('button', { name: 'Add a file from this folder' }));
    await user.click(await screen.findByRole('menuitem', { name: 'README.md' }));
    const textbox = composer().getByRole('textbox', { name: MESSAGE_INPUT_LABEL });
    expect(textbox).toHaveAttribute('placeholder', LOCAL_CODE_COPY.queuePlaceholder);
    expect(textbox).not.toHaveAccessibleDescription();
    await user.type(textbox, 'read this too{Enter}');

    expect(await screen.findByTestId('local-queue')).toHaveTextContent('read this too');
    expect(steerDeveloperTurn).not.toHaveBeenCalled();
  });

  it('falls back to plain turns on a shell that predates these features', async () => {
    const user = userEvent.setup();
    capabilities = new Set();
    renderPanel();

    expect(composer().queryByRole('button', { name: /^Permissions:/ })).toBeNull();
    expect(composer().queryByRole('button', { name: /^Reasoning/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Review changes' })).toBeNull();
    await user.type(composer().getByRole('textbox'), 'look{Enter}');
    await waitFor(() => expect(startDeveloperTurn).toHaveBeenCalledTimes(1));
    const [request] = startDeveloperTurn.mock.calls[0] as [Record<string, unknown>];
    expect(request).not.toHaveProperty('agentMode');
    expect(request).not.toHaveProperty('reasoningEffort');
    expect(request).not.toHaveProperty('contextFiles');

    send({ type: 'turn-started', threadId: 'thread-1', turnId: 'turn-1' });
    await user.type(composer().getByRole('textbox'), 'and then this{Enter}');
    expect(await screen.findByTestId('local-queue')).toHaveTextContent('and then this');
    expect(steerDeveloperTurn).not.toHaveBeenCalled();
  });

  it('puts the cursor in the message box when a key removes the last picture or file', async () => {
    const user = userEvent.setup();
    listWorkspaceFiles.mockResolvedValue([
      { name: 'README.md', path: 'README.md', kind: 'file', sizeBytes: 9, modifiedAtMs: 0 },
    ]);
    renderPanel();
    const textbox = composer().getByRole('textbox');
    await user.click(textbox);
    await user.paste({
      files: [onePixelPng('shot.png')],
    } as unknown as DataTransfer);
    await user.click(composer().getByRole('button', { name: 'Add a file from this folder' }));
    await user.click(await screen.findByRole('menuitem', { name: 'README.md' }));

    for (const name of ['Remove shot.png', LOCAL_CODE_COPY.removeContextFile('README.md')]) {
      const remove = await composer().findByRole('button', { name });
      act(() => remove.focus());
      await user.keyboard('{Enter}');
      expect(textbox).toHaveFocus();
    }
  });

  it('refuses a pasted file that is not an image, saying what to do instead', async () => {
    const user = userEvent.setup();
    renderPanel();

    const textbox = composer().getByRole('textbox');
    await user.click(textbox);
    await user.paste({
      files: [new File(['x'], 'notes.pdf', { type: 'application/pdf' })],
    } as unknown as DataTransfer);

    expect(await screen.findByText(LOCAL_CODE_COPY.imagesOnly)).toBeInTheDocument();
  });

  it('refuses a pasted image on a shell that does not report images, saying to update', async () => {
    const user = userEvent.setup();
    capabilities = new Set(
      DEVELOPER_RUNTIME_CAPABILITIES.filter((capability) => capability !== 'images'),
    );
    renderPanel();

    const textbox = composer().getByRole('textbox');
    await user.click(textbox);
    await user.paste({
      files: [new File(['x'], 'shot.png', { type: 'image/png' })],
    } as unknown as DataTransfer);

    expect(await screen.findByText(LOCAL_CODE_COPY.imagesNeedUpdate)).toBeInTheDocument();
  });

  it('keeps a rejected file drop out of the draft and allows ordinary text drops', async () => {
    renderPanel();
    const textbox = composer().getByRole('textbox');
    const files = [new File(['notes'], 'notes.pdf', { type: 'application/pdf' })];

    expect(fireEvent.drop(textbox, { dataTransfer: { types: ['text/plain'], files: [] } })).toBe(
      true,
    );
    expect(fireEvent.drop(textbox, { dataTransfer: { types: ['Files'], files } })).toBe(false);
    expect(await screen.findByText(LOCAL_CODE_COPY.imagesOnly)).toBeInTheDocument();
    expect(composer().queryByRole('button', { name: 'Remove notes.pdf' })).not.toBeInTheDocument();
    expect(startDeveloperTurn).not.toHaveBeenCalled();
  });
});

describe('deleting a local session', () => {
  function renderDeletable(onDeleted = vi.fn()) {
    render(
      <LocalSessionPanel
        session={session}
        group={{ name: 'qa-project', branch: 'main', sessions: [session] }}
        runtimeModels={runtime}
        verbose={false}
        onDeleted={onDeleted}
        onClose={vi.fn()}
      />,
    );
    return onDeleted;
  }

  it('asks first, naming what is lost and that worktree archives are kept', async () => {
    const user = userEvent.setup();
    const outcome = {
      acknowledged: true,
      keptWorktreeArchives: ['refs/agi/archive/a1'],
      removedWorktreeArchives: [],
      releasedWorktrees: [],
    };
    deleteDeveloperThread.mockResolvedValue(outcome);
    const onDeleted = renderDeletable();

    await chooseSessionAction(user, 'Delete chat');
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Fix the build is deleted from this computer');
    expect(dialog).toHaveTextContent('cannot be recovered');
    expect(dialog).toHaveTextContent('archives of worktrees it used');
    expect(deleteDeveloperThread).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Delete chat' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(outcome));
    expect(deleteDeveloperThread).toHaveBeenCalledWith({ rootId: 'root-1', threadId: 'thread-1' });
  });

  it('stays open and says so when the delete fails', async () => {
    const user = userEvent.setup();
    deleteDeveloperThread.mockRejectedValue(new Error('A turn is running in this thread.'));
    const onDeleted = renderDeletable();

    await chooseSessionAction(user, 'Delete chat');
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Delete chat',
      }),
    );

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('offers no delete on a shell or CLI that cannot delete a session', async () => {
    capabilities = new Set(
      DEVELOPER_RUNTIME_CAPABILITIES.filter((capability) => capability !== 'thread_delete'),
    );
    renderDeletable();

    expect(
      (await openSessionActions(userEvent.setup())).queryByRole('menuitem', {
        name: 'Delete chat',
      }),
    ).not.toBeInTheDocument();
  });
});

describe('archiving a local session', () => {
  function renderArchivable(onArchived = vi.fn()) {
    render(
      <LocalSessionPanel
        session={session}
        group={{ name: 'qa-project', branch: 'main', sessions: [session] }}
        runtimeModels={runtime}
        verbose={false}
        onArchived={onArchived}
        onClose={vi.fn()}
      />,
    );
    return onArchived;
  }

  it('says the session can be restored from the sidebar on a CLI that restores', async () => {
    const user = userEvent.setup();
    renderArchivable();

    await chooseSessionAction(user, 'Archive chat');
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Fix the build is archived.');
    expect(dialog).toHaveTextContent('choose Show archived in the sidebar, then Restore');
    expect(dialog).not.toHaveTextContent('agi session unarchive');
  });

  it('asks first, saying where the session goes and the command that brings it back', async () => {
    const user = userEvent.setup();
    capabilities = new Set(
      DEVELOPER_RUNTIME_CAPABILITIES.filter((capability) => capability !== 'thread_unarchive'),
    );
    archiveDeveloperThread.mockResolvedValue(true);
    const onArchived = renderArchivable();

    await chooseSessionAction(user, 'Archive chat');
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Fix the build leaves this list');
    expect(dialog).toHaveTextContent('agi session unarchive thread-1');
    expect(archiveDeveloperThread).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Archive chat' }));
    await waitFor(() => expect(onArchived).toHaveBeenCalledTimes(1));
    expect(archiveDeveloperThread).toHaveBeenCalledWith('root-1', 'thread-1');
  });

  it('stays open and says so when the archive fails', async () => {
    const user = userEvent.setup();
    archiveDeveloperThread.mockRejectedValue(new Error('Interrupt the running turn first.'));
    const onArchived = renderArchivable();

    await chooseSessionAction(user, 'Archive chat');
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Archive chat',
      }),
    );

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onArchived).not.toHaveBeenCalled();
  });

  it('offers no archive until the CLI has said it serves sessions', async () => {
    capabilities = new Set(
      DEVELOPER_RUNTIME_CAPABILITIES.filter((capability) => capability !== 'thread_archive'),
    );
    renderArchivable();

    expect(
      (await openSessionActions(userEvent.setup())).queryByRole('menuitem', {
        name: 'Archive chat',
      }),
    ).not.toBeInTheDocument();
  });
});

describe('a session another program is writing', () => {
  const held = () =>
    new DesktopRuntimeError({
      code: 'thread-held',
      message: 'agi (pid 4242) is writing this session.',
    });

  it('offers a takeover that names who loses the session, then sends what was waiting', async () => {
    const user = userEvent.setup();
    startDeveloperTurn.mockRejectedValueOnce(held());
    takeOverDeveloperThread.mockResolvedValue(session);
    renderPanel();

    await user.type(composer().getByRole('textbox'), 'continue{Enter}');

    const notice = await screen.findByTestId('local-session-held');
    expect(notice).toHaveTextContent('agi (pid 4242) is writing this session.');
    expect(notice).toHaveTextContent('take the chat over to continue here');

    await user.click(within(notice).getByRole('button', { name: 'Take over' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('that program loses the chat');
    expect(dialog).toHaveTextContent('A turn it is already running still finishes');
    expect(takeOverDeveloperThread).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Take over' }));

    await waitFor(() => expect(takeOverDeveloperThread).toHaveBeenCalledWith('root-1', 'thread-1'));
    await waitFor(() => expect(startDeveloperTurn).toHaveBeenCalledTimes(2));
    expect(startDeveloperTurn).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: 'continue' }),
    );
    await waitFor(() => expect(screen.queryByTestId('local-session-held')).not.toBeInTheDocument());
  });

  it('leaves the session with that program when the takeover is not confirmed', async () => {
    const user = userEvent.setup();
    startDeveloperTurn.mockRejectedValueOnce(held());
    renderPanel();

    await user.type(composer().getByRole('textbox'), 'continue{Enter}');
    await user.click(
      within(await screen.findByTestId('local-session-held')).getByRole('button', {
        name: 'Take over',
      }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
    );

    expect(takeOverDeveloperThread).not.toHaveBeenCalled();
    expect(screen.getByTestId('local-session-held')).toBeInTheDocument();
  });

  it('says to wait, with no takeover, on a CLI without a writer lease', async () => {
    const user = userEvent.setup();
    capabilities = new Set(
      DEVELOPER_RUNTIME_CAPABILITIES.filter((capability) => capability !== 'thread_takeover'),
    );
    startDeveloperTurn.mockRejectedValueOnce(held());
    renderPanel();

    await user.type(composer().getByRole('textbox'), 'continue{Enter}');

    const notice = await screen.findByTestId('local-session-held');
    expect(notice).toHaveTextContent('then send your message again');
    expect(within(notice).queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('worktree cleanup a new session reports', () => {
  it('names the older worktrees left in place without blocking the session', async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(
      <LocalSessionPanel
        session={session}
        group={{ name: 'qa-project', branch: 'main', sessions: [session] }}
        runtimeModels={runtime}
        verbose={false}
        cleanupFailures={[
          { worktreeId: 'deadbeef', reason: 'the checkout is locked' },
          { worktreeId: 'cafef00d', reason: 'git could not archive it' },
        ]}
        onDismissCleanupFailures={onDismiss}
        onClose={vi.fn()}
      />,
    );

    const notice = screen.getByTestId('local-cleanup-failures');
    expect(notice).toHaveTextContent(
      '2 older worktrees could not be archived and are still on this computer.',
    );
    expect(notice).toHaveTextContent('This chat runs in its new worktree.');
    await user.click(within(notice).getByText('Worktrees left in place'));
    expect(within(notice).getByText(/deadbeef: the checkout is locked/u)).toBeVisible();
    expect(composer().getByRole('textbox')).toBeEnabled();

    await user.click(within(notice).getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('says so plainly when the worktrees could not be listed at all', () => {
    render(
      <LocalSessionPanel
        session={session}
        group={{ name: 'qa-project', branch: 'main', sessions: [session] }}
        runtimeModels={runtime}
        verbose={false}
        cleanupFailures={[{ worktreeId: '', reason: 'git worktree list failed' }]}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId('local-cleanup-failures')).toHaveTextContent(
      'Older worktrees could not be checked for cleanup, so none were archived.',
    );
  });
});

describe('the local session composer during input-method composition', () => {
  async function composing(): Promise<HTMLElement> {
    renderPanel();
    const field = composer().getByRole('textbox', { name: MESSAGE_INPUT_LABEL });
    await waitFor(() => expect(readDeveloperSession).toHaveBeenCalled());
    await userEvent.setup().type(field, 'テストを実行して');
    return field;
  }

  it('does not send on an Enter that reports isComposing', async () => {
    const field = await composing();

    fireEvent.keyDown(field, { key: 'Enter', isComposing: true });

    expect(startDeveloperTurn).not.toHaveBeenCalled();
    expect(field).toHaveValue('テストを実行して');
  });

  it('does not send on an Enter that carries the IME processing keycode', async () => {
    const field = await composing();

    fireEvent.keyDown(field, { key: 'Enter', keyCode: IME_PROCESSING_KEY_CODE });

    expect(startDeveloperTurn).not.toHaveBeenCalled();
    expect(field).toHaveValue('テストを実行して');
  });

  it('sends once on the Enter that follows composition', async () => {
    const field = await composing();

    fireEvent.keyDown(field, { key: 'Enter', isComposing: true });
    fireEvent.compositionEnd(field);
    fireEvent.keyDown(field, { key: 'Enter' });

    await waitFor(() => expect(startDeveloperTurn).toHaveBeenCalledTimes(1));
    expect(startDeveloperTurn).toHaveBeenCalledWith(
      expect.objectContaining({ rootId: 'root-1', threadId: 'thread-1', text: 'テストを実行して' }),
    );
  });
});

describe('the changes and review panes', () => {
  it('keeps one side pane open at a time', async () => {
    const user = userEvent.setup();
    renderPanel();

    await user.click(screen.getByRole('button', { name: 'Changes' }));
    expect(screen.getAllByRole('complementary', { name: 'Changes' })).toHaveLength(1);
    expect(screen.queryByTestId('local-review-pane')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Review changes' }));
    expect(await screen.findByTestId('local-review-pane')).toBeInTheDocument();
    expect(screen.getAllByRole('complementary', { name: 'Changes' })).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Changes' }));
    expect(screen.queryByTestId('local-review-pane')).not.toBeInTheDocument();
    expect(screen.getAllByRole('complementary', { name: 'Changes' })).toHaveLength(1);
  });
});

describe('local session subagents', () => {
  it('groups the subagents a turn ran under a count, with each one’s state', async () => {
    readDeveloperSession.mockResolvedValue({
      session,
      messages: [],
      truncated: false,
      activeTurn: null,
      childTasks: [
        {
          id: 'subagent_a',
          parentSessionId: 'thread-1',
          title: 'Read the tests',
          state: 'running',
        },
        { id: 'subagent_b', parentSessionId: 'thread-1', title: 'Map the API', state: 'completed' },
        { id: 'subagent_c', parentSessionId: 'thread-1', title: 'Check the docs', state: 'failed' },
      ],
    });
    renderPanel();

    const group = await screen.findByTestId('local-subagents');
    expect(within(group).getByText('Subagents (3), 1 running, 1 done, 1 failed')).toBeTruthy();
    expect((group as HTMLDetailsElement).open).toBe(true);
    expect(group.querySelector('#local-child-subagent_a')?.textContent).toBe(
      'Read the tests, Running',
    );
    expect(group.querySelector('#local-child-subagent_b')?.textContent).toBe('Map the API, Done');
    expect(group.querySelector('#local-child-subagent_c')?.textContent).toBe(
      'Check the docs, Failed',
    );
  });

  it('stays folded once every subagent has finished', async () => {
    readDeveloperSession.mockResolvedValue({
      session,
      messages: [],
      truncated: false,
      activeTurn: null,
      childTasks: [
        {
          id: 'subagent_a',
          parentSessionId: 'thread-1',
          title: 'Read the tests',
          state: 'completed',
        },
      ],
    });
    renderPanel();

    const group = await screen.findByTestId('local-subagents');
    expect((group as HTMLDetailsElement).open).toBe(false);
    expect(within(group).getByText('Subagents (1), 1 done')).toBeTruthy();
  });

  it('shows no subagent group when the turn ran none', async () => {
    renderPanel();
    await waitFor(() => expect(readDeveloperSession).toHaveBeenCalled());
    expect(screen.queryByTestId('local-subagents')).toBeNull();
  });
});

describe('local session effort levels', () => {
  async function openEffort(user: ReturnType<typeof userEvent.setup>) {
    await user.click(modelButton());
    const levels = screen.getByRole('radiogroup', { name: LOCAL_CODE_COPY.reasoningEffort });
    return within(levels)
      .getAllByRole('radio')
      .map((item) => item.getAttribute('aria-label'));
  }

  it('offers only the four levels an older CLI accepts, and sends a level it accepts', async () => {
    capabilities = new Set(
      DEVELOPER_RUNTIME_CAPABILITIES.filter(
        (capability) => capability !== 'reasoning_effort_ladder',
      ),
    );
    const user = userEvent.setup();
    render(
      <LocalSessionPanel
        session={session}
        group={{ name: 'qa-project', branch: 'main', sessions: [session] }}
        runtimeModels={{ ...runtime, defaultReasoningEffort: 'xhigh' }}
        verbose={false}
        onClose={vi.fn()}
      />,
    );

    expect(await openEffort(user)).toEqual(['low', 'medium', 'high', 'max']);
    await user.keyboard('{Escape}');
    await user.type(composer().getByRole('textbox'), 'go{Enter}');
    await waitFor(() => expect(startDeveloperTurn).toHaveBeenCalled());
    expect(startDeveloperTurn.mock.calls.at(-1)?.[0]).toMatchObject({ reasoningEffort: 'high' });
  });

  it('offers the full ladder to a CLI that advertises it', async () => {
    const user = userEvent.setup();
    renderPanel();
    expect(await openEffort(user)).toEqual([
      'none',
      'minimal',
      'low',
      'medium',
      'high',
      'xhigh',
      'max',
    ]);
  });
});

const plans = Object.keys(BILLING_PLAN_PRICING) as BillingPlanTier[];
const PLAN_WITHOUT = plans.find(
  (plan) =>
    plan !== 'local-only' &&
    plan !== 'byok' &&
    !canUseBillingPlanCapability(plan, 'developer_surfaces'),
) as BillingPlanTier;
const PLAN_WITH = plans.find((plan) =>
  canUseBillingPlanCapability(plan, 'developer_surfaces'),
) as BillingPlanTier;
const MANAGED_MODEL = Object.keys(modelsCatalog.models)[0] as string;
const LOCAL_MODEL = 'qa-runner/qa-local';
const BYOK_MODEL = 'qa-provider/qa-byok';

function hostRuntime(hostModels: DeveloperRuntimeModels['hostModels']): DeveloperRuntimeModels {
  return { ...runtime, hostModels, managedSignedIn: true };
}

const localReady = {
  id: LOCAL_MODEL,
  provider: 'ollama',
  reachable: true,
  trustMode: 'local' as const,
  unreachable: null,
};
const byokReady = {
  id: BYOK_MODEL,
  provider: 'qa-provider',
  reachable: true,
  trustMode: 'byok' as const,
  unreachable: null,
};
const managedReady = {
  id: MANAGED_MODEL,
  provider: 'qa-vendor',
  reachable: true,
  trustMode: 'managed' as const,
  unreachable: null,
};

function panelSession(overrides: Partial<LocalDeveloperSession>): LocalDeveloperSession {
  const next = { ...session, ...overrides };
  readDeveloperSession.mockResolvedValue({
    session: next,
    messages: [],
    truncated: false,
    activeTurn: null,
  });
  return next;
}

describe('the models an open session can switch to', () => {
  it('keeps a Local session to its own boundary and offers a key as a new session', async () => {
    const user = userEvent.setup();
    const onNewSessionWith = vi.fn();
    const local = panelSession({ model: LOCAL_MODEL, trustMode: 'local' });
    renderPanel({
      session: local,
      group: { name: 'qa-project', branch: 'main', sessions: [local] },
      runtimeModels: hostRuntime([localReady, byokReady]),
      onNewSessionWith,
    });

    await user.click(modelButton(LOCAL_MODEL));
    const models = within(screen.getByRole('list', { name: CODE_MODELS_COPY.models }));
    const switches = models
      .getAllByRole('button', { pressed: true })
      .map((item) => item.textContent);
    expect(switches).toHaveLength(1);
    expect(switches[0]).toContain(LOCAL_MODEL);
    expect(switches[0]).toContain(CODE_ROUTE_LABELS.local);
    const keyed = models.getByRole('button', { name: LOCAL_CODE_COPY.newSessionWith(BYOK_MODEL) });
    expect(keyed).toHaveTextContent(CODE_ROUTE_LABELS.byok);
    expect(keyed).toHaveTextContent(CODE_MODELS_COPY.startsNewSession);
    await user.click(keyed);

    expect(onNewSessionWith).toHaveBeenCalledWith(BYOK_MODEL);
    expect(startDeveloperTurn).not.toHaveBeenCalled();
  });

  it('never offers another boundary where no new session can start', async () => {
    const user = userEvent.setup();
    const local = panelSession({ model: LOCAL_MODEL, trustMode: 'local' });
    renderPanel({
      session: local,
      group: { name: 'qa-project', branch: 'main', sessions: [local] },
      runtimeModels: hostRuntime([localReady, byokReady]),
    });

    await user.click(modelButton(LOCAL_MODEL));
    expect(screen.getByRole('list', { name: CODE_MODELS_COPY.models })).toHaveTextContent(
      LOCAL_MODEL,
    );
    expect(screen.queryByText(BYOK_MODEL)).toBeNull();
  });

  it('gives a Managed session the plan refuses an upgrade and a new session, not a switch', async () => {
    const user = userEvent.setup();
    const onNewSessionWith = vi.fn();
    const upgrade = vi.fn();
    const release = onAppCommand('open-upgrade', upgrade);
    const managed = panelSession({ model: MANAGED_MODEL, trustMode: 'managed' });
    renderPanel({
      session: managed,
      group: { name: 'qa-project', branch: 'main', sessions: [managed] },
      runtimeModels: withPlanModelVerdicts(hostRuntime([managedReady, localReady]), PLAN_WITHOUT),
      planTier: PLAN_WITHOUT,
      onNewSessionWith,
    });

    expect(await screen.findByText(localCloudModelsPlanLine())).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: LOCAL_CODE_COPY.switchToReadyModel }),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: LOCAL_CODE_COPY.newSessionWith(LOCAL_MODEL) }),
    );
    expect(onNewSessionWith).toHaveBeenCalledWith(LOCAL_MODEL);

    await user.click(screen.getByRole('button', { name: LOCAL_FAILURE_ACTION_LABELS.upgrade }));
    expect(upgrade).toHaveBeenCalledTimes(1);
    release();
  });

  it('keeps the chip and its plan row when nothing in the session boundary is ready', async () => {
    const user = userEvent.setup();
    const managed = panelSession({ model: null, trustMode: 'managed' });
    renderPanel({
      session: managed,
      group: { name: 'qa-project', branch: 'main', sessions: [managed] },
      runtimeModels: withPlanModelVerdicts(hostRuntime([managedReady]), PLAN_WITHOUT),
      planTier: PLAN_WITHOUT,
    });

    await user.click(modelButton(LOCAL_CODE_COPY.chooseModel));
    expect(screen.getByText(LOCAL_MODEL_UPGRADE_HEADING)).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: `${LOCAL_FAILURE_ACTION_LABELS.upgrade}: ${LOCAL_CODE_COPY.cloudModels}`,
      }),
    ).toBeInTheDocument();
  });

  it('says a model the plan leaves out is not in the plan, without telling a paid plan to pay', async () => {
    const flagship = panelSession({ model: MANAGED_MODEL, trustMode: 'managed' });
    renderPanel({
      session: flagship,
      group: { name: 'qa-project', branch: 'main', sessions: [flagship] },
      runtimeModels: hostRuntime([
        {
          ...managedReady,
          reachable: false,
          unreachable: { code: 'plan_excludes_model', action: 'upgrade_plan', provider: null },
        },
      ]),
      planTier: PLAN_WITH,
    });

    const notice = await screen.findByText(/is not included in your plan/);
    expect(notice.textContent).not.toMatch(/paid plans/i);
    expect(notice.textContent).not.toBe(localCloudModelsPlanLine());
  });
});

describe('the sign-in command the session offers to copy', () => {
  it('names the CLI this computer runs, not a bare program a Desktop install lacks', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => undefined);
    const clipboard = vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({
      writeText,
    } as unknown as Clipboard);
    const program = "'/Applications/QA.app/Contents/Resources/agi-cli/agi'";
    const keyed = panelSession({ model: BYOK_MODEL, trustMode: 'byok' });
    renderPanel({
      session: keyed,
      group: { name: 'qa-project', branch: 'main', sessions: [keyed] },
      runtimeModels: hostRuntime([
        {
          ...byokReady,
          reachable: false,
          unreachable: {
            code: 'provider_auth_missing',
            action: 'sign_in_provider',
            provider: 'qa-provider',
          },
        },
      ]),
      cliProgram: program,
    });

    await user.click(await screen.findByRole('button', { name: LOCAL_FAILURE_ACTION_LABELS.copy }));

    expect(writeText).toHaveBeenCalledWith(`${program} login qa-provider`);
    clipboard.mockRestore();
  });

  it('names that CLI in the command that resumes the session in a terminal', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => undefined);
    const clipboard = vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({
      writeText,
    } as unknown as Clipboard);
    const program = "'/Applications/QA.app/Contents/Resources/agi-cli/agi'";
    const local = panelSession({ model: LOCAL_MODEL, trustMode: 'local' });
    renderPanel({
      session: local,
      group: { name: 'qa-project', branch: 'main', sessions: [local] },
      runtimeModels: hostRuntime([localReady]),
      cliProgram: program,
    });

    await chooseSessionAction(user, CODE_COPY.continueElsewhere);
    const handoff = screen.getByRole('group', { name: CODE_COPY.continueElsewhere });
    expect(handoff).toHaveTextContent(`${program} --resume ${local.id}`);
    await user.click(
      within(handoff).getByRole('button', { name: LOCAL_FAILURE_ACTION_LABELS.copyCommand }),
    );

    expect(writeText).toHaveBeenCalledWith(`${program} --resume ${local.id}`);
    clipboard.mockRestore();
  });
});

type ReadonlyIdentityModule = typeof import('@/lib/identity/useSessionSnapshot');
vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => {
  const lifetime = { isCurrent: () => true };
  const capture = () => lifetime;
  return {
    ...(await importOriginal<ReadonlyIdentityModule>()),
    useReadonlyIdentityLifetime: () => capture,
    useSessionSnapshot: () => () => null,
  };
});
