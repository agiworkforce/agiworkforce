import { useCallback, useState, type ReactElement } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { baseInitOptions } from '@agiworkforce/i18n';
import { TOOL_APPROVAL_POLICY_OPTIONS } from '@agiworkforce/types';
import {
  ChatComposerNew,
  resetSendPendingFlagForTests,
  type ComposerStarterRequest,
} from './ChatComposerNew';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useModelStore } from '@shared/stores/model-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useStyleStore } from '@features/chat/stores/style-store';

type NavigationModule = typeof import('next/navigation');
type SkillsListModule = typeof import('@features/chat/hooks/use-skills-list');
type MediaAvailabilityModule = typeof import('@features/chat/hooks/use-media-model-availability');
type SettingsModalModule = typeof import('@features/settings/components/SettingsModalProvider');
type ConnectorsModule = typeof import('@features/connectors/hooks/use-connectors');
type ReadonlyIdentityModule = typeof import('@/lib/identity/useSessionSnapshot');
type WorkspacePolicyModule = typeof import('@shared/hooks/use-workspace-policy');
type PreferencesClientModule = typeof import('@/app/settings/_lib/preferences-client');

vi.mock('@/app/settings/_lib/preferences-client', async (importOriginal) => ({
  ...(await importOriginal<PreferencesClientModule>()),
  fetchPreferenceNamespace: async () => ({ defaultPolicy: 'ask_every_time' }),
  readAutonomousToolApprovalsAllowed: async () => false,
}));

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

vi.mock('@features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<SettingsModalModule>()),
  useSettingsModal: () => ({ isOpen: false, openSettings: vi.fn(), closeSettings: vi.fn() }),
}));

const skillCatalogue = vi.hoisted(() => ({
  skills: [
    {
      name: 'document-creation',
      description: 'Create Word documents.',
      source: 'bundled',
      requiredTools: ['create_office_file'],
    },
    { name: 'data-analysis', description: 'Analyse data.', source: 'bundled' },
  ],
}));

vi.mock('@features/chat/hooks/use-skills-list', async (importOriginal) => ({
  ...(await importOriginal<SkillsListModule>()),
  useSkillsList: () => ({ skills: skillCatalogue.skills, loading: false, error: null }),
}));

vi.mock('@features/chat/hooks/use-media-model-availability', async (importOriginal) => ({
  ...(await importOriginal<MediaAvailabilityModule>()),
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: () => ({ state: 'enabled' }),
    retry: vi.fn(),
  }),
}));

vi.mock('@features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<ConnectorsModule>()),
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
  }),
}));

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => {
  const lifetime = { isCurrent: () => true };
  const capture = () => lifetime;
  return {
    ...(await importOriginal<ReadonlyIdentityModule>()),
    useReadonlyIdentityLifetime: () => capture,
    useSessionSnapshot: () => () => null,
  };
});

vi.mock('@shared/hooks/use-workspace-policy', async (importOriginal) => ({
  ...(await importOriginal<WorkspacePolicyModule>()),
  useWorkspacePolicy: () => ({ policy: null, source: 'none', stale: false, checkedAt: null }),
  useDisabledWorkspaceFeatures: () => [],
}));

const ASK_LABEL =
  TOOL_APPROVAL_POLICY_OPTIONS.find((entry) => entry.policy === 'ask_every_time')?.shortLabel ?? '';
let conversationCounter = 0;
let CONVERSATION_ID = 'home-starters-conversation';
const SUMMARIZE_PROMPT = 'Summarize this file.';

function picker() {
  return {
    projects: [],
    activeProjectId: null,
    onSelectProject: vi.fn(),
    onCreateProject: vi.fn(),
  };
}

function withLocale(ui: ReactElement) {
  const instance = createInstance();
  void instance.use(initReactI18next).init({ ...baseInitOptions, lng: 'en' });
  return <I18nextProvider i18n={instance}>{ui}</I18nextProvider>;
}

