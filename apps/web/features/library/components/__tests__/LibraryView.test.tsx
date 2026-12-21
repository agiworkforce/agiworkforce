import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';

const {
  mockUseAuth,
  exportDocument,
  uploadChatAttachments,
  push,
  uploadProjectKnowledgeFile,
  publish,
  toastSuccess,
} = vi.hoisted(() => ({
  mockUseAuth: vi.fn((): { isSignedIn: boolean; isLoaded?: boolean } => ({ isSignedIn: true })),
  exportDocument: vi.fn(async () => {}),
  uploadChatAttachments: vi.fn(async () => []),
  push: vi.fn(),
  uploadProjectKnowledgeFile: vi.fn(async () => ({})),
  publish: vi.fn(async () => ({ shareUrl: 'https://agiworkforce.com/shared-artifact/abc' })),
  toastSuccess: vi.fn(),
}));

type CsrfModule = typeof import('@/lib/client/csrf');

vi.mock('sonner', () => ({ toast: { success: toastSuccess, error: vi.fn() } }));
vi.mock('@features/projects/services/project-knowledge-upload', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  uploadProjectKnowledgeFile,
}));
vi.mock('@features/chat/components/artifacts/publishArtifactClient', () => ({
  createWebCloudPublisher: () => publish,
}));

vi.mock('@clerk/nextjs', () => ({
  useAuth: mockUseAuth,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(),
}));

// Mocked at the module boundary LibraryView actually imports through
// (@features/chat/services/document-export-service is the real, shared
// export service used elsewhere in chat, this proves LibraryView calls it,
// not a second exporter, without exercising jsPDF/docx internals here).
vi.mock('@features/chat/services/document-export-service', () => ({ exportDocument }));

// The same boundary for uploads: the Library's New menu must reach the one
// upload path that catalogs an asset, not a second uploader of its own.
type AttachmentUploadModule = typeof import('@features/chat/services/chat-attachment-upload');
vi.mock('@features/chat/services/chat-attachment-upload', async (importOriginal) => ({
  ...(await importOriginal<AttachmentUploadModule>()),
  uploadChatAttachments,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  getCsrfToken: vi.fn(async () => 'csrf-token'),
}));

import { LibraryView, iconKindFor, generatedFileFromLibraryItem } from '../LibraryView';
import { takeStagedLibraryAttachments } from '../../lib/library-chat-handoff';
import { PENDING_CONVERSATION_KEY, useChatStore } from '@shared/stores/web-chat-store';
import { useBillingStore } from '@/shared/stores/web-auth-store';
import {
  CHAT_LARGE_FILE_POLICY,
  MAX_CHAT_ATTACHMENT_BYTES,
  MAX_CHAT_ATTACHMENT_MESSAGE_BYTES,
  MAX_CHAT_IMAGE_ATTACHMENT_BYTES,
  type ChatAttachmentLimits,
} from '@agiworkforce/cloud-contracts';

function makeItem(overrides: Record<string, unknown> = {}) {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    file_name: 'report.pdf',
    mime_type: 'application/pdf',
    kind: 'file',
    byte_count: 2048,
    uri: '/api/files/22222222-2222-4222-8222-222222222222',
    surface: 'file',
    previewable: true,
    origin: 'generated',
    source_surface: 'web',
    provider: 'anthropic',
    model: 'model-x',
    prompt: null,
    created_at: '2026-07-01T00:00:00.000Z',
    ...overrides,
  };
}

function pageResponse(items: unknown[], hasMore = false, nextOffset: number | null = null) {
  return {
    ok: true,
    json: async () => ({ items, has_more: hasMore, next_offset: nextOffset }),
  } as Response;
}

function projectsResponse(projects: unknown[]) {
  return { ok: true, json: async () => ({ projects }) } as Response;
}

const PROJECT = {
  id: 'proj_abc123',
  name: 'Runway model',
  updatedAt: '2026-08-02T00:00:00.000Z',
  conversationCount: 3,
};

