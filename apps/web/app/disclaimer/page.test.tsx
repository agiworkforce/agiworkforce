import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';

vi.mock('@shared/components/layout/Header', () => ({ Header: () => null }));
vi.mock('@/features/marketing/components/MarketingFooter', () => ({
  MarketingFooter: () => null,
}));

import DisclaimerPage from './page';
import { formatDaysAgoLabel } from '@agiworkforce/utils/format';

describe('DisclaimerPage', () => {
  it('states when the page was last updated', () => {
    render(<DisclaimerPage />);

    const updated = document.querySelector(`time[datetime="${POLICY_LAST_UPDATED.disclaimer}"]`);
    expect(updated).toHaveTextContent(formatDaysAgoLabel(POLICY_LAST_UPDATED.disclaimer));
    expect(updated?.parentElement?.textContent).toContain('Last updated: ');
  });
});
