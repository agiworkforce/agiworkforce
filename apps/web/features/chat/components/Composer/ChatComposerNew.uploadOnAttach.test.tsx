import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequestAuthority } from '@/lib/identity/request-authority';
import { ChatComposerNew, resetSendPendingFlagForTests } from './ChatComposerNew';
import {
  __resetComposerDraftStorageForTests,
  readPersistedDraftAttachments,
  writePersistedDraftAttachments,
} from './composer-draft-storage';
import type { ResolveChatAttachmentStaging } from '@features/chat/hooks/use-staged-chat-attachments';
type ScanModule0 = typeof import('next/navigation');
type ScanModule1 = typeof import('@features/settings/components/SettingsModalProvider');
type ScanModule2 = typeof import('@features/chat/hooks/use-skills-list');
type ScanModule3 = typeof import('@features/chat/hooks/use-media-model-availability');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');
type ScanModule5 = typeof import('@features/connectors/hooks/use-connectors');

const csrfMocks = vi.hoisted(() => ({ getCsrfToken: vi.fn() }));

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getCsrfToken: csrfMocks.getCsrfToken,
}));

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

vi.mock('@features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  useSettingsModal: () => ({ isOpen: false, openSettings: vi.fn(), closeSettings: vi.fn() }),
}));

vi.mock('@features/chat/hooks/use-skills-list', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));

vi.mock('@features/chat/hooks/use-media-model-availability', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: vi.fn(),
    retry: vi.fn(),
  }),
}));

vi.mock('@agiworkforce/unified-chat', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  useCapability: () => false,
}));

vi.mock('@features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
  }),
}));

const ASSET_ID = '32b71cf4-c0d1-4cc7-b6c4-776ece82f137';
const UPLOADING_REASON = 'Your files are still uploading. Send once they finish.';
const FAILED_REASON = 'A file did not upload. Retry it or remove it, then send.';

type Presign = () => Response | Promise<Response>;

function pathOf(input: RequestInfo | URL): string {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return new URL(href, 'https://app.example.test').pathname;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

const presigned: Presign = () =>
  json({
    storageKey: 'chat-attachments/user/key.txt',
    uploadUrl: 'https://upload.example.test/signed',
    uploadMethod: 'PUT',
    uploadHeaders: { 'Content-Type': 'text/plain' },
  });

const storageUnset: Presign = () =>
  json({ error: { message: 'Object storage is not configured' } }, 500);

function stubStorage(answer: { presign: Presign }) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = pathOf(input);
    if (path === '/api/uploads/presign') return answer.presign();
    if (path === '/signed') return new Response(null, { status: 200 });
    if (path === '/api/uploads/chat-attachment/complete') {
      return json({
        attachment: {
          id: ASSET_ID,
          name: 'notes.txt',
          mimeType: 'text/plain',
          byteCount: 5,
          type: 'file',
          url: `/api/files/${ASSET_ID}`,
        },
      });
    }
    if (path === '/api/uploads/chat-attachment/staged' && init?.method === 'DELETE') {
      return json({ removed: true });
    }
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const staging: ResolveChatAttachmentStaging = () => ({
  context: { temporary: false },
  authority: createRequestAuthority({
    userId: 'owner-a',
    sessionId: 'session-a',
    isCurrent: () => true,
    getToken: async () => 'owner-a-token',
  }),
});

function input() {
  return screen.getByRole('textbox', { name: /message input/i });
}

function sendButton() {
  return screen.getByRole('button', { name: /send message/i });
}

function reason() {
  return screen.queryByTestId('composer-send-disabled-reason')?.textContent ?? null;
}

function pickFile(container: HTMLElement, file: File) {
  const picker = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!picker) throw new Error('The composer has no file picker');
  fireEvent.change(picker, { target: { files: [file] } });
}

function notes() {
  return new File(['notes'], 'notes.txt', { type: 'text/plain' });
}

function draftKeys(): string[] {
  return Object.keys(window.localStorage).filter((key) => key.startsWith('agi-composer-draft:v2:'));
}

beforeEach(() => {
  resetSendPendingFlagForTests();
  csrfMocks.getCsrfToken.mockReset().mockResolvedValue('csrf-token');
  window.localStorage.clear();
  window.sessionStorage.clear();
  __resetComposerDraftStorageForTests();
});

