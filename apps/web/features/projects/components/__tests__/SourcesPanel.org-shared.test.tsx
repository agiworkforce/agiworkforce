import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: vi.fn(async (headers: HeadersInit = {}) => headers),
  getCsrfToken: vi.fn(async () => 'csrf-token'),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../FilePreviewModal', () => ({ FilePreviewModal: () => null }));

const service = vi.hoisted(() => ({
  list: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(),
  remove: vi.fn(async () => undefined),
  upload: vi.fn(async () => ({})),
  uploadText: vi.fn(async () => ({})),
}));

vi.mock('../../services/project-knowledge-upload', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  listProjectKnowledgeFiles: (...args: unknown[]) => service.list(...args),
  removeProjectKnowledgeFile: service.remove,
  uploadProjectKnowledgeFile: service.upload,
}));

import { SourcesPanel } from '../SourcesPanel';

const FILE = {
  id: 'file-1',
  projectId: 'project-1',
  fileName: 'brief.pdf',
  mimeType: 'application/pdf',
  byteCount: 2048,
  checksumSha256: 'a'.repeat(64),
  sourceSurface: 'web',
  addedAt: '2026-01-01T00:00:00.000Z',
  storageUri: '/api/projects/project-1/knowledge-files/file-1',
};

function stubFiles(files: unknown[]) {
  service.list.mockResolvedValue(files);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ files, storage: { usedBytes: 2048, limitBytes: null } }),
    })),
  );
}

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  service.list.mockReset();
  service.upload.mockReset();
});

describe('SourcesPanel source replacement', () => {
  it('shows only the current version while preserving unrelated sources', async () => {
    const unrelated = { ...FILE, id: 'other', fileName: 'notes.txt' };
    const replacement = { ...FILE, id: 'file-2', byteCount: 4096 };
    service.list.mockResolvedValueOnce([FILE, unrelated]);
    service.list.mockResolvedValueOnce([replacement, unrelated]);
    service.upload.mockResolvedValueOnce(replacement);
    render(<SourcesPanel projectId="project-1" />);

    await screen.findByText('brief.pdf');
    fireEvent.change(screen.getByTestId('sources-file-input'), {
      target: { files: [new File(['updated'], 'brief.pdf', { type: 'application/pdf' })] },
    });

    await waitFor(() => expect(screen.getByText('4.0 KB')).toBeTruthy());
    expect(screen.getAllByRole('button', { name: 'Preview brief.pdf' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Preview notes.txt' })).toBeTruthy();
  });

  it('retries a failed refresh without uploading the successful replacement again', async () => {
    const replacement = { ...FILE, id: 'file-2', byteCount: 4096 };
    service.list.mockResolvedValueOnce([FILE]);
    service.list.mockRejectedValueOnce(new Error('Listing unavailable'));
    service.list.mockResolvedValueOnce([replacement]);
    service.upload.mockResolvedValueOnce(replacement);
    render(<SourcesPanel projectId="project-1" />);

    await screen.findByText('brief.pdf');
    fireEvent.change(screen.getByTestId('sources-file-input'), {
      target: { files: [new File(['updated'], 'brief.pdf', { type: 'application/pdf' })] },
    });

    await screen.findByText('Failed to load sources.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('4.0 KB');
    expect(service.upload).toHaveBeenCalledTimes(1);
  });
});

/**
 * A member with Can view reads a shared project's knowledge files (0090); the
 * owner and members with Can edit change them (0217). The panel used to render
 * the upload and delete controls to everyone, so a viewer was offered controls
 * whose routes answer 404.
 */
describe('SourcesPanel on a project shared with the caller', () => {
  it('still lists the sources the member is allowed to read', async () => {
    stubFiles([FILE]);
    render(<SourcesPanel projectId="project-1" access="viewer" />);

    expect(await screen.findByText('brief.pdf')).toBeTruthy();
  });

  it('offers no upload or delete control', async () => {
    stubFiles([FILE]);
    render(<SourcesPanel projectId="project-1" access="viewer" />);

    await screen.findByText('brief.pdf');
    expect(screen.queryByTestId('sources-add-btn-inline')).toBeNull();
    expect(screen.queryByTestId('sources-delete')).toBeNull();
  });

  it('tells a viewer that the owner and editors add sources, not the owner alone', async () => {
    stubFiles([]);
    render(<SourcesPanel projectId="project-1" access="viewer" />);

    const emptyState = await screen.findByTestId('sources-empty-state');
    expect(screen.queryByTestId('sources-add-btn')).toBeNull();
    expect(emptyState.textContent).toContain(
      'You can view this project, but only its owner and people who can edit it can add sources.',
    );
    expect(emptyState.textContent).not.toMatch(/only they can/i);
    expect(emptyState.textContent).not.toMatch(/owner of this project has not added/i);
  });

  it('keeps every control for a project the caller owns', async () => {
    stubFiles([FILE]);
    render(<SourcesPanel projectId="project-1" />);

    await screen.findByText('brief.pdf');
    expect(screen.getByTestId('sources-add-btn-inline')).toBeTruthy();
    expect(screen.getByTestId('sources-delete')).toBeTruthy();
  });

  it('offers the upload call to action on an owned project with no sources yet', async () => {
    stubFiles([]);
    render(<SourcesPanel projectId="project-1" />);

    expect(await screen.findByTestId('sources-add-btn')).toBeTruthy();
  });
});