const fetchMock = vi.fn();

function routeFetch(items: unknown[], projects: unknown[] = []) {
  fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith('/api/projects')) return projectsResponse(projects);
    return pageResponse(items);
  });
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  routeFetch([makeItem()]);
  mockUseAuth.mockReturnValue({ isSignedIn: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  push.mockReset();
  uploadChatAttachments.mockClear();
  window.localStorage.clear();
});

function libraryCalls() {
  return fetchMock.mock.calls
    .map((call) => String(call[0]))
    .filter((url) => url.includes('/api/library'));
}

describe('LibraryView', () => {
  it('never fetches while signed out', async () => {
    mockUseAuth.mockReturnValue({ isSignedIn: false });
    render(<LibraryView />);
    await act(async () => {});
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks a resolved signed-out reader to sign in rather than calling the library empty', async () => {
    mockUseAuth.mockReturnValue({ isLoaded: true, isSignedIn: false });
    render(<LibraryView />);
    await act(async () => {});

    expect(screen.getByTestId('library-signed-out')).toBeInTheDocument();
    expect(screen.queryByTestId('library-empty-state')).toBeNull();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toContain(
      'redirectTo=',
    );
  });

  it('keeps showing the library while the session is still resolving', async () => {
    mockUseAuth.mockReturnValue({ isLoaded: false, isSignedIn: false });
    render(<LibraryView />);
    await act(async () => {});

    expect(screen.queryByTestId('library-signed-out')).toBeNull();
    expect(screen.getByTestId('library-loading')).toBeInTheDocument();
  });

  it('renders the fetched page as a grid of library tiles', async () => {
    render(<LibraryView />);
    await waitFor(() => expect(screen.getByTestId('library-grid')).toBeInTheDocument());
    expect(screen.getAllByTestId('library-tile')).toHaveLength(1);
    expect(screen.getByText('report.pdf')).toBeInTheDocument();
    const url = libraryCalls()[0] ?? '';
    expect(url).toContain('/api/library?');
    expect(url).toContain('sort=modified');
    expect(url).not.toContain('kind=');
  });

  it('drops provenance chips and the readiness badge from the tile face', async () => {
    render(<LibraryView />);
    await screen.findByText('report.pdf');
    for (const noise of [/managed/i, /ready/i, /gateway/i]) {
      expect(screen.queryByText(noise)).toBeNull();
    }
  });

  it('re-fetches with the tab kinds and the chosen sort', async () => {
    render(<LibraryView />);
    await waitFor(() => expect(libraryCalls().length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole('tab', { name: 'Images' }));
    await waitFor(() => expect(libraryCalls().at(-1)).toMatch(/kind=image(&|$)/));

    fireEvent.click(screen.getByRole('button', { name: 'Sort by Modified' }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Name' }));
    await waitFor(() => expect(libraryCalls().at(-1)).toContain('sort=name'));
  });

  it('sends the debounced search query as q', async () => {
    render(<LibraryView />);
    await waitFor(() => expect(libraryCalls().length).toBeGreaterThan(0));
    fireEvent.change(screen.getByLabelText('Search the library by name'), {
      target: { value: 'quarterly' },
    });
    await waitFor(() => expect(libraryCalls().at(-1)).toContain('q=quarterly'));
  });

  it('switches to the list view with name, modified and size columns', async () => {
    render(<LibraryView />);
    await screen.findByTestId('library-grid');
    fireEvent.click(screen.getByRole('button', { name: 'List view' }));

    expect(screen.getByTestId('library-list')).toBeInTheDocument();
    for (const column of ['Name', 'Modified', 'Size']) {
      expect(screen.getByRole('columnheader', { name: column })).toBeInTheDocument();
    }
  });

  it('sets List view from the library page the public window loads', async () => {
    render(<LibraryView />);
    await screen.findByTestId('library-grid');
    const list = screen.getByRole('button', { name: 'List view' });
    expect(list).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(list);
    expect(screen.getByTestId('library-list')).toBeInTheDocument();
    expect(screen.queryByTestId('library-grid')).not.toBeInTheDocument();
    expect(list).toHaveAttribute('aria-pressed', 'true');
  });

  it('sets Grid view from the library page the public window loads', async () => {
    render(<LibraryView />);
    await screen.findByTestId('library-grid');
    fireEvent.click(screen.getByRole('button', { name: 'List view' }));
    expect(screen.getByTestId('library-list')).toBeInTheDocument();
    const grid = screen.getByRole('button', { name: 'Grid view' });
    expect(grid).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(grid);
    expect(screen.getByTestId('library-grid')).toBeInTheDocument();
    expect(screen.queryByTestId('library-list')).not.toBeInTheDocument();
    expect(grid).toHaveAttribute('aria-pressed', 'true');
  });

  it('lists the account projects as folders and opens the project page', async () => {
    routeFetch([makeItem()], [PROJECT]);
    render(<LibraryView />);

    fireEvent.click(await screen.findByRole('button', { name: 'Open Runway model' }));
    expect(push).toHaveBeenCalledWith('/chat/projects/proj_abc123');
  });

  it('uploads through the cataloging attachment service and reloads the page', async () => {
    render(<LibraryView />);
    await screen.findByText('report.pdf');
    const before = libraryCalls().length;

    fireEvent.click(screen.getByRole('button', { name: /New/ }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Upload file' }));

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['x'], 'notes.txt', { type: 'text/plain' });
    Object.defineProperty(input, 'files', { value: [file] });
    fireEvent.change(input);

    await waitFor(() =>
      expect(uploadChatAttachments).toHaveBeenCalledWith([file], { declineLargeFiles: true }),
    );
    await waitFor(() => expect(libraryCalls().length).toBeGreaterThan(before));
  });

  it('refuses a file over the inline limit before any request, as today, even when the account is offered large files', async () => {
    const offer: ChatAttachmentLimits = {
      maxFileBytes: CHAT_LARGE_FILE_POLICY.largeFiles.maxBytes,
      maxImageBytes: MAX_CHAT_IMAGE_ATTACHMENT_BYTES,
      maxMessageBytes: CHAT_LARGE_FILE_POLICY.largeFiles.maxMessageBytes,
      maxFilesPerMessage: CHAT_LARGE_FILE_POLICY.largeFiles.maxCount,
      largeFilesAvailable: true,
      storageRemainingBytes: null,
      inlineMessageBytes: MAX_CHAT_ATTACHMENT_MESSAGE_BYTES,
    };
    useBillingStore.setState({ attachmentLimits: offer });
    const actual = await vi.importActual<
      typeof import('@features/chat/services/chat-attachment-upload')
    >('@features/chat/services/chat-attachment-upload');
    uploadChatAttachments.mockImplementationOnce(((
      ...args: Parameters<typeof actual.uploadChatAttachments>
    ) => actual.uploadChatAttachments(...args)) as never);
    try {
      render(<LibraryView />);
      await screen.findByText('report.pdf');
      const before = fetchMock.mock.calls.length;

      fireEvent.click(screen.getByRole('button', { name: /New/ }));
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Upload file' }));
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File([new Uint8Array(MAX_CHAT_ATTACHMENT_BYTES + 1)], 'big.pdf', {
        type: 'application/pdf',
      });
      Object.defineProperty(input, 'files', { value: [file] });
      fireEvent.change(input);

      expect(await screen.findByRole('alert')).toHaveTextContent('25 MiB');
      expect(fetchMock.mock.calls.slice(before).map((call) => String(call[0]))).toEqual([]);
    } finally {
      useBillingStore.setState({ attachmentLimits: null });
    }
  });

  it('keeps Delete behind the row menu and a confirm', async () => {
    render(<LibraryView />);
    await screen.findByText('report.pdf');

    expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for report.pdf' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));

    expect(screen.getByText(/restorable for 30 days/i)).toBeInTheDocument();
    const deleteCalls = fetchMock.mock.calls.filter((call) => call[1]?.method === 'DELETE');
    expect(deleteCalls).toHaveLength(0);
  });

  it('shows the honest empty state with an upload action', async () => {
    routeFetch([]);
    render(<LibraryView />);
    await waitFor(() => expect(screen.getByTestId('library-empty-state')).toBeInTheDocument());
    expect(screen.getByText('Your library is empty')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Upload a file/ })).toBeInTheDocument();
  });

  it('surfaces load failures with a Retry that re-fetches', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/projects')) return projectsResponse([]);
      return { ok: false, status: 500 } as Response;
    });
    render(<LibraryView />);
    await waitFor(() => expect(screen.getByTestId('library-error')).toBeInTheDocument());

    routeFetch([makeItem()]);
    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    await waitFor(() => expect(screen.getByTestId('library-grid')).toBeInTheDocument());
    expect(screen.queryByTestId('library-error')).not.toBeInTheDocument();
  });

  it('appends the next page via Show more', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/projects')) return projectsResponse([]);
      if (url.includes('offset=24')) {
        return pageResponse([
          makeItem({ id: '33333333-3333-4333-8333-333333333333', file_name: 'data.csv' }),
        ]);
      }
      return pageResponse([makeItem()], true, 24);
    });
    render(<LibraryView />);
    await waitFor(() => expect(screen.getByTestId('library-show-more')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('library-show-more'));
    await waitFor(() => expect(screen.getAllByTestId('library-tile')).toHaveLength(2));
    expect(libraryCalls().at(-1)).toContain('offset=24');
    expect(screen.queryByTestId('library-show-more')).not.toBeInTheDocument();
  });
});