function setTier(tier: 'free' | 'pro') {
  useBillingStore.setState({
    user: { id: 'fixture-user' },
    subscription: {
      tier,
      display_name: tier,
      status: 'active',
      current_period_end: null,
      plan_name: tier,
    },
    initialized: true,
    isLoading: false,
    unauthenticated: false,
    error: null,
    featureFlags: { generic_web_search: true, advanced_model_access: true },
  });
}

function messageBox(): HTMLTextAreaElement {
  return screen.getByRole('textbox', { name: /message input/i }) as HTMLTextAreaElement;
}

function fileInput(): HTMLInputElement {
  return screen.getByLabelText('File upload') as HTMLInputElement;
}

function chooseFile(name = 'notes.txt') {
  const file = new File(['hello'], name, { type: 'text/plain' });
  fireEvent.change(fileInput(), { target: { files: [file] } });
}

function choosePreset(name: string) {
  const panel = screen.getByRole('dialog', { name: 'Response style' });
  fireEvent.click(within(panel).getAllByRole('button', { name: new RegExp(`^${name}`) })[0]!);
}

function openPlusMenu() {
  fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
}

interface HarnessApi {
  requestStarter: (kind: ComposerStarterRequest['kind']) => void;
  prefill: (text: string) => void;
}

/** Holds the same prefill and starter-request state the chat page holds. */
function Harness({ api, onGenerateImage }: { api: HarnessApi; onGenerateImage?: () => void }) {
  const [prefill, setPrefill] = useState<string | undefined>(undefined);
  const [request, setRequest] = useState<ComposerStarterRequest | undefined>(undefined);
  const consumed = useCallback(() => setPrefill(undefined), []);
  api.prefill = setPrefill;
  api.requestStarter = (kind) => setRequest((previous) => ({ id: (previous?.id ?? 0) + 1, kind }));
  return (
    <ChatComposerNew
      onSend={vi.fn()}
      conversationId={CONVERSATION_ID}
      projectPicker={picker()}
      prefillText={prefill}
      onPrefillConsumed={consumed}
      starterRequest={request}
      {...(onGenerateImage ? { onGenerateImage } : {})}
    />
  );
}

function renderHarness(options: { onGenerateImage?: () => void } = {}) {
  const api: HarnessApi = { requestStarter: () => undefined, prefill: () => undefined };
  const view = render(withLocale(<Harness api={api} {...options} />));
  return { api, ...view };
}

