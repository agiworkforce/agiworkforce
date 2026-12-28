import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: vi.fn(async (base?: Record<string, string>) => base ?? {}),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { MessageBubble } from '../MessageBubble';
import { ResearchRunControlsProvider } from '../../research/research-run-controls';

const STARTED = Date.parse('2026-11-26T10:00:00.000Z');
const REPORT = [
  'Pilot lines reached two gigawatt hours in 2026 [1].',
  '',
  '## Capacity',
  '',
  'The detailed capacity section that belongs in the panel.',
].join('\n');

function answer(overrides: Record<string, unknown>, metadata: Record<string, unknown>) {
  return {
    id: 'assistant-1',
    role: 'assistant' as const,
    content: REPORT,
    isStreaming: false,
    timestamp: new Date(STARTED),
    sessionId: 'conv-1',
    metadata,
    ...overrides,
  };
}

function research(phase: string) {
  return { research: { phase, sources: 2, elapsedMs: 9_000, steps: [] } };
}

function withControls(node: React.ReactNode) {
  return (
    <ResearchRunControlsProvider
      value={{
        act: vi.fn(async () => true),
        connectorOptions: [],
        runOffered: vi.fn(async () => true),
      }}
    >
      {node}
    </ResearchRunControlsProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })),
  );
});

describe('the research offer', () => {
  it('shows when the server marked a finished turn', () => {
    render(withControls(<MessageBubble message={answer({}, { researchOffer: true }) as never} />));
    expect(screen.getByTestId('research-offer')).toBeTruthy();
  });

  it('goes as soon as it is used', () => {
    const { rerender } = render(
      withControls(<MessageBubble message={answer({}, { researchOffer: true }) as never} />),
    );
    rerender(
      withControls(<MessageBubble message={answer({}, { researchOffer: false }) as never} />),
    );
    expect(screen.queryByTestId('research-offer')).toBeNull();
  });

  it('stays away while streaming or when the turn was not marked', () => {
    const { unmount } = render(
      withControls(
        <MessageBubble message={answer({ isStreaming: true }, { researchOffer: true }) as never} />,
      ),
    );
    expect(screen.queryByTestId('research-offer')).toBeNull();
    unmount();
    render(withControls(<MessageBubble message={answer({}, {}) as never} />));
    expect(screen.queryByTestId('research-offer')).toBeNull();
  });
});

describe('a research answer in the transcript', () => {
  it('reads as a one-line summary once the run is finished', () => {
    render(<MessageBubble message={answer({}, research('complete')) as never} />);
    expect(screen.getByText('Pilot lines reached two gigawatt hours in 2026.')).toBeTruthy();
    expect(
      screen.queryByText('The detailed capacity section that belongs in the panel.'),
    ).toBeNull();
  });

  it.each(['synthesizing', 'paused', 'error'])('shows everything it has while %s', (phase) => {
    render(<MessageBubble message={answer({}, research(phase)) as never} />);
    expect(
      screen.getByText('The detailed capacity section that belongs in the panel.'),
    ).toBeTruthy();
  });
});
