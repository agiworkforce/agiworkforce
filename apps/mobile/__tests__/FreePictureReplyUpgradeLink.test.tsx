import { Alert, View } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { billingPlanCapabilityPartOfLine, UPGRADE_ROUTE } from '@agiworkforce/types';

let mockPurchases = true;
jest.mock('@/src/features/billing/nativePurchaseAvailability', () => ({
  get NATIVE_PURCHASES_AVAILABLE() {
    return mockPurchases;
  },
}));

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  router: { push: (...args: unknown[]) => mockPush(...args) },
}));

const mockOpenBrowserAsync = jest.fn();
jest.mock('expo-web-browser', () => ({
  openBrowserAsync: (...args: unknown[]) => mockOpenBrowserAsync(...args),
}));
const mockLinkingOpenURL = jest.fn();
jest.mock('expo-linking', () => ({
  openURL: (...args: unknown[]) => mockLinkingOpenURL(...args),
}));
jest.mock('../src/features/chat/components/MathBlock', () => ({ MathBlock: () => null }));

import { renderMarkdownContent } from '../src/features/chat/components/MessageContentRenderer';
import { lightColors } from '../src/ui/theme';

// The line the server opens a reply with on a plan without image generation
// (plan-locked-request.ts, imageGenerationPlanLine).
const REPLY_LINE = `${billingPlanCapabilityPartOfLine('image_generation')} [Upgrade](${UPGRADE_ROUTE})`;

beforeEach(() => {
  mockPush.mockReset();
  mockOpenBrowserAsync.mockReset().mockResolvedValue({ type: 'dismiss' });
  mockLinkingOpenURL.mockReset().mockResolvedValue(undefined);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('the Upgrade link in the reply to a picture request on Free', () => {
  it('opens the app Upgrade screen, never a web page, in a build that sells plans', () => {
    mockPurchases = true;
    const screen = render(<View>{renderMarkdownContent(REPLY_LINE, lightColors)}</View>);

    fireEvent.press(screen.getByText('Upgrade'));

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/cloud-billing');
    expect(mockOpenBrowserAsync).not.toHaveBeenCalled();
    expect(mockLinkingOpenURL).not.toHaveBeenCalled();
  });

  it('is plain text and opens nothing in a build that sells nothing', () => {
    mockPurchases = false;
    const screen = render(<View>{renderMarkdownContent(REPLY_LINE, lightColors)}</View>);

    fireEvent.press(screen.getByText('Upgrade'));

    expect(mockPush).not.toHaveBeenCalled();
    expect(mockOpenBrowserAsync).not.toHaveBeenCalled();
    expect(mockLinkingOpenURL).not.toHaveBeenCalled();
  });
});
