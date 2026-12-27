import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: vi.fn(async (headers: HeadersInit = {}) => headers),
  getCsrfToken: vi.fn(async () => 'csrf-token'),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../FilePreviewModal', () => ({ FilePreviewModal: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));

const service = vi.hoisted(() => ({
  list: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(),
  upload: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({})),
}));

vi.mock('../../services/project-knowledge-upload', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  listProjectKnowledgeFiles: (...args: unknown[]) => service.list(...args),
  removeProjectKnowledgeFile: vi.fn(),
  uploadProjectKnowledgeFile: (...args: unknown[]) => service.upload(...args),
}));

vi.mock('@features/chat/components/artifacts/ArtifactDocumentEditor', () => ({
  ArtifactDocumentEditor: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (v: string) => void;
  }) => (
    <textarea aria-label="Notes text" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import { SourcesPanel } from '../SourcesPanel';
import { toast } from 'sonner';
import { ManagedCloudProjectKnowledgeHttpError } from '@agiworkforce/cloud-contracts';
import { ProjectNotes } from '../ProjectNotes';
import { ProjectStudio } from '../ProjectStudio';

function file(id: string, fileName: string, summary?: string) {
  return {
    id,
    projectId: 'project-1',
    fileName,
    mimeType: 'text/plain',
    byteCount: 1024,
    checksumSha256: 'a'.repeat(64),
    sourceSurface: 'web',
    addedAt: '2026-01-01T00:00:00.000Z',
    storageUri: `/api/projects/project-1/knowledge-files/${id}`,
    ...(summary ? { summary } : {}),
  };
}

const DRIVE_ID = '66666666-6666-4666-8666-666666666666';

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('notebook sources', () => {
  it('searches sources by name or summary', async () => {
    service.list.mockResolvedValue([
      file('a', 'Q3 board memo.txt', 'Revenue and hiring plan'),
      file('b', 'Interview notes.txt', 'Customer pains'),
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ origins: [] }))),
    );
    render(<SourcesPanel projectId="project-1" access="owner" />);
    const search = await screen.findByTestId('sources-search');
    fireEvent.change(search, { target: { value: 'hiring' } });
    const list = screen.getByTestId('sources-file-list');
    expect(within(list).getByText('Q3 board memo.txt')).toBeInTheDocument();
    expect(within(list).queryByText('Interview notes.txt')).toBeNull();
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.getByText('No sources match “zzz”.')).toBeInTheDocument();
  });

  it('refreshes a source added from Google Drive and only offers it there', async () => {
    service.list.mockResolvedValue([file(DRIVE_ID, 'Roadmap.docx'), file('local', 'local.txt')]);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/origins')) {
        return new Response(JSON.stringify({ origins: [{ fileId: DRIVE_ID, refreshable: true }] }));
      }
      return new Response(JSON.stringify({ status: 'refreshed' }));
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<SourcesPanel projectId="project-1" access="owner" />);
    const refresh = await screen.findByRole('button', {
      name: 'Refresh Roadmap.docx from Google Drive',
    });
    expect(screen.getAllByTestId('sources-refresh')).toHaveLength(1);
    fireEvent.click(refresh);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/projects/project-1/knowledge-files/${DRIVE_ID}/refresh`,
        expect.objectContaining({ method: 'POST' }),
      ),
    );
  });

  it('keeps notes beside the sources and saves them as the Notes source', async () => {
    service.list.mockResolvedValue([file('n', 'Notes.md')]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('# Ideas\n\nFirst idea')),
    );
    const onSaved = vi.fn();
    render(<ProjectNotes projectId="project-1" readOnly={false} onSaved={onSaved} />);
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    const editor = await screen.findByLabelText('Notes text');
    expect(editor).toHaveValue('# Ideas\n\nFirst idea');
    fireEvent.change(editor, { target: { value: '# Ideas\n\nSecond idea' } });
    fireEvent.click(screen.getByTestId('project-notes-save'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const uploaded = (service.upload.mock.calls[0]![0] as { file: File }).file;
    expect(uploaded.name).toBe('Notes.md');
    expect(await uploaded.text()).toBe('# Ideas\n\nSecond idea');
  });

  it('keeps two pasted notes with one title, or none, as two sources', async () => {
    service.list.mockResolvedValue([file('a', 'Text note.txt')]);
    service.upload.mockResolvedValue({});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ origins: [] }))),
    );
    render(<SourcesPanel projectId="project-1" access="owner" />);
    await screen.findByText('Text note.txt');
    fireEvent.click(screen.getAllByRole('button', { name: /add sources/i })[0]!);
    fireEvent.click(await screen.findByRole('button', { name: /text input/i }));
    fireEvent.change(screen.getByPlaceholderText('Paste or type text to add as a source...'), {
      target: { value: 'A different note' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add text' }));
    await waitFor(() => expect(service.upload).toHaveBeenCalled());
    expect(service.upload.mock.calls[0]![0]).toMatchObject({
      file: { name: 'Text note (2).txt' },
      replacesFileId: null,
    });
  });

  it('never saves notes over newer ones, and keeps the draft beside them', async () => {
    service.list.mockResolvedValue([file('v1', 'Notes.md')]);
    const read = vi.fn(async () => new Response('First'));
    vi.stubGlobal('fetch', read);
    render(<ProjectNotes projectId="project-1" readOnly={false} />);
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    fireEvent.change(await screen.findByLabelText('Notes text'), { target: { value: 'Mine' } });

    service.list.mockResolvedValue([file('v2', 'Notes.md')]);
    read.mockImplementation(async () => new Response('Theirs'));
    service.upload.mockRejectedValueOnce(
      new ManagedCloudProjectKnowledgeHttpError('Notes.md changed', 409),
    );
    fireEvent.click(screen.getByTestId('project-notes-save'));

    expect(await screen.findByLabelText('Newer notes')).toHaveTextContent('Theirs');
    expect(screen.getByLabelText('Notes text')).toHaveValue('Mine');
    expect(service.upload.mock.calls[0]![0]).toMatchObject({ replacesFileId: 'v1' });

    service.upload.mockResolvedValueOnce({ id: 'v3' });
    fireEvent.click(screen.getByTestId('project-notes-save'));
    await waitFor(() => expect(screen.queryByTestId('project-notes-newer')).toBeNull());
    expect(service.upload.mock.calls[1]![0]).toMatchObject({ replacesFileId: 'v2' });

    fireEvent.change(screen.getByLabelText('Notes text'), { target: { value: 'Mine again' } });
    service.upload.mockResolvedValueOnce({ id: 'v4' });
    fireEvent.click(screen.getByTestId('project-notes-save'));
    await waitFor(() => expect(service.upload).toHaveBeenCalledTimes(3));
    expect(service.upload.mock.calls[2]![0]).toMatchObject({ replacesFileId: 'v3' });
  });

  it('takes a save whose answer was lost as saved when it is sent again', async () => {
    service.list.mockResolvedValue([file('v1', 'Notes.md')]);
    const read = vi.fn(async () => new Response('First'));
    vi.stubGlobal('fetch', read);
    const onSaved = vi.fn();
    render(<ProjectNotes projectId="project-1" readOnly={false} onSaved={onSaved} />);
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    fireEvent.change(await screen.findByLabelText('Notes text'), { target: { value: 'Mine' } });
    service.upload.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    fireEvent.click(screen.getByTestId('project-notes-save'));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());

    service.list.mockResolvedValue([file('v2', 'Notes.md')]);
    read.mockImplementation(async () => new Response('Mine'));
    service.upload.mockRejectedValueOnce(
      new ManagedCloudProjectKnowledgeHttpError('Notes.md changed', 409),
    );
    fireEvent.click(screen.getByTestId('project-notes-save'));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('project-notes-newer')).toBeNull();
    expect(screen.queryByText('Unsaved changes')).toBeNull();

    fireEvent.change(screen.getByLabelText('Notes text'), { target: { value: 'More' } });
    service.upload.mockResolvedValueOnce({ id: 'v3' });
    fireEvent.click(screen.getByTestId('project-notes-save'));
    await waitFor(() => expect(service.upload).toHaveBeenCalledTimes(3));
    expect(service.upload.mock.calls[2]![0]).toMatchObject({ replacesFileId: 'v2' });
  });

  it('says why the notes cannot be opened when the server gives a reason', async () => {
    const reason = 'Free includes 1 GB of file downloads a month, and this month’s is used up.';
    service.list.mockResolvedValue([file('v1', 'Notes.md')]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: { message: reason } }, { status: 429 })),
    );
    render(<ProjectNotes projectId="project-1" readOnly={false} />);
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('asks before it drops the draft for the newer notes', async () => {
    service.list.mockResolvedValue([]);
    render(<ProjectNotes projectId="project-1" readOnly={false} />);
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    fireEvent.change(await screen.findByLabelText('Notes text'), { target: { value: 'Mine' } });
    service.list.mockResolvedValue([file('v2', 'Notes.md')]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Theirs')),
    );
    service.upload.mockRejectedValueOnce(
      new ManagedCloudProjectKnowledgeHttpError('Notes.md exists', 409),
    );
    fireEvent.click(screen.getByTestId('project-notes-save'));
    fireEvent.click(await screen.findByRole('button', { name: 'Use newer notes' }));
    expect(screen.getByLabelText('Notes text')).toHaveValue('Mine');
    const dialog = await screen.findByRole('alertdialog', { name: 'Use the newer notes?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use newer notes' }));
    await waitFor(() => expect(screen.getByLabelText('Notes text')).toHaveValue('Theirs'));
    expect(screen.queryByTestId('project-notes-newer')).toBeNull();
  });

  it('retains unsaved notes across collapse without reloading', async () => {
    service.list.mockResolvedValue([]);
    render(<ProjectNotes projectId="project-1" readOnly={false} />);
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    fireEvent.change(await screen.findByLabelText('Notes text'), { target: { value: 'Unsaved' } });
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    expect(await screen.findByLabelText('Notes text')).toHaveValue('Unsaved');
    expect(service.list).toHaveBeenCalledTimes(1);
  });

  it('retains newer typing while acknowledging only the submitted notes', async () => {
    service.list.mockResolvedValue([]);
    let finish!: (value: unknown) => void;
    service.upload.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const onSaved = vi.fn();
    render(<ProjectNotes projectId="project-1" readOnly={false} onSaved={onSaved} />);
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    const editor = await screen.findByLabelText('Notes text');
    fireEvent.change(editor, { target: { value: 'Submitted' } });
    fireEvent.click(screen.getByTestId('project-notes-save'));
    fireEvent.change(editor, { target: { value: 'Newer draft' } });
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    await act(async () => finish({}));
    expect(await screen.findByLabelText('Notes text')).toHaveValue('Newer draft');
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(service.list).toHaveBeenCalledTimes(1);
    expect(service.upload).toHaveBeenCalledTimes(1);
  });

  it('ignores a save receipt after project replacement', async () => {
    service.list.mockResolvedValue([]);
    let finish!: (value: unknown) => void;
    service.upload.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const onSaved = vi.fn();
    const view = render(<ProjectNotes projectId="project-1" readOnly={false} onSaved={onSaved} />);
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    fireEvent.change(await screen.findByLabelText('Notes text'), { target: { value: 'Old' } });
    fireEvent.click(screen.getByTestId('project-notes-save'));
    view.rerender(<ProjectNotes projectId="project-2" readOnly={false} onSaved={onSaved} />);
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    expect(await screen.findByLabelText('Notes text')).toHaveValue('');
    await act(async () => finish({}));
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Notes text')).toHaveValue('');
  });

  it('retries failed loading only when explicitly requested', async () => {
    service.list.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([]);
    render(<ProjectNotes projectId="project-1" readOnly={false} />);
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    await screen.findByText('Your notes could not be loaded.');
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    expect(service.list).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Notes text')).toHaveValue('');
    expect(service.list).toHaveBeenCalledTimes(2);
  });

  it('admits only one explicit retry while its load is pending', async () => {
    let finish!: (value: unknown[]) => void;
    service.list.mockRejectedValueOnce(new Error('offline')).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    render(<ProjectNotes projectId="project-1" readOnly={false} />);
    fireEvent.click(screen.getByTestId('project-notes-toggle'));
    const retry = await screen.findByRole('button', { name: 'Try again' });
    act(() => {
      fireEvent.click(retry);
      fireEvent.click(retry);
    });
    expect(service.list).toHaveBeenCalledTimes(2);
    await act(async () => finish([]));
    fireEvent.change(await screen.findByLabelText('Notes text'), { target: { value: 'Retained' } });
    expect(screen.getByLabelText('Notes text')).toHaveValue('Retained');
  });

  it('offers one-click quiz, flashcards, learning overview and infographic outputs', () => {
    const onCreate = vi.fn();
    render(<ProjectStudio onCreate={onCreate} />);
    fireEvent.click(screen.getByTestId('project-studio-quiz'));
    expect(onCreate.mock.calls[0]![0].prompt).toContain('~~~quiz');
    fireEvent.click(screen.getByTestId('project-studio-flashcards'));
    expect(onCreate.mock.calls[1]![0].prompt).toContain('~~~flashcards');
    fireEvent.click(screen.getByTestId('project-studio-learning-overview'));
    expect(onCreate.mock.calls[2]![0].prompt).toContain('worked example');
    fireEvent.click(screen.getByTestId('project-studio-infographic'));
    expect(onCreate.mock.calls[3]![0].prompt).toContain(
      '```html fenced block whose first line is <!-- @artifact -->',
    );
    for (const call of onCreate.mock.calls) {
      expect((call[0] as { prompt: string }).prompt).toContain("Use only this project's sources");
    }
  });
});
