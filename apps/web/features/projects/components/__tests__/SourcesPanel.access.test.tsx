import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const connectorRelease = vi.hoisted(() => ({ released: true }));
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => connectorRelease.released,
}));

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: vi.fn(async (headers: HeadersInit = {}) => headers),
  getCsrfToken: vi.fn(async () => 'csrf-token'),
}));

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  useRouter: () => router,
}));
vi.mock('../FilePreviewModal', () => ({ FilePreviewModal: () => null }));
vi.mock('sonner', async (importOriginal) => ({
  ...(await importOriginal<SonnerModule>()),
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn(), message: vi.fn() },
}));

const service = vi.hoisted(() => ({
  list: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(),
  reindex: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  refreshable: vi.fn<(...args: unknown[]) => Promise<ReadonlySet<string>>>(),
  upload: vi.fn<(input: { file: File }) => Promise<unknown>>(),
}));

vi.mock('../../services/project-knowledge-upload', async (importOriginal) => ({
  ...(await importOriginal<UploadModule>()),
  listProjectKnowledgeFiles: (...args: unknown[]) => service.list(...args),
  reindexProjectKnowledgeFile: (...args: unknown[]) => service.reindex(...args),
  uploadProjectKnowledgeFile: (input: { file: File }) => service.upload(input),
}));

vi.mock('../../services/project-source-origins', async (importOriginal) => ({
  ...(await importOriginal<OriginsModule>()),
  listRefreshableSources: (...args: unknown[]) => service.refreshable(...args),
}));

vi.mock('../../lib/google-drive-picker', async (importOriginal) => ({
  ...(await importOriginal<PickerModule>()),
  fetchGoogleDrivePickerConfig: vi.fn(async () => ({ status: 'ready' })),
  pickGoogleDriveFiles: vi.fn(async () => ['drive-file-1']),
}));

import { SourcesPanel } from '../SourcesPanel';

type TypesModule = typeof import('@agiworkforce/types');
type NavigationModule = typeof import('next/navigation');
type SonnerModule = typeof import('sonner');
type CsrfModule = typeof import('@/lib/client/csrf');
type UploadModule = typeof import('../../services/project-knowledge-upload');
type OriginsModule = typeof import('../../services/project-source-origins');
type PickerModule = typeof import('../../lib/google-drive-picker');

const FAILED_FILE = {
  id: 'file-1',
  projectId: 'project-1',
  fileName: 'brief.pdf',
  mimeType: 'application/pdf',
  byteCount: 2048,
  checksumSha256: 'a'.repeat(64),
  sourceSurface: 'web',
  addedAt: '2026-01-01T00:00:00.000Z',
  storageUri: '/api/projects/project-1/knowledge-files/file-1',
  indexing: {
    status: 'failed',
    chunkCount: 0,
    semantic: false,
    attempts: 3,
    error: 'Not indexed',
    indexedAt: null,
  },
};

beforeEach(() => {
  connectorRelease.released = true;
  service.list.mockReset();
  service.reindex.mockReset();
  service.refreshable.mockReset();
  service.upload.mockReset();
  service.refreshable.mockResolvedValue(new Set(['file-1']));
  router.push.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function openAddSources() {
  fireEvent.click(await screen.findByTestId('sources-add-btn-inline'));
  return screen.findByTestId('add-sources-modal');
}

describe('SourcesPanel for the project owner', () => {
  it('offers Retry indexing, Refresh from Google Drive and the Drive picker', async () => {
    service.list.mockResolvedValue([FAILED_FILE]);
    render(<SourcesPanel projectId="project-1" access="owner" />);

    expect(await screen.findByTestId('knowledge-files-retry-index')).toBeTruthy();
    expect(screen.queryByTestId('knowledge-files-retry-index-unavailable')).toBeNull();
    expect(await screen.findByTestId('sources-refresh')).toBeTruthy();
    expect(screen.getByTestId('sources-delete')).toBeTruthy();

    await openAddSources();
    expect(screen.getByRole('button', { name: /Google Drive/ })).toBeTruthy();
    expect(screen.queryByTestId('add-sources-drive-shared-note')).toBeNull();
  });

  it.each([
    ['研究ノート', '研究ノート.txt'],
    ['ملاحظات المشروع', 'ملاحظات المشروع.txt'],
    ['प्रोजेक्ट नोट्स', 'प्रोजेक्ट नोट्स.txt'],
    ['Plan: Q3/Q4?', 'Plan Q3Q4.txt'],
    ['???', 'text-note.txt'],
  ])('names a text source after its title: %s', async (title, fileName) => {
    service.list.mockResolvedValue([FAILED_FILE]);
    render(<SourcesPanel projectId="project-1" access="owner" />);

    await openAddSources();
    fireEvent.click(screen.getByRole('button', { name: /Text input/ }));
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: title } });
    fireEvent.change(screen.getByPlaceholderText(/Paste or type text/), {
      target: { value: 'Some text' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add text' }));

    await waitFor(() => expect(service.upload).toHaveBeenCalled());
    expect(service.upload.mock.calls[0]?.[0].file.name).toBe(fileName);
  });

  it('names Google Drive in the empty state', async () => {
    service.list.mockResolvedValue([]);
    render(<SourcesPanel projectId="project-1" access="owner" />);

    expect((await screen.findByTestId('sources-empty-state')).textContent).toContain(
      'Google Drive',
    );
  });

  it('shows why Drive refused a shared project instead of sending the owner to connectors', async () => {
    service.list.mockResolvedValue([FAILED_FILE]);
    const refusal =
      'Google Drive files can be added only to a project that is not shared, so each person reads Drive with their own access.';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 409,
        json: async () => ({ error: { code: 'CONFLICT', message: refusal } }),
      })),
    );
    render(<SourcesPanel projectId="project-1" access="owner" />);

    await openAddSources();
    fireEvent.click(screen.getByRole('button', { name: /Google Drive/ }));

    expect((await screen.findByRole('alert')).textContent).toBe(refusal);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('still sends the owner to connectors when Drive is not connected', async () => {
    service.list.mockResolvedValue([FAILED_FILE]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 409,
        json: async () => ({
          error: { code: 'google_drive_not_connected', message: 'Connect Google Drive.' },
        }),
      })),
    );
    render(<SourcesPanel projectId="project-1" access="owner" />);

    await openAddSources();
    fireEvent.click(screen.getByRole('button', { name: /Google Drive/ }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/connectors'));
  });
});

