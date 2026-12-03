import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { ResearchOfferCard } from './ResearchOfferCard';
import { ResearchRunControlsProvider } from './research-run-controls';

describe('ResearchOfferCard', () => {
  it('runs Deep Research on the question in one tap', () => {
    const runOffered = vi.fn(async () => true);
    render(
      <ResearchRunControlsProvider
        value={{ act: vi.fn(async () => true), connectorOptions: [], runOffered }}
      >
        <ResearchOfferCard messageId="m1" />
      </ResearchRunControlsProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Run Deep Research' }));
    expect(runOffered).toHaveBeenCalledWith('m1');
  });

  it('stays hidden where a run cannot be started', () => {
    render(<ResearchOfferCard messageId="m1" />);
    expect(screen.queryByTestId('research-offer')).toBeNull();
  });
});