beforeEach(() => {
  conversationCounter += 1;
  CONVERSATION_ID = `home-starters-conversation-${conversationCounter}`;
  window.localStorage.clear();
  window.sessionStorage.clear();
  useChatStore.getState().reset();
  useModelStore.getState().setSelectedModelId('auto');
  useStyleStore.setState({
    style: 'default',
    length: 'brief',
    activeCustomStyleId: null,
    customStyles: [],
  });
  resetSendPendingFlagForTests();
  setTier('pro');
  window.matchMedia = vi.fn((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a prefill from a starter', () => {
  it('puts the text in the empty box with the caret at the end, and sends nothing', async () => {
    const { api } = renderHarness();

    act(() => api.prefill('Help me write '));

    await waitFor(() => expect(messageBox().value).toBe('Help me write '));
    await waitFor(() => expect(document.activeElement).toBe(messageBox()));
    expect(messageBox().selectionStart).toBe('Help me write '.length);
    expect(messageBox().selectionEnd).toBe('Help me write '.length);
  });

  it('works twice in a row: clear the box and choose the same starter again', async () => {
    const { api } = renderHarness();

    act(() => api.prefill('Help me write '));
    await waitFor(() => expect(messageBox().value).toBe('Help me write '));

    fireEvent.change(messageBox(), { target: { value: '' } });
    expect(messageBox().value).toBe('');

    act(() => api.prefill('Help me write '));
    await waitFor(() => expect(messageBox().value).toBe('Help me write '));
  });
});

describe('the Summarize a file starter', () => {
  it('opens the file chooser and inserts the prompt only after a file is chosen', async () => {
    const { api } = renderHarness();
    const open = vi.spyOn(fileInput(), 'click').mockImplementation(() => undefined);

    act(() => api.requestStarter('attach'));
    expect(open).toHaveBeenCalledTimes(1);
    expect(messageBox().value).toBe('');

    chooseFile();
    await waitFor(() => expect(messageBox().value).toBe(SUMMARIZE_PROMPT));
  });

  it('changes nothing when the chooser is cancelled', () => {
    const { api } = renderHarness();
    const open = vi.spyOn(fileInput(), 'click').mockImplementation(() => undefined);

    act(() => api.requestStarter('attach'));

    expect(open).toHaveBeenCalledTimes(1);
    expect(messageBox().value).toBe('');
  });

  it('does not insert the prompt for a file chosen from the + menu after a cancelled chooser', async () => {
    const { api } = renderHarness();
    const open = vi.spyOn(fileInput(), 'click').mockImplementation(() => undefined);

    act(() => api.requestStarter('attach'));
    openPlusMenu();
    fireEvent.click(screen.getByRole('button', { name: /add photos & files/i }));
    expect(open).toHaveBeenCalledTimes(2);

    chooseFile();
    await screen.findByText('notes.txt');
    expect(messageBox().value).toBe('');
  });

  it('keeps a draft the person started while the chooser was open', async () => {
    const { api } = renderHarness();
    vi.spyOn(fileInput(), 'click').mockImplementation(() => undefined);

    act(() => api.requestStarter('attach'));
    fireEvent.change(messageBox(), { target: { value: 'Compare these' } });
    chooseFile();

    await screen.findByText('notes.txt');
    expect(messageBox().value).toBe('Compare these');
  });

  it('handles each request id once, and not again after a re-render', () => {
    const { api, rerender } = renderHarness();
    const open = vi.spyOn(fileInput(), 'click').mockImplementation(() => undefined);

    act(() => api.requestStarter('attach'));
    rerender(withLocale(<Harness api={api} />));
    expect(open).toHaveBeenCalledTimes(1);

    act(() => api.requestStarter('attach'));
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('shows the + menu reason instead of opening the chooser when attachments are unavailable', async () => {
    useChatStore.getState().setComposerToggles({ videoMode: true }, CONVERSATION_ID);
    const { api } = renderHarness({ onGenerateImage: vi.fn() });
    const open = vi.spyOn(fileInput(), 'click').mockImplementation(() => undefined);

    act(() => api.requestStarter('attach'));

    expect(open).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/Video generation works from your prompt only/i),
    ).toBeInTheDocument();
  });
});

describe('the Create image starter', () => {
  it('enters image mode through the + menu handler and focuses the box', async () => {
    const { api } = renderHarness({ onGenerateImage: vi.fn() });

    act(() => api.requestStarter('image'));

    await waitFor(() =>
      expect(
        useChatStore.getState().composerTogglesByConversation[CONVERSATION_ID]?.imageMode,
      ).toBe(true),
    );
    await waitFor(() => expect(document.activeElement).toBe(messageBox()));
  });

  it('does not replay an old request when a new composer mounts', () => {
    const request = { id: 7, kind: 'image' as const };
    const view = render(
      withLocale(
        <ChatComposerNew
          onSend={vi.fn()}
          conversationId={CONVERSATION_ID}
          projectPicker={picker()}
          onGenerateImage={vi.fn()}
          starterRequest={request}
        />,
      ),
    );
    expect(useChatStore.getState().composerTogglesByConversation[CONVERSATION_ID]?.imageMode).toBe(
      undefined,
    );
    view.unmount();
  });
});

describe('Style in the + menu', () => {
  it('leaves the row under the composer and opens from More, with the preset list', () => {
    renderHarness();

    expect(screen.queryByRole('button', { name: 'Response style' })).toBeNull();

    openPlusMenu();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Style' }));

    const panel = screen.getByRole('dialog', { name: 'Response style' });
    for (const preset of ['Default', 'Concise', 'Explanatory', 'Learning', 'Formal']) {
      expect(
        within(panel).getAllByRole('button', { name: new RegExp(`^${preset}`) })[0],
      ).toBeInTheDocument();
    }
  });

  it('shows the chosen style in the status pill, and drops it again on Default', () => {
    renderHarness();

    openPlusMenu();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Style' }));
    choosePreset('Concise');

    const status = screen.getByRole('status', { name: /active options/i });
    expect(status).toHaveAttribute('title', expect.stringContaining('Style: Concise'));

    openPlusMenu();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getByRole('button', { name: 'Style: Concise' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Style: Concise' }));
    choosePreset('Default');

    expect(screen.queryByRole('status', { name: /active options/i })).toBeNull();
  });

  it('keeps the delete confirmation alive when the press lands inside it, because the panel is not part of the + menu', async () => {
    const user = userEvent.setup();
    useStyleStore.getState().addCustomStyle('Pirate', 'Write like a pirate', '');
    renderHarness();

    openPlusMenu();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Style' }));
    expect(screen.queryByRole('button', { name: /add photos & files/i })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Delete Pirate' }));

    const confirm = await screen.findByRole('button', { name: 'Delete style' });
    await user.click(confirm);

    await waitFor(() => expect(useStyleStore.getState().customStyles).toHaveLength(0));
  });

  it('is not offered in image mode, where a response style does not apply', () => {
    useChatStore.getState().setComposerToggles({ imageMode: true }, CONVERSATION_ID);
    renderHarness({ onGenerateImage: vi.fn() });

    openPlusMenu();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.queryByRole('button', { name: 'Style' })).toBeNull();
  });
});

describe('the slash menu inside the composer', () => {
  async function openSlashMenu() {
    renderHarness();
    fireEvent.change(messageBox(), { target: { value: '/' } });
    await screen.findByRole('group', { name: 'Suggested skills' });
    return within(screen.getByRole('group', { name: 'Suggested skills' }));
  }

  it('suggests an office file skill on a paid plan', async () => {
    setTier('pro');
    const suggested = await openSlashMenu();
    expect(suggested.getByRole('option', { name: /document-creation/ })).toBeInTheDocument();
  });

  it('leaves an office file skill out of Suggested on the free plan, the rule the server applies', async () => {
    setTier('free');
    const suggested = await openSlashMenu();
    expect(suggested.queryByRole('option', { name: /document-creation/ })).toBeNull();
    expect(suggested.getByRole('option', { name: /data-analysis/ })).toBeInTheDocument();
  });
});

describe('the row under the composer', () => {
  it('keeps the Project word at every width and lets a long project name shrink first', () => {
    renderHarness();

    const project = screen.getByRole('button', { name: /project/i });
    const label = within(project).getByText('Project');
    expect(label.className).not.toContain('@max-md/composer:hidden');
    expect(project.className).toContain('min-w-0');
    expect(project.className).not.toContain('shrink-0');
    const group = project.closest('.chat-composer-leading-end');
    expect(group?.className).toContain('shrink');
    expect(group?.className).not.toContain('shrink-0');
  });

  it('keeps the approvals word down to a 20rem composer', async () => {
    renderHarness();

    const control = await screen.findByTestId('composer-approval-mode');
    await waitFor(() => expect(control).toHaveTextContent(ASK_LABEL));
    const word = Array.from(control.querySelectorAll('span')).find((node) =>
      node.className.includes('whitespace-nowrap'),
    );
    expect(word?.className).toContain('@max-xs/composer:hidden');
    expect(word?.className).not.toContain('@max-md/composer:hidden');
  });
});