/**
 * A Can edit member uploads and deletes sources on a shared project, but the
 * reindex route answers 403 to anyone but the owner and Google Drive import and
 * refresh answer 409 on every shared project.
 */
describe('SourcesPanel for a Can edit member of a shared project', () => {
  it('keeps upload and delete', async () => {
    service.list.mockResolvedValue([FAILED_FILE]);
    render(<SourcesPanel projectId="project-1" access="editor" />);

    expect(await screen.findByTestId('sources-add-btn-inline')).toBeTruthy();
    expect(screen.getByTestId('sources-delete')).toBeTruthy();
    expect(screen.getByTestId('sources-drop-overlay')).toBeTruthy();
  });

  it('replaces Retry indexing with who can retry it', async () => {
    service.list.mockResolvedValue([FAILED_FILE]);
    render(<SourcesPanel projectId="project-1" access="editor" />);

    expect((await screen.findByTestId('knowledge-files-retry-index-unavailable')).textContent).toBe(
      'Only the project owner can retry indexing.',
    );
    expect(screen.queryByTestId('knowledge-files-retry-index')).toBeNull();
  });

  it('offers no Refresh from Google Drive', async () => {
    service.list.mockResolvedValue([FAILED_FILE]);
    render(<SourcesPanel projectId="project-1" access="editor" />);

    await screen.findByText('brief.pdf');
    await waitFor(() => expect(service.refreshable).toHaveBeenCalled());
    expect(screen.queryByTestId('sources-refresh')).toBeNull();
  });

  it('explains why Google Drive is missing from Add sources', async () => {
    service.list.mockResolvedValue([FAILED_FILE]);
    render(<SourcesPanel projectId="project-1" access="editor" />);

    await openAddSources();
    expect(screen.queryByRole('button', { name: /Google Drive/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Set up connectors/ })).toBeNull();
    expect(screen.getByTestId('add-sources-drive-shared-note').textContent).toContain(
      'shared project',
    );
    expect(screen.getByRole('button', { name: /Upload/ })).toBeTruthy();
  });

  it('does not promise Google Drive in the empty state', async () => {
    service.list.mockResolvedValue([]);
    render(<SourcesPanel projectId="project-1" access="editor" />);

    const emptyState = await screen.findByTestId('sources-empty-state');
    expect(emptyState.textContent).toContain('Add files or text to give AGI context.');
    expect(emptyState.textContent).not.toContain('Google Drive');
    expect(screen.getByTestId('sources-add-btn')).toBeTruthy();
  });
});

describe('SourcesPanel for a Can view member of a shared project', () => {
  it('offers no write action at all', async () => {
    service.list.mockResolvedValue([FAILED_FILE]);
    render(<SourcesPanel projectId="project-1" access="viewer" />);

    await screen.findByText('brief.pdf');
    await waitFor(() => expect(service.refreshable).toHaveBeenCalled());
    expect(screen.queryByTestId('sources-add-btn-inline')).toBeNull();
    expect(screen.queryByTestId('sources-delete')).toBeNull();
    expect(screen.queryByTestId('sources-refresh')).toBeNull();
    expect(screen.queryByTestId('knowledge-files-retry-index')).toBeNull();
    expect(screen.queryByTestId('sources-drop-overlay')).toBeNull();
  });
});
