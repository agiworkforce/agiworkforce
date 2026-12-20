import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MAX_CHAT_ATTACHMENT_COUNT } from '@agiworkforce/cloud-contracts';
import { LARGE_PASTE_THRESHOLD } from '@agiworkforce/unified-chat';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { baseInitOptions } from '@agiworkforce/i18n';
import { jpegWithLocation } from '@features/chat/lib/__tests__/picture-fixtures';
import {
  ChatComposerNew,
  resetSendPendingFlagForTests,
  type ComposerProjectPicker,
} from './ChatComposerNew';
import { useChatStore } from '@shared/stores/web-chat-store';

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

vi.mock('@features/connectors/hooks/use-connectors', () => ({
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
  }),
}));

function picker(): ComposerProjectPicker {
  return {
    projects: [],
    activeProjectId: null,
    onSelectProject: vi.fn(),
    onCreateProject: vi.fn(),
  };
}

function pasteFiles(target: HTMLElement, files: File[]) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      items: files.map((file) => ({ kind: 'file', type: file.type, getAsFile: () => file })),
      files,
      types: ['Files'],
      getData: () => '',
    },
  });
  fireEvent(target, event);
  return event;
}

function pasteText(target: HTMLElement, text: string) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { items: [], getData: (type: string) => (type === 'text/plain' ? text : '') },
  });
  fireEvent(target, event);
  return event;
}

describe('web composer large-paste handling (COMPOSER-002)', () => {
  it('converts a book-sized paste into a "Pasted text" attachment rather than flooding the textarea', () => {
    render(<ChatComposerNew onSend={vi.fn()} projectPicker={picker()} />);
    const textarea = screen.getByRole('textbox');

    const event = pasteText(textarea, 'x'.repeat(LARGE_PASTE_THRESHOLD));

    expect(event.defaultPrevented).toBe(true);
    expect(screen.getByText('Pasted text.txt')).not.toBeNull();
    expect((textarea as HTMLTextAreaElement).value).toBe('');
  });

  it('leaves a normal-sized paste as text', () => {
    render(<ChatComposerNew onSend={vi.fn()} projectPicker={picker()} />);
    const textarea = screen.getByRole('textbox');

    const event = pasteText(textarea, 'y'.repeat(LARGE_PASTE_THRESHOLD - 1));

    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByText('Pasted text.txt')).toBeNull();
  });
});

describe('what a long paste tells the user', () => {
  it('explains the conversion and offers the text back', async () => {
    // The composer emptied and a chip appeared, with Remove as the only
    // affordance and nothing saying what had happened.
    render(<ChatComposerNew onSend={vi.fn()} projectPicker={picker()} />);
    const textarea = screen.getByRole('textbox');
    const long = 'x'.repeat(LARGE_PASTE_THRESHOLD + 10);

    pasteText(textarea, long);

    const notice = await screen.findByTestId('pasted-text-notice');
    expect(notice).toHaveTextContent(/attached as Pasted text\.txt/i);
    expect(screen.getByTestId('pasted-text-undo')).toBeInTheDocument();
  });

  it('puts the text back in the message box when asked', async () => {
    render(<ChatComposerNew onSend={vi.fn()} projectPicker={picker()} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    const long = 'y'.repeat(LARGE_PASTE_THRESHOLD + 10);

    pasteText(textarea, long);
    fireEvent.click(await screen.findByTestId('pasted-text-undo'));

    expect(textarea.value).toContain('y'.repeat(50));
    expect(screen.queryByTestId('pasted-text-notice')).toBeNull();
  });

  it('puts back the latest paste, not an earlier one that shares its name', async () => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} projectPicker={picker()} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;

    pasteText(textarea, 'a'.repeat(LARGE_PASTE_THRESHOLD + 1));
    pasteText(textarea, 'b'.repeat(LARGE_PASTE_THRESHOLD + 2));
    await screen.findByText('Pasted text 2.txt');
    fireEvent.click(screen.getByLabelText('Remove Pasted text.txt'));
    pasteText(textarea, 'c'.repeat(LARGE_PASTE_THRESHOLD + 3));
    await screen.findByTestId('pasted-text-undo');
    expect(screen.getAllByText(/^Pasted text( 2)?\.txt$/)).toHaveLength(2);

    fireEvent.click(screen.getByTestId('pasted-text-undo'));

    expect(textarea.value).toContain('c'.repeat(LARGE_PASTE_THRESHOLD + 3));
    expect(textarea.value).not.toContain('b');
    expect(screen.getAllByText(/^Pasted text( 2)?\.txt$/)).toHaveLength(1);
    expect(screen.getByText('Pasted text 2.txt')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /send message/i }));
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    const sent = onSend.mock.calls[0]?.[1] as File[];
    expect(sent.map((file) => file.size)).toEqual([LARGE_PASTE_THRESHOLD + 2]);
  });

  it('does not claim a paste was attached when the composer refused it', async () => {
    render(<ChatComposerNew onSend={vi.fn()} projectPicker={picker()} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;

    pasteText(textarea, 'a'.repeat(LARGE_PASTE_THRESHOLD + 1));
    await screen.findByTestId('pasted-text-notice');
    fireEvent.click(screen.getByLabelText('Remove Pasted text.txt'));

    expect(screen.queryByTestId('pasted-text-notice')).toBeNull();
  });

  it('says nothing for a paste short enough to stay inline', () => {
    render(<ChatComposerNew onSend={vi.fn()} projectPicker={picker()} />);
    pasteText(screen.getByRole('textbox'), 'a short paste');
    expect(screen.queryByTestId('pasted-text-notice')).toBeNull();
  });
});

