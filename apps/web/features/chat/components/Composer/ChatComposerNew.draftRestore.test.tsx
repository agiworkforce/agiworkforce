import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ComposerEditorHandle,
  ComposerEditorProps,
} from '@agiworkforce/unified-chat/composer-editor';
import { useChatStore } from '@shared/stores/web-chat-store';
import { parkUnsentDraft } from '@/features/chat/lib/parked-draft';
import { noteConversationContinues } from '@shared/stores/conversation-continuity';
import { useBillingStore, type SubscriptionPlan } from '@shared/stores/web-auth-store';
import {
  COMPOSER_EDITOR_MODES,
  COMPOSER_EDITOR_QUERY_PARAM,
} from '@features/chat/lib/composer-editor-gate';
import {
  __resetPageAccountForTests,
  notePageLoggedOut,
  notePageAccount,
} from '@shared/stores/page-account';
import { ChatComposerNew } from './ChatComposerNew';
import {
  __resetComposerDraftStorageForTests,
  adoptKeptDrafts,
  readPersistedDraft,
} from './composer-draft-storage';

/**
 * The empty-state and in-conversation composers are different positions in
 * WebChatPage's ternary, so every switch between a chat and a new chat is an
 * unmount plus a mount rather than a re-render. These cover that pair: the
 * outgoing mount has to park what was typed and the incoming one has to read
 * it back, on both arms.
 */
const { editorHandle, editorProps } = vi.hoisted(() => ({
  editorHandle: {
    setText: vi.fn(),
    insertText: vi.fn(),
    appendText: vi.fn(),
    clear: vi.fn(),
    focus: vi.fn(),
    getText: vi.fn(() => ''),
    isEmpty: vi.fn(() => true),
  },
  editorProps: { current: null as ComposerEditorProps | null },
}));

vi.mock('@agiworkforce/unified-chat/composer-editor', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const { forwardRef, useImperativeHandle } = await import('react');
  return {
    ...actual,
    ComposerEditor: forwardRef<ComposerEditorHandle, ComposerEditorProps>(
      function FakeComposerEditor(props, ref) {
        editorProps.current = props;
        useImperativeHandle(ref, () => editorHandle, []);
        return (
          <div
            data-composer-textarea
            role="textbox"
            aria-multiline="true"
            aria-label={props.ariaLabel}
          />
        );
      },
    ),
  };
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

vi.mock('@features/settings/components/SettingsModalProvider', () => ({
  useSettingsModal: () => ({ isOpen: false, openSettings: vi.fn(), closeSettings: vi.fn() }),
}));

vi.mock('@features/chat/hooks/use-skills-list', () => ({
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));

vi.mock('@features/chat/hooks/use-media-model-availability', () => ({
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: vi.fn(),
    retry: vi.fn(),
  }),
}));

vi.mock('./VoiceInputButton', () => ({ VoiceInputButton: () => null }));

vi.mock('@features/connectors/hooks/use-connectors', () => ({
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
  }),
}));

const PREMIUM_SUBSCRIPTION: SubscriptionPlan = {
  tier: 'premium',
  display_name: 'Premium',
  status: 'active',
  current_period_end: null,
  plan_name: 'Premium',
};

const DRAFT = 'half-typed thought';

function pinEditorArm() {
  window.history.replaceState(
    {},
    '',
    `/?${COMPOSER_EDITOR_QUERY_PARAM}=${COMPOSER_EDITOR_MODES.editor}`,
  );
}

function textarea(): HTMLTextAreaElement {
  const node = document.querySelector('textarea');
  if (!node) throw new Error('the textarea arm did not mount');
  return node;
}

function typeInTextarea(value: string) {
  fireEvent.change(textarea(), { target: { value } });
}

function typeInEditor(value: string) {
  const props = editorProps.current;
  if (!props) throw new Error('the editor arm did not mount');
  act(() => props.onTextChange?.(value));
}

function draftFor(conversationId: string | null) {
  return useChatStore.getState().getDraftContent(conversationId);
}

beforeEach(() => {
  // These cover what one browsing session keeps in memory. A draft that
  // outlives the document is composer-draft-storage's, and carrying one test's
  // into the next would be a reload none of them performed.
  window.localStorage.clear();
  window.sessionStorage.clear();
  __resetPageAccountForTests();
  __resetComposerDraftStorageForTests();
  useBillingStore.setState({ subscription: PREMIUM_SUBSCRIPTION });
  useChatStore.setState({
    draftsByConversation: {},
    draftContent: '',
    deferredUnsentDraftsByConversation: {},
    composerTogglesByConversation: {},
    activeConversationId: null,
  });
});

afterEach(() => {
  window.history.replaceState({}, '', '/');
  editorProps.current = null;
  editorHandle.setText.mockClear();
});

