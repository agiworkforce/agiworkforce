import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentActivityEntry, AgentActivityState } from '@agiworkforce/client-runtime';

import { AgentActivityTimeline } from '../AgentActivityTimeline';

afterEach(cleanup);

function run(entries: AgentActivityEntry[], status: AgentActivityState['status'] = 'completed') {
  return {
    schemaVersion: 1,
    sessionId: 'session-1',
    turnId: 'turn-1',
    lastSequence: 9,
    status,
    startedAtMs: 1_000,
    updatedAtMs: 29_000,
    completedAtMs: 29_000,
    entries,
  } satisfies AgentActivityState;
}

function tool(
  id: string,
  summary: string,
  extra: Partial<Extract<AgentActivityEntry, { kind: 'tool' }>> = {},
): AgentActivityEntry {
  return {
    kind: 'tool',
    id: `tool:${id}`,
    toolCallId: id,
    name: 'run_code',
    category: 'code-execution',
    summary,
    status: 'completed',
    startedAtMs: 2_000,
    completedAtMs: 3_000,
    ...extra,
  };
}

function narration(id: string, text: string): AgentActivityEntry {
  return {
    kind: 'progress',
    id: `progress:narration:turn-1:${id}`,
    progressId: `narration:turn-1:${id}`,
    summary: text,
    status: 'completed',
    startedAtMs: 1_500,
  };
}

const DECK_STEPS: AgentActivityEntry[] = [
  narration('1', "I'll build a five-slide deck."),
  tool('skill', 'Loaded skill Presentation creation', {
    name: 'skill',
    category: 'skill',
    input: { action: 'load', name: 'presentation-creation' },
  }),
  tool('build', 'Build, validate and render the deck', {
    input: { code: 'node build.js', description: 'Build, validate and render the deck' },
  }),
  tool('legacy', 'Running code', { input: { code: 'ls' } }),
  tool('file', 'Created build.js', { name: 'write_file', category: 'filesystem' }),
  tool('pages', 'Checked document pages', {
    name: 'render_pages',
    category: 'other',
    output: { text: 'rendered' },
  }),
  narration('2', 'Checking slide layout and title alignment.'),
  {
    kind: 'artifact',
    id: 'artifact:deck',
    artifactId: 'deck',
    name: 'Composting.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    uri: '/api/files/deck',
    emittedAtMs: 28_000,
  },
];

const DECK_PREVIEWS = [
  { src: '/api/files/deck/pages/1', alt: 'Page 1' },
  { src: '/api/files/deck/pages/2', alt: 'Page 2' },
];

function previewsOfDeck(entry: AgentActivityEntry) {
  return entry.kind === 'artifact' ? DECK_PREVIEWS : [];
}

function openRows() {
  fireEvent.click(screen.getByRole('button', { name: /agent activity/i }));
}