describe('a long paste in a mode that takes no text file (WEB-LONG-PASTE-LOST-IN-MEDIA-MODE-01)', () => {
  it.each([
    ['image mode', { imageMode: true }, { onGenerateImage: vi.fn() }],
    ['video mode', { videoMode: true }, { onGenerateVideo: vi.fn() }],
  ] as const)('keeps the text in the message box in %s', (mode, toggles, host) => {
    useChatStore.getState().reset();
    useChatStore.getState().setComposerToggles(toggles, null);
    render(<ChatComposerNew onSend={vi.fn()} projectPicker={picker()} {...host} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(
      screen.getByRole('button', {
        name: new RegExp(`exit ${mode.split(' ')[0]} generation mode`, 'i'),
      }),
    ).toBeInTheDocument();

    const event = pasteText(textarea, 'z'.repeat(LARGE_PASTE_THRESHOLD + 5));

    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByText('Pasted text.txt')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    useChatStore.getState().reset();
  });

  it('puts the text back where it was pasted, with no refusal on record, when the draft has no room for the file', async () => {
    useChatStore.getState().reset();
    resetSendPendingFlagForTests();
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} projectPicker={picker()} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    const refused = 'r'.repeat(LARGE_PASTE_THRESHOLD + 7);

    for (let index = 0; index < MAX_CHAT_ATTACHMENT_COUNT; index += 1) {
      pasteText(textarea, String(index % 10).repeat(LARGE_PASTE_THRESHOLD + 1 + index));
    }
    fireEvent.change(textarea, { target: { value: 'before after' } });
    textarea.setSelectionRange('before '.length, 'before '.length);
    pasteText(textarea, refused);

    await waitFor(() => expect(textarea.value).toBe(`before ${refused}after`));
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /send message/i }));
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[3]).not.toHaveProperty('attachmentRefusalNote');
  });

  it('gives nothing back once the draft was cleared while the file waited its turn', async () => {
    useChatStore.getState().reset();
    const view = render(
      <ChatComposerNew onSend={vi.fn()} projectPicker={picker()} clearSignal={0} />,
    );
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    pasteFiles(textarea, [jpegWithLocation('beach.jpg')]);
    pasteText(textarea, 'w'.repeat(LARGE_PASTE_THRESHOLD + 3));

    view.rerender(<ChatComposerNew onSend={vi.fn()} projectPicker={picker()} clearSignal={1} />);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(textarea.value).toBe('');
    expect(screen.queryByText('Pasted text.txt')).toBeNull();
  });
});

