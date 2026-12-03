import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ArtifactPreview, type ArtifactData } from './ArtifactPreview';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { resetPagePreviewCache } from '../../hooks/use-page-previews';

const ARTIFACT_ID = '2a7c4e1b-8d3f-4c2a-9b1e-5f6a7d8c9e01';
const FILE_ID = '22222222-2222-4222-8222-222222222222';
const DECK = '# One\n\nFirst\n\n---\n\n## Two\n\n- Second';

const MIME = {
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
} as const;

type Kind = keyof typeof MIME;

function generatedFile(kind: Kind): NonNullable<ArtifactData['generatedFile']> {
  return {
    id: FILE_ID,
    computeSessionId: 'cs-1',
    ownerUserId: 'u1',
    sourceSurface: 'web',
    privacyMode: 'managed',
    providerMode: 'ManagedGateway',
    kind,
    fileName: `Plan.${kind}`,
    mimeType: MIME[kind],
    uri: `/api/files/${FILE_ID}`,
    byteCount: 2048,
    checksumSha256: 'a'.repeat(64),
    previewDerivatives: [],
    createdAt: '2026-11-26T00:00:00Z',
  };
}

function seed(kind: Kind | 'inline-deck') {
  const common = { id: ARTIFACT_ID, messageId: 'msg-1', conversationId: 'conv-1' };
  if (kind === 'inline-deck') {
    useArtifactsStore.getState().addArtifact({
      ...common,
      type: 'presentation',
      title: 'Deck',
      language: 'markdown',
      content: DECK,
    });
  } else if (kind === 'pptx') {
    useArtifactsStore.getState().addArtifact({
      ...common,
      type: 'presentation',
      title: 'Plan.pptx',
      language: 'markdown',
      content: DECK,
      generatedFile: generatedFile(kind),
    });
  } else {
    useArtifactsStore.getState().addArtifact({
      ...common,
      type: 'document',
      title: `Plan.${kind}`,
      language: kind,
      content: kind === 'docx' ? `/api/files/${FILE_ID}` : '',
      generatedFile: generatedFile(kind),
    });
  }
}

function showArtifact() {
  const artifact = useArtifactsStore.getState().artifacts.find((a) => a.id === ARTIFACT_ID)!;
  return render(
    <ArtifactPreview
      artifact={artifact}
      variant="panel"
      versionHistory={useArtifactsStore.getState().getArtifactVersions(ARTIFACT_ID)}
    />,
  );
}

const MANIFEST = {
  pages: [
    { page: 1, width: 1400, height: 788 },
    { page: 2, width: 1400, height: 788 },
  ],
  totalPages: 2,
  sandboxMade: true,
};

