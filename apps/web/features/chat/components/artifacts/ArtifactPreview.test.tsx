import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SharedArtifact } from '@agiworkforce/types';
import { ArtifactPreview, type ArtifactData } from './ArtifactPreview';

function pdfArtifact(overrides: Partial<ArtifactData> = {}): ArtifactData {
  return {
    id: 'pdf-1',
    type: 'document',
    language: 'pdf',
    title: 'Trip.pdf',
    content: '',
    ...overrides,
  };
}

function imageArtifact(overrides: Partial<ArtifactData> = {}): ArtifactData {
  return {
    id: 'image-1',
    type: 'image',
    language: 'png',
    title: 'Launch visual',
    content: '/api/files/generated-image',
    ...overrides,
  };
}

function mockBlobFetch(type: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ blob: async () => new Blob(['%PDF-1.4'], { type }) })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ArtifactPreview · PDF viewer', () => {
  it('renders the inline PDF iframe for a data:application/pdf source', () => {
    render(
      <ArtifactPreview
        artifact={pdfArtifact({ content: 'data:application/pdf;base64,JVBERi0=' })}
      />,
    );
    const iframe = screen.getByTitle('Trip.pdf') as HTMLIFrameElement;
    expect(iframe.getAttribute('src')).toBe('data:application/pdf;base64,JVBERi0=');
    expect(iframe.getAttribute('sandbox')).toBeNull();
    expect(screen.queryByTestId('artifact-pdf-fallback')).toBeNull();
  });

  it('renders a blob: source only after verifying its MIME is application/pdf', async () => {
    mockBlobFetch('application/pdf');
    render(<ArtifactPreview artifact={pdfArtifact({ content: 'blob:https://app.local/ok' })} />);
    const iframe = (await screen.findByTitle('Trip.pdf')) as HTMLIFrameElement;
    expect(iframe.getAttribute('src')).toBe('blob:https://app.local/ok');
  });

  it.each([
    'data:application/pdf,%25PDF-1.4',
    'data:APPLICATION/PDF;charset=utf-8;base64,JVBERi0=',
  ])('preserves an exact PDF data MIME with supported encoding: %s', (content) => {
    render(<ArtifactPreview artifact={pdfArtifact({ content })} />);
    expect(screen.getByTitle('Trip.pdf').getAttribute('src')).toBe(content);
  });

  it.each([
    'data:application/pdfx;base64,JVBERi0=',
    'data:application/pdf+html,<html>not a PDF</html>',
    'data:application/pdf;base64',
  ])('rejects a PDF data MIME prefix or missing payload separator: %s', (content) => {
    render(<ArtifactPreview artifact={pdfArtifact({ content })} />);
    expect(screen.queryByTitle('Trip.pdf')).toBeNull();
    expect(screen.getByTestId('artifact-pdf-fallback')).toBeTruthy();
  });

  it('rejects a blob: source whose bytes are NOT a PDF (no HTML-blob XSS)', async () => {
    mockBlobFetch('text/html');
    render(<ArtifactPreview artifact={pdfArtifact({ content: 'blob:https://app.local/evil' })} />);
    await waitFor(() => expect(screen.getByTestId('artifact-pdf-fallback')).toBeTruthy());
    expect(screen.queryByTitle('Trip.pdf')).toBeNull();
  });

  it('never assigns a replacement blob to the iframe before verifying that source', async () => {
    const firstSrc = 'blob:https://app.local/first';
    const nextSrc = 'blob:https://app.local/next';
    let resolveNext!: (blob: Blob) => void;
    const nextBlob = new Promise<Blob>((resolve) => {
      resolveNext = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (src: string) => ({
        blob: () =>
          src === firstSrc
            ? Promise.resolve(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))
            : nextBlob,
      })),
    );
    const { rerender } = render(<ArtifactPreview artifact={pdfArtifact({ content: firstSrc })} />);
    await screen.findByTitle('Trip.pdf');
    const assignedSources: string[] = [];
    const setAttribute = HTMLIFrameElement.prototype.setAttribute;
    const assignments = vi
      .spyOn(HTMLIFrameElement.prototype, 'setAttribute')
      .mockImplementation(function (this: HTMLIFrameElement, name: string, value: string) {
        if (name === 'src') assignedSources.push(value);
        setAttribute.call(this, name, value);
      });
    try {
      rerender(<ArtifactPreview artifact={pdfArtifact({ content: nextSrc })} />);
      expect(assignedSources).not.toContain(nextSrc);
      expect(screen.queryByTitle('Trip.pdf')).toBeNull();
      expect(screen.getByText('Loading PDF…')).toBeTruthy();
      await act(async () => {
        resolveNext(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
      });
      expect((await screen.findByTitle('Trip.pdf')).getAttribute('src')).toBe(nextSrc);
    } finally {
      assignments.mockRestore();
    }
  });

  it('does not approve the current blob when a previous source finishes verification late', async () => {
    const firstSrc = 'blob:https://app.local/delayed';
    const nextSrc = 'blob:https://app.local/rejected';
    let resolveFirst!: (blob: Blob) => void;
    let resolveNext!: (blob: Blob) => void;
    const firstBlob = new Promise<Blob>((resolve) => {
      resolveFirst = resolve;
    });
    const nextBlob = new Promise<Blob>((resolve) => {
      resolveNext = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (src: string) => ({ blob: () => (src === firstSrc ? firstBlob : nextBlob) })),
    );
    const { rerender } = render(<ArtifactPreview artifact={pdfArtifact({ content: firstSrc })} />);
    rerender(<ArtifactPreview artifact={pdfArtifact({ content: nextSrc })} />);
    await act(async () => {
      resolveFirst(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
    });
    expect(screen.queryByTitle('Trip.pdf')).toBeNull();
    expect(screen.getByText('Loading PDF…')).toBeTruthy();
    await act(async () => {
      resolveNext(new Blob(['<html>not a PDF</html>'], { type: 'text/html' }));
    });
    expect(await screen.findByTestId('artifact-pdf-fallback')).toBeTruthy();
    expect(screen.queryByTitle('Trip.pdf')).toBeNull();
  });

  it('shows an honest fallback (no fake preview) when content is model text, not PDF bytes', () => {
    render(
      <ArtifactPreview
        artifact={pdfArtifact({ content: '# Trip plan\n\nOption A, The Grand Tour...' })}
      />,
    );
    expect(screen.getByTestId('artifact-pdf-fallback')).toBeTruthy();
    expect(screen.getByText('Inline preview unavailable')).toBeTruthy();
    expect(screen.queryByTitle('Trip.pdf')).toBeNull();
  });

  it('does not accept an off-origin https URL as a PDF source (no SSRF vector)', () => {
    render(
      <ArtifactPreview artifact={pdfArtifact({ content: 'https://evil.example.com/leak.pdf' })} />,
    );
    expect(screen.getByTestId('artifact-pdf-fallback')).toBeTruthy();
    expect(screen.queryByTitle('Trip.pdf')).toBeNull();
  });

  it.each([
    '//evil.example.com/leak.pdf',
    '/\\evil.example.com/leak.pdf',
    '///evil.example.com/leak.pdf',
  ])('rejects a root-prefixed PDF source that resolves off-origin: %s', (content) => {
    render(<ArtifactPreview artifact={pdfArtifact({ content })} />);
    expect(screen.queryByTitle('Trip.pdf')).toBeNull();
    expect(screen.getByTestId('artifact-pdf-fallback')).toBeTruthy();
  });

  it.each(['relative', 'absolute', 'protocol-relative'] as const)(
    'preserves a same-origin %s PDF source with query and fragment',
    (form) => {
      const path = '/documents/Trip.PDF?download=0#page=2';
      const content =
        form === 'relative'
          ? path
          : form === 'absolute'
            ? `${window.location.origin}${path}`
            : `//${window.location.host}${path}`;
      render(<ArtifactPreview artifact={pdfArtifact({ content })} />);
      expect(screen.getByTitle('Trip.pdf').getAttribute('src')).toBe(
        form === 'absolute' ? content : path,
      );
    },
  );

  it('sets the canonical preview query on a normalized same-origin file path', () => {
    render(
      <ArtifactPreview
        artifact={pdfArtifact({
          content: `//${window.location.host}/api/files/report.pdf?preview=other&keep=1#page=2`,
        })}
      />,
    );
    expect(screen.getByTitle('Trip.pdf').getAttribute('src')).toBe(
      '/api/files/report.pdf?preview=pdf&keep=1#page=2',
    );
  });

  it('keeps a normalized double-slash pathname on the verified origin', () => {
    render(
      <ArtifactPreview
        artifact={pdfArtifact({ content: '/safe/..//evil.example.com/report.pdf' })}
      />,
    );
    expect(screen.getByTitle('Trip.pdf').getAttribute('src')).toBe(
      `${window.location.origin}//evil.example.com/report.pdf`,
    );
  });

  it('ACCEPTS a same-origin relative /api/files/{id} uri when the generated file is a PDF', () => {
    render(
      <ArtifactPreview
        artifact={pdfArtifact({
          content: '',
          generatedFile: {
            id: 'gf-1',
            computeSessionId: 'cs-1',
            ownerUserId: 'u1',
            sourceSurface: 'web',
            privacyMode: 'managed',
            providerMode: 'ManagedGateway',
            kind: 'pdf',
            fileName: 'Trip.pdf',
            mimeType: 'application/pdf',
            uri: '/api/files/11111111-2222-4333-8444-555555555555',
            byteCount: 2048,
            checksumSha256: 'a'.repeat(64),
            previewDerivatives: [],
            createdAt: '2026-07-10T00:00:00Z',
          },
        })}
      />,
    );
    const iframe = screen.getByTitle('Trip.pdf') as HTMLIFrameElement;
    expect(iframe.getAttribute('src')).toBe(
      '/api/files/11111111-2222-4333-8444-555555555555?preview=pdf',
    );
    expect(screen.queryByTestId('artifact-pdf-fallback')).toBeNull();
  });

  it('downloads a generated PDF from its authenticated byte route', async () => {
    const bytes = new Uint8Array([37, 80, 68, 70]);
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => bytes.buffer,
    }));
    vi.stubGlobal('fetch', fetchMock);
    const createObjectURL = vi.fn(() => 'blob:https://app.local/generated-pdf');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(
      <ArtifactPreview
        variant="panel"
        artifact={pdfArtifact({
          generatedFile: {
            id: 'gf-download',
            computeSessionId: 'cs-1',
            ownerUserId: 'u1',
            sourceSurface: 'web',
            privacyMode: 'managed',
            providerMode: 'ManagedGateway',
            kind: 'pdf',
            fileName: 'Trip.pdf',
            mimeType: 'application/pdf',
            uri: '/api/files/11111111-2222-4333-8444-555555555555',
            byteCount: bytes.byteLength,
            checksumSha256: 'c'.repeat(64),
            previewDerivatives: [],
            createdAt: '2026-07-10T00:00:00Z',
          },
        })}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Download artifact' }));

    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/files/11111111-2222-4333-8444-555555555555',
      expect.objectContaining({ credentials: 'same-origin' }),
    );
    expect(createObjectURL).toHaveBeenCalledWith(
      expect.objectContaining({ size: bytes.byteLength, type: 'application/pdf' }),
    );
  });

  it('shows the generated artifact version even before any edits exist', () => {
    const artifact = pdfArtifact();
    const initialVersion: SharedArtifact = {
      id: artifact.id,
      type: 'document',
      language: 'pdf',
      title: 'Trip.pdf',
      content: artifact.content,
      version: 1,
      createdAt: '2026-07-25T00:00:00.000Z',
    };

    render(
      <ArtifactPreview variant="panel" artifact={artifact} versionHistory={[initialVersion]} />,
    );

    expect(screen.getByTestId('artifact-version-label')).toHaveTextContent('v1');
    expect(screen.queryByTestId('artifact-version-chip')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Previous version' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next version' })).toBeNull();
  });

  it('REJECTS a cross-origin storage url on a generated file (fallback, no off-origin iframe)', () => {
    render(
      <ArtifactPreview
        artifact={pdfArtifact({
          content: '',
          generatedFile: {
            id: 'gf-2',
            computeSessionId: 'cs-1',
            ownerUserId: 'u1',
            sourceSurface: 'web',
            privacyMode: 'managed',
            providerMode: 'ManagedGateway',
            kind: 'pdf',
            fileName: 'Trip.pdf',
            mimeType: 'application/pdf',
            uri: 'https://r2.example.com/media/file/u1/x.pdf',
            byteCount: 2048,
            checksumSha256: 'b'.repeat(64),
            previewDerivatives: [],
            createdAt: '2026-07-10T00:00:00Z',
          },
        })}
      />,
    );
    expect(screen.getByTestId('artifact-pdf-fallback')).toBeTruthy();
    expect(screen.queryByTitle('Trip.pdf')).toBeNull();
  });
});

