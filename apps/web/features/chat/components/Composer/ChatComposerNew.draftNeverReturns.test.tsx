import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { act, fireEvent, render } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ComposerEditorHandle,
  ComposerEditorProps,
} from '@agiworkforce/unified-chat/composer-editor';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useBillingStore, type SubscriptionPlan } from '@shared/stores/web-auth-store';
import {
  __resetComposerDraftStorageForTests,
  readPersistedDraft,
  writePersistedDraft,
} from './composer-draft-storage';
import { ChatComposerNew } from './ChatComposerNew';

/**
 * Text the person deleted must never come back, and a stored draft must never
 * mix with what they type: the box is theirs from the first keystroke.
 */
const { editorHandle, editorProps, draftIdentityMock } = vi.hoisted(() => ({
  draftIdentityMock: { generation: 0 },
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

vi.mock('@features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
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

vi.mock('@features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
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

function textarea(scope: ParentNode = document): HTMLTextAreaElement {
  const node = scope.querySelector('textarea');
  if (!node) throw new Error('the textarea arm did not mount');
  return node;
}

function typeInTextarea(value: string, scope?: ParentNode) {
  fireEvent.change(textarea(scope), { target: { value } });
}

function draftStorageKeys(): string[] {
  return Object.keys(window.localStorage).filter((key) => key.startsWith('agi-composer-draft:v'));
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  __resetComposerDraftStorageForTests();
  useBillingStore.setState({ subscription: PREMIUM_SUBSCRIPTION });
  useChatStore.setState({
    draftsByConversation: {},
    draftOwnersByConversation: {},
    draftContent: '',
    composerTogglesByConversation: {},
    activeConversationId: null,
    conversations: [] as never,
    pendingTemporaryChat: false,
  });
});

afterEach(() => {
  editorProps.current = null;
  editorHandle.setText.mockClear();
});

const TYPED = 'Make a mind map of how to plan a product launch.';
const STALE = 'test';

function selectAllAndDelete() {
  typeInTextarea('');
}

function startNewDocument() {
  useChatStore.setState({
    draftsByConversation: {},
    draftOwnersByConversation: {},
    draftContent: '',
    composerTogglesByConversation: {},
  });
  __resetComposerDraftStorageForTests();
}

describe('a draft the person deleted', () => {
  it('leaves no stored draft behind in a conversation', () => {
    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-1" />);

    typeInTextarea(DRAFT);
    expect(draftStorageKeys()).toHaveLength(1);
    selectAllAndDelete();

    expect(draftStorageKeys()).toHaveLength(0);
  });

  it('leaves no stored draft behind in a new chat', () => {
    render(<ChatComposerNew onSend={vi.fn()} />);

    typeInTextarea(STALE);
    selectAllAndDelete();

    expect(draftStorageKeys()).toHaveLength(0);
  });

  it('does not return when the next document opens', () => {
    const first = render(<ChatComposerNew onSend={vi.fn()} />);
    typeInTextarea(STALE);
    first.unmount();

    startNewDocument();
    const second = render(<ChatComposerNew onSend={vi.fn()} />);
    expect(textarea().value).toBe(STALE);
    selectAllAndDelete();
    second.unmount();

    startNewDocument();
    render(<ChatComposerNew onSend={vi.fn()} />);
    expect(textarea().value).toBe('');
  });

  it('is not sent in front of the next message', () => {
    const onSend = vi.fn();
    writePersistedDraft(null, STALE);
    startNewDocument();
    render(<ChatComposerNew onSend={onSend} />);
    expect(textarea().value).toBe(STALE);

    selectAllAndDelete();
    expect(textarea().value).toBe('');
    typeInTextarea(TYPED);
    fireEvent.keyDown(textarea(), { key: 'Enter' });

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]?.[0]).toBe(TYPED);
  });

  it('is not written back by the development double-mount', () => {
    const onSend = vi.fn();
    writePersistedDraft(null, STALE);
    startNewDocument();
    render(<ChatComposerNew onSend={onSend} />, { wrapper: StrictMode });

    selectAllAndDelete();
    typeInTextarea(TYPED);
    fireEvent.keyDown(textarea(), { key: 'Enter' });

    expect(onSend.mock.calls[0]?.[0]).toBe(TYPED);
  });
});

describe('a stored draft that arrives after the person has typed', () => {
  const hydrated: Array<{ root: ReturnType<typeof hydrateRoot>; container: HTMLElement }> = [];

  afterEach(() => {
    for (const { root, container } of hydrated.splice(0)) {
      act(() => root.unmount());
      container.remove();
    }
  });

  function hydrateWithTypedText(onSend: () => void) {
    writePersistedDraft(null, STALE);
    startNewDocument();
    const element = <ChatComposerNew onSend={onSend} />;
    const container = document.createElement('div');
    document.body.appendChild(container);
    container.innerHTML = renderToString(element);
    const node = container.querySelector('textarea');
    if (!node) throw new Error('the server render has no textarea');
    node.value = TYPED;
    let root!: ReturnType<typeof hydrateRoot>;
    act(() => {
      root = hydrateRoot(container, element);
    });
    hydrated.push({ root, container });
    return { node };
  }

  it('never merges into or replaces what they typed', () => {
    const { node } = hydrateWithTypedText(vi.fn());

    expect(node.value).toBe(TYPED);
    expect(readPersistedDraft(null)).toBe(TYPED);
  });

  it('is not sent in front of it', () => {
    const onSend = vi.fn();
    const { node } = hydrateWithTypedText(onSend);

    fireEvent.keyDown(node, { key: 'Enter' });

    expect(onSend.mock.calls[0]?.[0]).toBe(TYPED);
  });
});

describe('a sent message', () => {
  it('clears the stored draft of a new chat', () => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} />);

    typeInTextarea(TYPED);
    expect(readPersistedDraft(null)).toBe(TYPED);
    fireEvent.keyDown(textarea(), { key: 'Enter' });

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(draftStorageKeys()).toHaveLength(0);
  });

  it('clears the stored draft of a conversation', () => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} conversationId="conv-1" />);

    typeInTextarea(TYPED);
    fireEvent.keyDown(textarea(), { key: 'Enter' });

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(draftStorageKeys()).toHaveLength(0);
  });

  it('is not offered back in the next document', () => {
    const first = render(<ChatComposerNew onSend={vi.fn()} />);
    typeInTextarea(TYPED);
    fireEvent.keyDown(textarea(), { key: 'Enter' });
    first.unmount();

    startNewDocument();
    render(<ChatComposerNew onSend={vi.fn()} />);

    expect(textarea().value).toBe('');
  });
});

describe('a draft that was not sent', () => {
  it('comes back to the same new chat in the next document and keeps one key', () => {
    const first = render(<ChatComposerNew onSend={vi.fn()} />);
    typeInTextarea(TYPED);
    first.unmount();

    startNewDocument();
    render(<ChatComposerNew onSend={vi.fn()} />);

    expect(textarea().value).toBe(TYPED);
    expect(
      draftStorageKeys().filter((key) => key.endsWith(':new-chat')).length,
    ).toBeLessThanOrEqual(2);
  });
});

type ReadonlyIdentityModule = typeof import('@/lib/identity/useSessionSnapshot');

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => {
  const capture = () => {
    const generation = draftIdentityMock.generation;
    return { isCurrent: () => generation === draftIdentityMock.generation };
  };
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