describe('iconKindFor', () => {
  it('derives display kinds from mime and extension', () => {
    expect(iconKindFor('chart.png', 'image/png')).toBe('image');
    expect(iconKindFor('report.pdf', 'application/pdf')).toBe('pdf');
    expect(iconKindFor('sheet.xlsx', 'application/octet-stream')).toBe('xlsx');
    expect(iconKindFor('bundle.zip', 'application/zip')).toBe('archive');
    expect(iconKindFor('mystery.bin', 'application/octet-stream')).toBe('other');
  });
});

describe('generatedFileFromLibraryItem', () => {
  it('folds unknown source surfaces to web and preserves the authed uri', () => {
    const file = generatedFileFromLibraryItem(makeItem({ source_surface: 'toaster' }) as never);
    expect(file.sourceSurface).toBe('web');
    expect(file.uri).toBe('/api/files/22222222-2222-4222-8222-222222222222');
    expect(file.fileName).toBe('report.pdf');
  });
});

// The shared LibraryView reads native export off the transport. A dropped
// field or a swapped-out exporter would silently remove Export as PDF/Word
// from the Library while every other component test keeps passing, so this
// drives the real click path through the real exportDocument service rather
// than asserting on source text.
describe('native artifact export', () => {
  const markdownItem = makeItem({
    id: '44444444-4444-4444-8444-444444444444',
    file_name: 'quarterly-summary.md',
    mime_type: 'text/markdown',
    surface: 'artifact',
    previewable: true,
    uri: '/api/files/44444444-4444-4444-8444-444444444444',
  });

  function stubLibraryAndAsset(content: string) {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/projects')) return projectsResponse([]);
      if (url === markdownItem.uri) {
        return { ok: true, status: 200, text: async () => content } as Response;
      }
      return pageResponse([markdownItem]);
    });
  }

  beforeEach(() => {
    exportDocument.mockClear();
  });

  it('exports the real fetched artifact content as PDF through the shared export service', async () => {
    stubLibraryAndAsset('# Quarterly summary\n\nRevenue is up.');
    render(<LibraryView />);

    fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-summary.md' }));
    await screen.findByTestId('artifact-renderer');

    fireEvent.click(screen.getByRole('button', { name: 'Download or export artifact' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Export as PDF' }));

    await waitFor(() => expect(exportDocument).toHaveBeenCalledTimes(1));
    expect(exportDocument).toHaveBeenCalledWith(
      '# Quarterly summary\n\nRevenue is up.',
      'pdf',
      'quarterly-summary.md',
      { title: 'quarterly-summary.md' },
    );
  });

  it('exports as Word through the same handler', async () => {
    stubLibraryAndAsset('# Notes');
    render(<LibraryView />);

    fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-summary.md' }));
    await screen.findByTestId('artifact-renderer');

    fireEvent.click(screen.getByRole('button', { name: 'Download or export artifact' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Export as Word' }));

    await waitFor(() => expect(exportDocument).toHaveBeenCalledTimes(1));
    expect(exportDocument).toHaveBeenCalledWith('# Notes', 'docx', 'quarterly-summary.md', {
      title: 'quarterly-summary.md',
    });
  });

  it('never offers Export as Excel: web has no xlsx writer', async () => {
    stubLibraryAndAsset('# Notes');
    render(<LibraryView />);

    fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-summary.md' }));
    await screen.findByTestId('artifact-renderer');

    fireEvent.click(screen.getByRole('button', { name: 'Download or export artifact' }));
    expect(screen.queryByRole('menuitem', { name: 'Export as Excel' })).toBeNull();
  });
});

describe('library hand-off actions', () => {
  const item = makeItem();

  function stubAsset(items: unknown[], projects: unknown[] = []) {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/projects')) return projectsResponse(projects);
      if (url === item.uri || url.startsWith('/api/files/')) {
        return {
          ok: true,
          status: 200,
          blob: async () => new Blob(['%PDF'], { type: 'application/pdf' }),
          text: async () => '<h1>Pricing</h1>',
        } as Response;
      }
      return pageResponse(items);
    });
  }

  afterEach(() => {
    takeStagedLibraryAttachments();
    useChatStore.getState().clearDraftContent(PENDING_CONVERSATION_KEY);
    uploadProjectKnowledgeFile.mockClear();
    publish.mockClear();
    toastSuccess.mockClear();
  });

  it('adds the stored file to a new chat as a real attachment', async () => {
    stubAsset([item]);
    render(<LibraryView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for report.pdf' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Add to chat' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/chat'));
    const staged = takeStagedLibraryAttachments();
    expect(staged).toHaveLength(1);
    expect(staged?.[0]?.name).toBe('report.pdf');
    expect(staged?.[0]?.type).toBe('application/pdf');
    expect(useChatStore.getState().getComposerToggles(PENDING_CONVERSATION_KEY).workMode).toBe(
      'chat',
    );
  });

  it('adds the stored file to a new AGI Work session', async () => {
    stubAsset([item]);
    render(<LibraryView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for report.pdf' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Add to Work' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/chat'));
    expect(takeStagedLibraryAttachments()?.[0]?.name).toBe('report.pdf');
    expect(useChatStore.getState().getComposerToggles(PENDING_CONVERSATION_KEY).workMode).toBe(
      'agiwork',
    );
  });

  it('remixes a saved image into the composer in image mode with its own prompt', async () => {
    const image = makeItem({
      id: '33333333-3333-4333-8333-333333333333',
      file_name: 'render.png',
      mime_type: 'image/png',
      kind: 'image',
      prompt: 'one flat cobalt circle on white',
    });
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/projects')) return projectsResponse([]);
      if (url.startsWith('/api/files/')) {
        return {
          ok: true,
          status: 200,
          blob: async () => new Blob(['png'], { type: 'image/png' }),
        } as Response;
      }
      return pageResponse([image]);
    });

    render(<LibraryView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for render.png' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Remix' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/chat'));
    expect(takeStagedLibraryAttachments()?.[0]?.type).toBe('image/png');
    const toggles = useChatStore.getState().getComposerToggles(PENDING_CONVERSATION_KEY);
    expect(toggles.imageMode).toBe(true);
    expect(useChatStore.getState().getDraftContent(PENDING_CONVERSATION_KEY)).toBe(
      'one flat cobalt circle on white',
    );
  });

  it('uploads the stored bytes into the picked project as a project file', async () => {
    stubAsset([item], [PROJECT]);
    render(<LibraryView />);
    await screen.findByTestId('library-folder-tile');
    fireEvent.click(screen.getByRole('button', { name: 'Actions for report.pdf' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Add to project' }));
    fireEvent.click(await screen.findByRole('button', { name: /Runway model/ }));

    await waitFor(() => expect(uploadProjectKnowledgeFile).toHaveBeenCalledTimes(1));
    const [input] = uploadProjectKnowledgeFile.mock.calls[0] as unknown as [
      { projectId: string; file: File },
    ];
    expect(input.projectId).toBe('proj_abc123');
    expect(input.file.name).toBe('report.pdf');
    expect(toastSuccess).toHaveBeenCalledWith('Added to Runway model');
  });

  it('publishes an artifact from its stored content after confirmation', async () => {
    const artifact = makeItem({
      id: '55555555-5555-4555-8555-555555555555',
      file_name: 'pricing.html',
      mime_type: 'text/html',
      surface: 'artifact',
      uri: '/api/files/55555555-5555-4555-8555-555555555555',
    });
    stubAsset([artifact]);
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    render(<LibraryView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for pricing.html' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Share link' }));
    expect(publish).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Create link' }));

    await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
    expect(publish).toHaveBeenCalledWith(
      { id: artifact.id, title: 'pricing.html', content: '<h1>Pricing</h1>', type: 'html' },
      'managed',
    );
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith('https://agiworkforce.com/shared-artifact/abc'),
    );
  });
});

// The two surfaces own different copies. A library item hands a chat a copy of
// its bytes, and from then on the library row and the conversation attachment
// have separate lifetimes: deleting one must not reach into the other.
describe('library and conversation attachment lifecycle', () => {
  const item = makeItem();

  function stubAsset(items: unknown[]) {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/projects')) return projectsResponse([]);
      if (url.startsWith('/api/files/')) {
        return {
          ok: true,
          status: 200,
          blob: async () => new Blob(['%PDF-bytes'], { type: 'application/pdf' }),
        } as Response;
      }
      return pageResponse(items);
    });
  }

  afterEach(() => {
    takeStagedLibraryAttachments();
  });

  it('hands the chat its own copy of the bytes, not a library reference', async () => {
    stubAsset([item]);
    render(<LibraryView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for report.pdf' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Add to chat' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/chat'));
    const staged = takeStagedLibraryAttachments();
    expect(staged?.[0]).toBeInstanceOf(File);
    expect(staged?.[0]?.size).toBeGreaterThan(0);
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toContain(item.uri);
  });

  it('deletes a library item through the media surface alone, never through a conversation', async () => {
    stubAsset([item]);
    render(<LibraryView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for report.pdf' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          (call) => call[1]?.method === 'DELETE' && String(call[0]).startsWith('/api/media?id='),
        ),
      ).toBe(true),
    );
    expect(
      fetchMock.mock.calls
        .map((call) => String(call[0]))
        .filter((url) => url.includes('/api/chat')),
    ).toEqual([]);
  });
});

