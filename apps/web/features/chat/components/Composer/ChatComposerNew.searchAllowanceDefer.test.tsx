import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatComposerNew, resetSendPendingFlagForTests } from './ChatComposerNew';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useModelStore } from '@shared/stores/model-store';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { WEB_SEARCH_ALLOWANCE_PATH } from '@agiworkforce/cloud-contracts';
import { FREE_TRIAL_MODEL } from '@/lib/free-trial-config';

type MockedModule1 = typeof import('next/navigation');
type MockedModule2 = typeof import('@features/settings/components/SettingsModalProvider');
type MockedModule3 = typeof import('@features/chat/hooks/use-skills-list');
type MockedModule4 = typeof import('@features/chat/hooks/use-media-model-availability');
type MockedModule5 = typeof import('@features/connectors/hooks/use-connectors');

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<MockedModule1>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

vi.mock('@features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<MockedModule2>()),
  useSettingsModal: () => ({ isOpen: false, openSettings: vi.fn(), closeSettings: vi.fn() }),
}));

vi.mock('@features/chat/hooks/use-skills-list', async (importOriginal) => ({
  ...(await importOriginal<MockedModule3>()),
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));

vi.mock('@features/chat/hooks/use-media-model-availability', async (importOriginal) => ({
  ...(await importOriginal<MockedModule4>()),
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: vi.fn(),
    retry: vi.fn(),
  }),
}));

vi.mock('@features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<MockedModule5>()),
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
  }),
}));

type AttachmentMetadataModule = typeof import('@features/chat/lib/attachment-metadata');
type PreparedAttachment = Awaited<ReturnType<AttachmentMetadataModule['prepareChatAttachment']>>;

const preparation = vi.hoisted(() => ({
  hold: null as null | ((file: File) => Promise<unknown>),
}));

