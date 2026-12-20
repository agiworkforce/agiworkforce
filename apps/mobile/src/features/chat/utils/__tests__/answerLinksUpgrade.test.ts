let mockPurchases = true;
jest.mock('@/src/features/billing/nativePurchaseAvailability', () => ({
  get NATIVE_PURCHASES_AVAILABLE() {
    return mockPurchases;
  },
}));

import { UPGRADE_ROUTE } from '@agiworkforce/types';
import { resolveAnswerLink } from '../answerLinks';

const UPGRADE_SCREEN = '/(app)/settings/cloud-billing';

describe('the Upgrade link in a reply', () => {
  it('names the upgrade page the server writes', () => {
    expect(UPGRADE_ROUTE).toBe('/upgrade');
  });

  describe('in a build that sells plans', () => {
    beforeEach(() => {
      mockPurchases = true;
    });

    it.each([UPGRADE_ROUTE, `${UPGRADE_ROUTE}/`, `${UPGRADE_ROUTE}?from=chat`])(
      'opens the app Upgrade screen for %s',
      (href) => {
        expect(resolveAnswerLink(href)).toEqual({ kind: 'route', route: UPGRADE_SCREEN });
      },
    );

    it('opens the same screen for the product site address, not the web page', () => {
      expect(resolveAnswerLink(`https://agiworkforce.com${UPGRADE_ROUTE}`)).toEqual({
        kind: 'route',
        route: UPGRADE_SCREEN,
      });
    });

    it('does not take a longer path for the upgrade page', () => {
      expect(resolveAnswerLink('/upgrade/other')).toEqual({ kind: 'plain' });
      expect(resolveAnswerLink('https://example.com/upgrade').kind).toBe('web');
    });
  });

  describe('in a build that sells nothing', () => {
    beforeEach(() => {
      mockPurchases = false;
    });

    it.each([UPGRADE_ROUTE, `https://agiworkforce.com${UPGRADE_ROUTE}`])(
      'stays plain text for %s and never opens the web upgrade page',
      (href) => {
        expect(resolveAnswerLink(href)).toEqual({ kind: 'plain' });
      },
    );
  });
});