describe('draft survives a composer remount · textarea arm', () => {
  it('makes an open conversation draft available for server sync while typing', () => {
    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);

    typeInTextarea(DRAFT);

    expect(draftFor('conv-1')).toBe(DRAFT);
  });

  it('does not stage temporary chat text for server sync', () => {
    useChatStore.setState({
      activeConversationId: 'conv-1',
      conversations: [{ id: 'conv-1', isTemporary: true }] as never,
    });
    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);

    typeInTextarea(DRAFT);

    expect(draftFor('conv-1')).toBe('');
  });

  it('parks what was typed when the composer unmounts', async () => {
    const view = render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);

    typeInTextarea(DRAFT);
    view.unmount();

    await waitFor(() => expect(draftFor('conv-1')).toBe(DRAFT));
  });

  it('restores the parked draft when the same conversation mounts again', () => {
    const view = render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);
    typeInTextarea(DRAFT);
    view.unmount();

    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);

    expect(textarea().value).toBe(DRAFT);
  });

  it('takes in what was kept through an ended session, and sends no waiting message by itself', async () => {
    const onSend = vi.fn();
    act(() => notePageAccount('user-1'));
    render(<ChatComposerNew onSend={onSend} conversationId="conv-1" />);
    typeInTextarea('typed since');

    act(() =>
      adoptKeptDrafts('user-1', {
        'agi-composer-draft:v2:earlier-tab:conv-1': JSON.stringify({
          version: 2,
          text: DRAFT,
          accountId: 'user-1',
          queued: [{ id: 'q1', text: 'a waiting message' }],
          updatedAt: 1,
        }),
      }),
    );

    expect(textarea().value).toBe(`${DRAFT}\n\ntyped since`);
    expect(await screen.findByText(/Queued: a waiting message/)).toBeInTheDocument();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('forgets what was typed once the person logged out, and tells no other device', async () => {
    act(() => notePageAccount('user-1'));
    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);
    typeInTextarea(DRAFT);
    expect(JSON.stringify({ ...window.localStorage })).toContain(DRAFT);

    act(() => notePageLoggedOut());

    expect(textarea().value).toBe('');
    expect(JSON.stringify({ ...window.localStorage })).not.toContain(DRAFT);
    expect(draftFor('conv-1')).toBe(DRAFT);
  });

  it('leaves the composer empty when the remount lands on another conversation', async () => {
    const view = render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);
    typeInTextarea(DRAFT);
    view.unmount();

    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-2" />);

    expect(textarea().value).toBe('');
    await waitFor(() => expect(draftFor('conv-1')).toBe(DRAFT));
  });

  it('keeps a private draft out of the new chat the user opened next', () => {
    const view = render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);
    typeInTextarea(DRAFT);
    view.unmount();

    render(<ChatComposerNew onSend={vi.fn()} conversationId={null} emptyState />);

    expect(textarea().value).toBe('');
  });

  it('parks nothing once the typed text has been sent', () => {
    const onSend = vi.fn();
    const view = render(<ChatComposerNew onSend={onSend} conversationId="conv-1" />);

    typeInTextarea(DRAFT);
    fireEvent.keyDown(textarea(), { key: 'Enter' });
    expect(onSend).toHaveBeenCalled();
    view.unmount();

    expect(draftFor('conv-1')).toBe('');
  });

  it('survives the development double-mount instead of parking over itself', () => {
    useChatStore.getState().setDraftContent(DRAFT, 'conv-1');

    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />, { wrapper: StrictMode });

    expect(textarea().value).toBe(DRAFT);
    expect(draftFor('conv-1')).toBe(DRAFT);
  });

  it('keeps the box when the chat it is for goes on under another id', () => {
    const view = render(<ChatComposerNew onSend={vi.fn()} conversationId={null} emptyState />);
    typeInTextarea(DRAFT);

    act(() => noteConversationContinues(null, 'shown-before-saved'));
    view.rerender(<ChatComposerNew onSend={vi.fn()} conversationId="shown-before-saved" />);
    expect(textarea().value).toBe(DRAFT);

    act(() => useChatStore.getState().renameConversationId('shown-before-saved', 'saved'));
    view.rerender(<ChatComposerNew onSend={vi.fn()} conversationId="saved" />);
    expect(textarea().value).toBe(DRAFT);
    expect(readPersistedDraft('saved')).toBe(DRAFT);

    view.rerender(<ChatComposerNew onSend={vi.fn()} conversationId={null} emptyState />);
    expect(textarea().value).toBe('');
  });

  it('still swaps drafts when the mounted composer switches conversation', async () => {
    useChatStore.getState().setDraftContent('waiting in the other chat', 'conv-2');
    const view = render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);
    typeInTextarea(DRAFT);

    view.rerender(<ChatComposerNew onSend={vi.fn()} conversationId="conv-2" />);

    expect(textarea().value).toBe('waiting in the other chat');
    await waitFor(() => expect(draftFor('conv-1')).toBe(DRAFT));
  });
});