describe('library downloads by size', () => {
  const large = makeItem({
    id: '77777777-7777-4777-8777-777777777777',
    file_name: 'site-survey.zip',
    mime_type: 'application/zip',
    byte_count: MAX_CHAT_ATTACHMENT_BYTES + 1,
    origin: 'uploaded',
    uri: '/api/files/77777777-7777-4777-8777-777777777777',
  });
  const small = makeItem();
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  let clicked: Array<{ href: string; download: string | null }> = [];
  let anchorClick: { mockRestore: () => void } | null = null;

  function stubFiles(items: unknown[], fileResponse: () => Response) {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/projects')) return projectsResponse([]);
      if (url.startsWith('/api/files/')) return fileResponse();
      return pageResponse(items);
    });
  }

  function fileRequests(): string[] {
    return fetchMock.mock.calls
      .map((call) => String(call[0]))
      .filter((url) => url.startsWith('/api/files/'));
  }

  async function chooseFromRowMenu(fileName: string, action: string) {
    fireEvent.click(await screen.findByRole('button', { name: `Actions for ${fileName}` }));
    fireEvent.click(await screen.findByRole('menuitem', { name: action }));
  }

  beforeEach(() => {
    clicked = [];
    URL.createObjectURL = vi.fn(() => 'blob:library-download');
    URL.revokeObjectURL = vi.fn();
    anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({
        href: this.getAttribute('href') ?? '',
        download: this.getAttribute('download'),
      });
    });
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    anchorClick?.mockRestore();
    anchorClick = null;
    takeStagedLibraryAttachments();
  });

  it('saves a file above the inline limit through a browser download of its file URL', async () => {
    stubFiles([large], () => ({ ok: true, status: 200 }) as Response);
    render(<LibraryView />);

    await chooseFromRowMenu('site-survey.zip', 'Download');

    await waitFor(() => expect(clicked).toEqual([{ href: large.uri, download: '' }]));
    expect(fileRequests()).toEqual([]);
    expect(screen.queryByText(/could not be downloaded/i)).toBeNull();
  });

  it('keeps reading a small file with the session fetch and saving its bytes', async () => {
    stubFiles(
      [small],
      () =>
        ({
          ok: true,
          status: 200,
          blob: async () => new Blob(['%PDF'], { type: 'application/pdf' }),
        }) as Response,
    );
    render(<LibraryView />);

    await chooseFromRowMenu('report.pdf', 'Download');

    await waitFor(() =>
      expect(clicked).toEqual([{ href: 'blob:library-download', download: 'report.pdf' }]),
    );
    expect(fetchMock).toHaveBeenCalledWith(small.uri, { credentials: 'same-origin' });
  });

  it('says why a file the server will not hand to the page cannot be added to a chat', async () => {
    stubFiles([large], () => ({ ok: false, status: 413, headers: new Headers() }) as Response);
    render(<LibraryView />);

    await chooseFromRowMenu('site-survey.zip', 'Add to chat');

    expect(
      await screen.findByText(
        'This file is too large to add from the Library. Download it, then add it from your device.',
      ),
    ).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    expect(takeStagedLibraryAttachments()).toBeNull();
  });
});