function stubFiles(manifest: unknown | 'pending') {
  const fetchMock = vi.fn((url: string) => {
    if (url === `/api/files/${FILE_ID}/pages`) {
      if (manifest === 'pending') return new Promise(() => undefined);
      return Promise.resolve({ ok: true, status: 200, json: async () => manifest });
    }
    if (url.startsWith(`/api/files/${FILE_ID}/pages/`)) {
      return Promise.resolve({ ok: true, status: 200, blob: async () => new Blob(['x']) });
    }
    return Promise.resolve({ ok: false, status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('ArtifactPreview · rendered pages of a generated file', () => {
  beforeEach(() => {
    useArtifactsStore.getState().reset();
    resetPagePreviewCache();
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:page'), revokeObjectURL: vi.fn() }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the real slides of a deck, in place of the text conversion', async () => {
    stubFiles(MANIFEST);
    seed('pptx');

    showArtifact();

    expect(await screen.findByTestId('rendered-deck')).toBeInTheDocument();
    expect(screen.queryByTestId('presentation-workspace')).toBeNull();
    expect(screen.getByTestId('rendered-slides').querySelectorAll('li')).toHaveLength(2);
    expect(screen.queryByTestId('rendered-thumbnails')).toBeNull();
    expect(screen.getByRole('button', { name: 'Present' })).toBeInTheDocument();
  });

  it('shows the real pages of a Word document stacked, in place of the converted text', async () => {
    stubFiles(MANIFEST);
    seed('docx');

    showArtifact();

    expect(await screen.findByTestId('rendered-pages')).toBeInTheDocument();
    expect(screen.queryByTitle('Plan.docx document preview')).toBeNull();
  });

  it('shows the real pages of a PDF stacked, in place of the browser viewer', async () => {
    stubFiles(MANIFEST);
    seed('pdf');

    showArtifact();

    expect(await screen.findByTestId('rendered-pages')).toBeInTheDocument();
    expect(screen.queryByTitle('Plan.pdf')).toBeNull();
  });

  it('keeps the text view of a deck with no rendered pages, with the edit toolbar for a deck the simple builder made', async () => {
    stubFiles({ pages: [], totalPages: 0, sandboxMade: false });
    seed('pptx');

    showArtifact();

    await waitFor(() => expect(screen.getByTestId('presentation-workspace')).toBeInTheDocument());
    expect(screen.queryByTestId('rendered-deck')).toBeNull();
    expect(screen.getByTestId('deck-edit-slide')).toBeInTheDocument();
    expect(screen.getByTestId('deck-theme-menu')).toBeInTheDocument();
    expect(screen.getByTestId('deck-insert-menu')).toBeInTheDocument();
    expect(screen.getByTestId('deck-slide-menu')).toBeInTheDocument();
  });

  it('keeps the edit toolbar off a deck a sandbox designed even when its pages could not be rendered', async () => {
    stubFiles({ pages: [], totalPages: 0, sandboxMade: true });
    seed('pptx');

    showArtifact();

    await waitFor(() => expect(screen.getByTestId('presentation-workspace')).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByTestId('deck-edit-slide')).toBeNull());
    expect(screen.queryByTestId('deck-theme-menu')).toBeNull();
    expect(screen.queryByTestId('deck-insert-menu')).toBeNull();
    expect(screen.queryByTestId('deck-slide-menu')).toBeNull();
  });

  it('keeps the edit toolbar off the real pages of a designed deck', async () => {
    stubFiles(MANIFEST);
    seed('pptx');

    showArtifact();

    await screen.findByTestId('rendered-deck');
    expect(screen.queryByTestId('deck-edit-slide')).toBeNull();
    expect(screen.queryByTestId('deck-theme-menu')).toBeNull();
  });

  it('shows a loading state, not the lossy text view, while it finds out whether pages exist', () => {
    stubFiles('pending');
    seed('pptx');

    showArtifact();

    expect(screen.getByLabelText('Loading the preview')).toBeInTheDocument();
    expect(screen.queryByTestId('presentation-workspace')).toBeNull();
    expect(screen.queryByTestId('rendered-deck')).toBeNull();
  });

  it('leaves a deck that is not backed by a stored file as it was, editable, with no lookup', async () => {
    const fetchMock = stubFiles(MANIFEST);
    seed('inline-deck');

    showArtifact();

    expect(screen.getByTestId('presentation-workspace')).toBeInTheDocument();
    expect(screen.getByTestId('deck-theme-menu')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/pages'))).toBe(false);
  });

  it('shows the browser viewer while it finds out whether a PDF has pages', () => {
    stubFiles('pending');
    seed('pdf');

    showArtifact();

    expect(screen.getByTitle('Plan.pdf')).toBeInTheDocument();
    expect(screen.queryByTestId('rendered-pages')).toBeNull();
  });

  it('keeps the browser viewer for a PDF that has no rendered pages', async () => {
    stubFiles({ pages: [], totalPages: 0, sandboxMade: false });
    seed('pdf');

    showArtifact();

    await waitFor(() => expect(screen.getByTitle('Plan.pdf')).toBeInTheDocument());
    expect(screen.queryByTestId('rendered-pages')).toBeNull();
  });

  const openDownloadMenu = () =>
    fireEvent.keyDown(screen.getByRole('button', { name: 'Download artifact' }), {
      key: 'Enter',
    });

  it('says the PDF and HTML of a rendered deck are made from its text, not the file', async () => {
    stubFiles(MANIFEST);
    seed('pptx');

    showArtifact();
    await screen.findByTestId('rendered-deck');
    openDownloadMenu();

    expect(screen.getByRole('menuitem', { name: 'Download text as PDF' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Download text as HTML' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Download as PDF' })).toBeNull();
    expect(screen.queryByTestId('artifact-simplified-preview')).toBeNull();
  });

  it('keeps the plain labels for a deck that is its own source', () => {
    stubFiles(MANIFEST);
    seed('inline-deck');

    showArtifact();
    openDownloadMenu();

    expect(screen.getByRole('menuitem', { name: 'Download as PDF' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Download as HTML' })).toBeInTheDocument();
    expect(screen.queryByTestId('artifact-simplified-preview')).toBeNull();
  });

  it('labels the text view of a designed deck whose pages could not be rendered as simplified', async () => {
    stubFiles({ pages: [], totalPages: 0, sandboxMade: true });
    seed('pptx');

    showArtifact();

    await waitFor(() => expect(screen.getByTestId('presentation-workspace')).toBeInTheDocument());
    expect(await screen.findByTestId('artifact-simplified-preview')).toHaveTextContent(
      'Simplified preview',
    );
  });

  it('does not call the text view of a deck the simple builder made simplified', async () => {
    stubFiles({ pages: [], totalPages: 0, sandboxMade: false });
    seed('pptx');

    showArtifact();

    await waitFor(() => expect(screen.getByTestId('presentation-workspace')).toBeInTheDocument());
    expect(screen.queryByTestId('artifact-simplified-preview')).toBeNull();
  });
});
