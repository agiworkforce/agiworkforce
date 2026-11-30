import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { GeneratedFile } from '@agiworkforce/types';

import {
  usePublishedSitesStore,
  beginPublicationCleanup,
  capturePublicationLease,
} from '@features/sites/stores/published-sites-store';
import { useArtifactsStore } from '../../stores/artifacts-store';
import type { ArtifactData } from './ArtifactPreview';
import { InlineArtifactCards } from './InlineArtifactCards';
import { INLINE_ARTIFACT_MAX_CHARS } from './artifact-inline';
import { PROVIDER_MODE_DISPLAY } from '@agiworkforce/types';

const MANAGED_MODE = PROVIDER_MODE_DISPLAY.ManagedGateway.shortLabel;

// A page small enough to read in the message draws inline as a live frame (0fd6fced44), so the
// card is what a page past the inline limit gets.
const CALCULATOR: ArtifactData = {
  id: 'artifact-calculator',
  type: 'html',
  title: 'Desk Calculator',
  language: 'html',
  content: `<!-- @artifact -->\n<!doctype html><html><head><title>Desk Calculator</title></head><body><main>0</main><!-- ${'x'.repeat(INLINE_ARTIFACT_MAX_CHARS)} --></body></html>`,
};

const BRIEF: ArtifactData = {
  id: 'artifact-brief',
  type: 'document',
  title: 'Launch brief',
  language: 'markdown',
  content: '# Launch brief\n\nShip it.',
};

function generatedFileArtifact(
  preview: Pick<ArtifactData, 'type' | 'language'>,
  file: Pick<GeneratedFile, 'kind' | 'fileName' | 'mimeType'>,
): ArtifactData {
  return {
    id: `genfile-${file.fileName}`,
    title: file.fileName,
    content: 'Item,Quantity\nMugs,3',
    ...preview,
    generatedFile: {
      id: file.fileName,
      computeSessionId: 'generated-message-1',
      ownerUserId: '',
      sourceSurface: 'web',
      privacyMode: 'managed',
      providerMode: 'ManagedGateway',
      uri: `/api/files/${file.fileName}`,
      byteCount: 2560,
      checksumSha256: '',
      previewDerivatives: [],
      createdAt: '2026-10-13T00:00:00.000Z',
      ...file,
    },
  };
}

function cardDescription(artifact: ArtifactData): string | null {
  const { unmount } = render(<InlineArtifactCards artifacts={[artifact]} />);
  const open = screen.getByRole('button', { name: `Open artifact: ${artifact.title}` });
  const description = document.getElementById(open.getAttribute('aria-describedby') ?? '');
  const text = description?.textContent ?? null;
  unmount();
  return text;
}

beforeEach(() => {
  useArtifactsStore.getState().reset();
  useArtifactsStore.getState().setPanelOpen(false);
  beginPublicationCleanup()();
  usePublishedSitesStore.getState().hydrate([], capturePublicationLease()!);
});

afterEach(() => {
  cleanup();
  beginPublicationCleanup()();
});

