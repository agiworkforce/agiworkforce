import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import TermsPage from '../page';

vi.mock('@shared/components/layout/Header', () => ({ Header: () => null }));
vi.mock('@/features/marketing/components/MarketingFooter', () => ({
  MarketingFooter: () => null,
}));
vi.mock('@shared/components/legal/PolicyContents', () => ({ PolicyContents: () => null }));
vi.mock('@shared/components/legal/PolicyVersionsLink', () => ({
  PolicyVersionsLink: () => null,
}));

describe('terms purchased credits (owner decision 2026-12-02)', () => {
  it('states the web and store lifetimes and the reminders from the billing rule', () => {
    render(<TermsPage />);

    const paragraph = screen.getByText('Purchased credits.').closest('p');

    expect(paragraph?.textContent?.replace(/\s+/gu, ' ')).toBe(
      'Purchased credits. Credits you buy on the web expire 12 months after purchase, or 6 months after purchase when bought in Japan. Credits you buy through the App Store or Google Play do not expire. Before credits bought on the web expire, you get a reminder 30 days ahead, or 7 days ahead for credits bought in Japan. Expired credits can no longer be used.',
    );
  });
});
