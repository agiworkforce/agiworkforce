import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';

vi.mock('@shared/components/layout/Header', () => ({ Header: () => null }));
vi.mock('@/features/marketing/components/MarketingFooter', () => ({
  MarketingFooter: () => null,
}));

import AccessibilityPage from './page';
import { formatDaysAgoLabel } from '@agiworkforce/utils/format';

describe('AccessibilityPage', () => {
  it('states when the page was last updated', () => {
    render(<AccessibilityPage />);

    const updated = document.querySelector(`time[datetime="${POLICY_LAST_UPDATED.accessibility}"]`);
    expect(updated).toHaveTextContent(formatDaysAgoLabel(POLICY_LAST_UPDATED.accessibility));
    expect(updated?.parentElement?.textContent).toContain('Last updated: ');
  });
});