describe('deck task steps', () => {
  it('labels a code run by its description and falls back without one', () => {
    render(<AgentActivityTimeline activity={run(DECK_STEPS)} />);
    openRows();
    expect(screen.getByText('Build, validate and render the deck')).toBeTruthy();
    expect(screen.getAllByText(/^Ran code$/)).toHaveLength(1);
  });

  it.each(['running', 'completed'] as const)(
    'sets the code AGI names before a step as code while the run is %s',
    (status) => {
      const said = narration('1', "I'll run `sleep 2` in your granted folder now.");
      const entries =
        status === 'running'
          ? [said]
          : [said, tool('sleep', 'Ran a command'), narration('2', 'ok')];
      const { container } = render(<AgentActivityTimeline activity={run(entries, status)} />);
      if (status === 'completed') openRows();

      expect(container.textContent).toContain("I'll run sleep 2 in your granted folder now.");
      expect(container.innerHTML).not.toContain('`');
      expect(screen.getAllByText('sleep 2')[0]!.tagName).toBe('CODE');
    },
  );

  it('shows narration as plain lines between steps', () => {
    render(<AgentActivityTimeline activity={run(DECK_STEPS)} />);
    openRows();
    const lines = screen.getAllByTestId('activity-narration');
    expect(lines.map((line) => line.textContent)).toEqual([
      "I'll build a five-slide deck.",
      'Checking slide layout and title alignment.',
    ]);
    for (const line of lines) {
      expect(line.querySelector('svg')).toBeNull();
      expect(line.closest('button')).toBeNull();
    }
  });

  it('draws the object of a finished step in the primary colour', () => {
    render(<AgentActivityTimeline activity={run(DECK_STEPS)} />);
    openRows();
    const objects = Array.from(document.querySelectorAll('[data-step-object]')).map(
      (node) => node.textContent,
    );
    expect(objects).toEqual(expect.arrayContaining(['Presentation creation', 'build.js']));
    expect(screen.getByText('Shared')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Composting\.pptx/ }).getAttribute('href')).toBe(
      '/api/files/deck',
    );
  });

  it('shows the delivered file page previews on its row and the collapsed row', () => {
    const onOpen = vi.fn();
    render(
      <AgentActivityTimeline
        activity={run(DECK_STEPS)}
        onOpenStepImage={onOpen}
        stepImagesFor={previewsOfDeck}
      />,
    );
    const collapsed = screen.getByTestId('step-thumbnails');
    expect(Array.from(collapsed.querySelectorAll('img')).map((img) => img.alt)).toEqual([
      'Page 1',
      'Page 2',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Open Page 2' }));
    expect(onOpen).toHaveBeenCalledWith(DECK_PREVIEWS, 1);
    openRows();
    const shared = screen.getByText('Shared').closest('p');
    expect(shared?.querySelectorAll('img')).toHaveLength(2);
  });

  it('leaves thumbnails unclickable when the surface has no viewer', () => {
    render(<AgentActivityTimeline activity={run(DECK_STEPS)} stepImagesFor={previewsOfDeck} />);
    const collapsed = screen.getByTestId('step-thumbnails');
    expect(collapsed.querySelectorAll('img')).toHaveLength(2);
    expect(collapsed.querySelector('button')).toBeNull();
  });

  it('shows no thumbnails when the surface has none', () => {
    render(<AgentActivityTimeline activity={run(DECK_STEPS)} />);
    expect(screen.queryByTestId('step-thumbnails')).toBeNull();
  });

  it('sums a file task like the leaders and keeps Worked for on other turns', () => {
    render(<AgentActivityTimeline activity={run(DECK_STEPS)} />);
    expect(screen.getByRole('button', { name: /agent activity/i }).textContent).toContain(
      'Created a file, shared a file, and 4 more steps',
    );
    cleanup();
    render(
      <AgentActivityTimeline
        activity={run([tool('a', 'Running code'), tool('b', 'Running code')])}
      />,
    );
    expect(screen.getByRole('button', { name: /agent activity/i }).textContent).toContain(
      'Worked for 28s',
    );
  });

  it('shows a held line live in the row instead of Thinking', () => {
    render(
      <AgentActivityTimeline
        activity={run(
          [
            tool('skill', 'Loaded skill Presentation creation', { category: 'skill' }),
            {
              kind: 'progress',
              id: 'progress:narration:turn-1:9',
              progressId: 'narration:turn-1:9',
              summary: 'Checking slide layout',
              status: 'running',
              startedAtMs: 4_000,
            },
          ],
          'running',
        )}
      />,
    );
    const trigger = screen.getByRole('button', { name: /agent activity/i });
    expect(trigger.textContent).toBe('Checking slide layout');
    expect(trigger.querySelector('[data-activity-live]')).toBeNull();
  });

  it('folds away a failure the same tool later recovered from', () => {
    const failedCheck = tool('check-1', 'Could not open the file to check', {
      name: 'render_pages',
      category: 'other',
      status: 'failed',
      error: 'render failed',
    });
    const passedCheck = tool('check-2', 'Checked document pages', {
      name: 'render_pages',
      category: 'other',
    });
    render(
      <AgentActivityTimeline activity={run([failedCheck, passedCheck, tool('x', 'Ran code')])} />,
    );
    openRows();
    expect(screen.queryByText('Could not open the file to check')).toBeNull();
    expect(screen.getByText('Checked document pages')).toBeTruthy();
  });

  it('keeps a failure nothing recovered, without a separate Error label', () => {
    const failedCheck = tool('check-1', 'Could not open the file to check', {
      name: 'render_pages',
      category: 'other',
      status: 'failed',
      error: 'render failed',
    });
    render(<AgentActivityTimeline activity={run([tool('x', 'Ran code'), failedCheck])} />);
    openRows();
    expect(screen.getByText('Could not open the file to check')).toBeTruthy();
    expect(screen.queryByText(/^Error/)).toBeNull();
  });
});
