import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { toast } from 'sonner';
import type { ArtifactPickerSelection } from '@/lib/artifact-sandbox';
import { ArtifactPreview } from './ArtifactPreview';
import { useArtifactsStore } from '../../stores/artifacts-store';

type SonnerModule = typeof import('sonner');

vi.mock('sonner', async (importOriginal) => ({
  ...(await importOriginal<SonnerModule>()),
  toast: { error: vi.fn(), success: vi.fn() },
}));

const ARTIFACT_ID = 'artifact-header-1';
const SANDBOX = 'https://sandbox.agiworkforce.com';
const SELECTION: ArtifactPickerSelection = {
  selector: 'main > h1.title',
  text: 'Welcome',
  html: '<h1 class="title">Welcome</h1>',
  rect: { x: 10, y: 10, width: 100, height: 30 },
};

function seed(versions = 1) {
  const store = useArtifactsStore.getState();
  for (let version = 1; version <= versions; version += 1) {
    const input = {
      id: ARTIFACT_ID,
      type: 'html' as const,
      title: 'Landing page',
      language: 'html',
      content: `<main><h1 class="title">v${version}</h1></main>`,
      messageId: 'msg-1',
      conversationId: 'conv-1',
    };
    if (version === 1) store.addArtifact(input);
    else store.upsertArtifact(input);
  }
}

function renderPanel(onRequestEdits?: (prompt: string) => boolean) {
  const artifact = useArtifactsStore.getState().artifacts.find((a) => a.id === ARTIFACT_ID)!;
  return render(
    <ArtifactPreview
      artifact={artifact}
      variant="panel"
      onClose={vi.fn()}
      versionHistory={useArtifactsStore.getState().getArtifactVersions(ARTIFACT_ID)}
      {...(onRequestEdits ? { onRequestEdits } : {})}
    />,
  );
}

function openMore() {
  fireEvent.click(screen.getByRole('button', { name: 'More artifact actions' }));
}

function moreItem(testId: string): HTMLElement {
  if (!screen.queryByRole('menu', { name: 'More artifact actions' })) openMore();
  return screen.getByTestId(testId);
}

function queryMoreItem(testId: string): HTMLElement | null {
  if (!screen.queryByRole('menu', { name: 'More artifact actions' })) openMore();
  return screen.queryByTestId(testId);
}

function reportFromSandbox(data: unknown, origin = SANDBOX) {
  const frame = document.querySelector('iframe');
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', { data, origin, source: frame?.contentWindow ?? null }),
    );
  });
}

