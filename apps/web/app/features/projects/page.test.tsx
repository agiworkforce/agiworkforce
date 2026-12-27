import type { ReactNode } from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

type ReactModule = typeof import('react');

vi.mock('@shared/components/layout/Header', () => ({ Header: () => <div /> }));
vi.mock('@/features/site/components/SiteFooter', () => ({ SiteFooter: () => <div /> }));
vi.mock('react', async (load) => ({
  ...(await load<ReactModule>()),
  ViewTransition: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

import ProjectsFeaturePage from './page';

describe('the public page about projects', () => {
  it('draws every step of a project with its picture', () => {
    render(<ProjectsFeaturePage />);

    const steps = within(screen.getByRole('list', { name: 'Project lifecycle' })).getAllByRole(
      'listitem',
    );
    expect(steps).toHaveLength(3);
    for (const step of steps) expect(step.querySelector('svg')).not.toBeNull();
  });
});