describe('a paste longer than the message can hold (WEB-LONG-PASTE-LOST-IN-MEDIA-MODE-01)', () => {
  it('keeps the whole paste out of the box in image mode, says why, and attaches it once image mode is left', async () => {
    useChatStore.getState().reset();
    useChatStore.getState().setComposerToggles({ imageMode: true }, null);
    render(<ChatComposerNew onSend={vi.fn()} projectPicker={picker()} onGenerateImage={vi.fn()} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    const huge = 'h'.repeat(150_000);

    const event = pasteText(textarea, huge);

    expect(event.defaultPrevented).toBe(true);
    expect(textarea.value).toBe('');
    const notice = screen.getByTestId('held-paste-notice');
    expect(notice).toHaveTextContent(/leave image mode/i);
    expect(screen.queryByTestId('held-paste-attach')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /exit image generation mode/i }));
    fireEvent.click(screen.getByTestId('held-paste-attach'));

    expect(await screen.findByText('Pasted text.txt')).toBeInTheDocument();
    expect(screen.queryByTestId('held-paste-notice')).toBeNull();
    useChatStore.getState().reset();
  });

  it('keeps a paste that does not fit beside the text already in the box', () => {
    useChatStore.getState().reset();
    useChatStore.getState().setComposerToggles({ videoMode: true }, null);
    render(<ChatComposerNew onSend={vi.fn()} projectPicker={picker()} onGenerateVideo={vi.fn()} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    const typed = 't'.repeat(50_000);
    fireEvent.change(textarea, { target: { value: typed } });
    textarea.setSelectionRange(typed.length, typed.length);

    const event = pasteText(textarea, 'p'.repeat(60_000));

    expect(event.defaultPrevented).toBe(true);
    expect(textarea.value).toBe(typed);
    expect(screen.getByTestId('held-paste-notice')).toHaveTextContent(/leave video mode/i);
    useChatStore.getState().reset();
  });

  it('offers a short paste that overflows a nearly full box as a file in chat mode', async () => {
    useChatStore.getState().reset();
    render(<ChatComposerNew onSend={vi.fn()} projectPicker={picker()} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    const typed = 'k'.repeat(95_000);
    fireEvent.change(textarea, { target: { value: typed } });
    textarea.setSelectionRange(typed.length, typed.length);

    const event = pasteText(textarea, 's'.repeat(LARGE_PASTE_THRESHOLD - 1));

    expect(event.defaultPrevented).toBe(true);
    expect(textarea.value).toBe(typed);
    fireEvent.click(screen.getByTestId('held-paste-attach'));
    expect(await screen.findByText('Pasted text.txt')).toBeInTheDocument();
  });

  it('keeps holding the text, with no refusal on record, when the draft has no room for it as a file', async () => {
    useChatStore.getState().reset();
    resetSendPendingFlagForTests();
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} projectPicker={picker()} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    for (let index = 0; index < MAX_CHAT_ATTACHMENT_COUNT; index += 1) {
      pasteText(textarea, String(index % 10).repeat(LARGE_PASTE_THRESHOLD + 1 + index));
    }
    const typed = 'k'.repeat(95_000);
    fireEvent.change(textarea, { target: { value: typed } });
    textarea.setSelectionRange(typed.length, typed.length);
    pasteText(textarea, 's'.repeat(LARGE_PASTE_THRESHOLD - 1));

    fireEvent.click(screen.getByTestId('held-paste-attach'));

    await waitFor(() =>
      expect(
        screen.getAllByRole('alert').some((node) => /no room/i.test(node.textContent ?? '')),
      ).toBe(true),
    );
    expect(screen.getByTestId('held-paste-notice')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /send message/i }));
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[3]).not.toHaveProperty('attachmentRefusalNote');
  });

  it('keeps the held paste after a send, until it is attached or discarded', async () => {
    useChatStore.getState().reset();
    resetSendPendingFlagForTests();
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} projectPicker={picker()} conversationId="held-1" />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    const typed = 'k'.repeat(95_000);
    fireEvent.change(textarea, { target: { value: typed } });
    textarea.setSelectionRange(typed.length, typed.length);
    pasteText(textarea, 's'.repeat(LARGE_PASTE_THRESHOLD - 1));

    fireEvent.click(screen.getByRole('button', { name: /send message/i }));
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));

    expect(screen.getByTestId('held-paste-notice')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /discard this paste/i }));
    expect(screen.queryByTestId('held-paste-notice')).toBeNull();
  });

  it('keeps the text when Put it back would overflow the box', async () => {
    useChatStore.getState().reset();
    render(<ChatComposerNew onSend={vi.fn()} projectPicker={picker()} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    const long = 'm'.repeat(60_000);
    pasteText(textarea, long);
    await screen.findByTestId('pasted-text-undo');
    fireEvent.change(textarea, { target: { value: 'n'.repeat(50_000) } });

    fireEvent.click(screen.getByTestId('pasted-text-undo'));

    expect(textarea.value).toBe('n'.repeat(50_000));
    expect(screen.getByTestId('held-paste-notice')).toBeInTheDocument();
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

// Last in the file: initialising react-i18next makes this instance the global one.
describe('the held paste notice in the reader language (WEB-LONG-PASTE-LOST-IN-MEDIA-MODE-01)', () => {
  it('says how long the paste is and what a message holds, in the reader language', () => {
    useChatStore.getState().reset();
    const i18n = createInstance();
    void i18n.use(initReactI18next).init({ ...baseInitOptions, lng: 'de' });
    useChatStore.getState().setComposerToggles({ imageMode: true }, null);
    render(
      <I18nextProvider i18n={i18n}>
        <ChatComposerNew onSend={vi.fn()} projectPicker={picker()} onGenerateImage={vi.fn()} />
      </I18nextProvider>,
    );

    pasteText(screen.getByRole('textbox'), 'h'.repeat(150_000));

    const notice = screen.getByTestId('held-paste-notice');
    expect(notice).toHaveTextContent((150_000).toLocaleString());
    expect(notice).toHaveTextContent((100_000).toLocaleString());
    expect(notice).toHaveTextContent(/Bildmodus/);
    expect(notice.textContent).not.toContain('{{');
    useChatStore.getState().reset();
  });
});