describe('InlineArtifactCards: the compact artifact card', () => {
  it('names an HTML artifact in a card and runs nothing in the message', () => {
    render(<InlineArtifactCards artifacts={[CALCULATOR]} />);

    const card = screen.getByTestId('artifact-card');
    expect(within(card).getByText('Desk Calculator')).toBeVisible();
    expect(within(card).getByText('Artifact')).toBeVisible();
    expect(within(card).getByRole('button', { name: 'Download Desk Calculator' })).toBeVisible();
    expect(card.querySelector('iframe')).toBeNull();
  });

  it('opens the artifact from the whole row and has no Hide button, since the panel closes itself', () => {
    render(<InlineArtifactCards artifacts={[CALCULATOR]} />);

    const card = screen.getByTestId('artifact-card');
    const open = within(card).getByRole('button', { name: 'Open artifact: Desk Calculator' });
    expect(open).toHaveClass('absolute', 'inset-0');
    expect(open).not.toHaveAttribute('aria-current');
    fireEvent.click(open);

    expect(useArtifactsStore.getState().panelOpen).toBe(true);
    expect(useArtifactsStore.getState().selectedArtifactId).toBe(CALCULATOR.id);
    expect(open).toHaveAttribute('aria-current', 'true');
    expect(within(card).queryByRole('button', { name: /^Hide/ })).toBeNull();
    expect(within(card).queryByText('Hide')).toBeNull();

    fireEvent.click(open);
    expect(useArtifactsStore.getState().panelOpen).toBe(true);
  });

  it('shows one type line under the name, with no size and no Cloud label', () => {
    const workbook = generatedFileArtifact(
      { type: 'spreadsheet', language: 'csv' },
      {
        kind: 'xlsx',
        fileName: 'monthly_budget.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    );
    render(<InlineArtifactCards artifacts={[workbook]} />);

    const card = screen.getByTestId('artifact-card');
    expect(within(card).getByText('monthly_budget.xlsx')).toBeVisible();
    expect(within(card).getByText('Spreadsheet · XLSX')).toBeVisible();
    expect(card.textContent).not.toContain('KB');
    expect(card.textContent).not.toContain(MANAGED_MODE);
  });

  it('keeps the trust label on a file that was not made in the cloud', () => {
    const local = generatedFileArtifact(
      { type: 'document', language: 'pdf' },
      { kind: 'pdf', fileName: 'local.pdf', mimeType: 'application/pdf' },
    );
    const label = cardDescription({
      ...local,
      generatedFile: { ...local.generatedFile!, privacyMode: 'local', providerMode: 'Local' },
    });
    expect(label).toMatch(/^Document · PDF · .+/u);
    expect(label).not.toContain(MANAGED_MODE);
  });

  it('groups the files of one turn in one list with a row per file', () => {
    render(<InlineArtifactCards artifacts={[CALCULATOR, BRIEF]} />);

    const list = screen.getByRole('list', { name: 'Artifacts' });
    expect(list).toHaveClass('divide-y', 'rounded-2xl', 'border');
    const rows = within(list).getAllByTestId('artifact-card');
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row).not.toHaveClass('border');
    fireEvent.click(within(rows[1]!).getByRole('button', { name: 'Open artifact: Launch brief' }));
    expect(useArtifactsStore.getState().selectedArtifactId).toBe(BRIEF.id);
  });

  it('describes a document by kind and extension, with the same card and panel', () => {
    render(<InlineArtifactCards artifacts={[BRIEF]} />);

    const open = screen.getByRole('button', { name: 'Open artifact: Launch brief' });
    expect(open).toHaveAccessibleDescription('Document · MD');
    fireEvent.click(open);
    expect(useArtifactsStore.getState().selectedArtifactId).toBe(BRIEF.id);
  });

  it('badges a generated workbook and deck with the format of the file, not of its preview', () => {
    const workbook = generatedFileArtifact(
      { type: 'spreadsheet', language: 'csv' },
      {
        kind: 'xlsx',
        fileName: 'audit_round4_shop.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    );
    const deck = generatedFileArtifact(
      { type: 'presentation', language: 'markdown' },
      {
        kind: 'pptx',
        fileName: 'repair-together-workshop.pptx',
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      },
    );

    expect(cardDescription(workbook)).toBe(`Spreadsheet · XLSX`);
    expect(cardDescription(deck)).toBe(`Slides · PPTX`);
  });

  it.each([
    [
      'CSV',
      { type: 'csv', language: 'csv' },
      { kind: 'csv', fileName: 'shop.csv', mimeType: 'text/csv' },
      `Spreadsheet · CSV`,
    ],
    [
      'Markdown',
      { type: 'document', language: 'markdown' },
      { kind: 'markdown', fileName: 'brief.md', mimeType: 'text/markdown' },
      `Document · MD`,
    ],
    [
      'PDF',
      { type: 'document', language: 'pdf' },
      { kind: 'pdf', fileName: 'report.pdf', mimeType: 'application/pdf' },
      `Document · PDF`,
    ],
    [
      'Word',
      { type: 'document', language: 'docx' },
      {
        kind: 'docx',
        fileName: 'letter.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      },
      `Document · DOCX`,
    ],
    [
      'image',
      { type: 'image', language: 'png' },
      { kind: 'image', fileName: 'chart.png', mimeType: 'image/png' },
      `Image · PNG`,
    ],
    [
      'source code',
      { type: 'code', language: 'py' },
      { kind: 'other', fileName: 'totals.py', mimeType: 'text/x-python' },
      `Code · PY`,
    ],
  ] as const)('keeps the badge of a generated %s file', (_format, preview, file, badge) => {
    expect(cardDescription(generatedFileArtifact(preview, file))).toBe(badge);
  });

  it('shows the same type line when the file reports no size', () => {
    const empty = generatedFileArtifact(
      { type: 'document', language: 'pdf' },
      { kind: 'pdf', fileName: 'blank.pdf', mimeType: 'application/pdf' },
    );
    expect(
      cardDescription({ ...empty, generatedFile: { ...empty.generatedFile!, byteCount: 0 } }),
    ).toBe(`Document · PDF`);
  });

  it('names an unrecognised generated file by what is known about it, never by its preview', () => {
    const unknownExtension = generatedFileArtifact(
      { type: 'code', language: 'text' },
      { kind: 'other', fileName: 'ledger.sqlite', mimeType: 'application/octet-stream' },
    );
    const nothingKnown = generatedFileArtifact(
      { type: 'code', language: 'export' },
      { kind: 'other', fileName: 'export', mimeType: '' },
    );

    expect(cardDescription(unknownExtension)).toBe(`Code · SQLITE`);
    expect(cardDescription(nothingKnown)).toBe(`Code · FILE`);
  });

  it('says a published artifact is published, to whom, and links to its site page', () => {
    usePublishedSitesStore.getState().record(
      CALCULATOR.id,
      {
        shareUrl: 'https://agiworkforce.com/shared-artifact/aaaaaaaaaaaaaaaaaaaaaaaa',
        visibility: 'public',
      },
      capturePublicationLease()!,
    );
    render(<InlineArtifactCards artifacts={[CALCULATOR]} />);

    expect(screen.getByText('Artifact · Published · Public')).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Open the published site for Desk Calculator' }),
    ).toHaveAttribute('href', '/chat/sites/aaaaaaaaaaaaaaaaaaaaaaaa');
  });

  it('draws every card from theme role tokens, never a fixed hue that fails in one theme', () => {
    const { container } = render(<InlineArtifactCards artifacts={[CALCULATOR, BRIEF]} />);

    const classes = Array.from(container.querySelectorAll('[class]'), (node) =>
      node.getAttribute('class'),
    ).join(' ');
    expect(classes).not.toMatch(
      /\b(?:text|bg|border)-(?:orange|sky|violet|fuchsia|emerald|amber)-\d{2,3}\b/u,
    );
  });

  it('caps the message at three cards and opens the rest from one row', () => {
    const many = Array.from({ length: 5 }, (_, index) => ({
      ...BRIEF,
      id: `artifact-${index}`,
      title: `File ${index}`,
    }));
    render(<InlineArtifactCards artifacts={many} />);

    expect(screen.getAllByTestId('artifact-card')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'View 2 more artifacts' }));
    expect(useArtifactsStore.getState().selectedArtifactId).toBe('artifact-3');
    expect(screen.getByRole('button', { name: 'Download all' })).toBeVisible();
  });

  it('keeps Download all outside the list, which may hold only list items', () => {
    const { container } = render(<InlineArtifactCards artifacts={[CALCULATOR, BRIEF]} />);
    const list = container.querySelector('[role="list"]');
    expect(list).not.toBeNull();
    expect(
      [...(list?.children ?? [])].every((child) => child.getAttribute('role') === 'listitem'),
    ).toBe(true);
  });
});
