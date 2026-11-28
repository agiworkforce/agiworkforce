import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { InlineArtifactCards } from './InlineArtifactCards';
import { INLINE_ARTIFACT_MAX_CHARS } from './artifact-inline';
import { useArtifactsStore } from '../../stores/artifacts-store';

type SandboxedIframeModule = typeof import('../SandboxedIframe');

vi.mock('../SandboxedIframe', async (importOriginal) => ({
  ...(await importOriginal<SandboxedIframeModule>()),
  SandboxedIframe: ({ title }: { title: string }) => <iframe title={title} data-testid="frame" />,
}));

const GAME = {
  id: 'artifact-game',
  type: 'html' as const,
  language: 'html',
  title: 'Snake',
  content: '<canvas id="board"></canvas><script>1</script>',
};

const LARGE_PAGE = {
  id: 'artifact-page',
  type: 'html' as const,
  language: 'html',
  title: 'Landing page',
  content: `<html>${'x'.repeat(INLINE_ARTIFACT_MAX_CHARS)}</html>`,
};

beforeEach(() => {
  useArtifactsStore.getState().reset();
  useArtifactsStore.getState().setPanelOpen(false);
});

afterEach(cleanup);

describe('InlineArtifactCards', () => {
  it('draws a small interactive artifact in the transcript without opening the panel', async () => {
    render(<InlineArtifactCards artifacts={[GAME]} />);

    expect(await screen.findByTestId('frame')).toBeInTheDocument();
    expect(screen.getByTestId('inline-interactive-artifact')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Artifacts' })).toBeNull();
    expect(useArtifactsStore.getState().panelOpen).toBe(false);
  });

  it('opens the panel on that artifact from the open-in-panel control', () => {
    render(<InlineArtifactCards artifacts={[GAME]} />);

    fireEvent.click(screen.getByRole('button', { name: /open in panel: snake/i }));

    expect(useArtifactsStore.getState().panelOpen).toBe(true);
    expect(useArtifactsStore.getState().selectedArtifactId).toBe(GAME.id);
  });

  it('keeps a large artifact as a card', () => {
    render(<InlineArtifactCards artifacts={[LARGE_PAGE]} />);

    expect(screen.queryByTestId('inline-interactive-artifact')).toBeNull();
    expect(screen.getByRole('list', { name: 'Artifacts' })).toBeInTheDocument();
  });

  it('shows a framed artifact and a card side by side', async () => {
    render(<InlineArtifactCards artifacts={[GAME, LARGE_PAGE]} />);

    expect(await screen.findByTestId('frame')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Artifacts' })).toBeInTheDocument();
  });
});