vi.mock('@features/chat/lib/attachment-metadata', async (importOriginal) => {
  const actual = await importOriginal<AttachmentMetadataModule>();
  return {
    ...actual,
    prepareChatAttachment: (file: File) =>
      preparation.hold ? preparation.hold(file) : actual.prepareChatAttachment(file),
  };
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

type WorkspacePolicyModule = typeof import('@shared/hooks/use-workspace-policy');
vi.mock('@shared/hooks/use-workspace-policy', async (importOriginal) => ({
  ...(await importOriginal<WorkspacePolicyModule>()),
  useWorkspacePolicy: () => ({ policy: null, source: 'none', stale: false, checkedAt: null }),
  useDisabledWorkspaceFeatures: () => [],
}));

const SEARCH_DRAFT = 'search the internet and tell me the latest news';
const CHECKING_LINE = /Checking Free web-search availability/;
const EXHAUSTED_BANNER = /Your Free plan has used its 20 web searches/;

let settleAllowance: ((body: unknown) => void) | null = null;

function input() {
  return screen.getByRole('textbox', { name: /message input/i });
}

function type(text: string) {
  fireEvent.change(input(), { target: { value: text } });
}

async function resolveAllowance(body: unknown) {
  await waitFor(() => expect(settleAllowance).not.toBeNull());
  await act(async () => {
    settleAllowance?.(body);
  });
}

/** Holds a picked file in preparation so a send can be attempted underneath it. */
function pendingAttachment() {
  let finish: (prepared: PreparedAttachment) => void = () => undefined;
  preparation.hold = () =>
    new Promise<PreparedAttachment>((resolve) => {
      finish = resolve;
    });
  return { settle: (file: File) => finish({ status: 'ready', file }) };
}

function pickFile(container: HTMLElement, file: File) {
  const picker = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!picker) throw new Error('The composer has no file picker');
  fireEvent.change(picker, { target: { files: [file] } });
}

function streamRun() {
  useChatStore.setState({
    messages: [
      {
        id: 'a1',
        role: 'assistant',
        content: '',
        isStreaming: true,
        sessionId: 'c1',
        timestamp: new Date(),
        metadata: { cloudAgentRun: { runId: 'run-1' } },
      } as never,
    ],
  });
}

beforeEach(() => {
  settleAllowance = null;
  preparation.hold = null;
  useChatStore.getState().reset();
  resetSendPendingFlagForTests();
  useModelStore.getState().setSelectedModelId(FREE_TRIAL_MODEL);
  useBillingStore.setState({
    user: { id: 'free-account' },
    subscription: {
      tier: 'free',
      display_name: 'Free',
      status: 'active',
      current_period_end: null,
      plan_name: 'Free',
    },
    initialized: true,
    isLoading: false,
    unauthenticated: false,
    error: null,
    featureFlags: { generic_web_search: true, advanced_model_access: false },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (String(url) === WEB_SEARCH_ALLOWANCE_PATH) {
        return new Promise<Response>((resolve) => {
          settleAllowance = (body) => resolve(new Response(JSON.stringify(body)));
        });
      }
      return Promise.resolve(new Response(JSON.stringify({})));
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  preparation.hold = null;
});

describe('Enter while the Free search allowance is being checked', () => {
  it('sends once the check finds searches left', async () => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} conversationId="c1" />);

    type(SEARCH_DRAFT);
    expect(await screen.findByText(CHECKING_LINE)).toBeTruthy();
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();

    await resolveAllowance({ status: 'available', used: 1, limit: 20, windowDays: 1 });

    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).toBe(SEARCH_DRAFT);
  });

  it('keeps the draft and shows why when the allowance is spent', async () => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} conversationId="c1" />);

    type(SEARCH_DRAFT);
    fireEvent.keyDown(input(), { key: 'Enter' });

    await resolveAllowance({ status: 'exhausted', used: 20, limit: 20, windowDays: 1 });

    expect(await screen.findByText(EXHAUSTED_BANNER)).toBeTruthy();
    expect(onSend).not.toHaveBeenCalled();
    expect(input()).toHaveValue(SEARCH_DRAFT);
  });

  it('drops the deferred send when the draft is edited before the check settles', async () => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} conversationId="c1" />);

    type(SEARCH_DRAFT);
    fireEvent.keyDown(input(), { key: 'Enter' });
    type(`${SEARCH_DRAFT} in Europe`);

    await resolveAllowance({ status: 'available', used: 1, limit: 20, windowDays: 1 });
    await act(async () => {});

    expect(onSend).not.toHaveBeenCalled();
    expect(input()).toHaveValue(`${SEARCH_DRAFT} in Europe`);
  });

  it('sends once, with the file, when an attachment finishes preparing during the check', async () => {
    const attachment = pendingAttachment();
    const file = new File(['picture'], 'photo.png', { type: 'image/png' });
    const onSend = vi.fn();
    const { container } = render(<ChatComposerNew onSend={onSend} conversationId="c1" />);

    pickFile(container, file);
    type(SEARCH_DRAFT);
    expect(await screen.findByText(CHECKING_LINE)).toBeTruthy();
    fireEvent.keyDown(input(), { key: 'Enter' });

    await act(async () => {
      attachment.settle(file);
    });
    expect(onSend).not.toHaveBeenCalled();

    await resolveAllowance({ status: 'available', used: 1, limit: 20, windowDays: 1 });

    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).toBe(SEARCH_DRAFT);
    expect(onSend.mock.calls[0]?.[1]).toEqual([file]);
    await act(async () => {});
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('sends once when the file and the check settle together', async () => {
    const attachment = pendingAttachment();
    const file = new File(['picture'], 'photo.png', { type: 'image/png' });
    const onSend = vi.fn();
    const { container } = render(<ChatComposerNew onSend={onSend} conversationId="c1" />);

    pickFile(container, file);
    type(SEARCH_DRAFT);
    expect(await screen.findByText(CHECKING_LINE)).toBeTruthy();
    fireEvent.keyDown(input(), { key: 'Enter' });
    await waitFor(() => expect(settleAllowance).not.toBeNull());

    await act(async () => {
      attachment.settle(file);
      settleAllowance?.({ status: 'available', used: 1, limit: 20, windowDays: 1 });
    });

    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]?.[1]).toEqual([file]);
  });

  it('keeps the one-message steer chosen with the alternate shortcut', async () => {
    useSettingsStore.setState({ followUpBehavior: 'queue' });
    streamRun();
    const steer = vi.fn(async () => 'steer-1');
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        onStop={vi.fn()}
        isLoading
        isGenerating
        conversationId="c1"
        onSteerQueuedMessage={steer}
      />,
    );

    type(SEARCH_DRAFT);
    expect(await screen.findByText(CHECKING_LINE)).toBeTruthy();
    fireEvent.keyDown(input(), { key: 'Enter', shiftKey: true, metaKey: true, ctrlKey: true });
    expect(steer).not.toHaveBeenCalled();

    await resolveAllowance({ status: 'available', used: 1, limit: 20, windowDays: 1 });

    await waitFor(() => expect(steer).toHaveBeenCalledWith(SEARCH_DRAFT));
  });
});