describe('library share trust boundary', () => {
  it('refuses to publish an artifact produced outside managed cloud', async () => {
    const byokArtifact = makeItem({
      id: '66666666-6666-4666-8666-666666666666',
      file_name: 'notes.md',
      mime_type: 'text/markdown',
      surface: 'artifact',
      provider: 'ollama',
      model: null,
      uri: '/api/files/66666666-6666-4666-8666-666666666666',
    });
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/projects')) return projectsResponse([]);
      if (url === byokArtifact.uri) {
        return { ok: true, status: 200, text: async () => '# Notes' } as Response;
      }
      return pageResponse([byokArtifact]);
    });
    publish.mockClear();

    render(<LibraryView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for notes.md' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Share link' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create link' }));

    expect(await screen.findByText(/unavailable in this privacy mode/)).toBeInTheDocument();
    expect(publish).not.toHaveBeenCalled();
  });
});

describe('LibraryView storage line by plan', () => {
  const STORAGE_LINE = 'library-storage-used';

  function respondWithStorage() {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/projects')) return projectsResponse([]);
      return {
        ok: true,
        json: async () => ({
          items: [makeItem()],
          has_more: false,
          next_offset: null,
          storage_used_bytes: 250,
          storage_limit_bytes: 1000,
        }),
      } as Response;
    });
  }

  function setSubscription(tier: string | null) {
    useBillingStore.setState({
      subscription:
        tier === null
          ? null
          : ({
              tier,
              display_name: tier,
              status: 'active',
              current_period_end: null,
              plan_name: tier,
            } as never),
    });
  }

  afterEach(() => {
    useBillingStore.setState({ subscription: null });
  });

  it('shows the percent of storage used for a paid account', async () => {
    respondWithStorage();
    setSubscription('premium');
    render(<LibraryView />);
    expect(await screen.findByTestId(STORAGE_LINE)).toHaveTextContent('25% of file storage used');
  });

  it('draws no storage line for a Free account', async () => {
    respondWithStorage();
    setSubscription('free');
    render(<LibraryView />);
    await screen.findByText('report.pdf');
    expect(screen.queryByTestId(STORAGE_LINE)).toBeNull();
  });

  it('draws no storage line for BYOK, which the shared tier rule counts as free', async () => {
    respondWithStorage();
    setSubscription('byok');
    render(<LibraryView />);
    await screen.findByText('report.pdf');
    expect(screen.queryByTestId(STORAGE_LINE)).toBeNull();
  });

  it('draws no storage line while the plan is unknown', async () => {
    respondWithStorage();
    setSubscription(null);
    render(<LibraryView />);
    await screen.findByText('report.pdf');
    expect(screen.queryByTestId(STORAGE_LINE)).toBeNull();
  });
});