beforeEach(() => {
  useArtifactsStore.getState().reset();
  vi.mocked(toast.error).mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('artifact panel header', () => {
  it('keeps download, expand, more and close in the bar and the rest in the More menu', () => {
    seed();
    renderPanel();

    expect(screen.getByRole('button', { name: 'Download artifact' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy contents' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Publish artifact to a public link' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Enter fullscreen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close artifact viewer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Refresh preview' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open in new tab' })).toBeNull();

    openMore();
    const menu = screen.getByRole('menu', { name: 'More artifact actions' });
    for (const name of [
      'Copy contents',
      'Full screen',
      'Refresh preview',
      'Open in new tab',
      'Duplicate this artifact',
      'Save to Library',
    ]) {
      expect(within(menu).getByRole('menuitem', { name })).toBeInTheDocument();
    }
    expect(within(menu).getByRole('menuitem', { name: 'Download source (.html)' })).toHaveClass(
      '@[26rem]:hidden',
    );
    expect(within(menu).queryByRole('menuitem', { name: 'Download as HTML' })).toBeNull();
  });

  it('refreshes the artifact preview from the public artifact menu', () => {
    seed();
    renderPanel();
    const before = document.querySelector('iframe');
    expect(before).toBeTruthy();

    openMore();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Refresh preview' }));

    expect(document.querySelector('iframe')).not.toBe(before);
  });

  it('opens the artifact in a new tab from the public artifact menu', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    seed();
    renderPanel();
    openMore();

    fireEvent.click(screen.getByRole('menuitem', { name: 'Open in new tab' }));

    expect(open).toHaveBeenCalledTimes(1);
    const [url, target, features] = open.mock.calls[0] ?? [];
    expect(String(url).startsWith('blob:')).toBe(true);
    expect(target).toBe('_blank');
    expect(features).toBe('noopener,noreferrer');
    open.mockRestore();
  });

  it('orders the bar as Preview and Source, then download, expand, more and close', () => {
    seed();
    const artifact = useArtifactsStore.getState().artifacts.find((a) => a.id === ARTIFACT_ID)!;
    render(
      <ArtifactPreview
        artifact={artifact}
        variant="panel"
        onClose={vi.fn()}
        onShare={vi.fn()}
        versionHistory={useArtifactsStore.getState().getArtifactVersions(ARTIFACT_ID)}
      />,
    );

    const names = [
      'Preview',
      'Source',
      'Download artifact',
      'Enter fullscreen',
      'More artifact actions',
      'Close artifact viewer',
    ];
    const positions = names.map((name) => screen.getByRole('button', { name }));
    positions.slice(1).forEach((button, index) => {
      expect(
        positions[index]!.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
  });

  it('offers the download formats from the Download button, not the More menu', () => {
    seed();
    renderPanel();

    fireEvent.keyDown(screen.getByRole('button', { name: 'Download artifact' }), { key: 'Enter' });
    expect(screen.getByRole('menuitem', { name: 'Download source (.html)' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Download as HTML' })).toBeNull();
  });

  it('offers Share only when there is something to share', () => {
    seed();
    renderPanel();

    expect(screen.queryByRole('button', { name: 'Share artifact' })).toBeNull();
    openMore();
    expect(screen.queryByRole('menuitem', { name: 'Share artifact' })).toBeNull();
  });

  it('shares through the handler it was given, from the More menu', () => {
    seed();
    const onShare = vi.fn();
    const artifact = useArtifactsStore.getState().artifacts.find((a) => a.id === ARTIFACT_ID)!;
    render(<ArtifactPreview artifact={artifact} variant="panel" onShare={onShare} />);

    expect(screen.queryByRole('button', { name: 'Share artifact' })).toBeNull();
    openMore();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Share artifact' }));
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it('always draws Preview and Source, because the docked panel is narrower than the container breakpoint', () => {
    seed();
    renderPanel();

    for (const name of ['Preview', 'Source']) {
      const button = screen.getByRole('button', { name });
      for (let node: HTMLElement | null = button; node; node = node.parentElement) {
        expect(node.className).not.toMatch(/(^|\s)hidden(\s|$)/);
        expect(node.className).not.toContain('@[26rem]:flex');
        if (node.classList.contains('@container')) break;
      }
    }
    expect(screen.getByRole('button', { name: 'Source' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Source' }));
    expect(screen.getByRole('button', { name: 'Source' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('does not repeat Preview and Source in the More menu', () => {
    seed();
    renderPanel();
    openMore();

    expect(screen.queryByRole('menuitem', { name: 'Show source' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Show preview' })).toBeNull();
  });

  it('carries nothing in the bar that is not about this artifact', () => {
    seed();
    renderPanel();

    expect(screen.queryByTestId('artifact-new-menu')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New from template' })).toBeNull();
  });

  it('groups the More menu by what the actions do and names the project it saves to', () => {
    seed();
    const artifact = useArtifactsStore.getState().artifacts.find((a) => a.id === ARTIFACT_ID)!;
    render(
      <ArtifactPreview
        artifact={artifact}
        variant="panel"
        onShare={vi.fn()}
        projectSave={{ projects: [{ id: 'proj-1', name: 'Runway model' }], onSave: vi.fn() }}
        versionHistory={useArtifactsStore.getState().getArtifactVersions(ARTIFACT_ID)}
      />,
    );
    openMore();

    const menu = screen.getByRole('menu', { name: 'More artifact actions' });
    const sequence = Array.from(menu.children).map((node) =>
      node.getAttribute('role') === 'presentation'
        ? `# ${node.textContent}`
        : (node.textContent ?? ''),
    );
    const headings = sequence.filter((entry) => entry.startsWith('# '));
    expect(new Set(headings).size).toBe(headings.length);
    expect(headings).toEqual(['# View', '# Share', '# Save', '# Organize', '# Download']);
    expect(sequence.indexOf('Save to project: Runway model')).toBeGreaterThan(
      sequence.indexOf('# Save'),
    );
    expect(sequence.indexOf('Save to project: Runway model')).toBeLessThan(
      sequence.indexOf('# Organize'),
    );
    expect(within(menu).queryByRole('menuitem', { name: 'Runway model' })).toBeNull();
    const project = within(menu).getByRole('menuitem', { name: 'Save to project: Runway model' });
    expect(project.querySelector('span:last-child')?.className).not.toContain('truncate');
    expect(within(menu).getByRole('menuitem', { name: 'Full screen' })).toHaveClass(
      '@[26rem]:hidden',
    );
  });

  it('does not wrap, so a narrow panel cannot push controls onto a second row', () => {
    seed();
    renderPanel();

    const bar = screen
      .getByRole('button', { name: 'More artifact actions' })
      .closest('.\\@container');

    expect(bar).not.toBeNull();
    expect(bar?.className).not.toContain('flex-wrap');
  });

  it('shows the title with a version stepper that moves between versions', () => {
    seed(2);
    renderPanel();

    expect(screen.getByText('Landing page')).toBeInTheDocument();
    expect(screen.getByTestId('artifact-version-history-toggle')).toHaveTextContent('v2/2');

    fireEvent.click(screen.getByRole('button', { name: 'Previous version' }));
    expect(screen.getByTestId('artifact-version-history-toggle')).toHaveTextContent('v1/2');

    openMore();
    expect(screen.getByRole('menuitem', { name: 'Restore version 1' })).toBeInTheDocument();
  });

  it('keeps Save and Cancel in the bar while a source edit is open', () => {
    seed();
    renderPanel();

    fireEvent.click(screen.getByLabelText('Source'));
    openMore();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit artifact source' }));

    expect(screen.getByTestId('artifact-save-source')).toBeInTheDocument();
    expect(screen.getByTestId('artifact-cancel-source-edit')).toBeInTheDocument();
  });
});

describe('request edits', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', SANDBOX);
    seed();
  });

  it('is not offered when the host cannot send a chat turn', () => {
    renderPanel();

    expect(screen.queryByTestId('artifact-request-edits')).toBeNull();
    openMore();
    expect(screen.queryByTestId('artifact-request-edits-menu')).toBeNull();
  });

  it('is not offered without the sandboxed renderer, which is what picks elements', () => {
    vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', '');
    renderPanel(vi.fn(() => true));

    expect(screen.queryByTestId('artifact-request-edits')).toBeNull();
  });

  it('is not offered over source, or on an older version', () => {
    seed(2);
    renderPanel(vi.fn(() => true));
    expect(moreItem('artifact-request-edits-menu')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Previous version' }));
    expect(queryMoreItem('artifact-request-edits-menu')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Next version' }));
    fireEvent.click(screen.getByLabelText('Source'));
    expect(queryMoreItem('artifact-request-edits-menu')).toBeNull();
  });

  it('starts selection mode with the pill, and Cancel and Escape both leave it', () => {
    renderPanel(vi.fn(() => true));

    fireEvent.click(moreItem('artifact-request-edits-menu'));
    expect(screen.getByTestId('artifact-edit-request-pill')).toHaveTextContent(
      'Select content and ask for changes',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('artifact-edit-request-layer')).toBeNull();

    fireEvent.click(moreItem('artifact-request-edits-menu'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('artifact-edit-request-layer')).toBeNull();
  });

  it('sends a turn naming the artifact and the picked element, then leaves selection mode', () => {
    const onRequestEdits = vi.fn(() => true);
    renderPanel(onRequestEdits);

    fireEvent.click(moreItem('artifact-request-edits-menu'));
    reportFromSandbox({ type: 'picker-selection', selection: SELECTION });
    fireEvent.change(screen.getByPlaceholderText('Describe the change...'), {
      target: { value: 'make the heading red' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send the change request' }));

    expect(onRequestEdits).toHaveBeenCalledOnce();
    const prompt = (onRequestEdits.mock.calls[0] as unknown as [string])[0];
    expect(prompt).toContain('Edit the artifact "Landing page"');
    expect(prompt).toContain('main > h1.title');
    expect(prompt).toContain('Requested change: make the heading red');
    expect(screen.queryByTestId('artifact-edit-request-layer')).toBeNull();
  });

  it('stays in selection mode and says so when the turn could not be sent', () => {
    renderPanel(vi.fn(() => false));

    fireEvent.click(moreItem('artifact-request-edits-menu'));
    reportFromSandbox({ type: 'picker-selection', selection: SELECTION });
    fireEvent.change(screen.getByPlaceholderText('Describe the change...'), {
      target: { value: 'shrink it' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send the change request' }));

    expect(screen.getByTestId('artifact-edit-request-layer')).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith('The change request was not sent. Try again.');
  });

  it('ignores a selection forged from another origin', () => {
    renderPanel(vi.fn(() => true));

    fireEvent.click(moreItem('artifact-request-edits-menu'));
    reportFromSandbox({ type: 'picker-selection', selection: SELECTION }, 'https://evil.example');

    expect(screen.queryByPlaceholderText('Describe the change...')).toBeNull();
  });

  it('is reachable from the More menu for a panel too narrow for the button', () => {
    renderPanel(vi.fn(() => true));

    openMore();
    fireEvent.click(screen.getByTestId('artifact-request-edits-menu'));

    expect(screen.getByTestId('artifact-edit-request-pill')).toBeInTheDocument();
  });
});