describe('a draft typed in a chat before New chat', () => {
  it('stays with that chat when the composer moves to the new chat', async () => {
    const view = render(
      <ChatComposerNew onSend={vi.fn()} conversationId="conv-1" clearSignal={0} />,
    );
    typeInTextarea(DRAFT);

    view.rerender(<ChatComposerNew onSend={vi.fn()} conversationId={null} clearSignal={1} />);

    expect(textarea().value).toBe('');
    await waitFor(() => expect(draftFor('conv-1')).toBe(DRAFT));
  });
});

/**
 * A send that 500s on the message save never reaches a model, and the composer
 * had already cleared. Reading the draft only on mount lost that text twice
 * over: an existing chat keeps the same composer instance mounted, and a brand
 * new chat mounts its replacement during the navigate that precedes the failure.
 */
describe('a send that never reached a model hands the text back', () => {
  it('writes a draft parked while the composer is mounted into an empty composer', () => {
    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);
    expect(textarea().value).toBe('');

    act(() => parkUnsentDraft('conv-1', DRAFT));

    expect(textarea().value).toBe(DRAFT);
  });

  it('leaves text typed since the failed send alone', () => {
    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);
    typeInTextarea('something newer');

    act(() => parkUnsentDraft('conv-1', DRAFT));

    expect(textarea().value).toBe('something newer');
  });

  it('ignores a handback aimed at another conversation', () => {
    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);

    act(() => parkUnsentDraft('conv-2', DRAFT));

    expect(textarea().value).toBe('');
  });

  it('reaches the new-chat composer, whose send failed before it had an id', () => {
    render(<ChatComposerNew onSend={vi.fn()} conversationId={null} emptyState />);

    act(() => parkUnsentDraft(null, DRAFT));

    expect(textarea().value).toBe(DRAFT);
  });

  it('reaches the replacement composer a first-message navigate mounted', () => {
    const view = render(<ChatComposerNew onSend={vi.fn()} conversationId={null} emptyState />);
    view.unmount();
    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-fresh" />);

    act(() => parkUnsentDraft('conv-fresh', DRAFT));

    expect(textarea().value).toBe(DRAFT);
  });

  it('shows a plain notice alongside the restored text (search-sources-4)', () => {
    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);

    act(() => parkUnsentDraft('conv-1', DRAFT));

    expect(screen.getByText("Couldn't send. Restored here so you can try again.")).toBeVisible();
  });

  it('clears the parked draft once it has been consumed, so nothing can replay it', () => {
    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);

    act(() => parkUnsentDraft('conv-1', DRAFT));

    expect(textarea().value).toBe(DRAFT);
    expect(draftFor('conv-1')).toBe('');
  });

  it('clears a restored failed-send draft after the user submits it again', () => {
    const onSend = vi.fn();
    const view = render(<ChatComposerNew onSend={onSend} conversationId="conv-1" />);

    act(() => parkUnsentDraft('conv-1', DRAFT));
    expect(textarea().value).toBe(DRAFT);

    fireEvent.keyDown(textarea(), { key: 'Enter' });

    expect(onSend).toHaveBeenCalled();
    expect(textarea().value).toBe('');
    expect(screen.queryByText("Couldn't send. Restored here so you can try again.")).toBeNull();
    view.unmount();
    render(<ChatComposerNew onSend={onSend} conversationId="conv-1" />);
    expect(textarea().value).toBe('');
  });
});

describe('draft survives a composer remount · editor arm', () => {
  beforeEach(pinEditorArm);

  it('makes an open conversation draft available for server sync while typing', () => {
    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);

    typeInEditor(DRAFT);

    expect(draftFor('conv-1')).toBe(DRAFT);
  });

  it('routes a handback through the editor handle', () => {
    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);
    editorHandle.setText.mockClear();

    act(() => parkUnsentDraft('conv-1', DRAFT));

    expect(editorHandle.setText).toHaveBeenCalledWith(DRAFT);
  });

  it('parks what was typed when the composer unmounts', async () => {
    const view = render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);

    typeInEditor(DRAFT);
    view.unmount();

    await waitFor(() => expect(draftFor('conv-1')).toBe(DRAFT));
  });

  it('routes the restore through the editor handle on the next mount', () => {
    useChatStore.getState().setDraftContent(DRAFT, 'conv-1');

    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);

    expect(editorHandle.setText).toHaveBeenCalledWith(DRAFT);
  });

  it('does not write another conversation draft into the editor', () => {
    useChatStore.getState().setDraftContent(DRAFT, 'conv-1');

    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-2" />);

    expect(editorHandle.setText).not.toHaveBeenCalledWith(DRAFT);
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

type WorkspacePolicyModule = typeof import('@shared/hooks/use-workspace-policy');
vi.mock('@shared/hooks/use-workspace-policy', async (importOriginal) => ({
  ...(await importOriginal<WorkspacePolicyModule>()),
  useWorkspacePolicy: () => ({ policy: null, source: 'none', stale: false, checkedAt: null }),
  useDisabledWorkspaceFeatures: () => [],
}));