describe('project sources in the library', () => {
  const PROJECT_ID = '66666666-6666-4666-8666-666666666666';
  const FILE_ID = '77777777-7777-4777-8777-777777777777';
  const projectFile = makeItem({
    id: FILE_ID,
    file_name: 'lighthouse notes.txt',
    mime_type: 'text/plain',
    byte_count: 412,
    uri: `/api/projects/${PROJECT_ID}/knowledge-files/${FILE_ID}`,
    origin: 'uploaded',
    provider: null,
    model: null,
    source: 'project',
    project: { id: PROJECT_ID, name: 'QA Garden' },
  });

  function stubProjectFile() {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === projectFile.uri) {
        return {
          ok: true,
          status: 200,
          blob: async () => new Blob(['lighthouse'], { type: 'text/plain' }),
        } as Response;
      }
      if (url.startsWith('/api/projects')) return projectsResponse([]);
      return pageResponse([projectFile]);
    });
  }

  afterEach(() => {
    takeStagedLibraryAttachments();
  });

  it('asks the library route for project sources too', async () => {
    stubProjectFile();
    render(<LibraryView />);
    await screen.findByText('lighthouse notes.txt');

    const url = new URL(libraryCalls()[0]!, 'http://localhost');
    expect(url.searchParams.get('source')).toBe('library,project');
  });

  it('opens the owning project and offers no Library delete', async () => {
    stubProjectFile();
    render(<LibraryView />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for lighthouse notes.txt' }),
    );

    expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Open project' }));

    expect(push).toHaveBeenCalledWith(`/chat/projects/${PROJECT_ID}`);
    expect(fetchMock.mock.calls.some((call) => call[1]?.method === 'DELETE')).toBe(false);
  });

  it('attaches a project source to a new chat from its project route', async () => {
    stubProjectFile();
    render(<LibraryView />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for lighthouse notes.txt' }),
    );
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Add to chat' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/chat'));
    const staged = takeStagedLibraryAttachments();
    expect(staged?.[0]?.name).toBe('lighthouse notes.txt');
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toContain(projectFile.uri);
  });
});

type ImportedModule0 = typeof import('@features/projects/services/project-knowledge-upload');
