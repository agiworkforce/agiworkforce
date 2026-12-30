import { StyleSheet } from 'react-native';
import { render, fireEvent, within } from '@testing-library/react-native';

const mockOpenInAppBrowser = jest.fn().mockResolvedValue(true);
jest.mock('@/lib/safeOpenURL', () => ({
  openInAppBrowser: (...args: unknown[]) => mockOpenInAppBrowser(...args),
  isAllowedExternalUrl: () => true,
}));

import { FirstRunDisclosure } from '@/src/features/onboarding/components/FirstRunDisclosure';
import {
  CHINESE_HQ_PROVIDER_IDS,
  SHORT_DISCLOSURE_DETAILS_LABEL,
  SHORT_DISCLOSURE_SUMMARY,
  chineseHqProviderDisplayName,
  composeShortFirstRunDisclosure,
} from '@agiworkforce/compliance';
import { webContentPageUrl } from '@/src/platform/webContentPage';

const copy = composeShortFirstRunDisclosure({
  surface: 'mobile',
  offersManagedCloud: false,
  thirdPartyAiProviders: [],
});

function renderDisclosure() {
  return render(<FirstRunDisclosure copy={copy} />);
}

describe('the first-use notice on the welcome screen', () => {
  beforeEach(() => {
    mockOpenInAppBrowser.mockClear();
  });

  function openDetails(screen: ReturnType<typeof renderDisclosure>) {
    fireEvent.press(screen.getByTestId('disclosure-details-toggle'));
    return screen;
  }

  it('says once, without a tap, that this is an AI that can make mistakes', () => {
    const { getByText, getAllByText, queryByText } = renderDisclosure();
    expect(getByText(SHORT_DISCLOSURE_SUMMARY)).toBeTruthy();
    expect(getAllByText(/make mistakes/)).toHaveLength(1);
    expect(queryByText(copy.article50_1)).toBeNull();
  });

  it('keeps the statute and its source under their label, one tap away', () => {
    const { getByTestId } = openDetails(renderDisclosure());
    const legal = within(getByTestId('disclosure-legal-detail'));
    expect(legal.getByText(SHORT_DISCLOSURE_DETAILS_LABEL)).toBeTruthy();
    expect(legal.getByText(copy.article50_1)).toBeTruthy();
    expect(legal.getByText(copy.sourceUrl)).toBeTruthy();
  });

  it('keeps one label on the control and reports whether it is open', () => {
    const { getByTestId } = renderDisclosure();
    expect(getByTestId('disclosure-details-toggle').props.accessibilityState).toEqual(
      expect.objectContaining({ expanded: false }),
    );
    fireEvent.press(getByTestId('disclosure-details-toggle'));
    expect(getByTestId('disclosure-details-toggle').props.accessibilityState).toEqual(
      expect.objectContaining({ expanded: true }),
    );
    expect(getByTestId('disclosure-details-toggle')).toHaveTextContent('Your data and this notice');
  });

  it('names what each mode keeps and what the Cloud path uploads', () => {
    const { getByTestId } = openDetails(renderDisclosure());
    const notices = within(getByTestId('hero-notices'));
    for (const phrase of [
      /stay on this device, encrypted/,
      /Your name, email, messages, photos, files and a device ID go to AGI Cloud and the AI provider\./,
      /Your name, email, messages, photos, files and a device ID go to AGI Cloud and the AI provider\./,
      /Your name, email, messages, photos, files and a device ID go to AGI Cloud and the AI provider\./,
      /model provider/,
      /track you across other apps/,
    ]) {
      expect(notices.getByText(phrase)).toBeTruthy();
    }
  });

  it('offers no China-headquartered provider on first run', () => {
    const { queryByText, queryByRole } = openDetails(renderDisclosure());
    for (const id of CHINESE_HQ_PROVIDER_IDS) {
      expect(queryByText(chineseHqProviderDisplayName(id))).toBeNull();
    }
    expect(queryByRole('switch')).toBeNull();
  });

  it('opens the Terms, the Privacy Policy and the India DPDP notice on the configured site', () => {
    const { getByTestId } = openDetails(renderDisclosure());
    fireEvent.press(getByTestId('hero-terms-link'));
    fireEvent.press(getByTestId('hero-privacy-link'));
    fireEvent.press(getByTestId('disclosure-dpdp-notice-link'));
    expect(mockOpenInAppBrowser.mock.calls.map(([url]) => url)).toEqual([
      webContentPageUrl('/terms'),
      webContentPageUrl('/privacy'),
      webContentPageUrl('/privacy/india'),
    ]);
  });

  it('underlines every link', () => {
    const { getByText } = openDetails(renderDisclosure());
    for (const label of ['Terms of Use', 'Privacy Policy', 'India DPDP notice']) {
      expect(StyleSheet.flatten(getByText(label).props.style).textDecorationLine).toBe('underline');
    }
  });
});
