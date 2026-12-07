import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@shared/components/layout/Header', () => ({ Header: () => null }));
vi.mock('@/features/marketing/components/MarketingFooter', () => ({
  MarketingFooter: () => null,
}));
vi.mock('@/features/marketing/components/Reveal', () => ({
  Reveal: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

import { ENTERPRISE_SSO_COMING_SOON_LABEL } from '@agiworkforce/types';
import BusinessPage from './page';

describe('BusinessPage', () => {
  it('renders exactly one visible page-level heading in the hero', () => {
    render(<BusinessPage />);

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toBeVisible();
    expect(headings[0]?.textContent?.trim()).toBeTruthy();
  });

  it('labels single sign-on Coming soon instead of presenting it as built', () => {
    const { container } = render(<BusinessPage />);
    const text = container.textContent ?? '';

    expect(text).toContain(`Single sign-on is ${ENTERPRISE_SSO_COMING_SOON_LABEL}`);
    expect(text).not.toMatch(/Single sign-on, SCIM directory provisioning/u);
    expect(text).not.toMatch(/Security review, single sign-on/u);
  });
});
