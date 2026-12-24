import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import * as landingSections from './FlagshipSections';
import { LandingHero } from './FlagshipSections';
import * as surfaceSections from './SurfaceSections';

describe('landing section ownership', () => {
  it('keeps landing-only exports distinct from reusable surface sections', () => {
    const sharedNames = Object.keys(landingSections).filter((name) => name in surfaceSections);

    expect(sharedNames).toEqual([]);
  });

  it('shows one visible title, what the product is, the action and the preview', () => {
    render(
      <LandingHero
        title="One AI workspace."
        lede="Run each request where it belongs."
        note="Free to start."
        ctas={[{ href: '/chat', label: 'Try chat' }]}
        visual={<div>Product preview</div>}
      />,
    );

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('One AI workspace.');
    expect(headings[0]).not.toHaveClass('sr-only');
    expect(screen.getByRole('link', { name: 'Try chat' })).toHaveAttribute('href', '/chat');
    expect(screen.getByText('Run each request where it belongs.')).toBeVisible();
    expect(screen.getByText('Free to start.')).toBeVisible();
    expect(screen.getByText('Product preview').parentElement).toHaveAttribute('data-nosnippet');
  });
});
