import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ArtifactPreview, type ArtifactData } from './ArtifactPreview';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { resetPagePreviewCache } from '../../hooks/use-page-previews';

type OfficeArchiveModule = typeof import('../../lib/office-archive');

vi.mock('mammoth', () => ({
  default: { convertToHtml: vi.fn(async () => ({ value: '<p>Converted text</p>' })) },
}));
vi.mock('../../lib/office-archive', async (importOriginal) => ({
  ...(await importOriginal<OfficeArchiveModule>()),
  storedOfficeArchive: vi.fn(async (buffer: ArrayBuffer) => buffer),
}));

const ARTIFACT_ID = '2a7c4e1b-8d3f-4c2a-9b1e-5f6a7d8c9e01';
const FILE_ID = '22222222-2222-4222-8222-222222222222';

const DOCX_FILE: NonNullable<ArtifactData['generatedFile']> = {
  id: FILE_ID,
  computeSessionId: 'cs-1',
  ownerUserId: 'u1',
  sourceSurface: 'web',
  privacyMode: 'managed',
  providerMode: 'ManagedGateway',
  kind: 'docx',
  fileName: 'Plan.docx',
  mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  uri: `/api/files/${FILE_ID}`,
  byteCount: 2048,
  checksumSha256: 'a'.repeat(64),
  previewDerivatives: [],
  createdAt: '2026-11-26T00:00:00Z',
};

function stubFiles() {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url === `/api/files/${FILE_ID}/pages`) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ pages: [], totalPages: 0, sandboxMade: false }),
        });
      }
      if (url === `/api/files/${FILE_ID}`) {
        return Promise.resolve({
          ok: true,
          status: 200,
          arrayBuffer: async () => new ArrayBuffer(8),
        });
      }
      return Promise.resolve({ ok: false, status: 404 });
    }),
  );
}

describe('ArtifactPreview · converted Word document', () => {
  beforeEach(() => {
    useArtifactsStore.getState().reset();
    resetPagePreviewCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('labels the reflowed text of a document with no rendered pages as a simplified preview', async () => {
    stubFiles();
    useArtifactsStore.getState().addArtifact({
      id: ARTIFACT_ID,
      messageId: 'msg-1',
      conversationId: 'conv-1',
      type: 'document',
      title: 'Plan.docx',
      language: 'docx',
      content: `/api/files/${FILE_ID}`,
      generatedFile: DOCX_FILE,
    });
    const artifact = useArtifactsStore.getState().artifacts.find((a) => a.id === ARTIFACT_ID)!;

    render(
      <ArtifactPreview
        artifact={artifact}
        variant="panel"
        versionHistory={useArtifactsStore.getState().getArtifactVersions(ARTIFACT_ID)}
      />,
    );

    expect(await screen.findByTitle('Plan.docx document preview')).toBeInTheDocument();
    expect(screen.getByTestId('artifact-simplified-preview')).toHaveTextContent(
      'Simplified preview',
    );
  });
});
