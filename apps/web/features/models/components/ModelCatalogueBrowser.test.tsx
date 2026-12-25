import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { getDefaultAutoRoutingProfile } from '@agiworkforce/types';
import { ModelCatalogueBrowser } from './ModelCatalogueBrowser';

describe('ModelCatalogueBrowser while the list loads', () => {
  it('states no count it does not know yet', () => {
    render(
      <ModelCatalogueBrowser
        entries={[]}
        developers={[]}
        planLabel="Premium"
        status="loading"
        autoProfile={getDefaultAutoRoutingProfile()}
        favouriteModelIds={[]}
        recentModelIds={[]}
        onRetry={vi.fn()}
        onToggleFavourite={vi.fn()}
        onTry={vi.fn()}
        onCompareAnswers={vi.fn()}
      />,
    );

    expect(screen.getByText('Loading models…')).toBeInTheDocument();
    expect(screen.queryByText(/0 models/)).toBeNull();
    expect(screen.queryByText(/0 of 0/)).toBeNull();
    expect(screen.queryByText('All developers (0)')).toBeNull();
  });
});