describe('ArtifactPreview · generated image viewer', () => {
  it('navigates persisted artifact revisions in both directions', () => {
    const artifact = imageArtifact({ content: '/api/files/image-v2' });
    const versionHistory: SharedArtifact[] = [
      {
        id: artifact.id,
        type: 'image',
        language: 'png',
        title: 'Launch visual',
        content: '/api/files/image-v1',
        version: 1,
        createdAt: '2026-07-25T00:00:00.000Z',
      },
      {
        id: artifact.id,
        type: 'image',
        language: 'png',
        title: 'Launch visual',
        content: '/api/files/image-v2',
        version: 2,
        createdAt: '2026-07-25T00:01:00.000Z',
      },
    ];

    render(<ArtifactPreview variant="panel" artifact={artifact} versionHistory={versionHistory} />);

    expect(screen.getByTestId('artifact-version-chip')).toHaveTextContent('v2/2');
    expect(screen.getByRole('img', { name: 'Launch visual' })).toHaveAttribute(
      'src',
      '/api/files/image-v2',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Previous version' }));
    expect(screen.getByTestId('artifact-version-chip')).toHaveTextContent('v1/2');
    expect(screen.getByRole('img', { name: 'Launch visual' })).toHaveAttribute(
      'src',
      '/api/files/image-v1',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Next version' }));
    expect(screen.getByTestId('artifact-version-chip')).toHaveTextContent('v2/2');
    expect(screen.getByRole('img', { name: 'Launch visual' })).toHaveAttribute(
      'src',
      '/api/files/image-v2',
    );
  });

  it('renders the generated image as the panel preview with a direct download action', () => {
    render(<ArtifactPreview variant="panel" artifact={imageArtifact()} />);

    const image = screen.getByRole('img', { name: 'Launch visual' }) as HTMLImageElement;
    expect(image.getAttribute('src')).toBe('/api/files/generated-image');
    expect(image.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(screen.getByRole('button', { name: 'Download artifact' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy artifact' })).toBeNull();
  });

  it('rejects a non-image executable URL instead of handing it to the browser', () => {
    render(
      <ArtifactPreview
        variant="panel"
        artifact={imageArtifact({ content: 'javascript:alert(document.domain)' })}
      />,
    );

    expect(screen.queryByRole('img', { name: 'Launch visual' })).toBeNull();
    expect(screen.getByText('Image preview unavailable')).toBeInTheDocument();
  });
});

describe('ArtifactPreview · Markdown documents', () => {
  function markdownArtifact(overrides: Partial<ArtifactData> = {}): ArtifactData {
    return {
      id: 'md-1',
      type: 'document',
      language: 'md',
      title: 'ExecutionPlan.md',
      content: '# ExecutionPlan\n\nStatus: Current\n',
      ...overrides,
    };
  }

  it('renders the markdown instead of its source', () => {
    render(<ArtifactPreview variant="panel" artifact={markdownArtifact()} />);

    expect(screen.getByTestId('artifact-markdown-preview')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'ExecutionPlan' })).toBeInTheDocument();
  });

  it('still offers the source view behind the toggle', () => {
    render(<ArtifactPreview variant="panel" artifact={markdownArtifact()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Source' }));
    expect(screen.queryByTestId('artifact-markdown-preview')).toBeNull();
  });

  it('leaves PDF and DOCX documents on their own viewers', () => {
    const { rerender } = render(
      <ArtifactPreview
        variant="panel"
        artifact={pdfArtifact({ content: 'data:application/pdf;base64,JVBERi0=' })}
      />,
    );
    expect(screen.queryByTestId('artifact-markdown-preview')).toBeNull();

    rerender(
      <ArtifactPreview
        variant="panel"
        artifact={markdownArtifact({
          id: 'docx-1',
          language: 'docx',
          title: 'Brief.docx',
          content: '',
        })}
      />,
    );
    expect(screen.queryByTestId('artifact-markdown-preview')).toBeNull();
  });
});