afterEach(() => {
  resetSendPendingFlagForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('taking a file card off with the keyboard', () => {
  it('moves the cursor to the next card, and to the message box after the last one', async () => {
    stubStorage({ presign: presigned });
    const user = userEvent.setup();
    const { container } = render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId="conv-1"
        resolveAttachmentStaging={staging}
      />,
    );
    pickFile(container, notes());
    pickFile(container, new File(['plan'], 'plan.txt', { type: 'text/plain' }));
    const first = await screen.findByRole('button', { name: 'Remove notes.txt' });
    const second = await screen.findByRole('button', { name: 'Remove plan.txt' });

    act(() => first.focus());
    await user.keyboard('{Enter}');
    expect(second).toHaveFocus();
    await user.keyboard(' ');
    expect(input()).toHaveFocus();
    await user.keyboard('hello');

    expect(input()).toHaveValue('hello');
    expect(screen.queryByRole('button', { name: 'Remove plan.txt' })).toBeNull();
  });

  it('keeps the cursor on the card whose upload is tried again', async () => {
    const answer = { presign: storageUnset };
    stubStorage(answer);
    const user = userEvent.setup();
    const { container } = render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId="conv-1"
        resolveAttachmentStaging={staging}
      />,
    );
    pickFile(container, notes());
    const retry = await screen.findByRole('button', { name: 'Retry upload for notes.txt' });
    answer.presign = presigned;

    act(() => retry.focus());
    await user.keyboard('{Enter}');

    await waitFor(() => expect(retry).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /notes\.txt$/ })).toHaveFocus();
  });
});

describe('a file uploads as soon as it is attached', () => {
  it('shows a failed upload on its chip before Send, with Retry and Remove, and keeps Send shut', async () => {
    stubStorage({ presign: storageUnset });
    const onSend = vi.fn();
    const { container } = render(
      <ChatComposerNew
        onSend={onSend}
        conversationId="conv-1"
        resolveAttachmentStaging={staging}
      />,
    );

    pickFile(container, notes());
    fireEvent.change(input(), { target: { value: 'summarize these notes' } });

    expect(await screen.findByText('Upload failed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry upload for notes.txt' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove notes.txt' })).toBeEnabled();
    expect(sendButton()).toBeDisabled();
    expect(reason()).toBe(FAILED_REASON);

    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
    expect(
      screen.getAllByText(FAILED_REASON).some((node) => node.closest('[role="alert"]') !== null),
    ).toBe(true);
  });

  it('keeps Send shut while the file is still uploading', async () => {
    let release: (response: Response) => void = () => undefined;
    stubStorage({
      presign: () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    });
    const onSend = vi.fn();
    const { container } = render(
      <ChatComposerNew
        onSend={onSend}
        conversationId="conv-2"
        resolveAttachmentStaging={staging}
      />,
    );

    pickFile(container, notes());
    fireEvent.change(input(), { target: { value: 'summarize these notes' } });

    await waitFor(() => expect(reason()).toBe(UPLOADING_REASON));
    expect(sendButton()).toBeDisabled();

    release(await presigned());
    await waitFor(() => expect(sendButton()).toBeEnabled());
    fireEvent.click(sendButton());
    expect(onSend).toHaveBeenCalledTimes(1);
    expect((onSend.mock.calls[0]?.[1] as File[] | undefined)?.map((file) => file.name)).toEqual([
      'notes.txt',
    ]);
  });

  it('sends once a retried upload finishes', async () => {
    const answer = { presign: storageUnset };
    stubStorage(answer);
    const onSend = vi.fn();
    const { container } = render(
      <ChatComposerNew
        onSend={onSend}
        conversationId="conv-3"
        resolveAttachmentStaging={staging}
      />,
    );
    pickFile(container, notes());
    fireEvent.change(input(), { target: { value: 'summarize these notes' } });
    const retry = await screen.findByRole('button', { name: 'Retry upload for notes.txt' });

    answer.presign = presigned;
    fireEvent.click(retry);

    await waitFor(() => expect(screen.queryByText('Upload failed')).not.toBeInTheDocument());
    await waitFor(() => expect(sendButton()).toBeEnabled());
    fireEvent.click(sendButton());
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('lets the text go once the failed file is removed', async () => {
    stubStorage({ presign: storageUnset });
    const onSend = vi.fn();
    const { container } = render(
      <ChatComposerNew
        onSend={onSend}
        conversationId="conv-4"
        resolveAttachmentStaging={staging}
      />,
    );
    pickFile(container, notes());
    fireEvent.change(input(), { target: { value: 'summarize these notes' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Remove notes.txt' }));

    await waitFor(() => expect(sendButton()).toBeEnabled());
    fireEvent.click(sendButton());
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]?.[1] ?? []).toEqual([]);
  });

  it('uploads nothing until Send when no staging is offered, as for a local model', async () => {
    const fetchMock = stubStorage({ presign: presigned });
    const { container } = render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-5" />);

    pickFile(container, notes());
    await screen.findByRole('button', { name: 'Remove notes.txt' });

    expect(
      fetchMock.mock.calls.some(([request]) => pathOf(request).startsWith('/api/uploads')),
    ).toBe(false);
  });
});

function alertTexts(): string[] {
  return screen.queryAllByRole('alert').map((node) => node.textContent ?? '');
}

async function failedChipWithSendNotice(answer: { presign: Presign }, conversationId: string) {
  stubStorage(answer);
  const user = userEvent.setup();
  const onSend = vi.fn();
  const { container } = render(
    <ChatComposerNew
      onSend={onSend}
      conversationId={conversationId}
      resolveAttachmentStaging={staging}
    />,
  );
  pickFile(container, notes());
  await user.type(input(), 'summarize these notes');
  await screen.findByText('Upload failed');
  await user.keyboard('{Enter}');
  expect(onSend).not.toHaveBeenCalled();
  expect(alertTexts()).toContain(FAILED_REASON);
  return { user, onSend };
}

describe('the notice a blocked send raises follows the files', () => {
  it('goes once a retried upload finishes', async () => {
    const answer = { presign: storageUnset };
    const { user, onSend } = await failedChipWithSendNotice(answer, 'conv-notice-1');

    answer.presign = presigned;
    await user.click(screen.getByRole('button', { name: 'Retry upload for notes.txt' }));

    await waitFor(() => expect(sendButton()).toBeEnabled());
    expect(alertTexts()).not.toContain(FAILED_REASON);
    expect(alertTexts()).not.toContain(UPLOADING_REASON);
    await user.click(sendButton());
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('goes once the failed file is removed', async () => {
    const { user } = await failedChipWithSendNotice({ presign: storageUnset }, 'conv-notice-2');

    await user.click(screen.getByRole('button', { name: 'Remove notes.txt' }));

    await waitFor(() => expect(sendButton()).toBeEnabled());
    expect(alertTexts()).not.toContain(FAILED_REASON);
  });

  it('says the file did not upload, not that it is still uploading, once the upload fails', async () => {
    let release: (response: Response) => void = () => undefined;
    stubStorage({
      presign: () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    });
    const user = userEvent.setup();
    const onSend = vi.fn();
    const { container } = render(
      <ChatComposerNew
        onSend={onSend}
        conversationId="conv-notice-3"
        resolveAttachmentStaging={staging}
      />,
    );
    pickFile(container, notes());
    await user.type(input(), 'summarize these notes');
    await waitFor(() => expect(reason()).toBe(UPLOADING_REASON));
    await user.keyboard('{Enter}');
    expect(alertTexts()).toContain(UPLOADING_REASON);

    release(await storageUnset());

    await screen.findByText('Upload failed');
    await waitFor(() => expect(alertTexts()).toContain(FAILED_REASON));
    expect(alertTexts()).not.toContain(UPLOADING_REASON);
    expect(onSend).not.toHaveBeenCalled();
  });
});

describe('the saved draft and its files', () => {
  it('keeps the names of files the draft holds, and forgets a removed one', async () => {
    stubStorage({ presign: storageUnset });
    const { container } = render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId="conv-6"
        resolveAttachmentStaging={staging}
      />,
    );

    pickFile(container, notes());
    await screen.findByText('Upload failed');
    expect(readPersistedDraftAttachments('conv-6')).toEqual(['notes.txt']);

    fireEvent.click(screen.getByRole('button', { name: 'Remove notes.txt' }));
    await waitFor(() => expect(readPersistedDraftAttachments('conv-6')).toEqual([]));
  });

  it('says once which files to attach again after a reload', () => {
    writePersistedDraftAttachments('conv-7', ['photo.png']);

    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-7" />);

    expect(
      screen.getByText(
        'photo.png is no longer attached to this draft. Attach it again to send it.',
      ),
    ).toBeInTheDocument();
    expect(readPersistedDraftAttachments('conv-7')).toEqual([]);
  });

  it('names nothing in another tab, and leaves the tab that holds the files its names', () => {
    writePersistedDraftAttachments('conv-9', ['photo.png']);
    const holderKeys = draftKeys();
    window.sessionStorage.clear();
    __resetComposerDraftStorageForTests();

    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-9" />);

    expect(screen.queryByText(/no longer attached/)).not.toBeInTheDocument();
    expect(holderKeys.map((key) => window.localStorage.getItem(key))).toEqual([
      expect.stringContaining('photo.png'),
    ]);
  });

  it('names the files in a duplicated tab without clearing them from the original tab', () => {
    writePersistedDraftAttachments('conv-10', ['photo.png']);
    const originalKeys = draftKeys();
    __resetComposerDraftStorageForTests();

    render(<ChatComposerNew onSend={vi.fn()} conversationId="conv-10" />);

    expect(
      screen.getByText(
        'photo.png is no longer attached to this draft. Attach it again to send it.',
      ),
    ).toBeInTheDocument();
    expect(originalKeys.map((key) => window.localStorage.getItem(key))).toEqual([
      expect.stringContaining('photo.png'),
    ]);
  });

  it('deletes what an attached file stored when the draft is dropped', async () => {
    const fetchMock = stubStorage({ presign: presigned });
    const { container, unmount } = render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId="conv-8"
        resolveAttachmentStaging={staging}
      />,
    );
    pickFile(container, notes());
    await screen.findByRole('button', { name: 'Remove notes.txt' });
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([request]) => pathOf(request).endsWith('/complete'))).toBe(
        true,
      ),
    );

    unmount();

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([request]) => pathOf(request) === '/api/uploads/chat-attachment/staged',
        ),
      ).toBe(true),
    );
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
