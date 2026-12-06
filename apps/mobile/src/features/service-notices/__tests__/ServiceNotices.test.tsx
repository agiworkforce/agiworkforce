jest.mock('@/services/api', () => ({ api: { get: jest.fn() } }));
jest.mock('@/lib/safeOpenURL', () => ({
  openUntrustedUrlInAppBrowser: jest.fn().mockResolvedValue(true),
}));

import React from 'react';
import { AppState, StyleSheet } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { api } from '@/services/api';
import { openUntrustedUrlInAppBrowser } from '@/lib/safeOpenURL';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { ServiceNoticesBanner } from '@/src/features/service-notices/ServiceNoticesBanner';

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};
const INITIAL_APP_STATE = AppState.currentState;

const NOTICE_RESPONSE = {
  notices: [
    {
      id: 'maintenance:2026-10-20T02:00:00.000Z',
      kind: 'maintenance',
      tone: 'info',
      scope: 'product',
      message: 'Planned maintenance from Oct 20 to Oct 20.',
      href: '/maintenance',
      linkLabel: 'Details',
    },
  ],
};

function renderBanner() {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ServiceNoticesBanner />
    </SafeAreaProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  AppState.currentState = 'active';
  useChatAppModeStore.setState({ appMode: 'cloud' });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  AppState.currentState = INITIAL_APP_STATE;
});

describe('ServiceNoticesBanner', () => {
  it('shows an incident or maintenance notice, links to it, and can be dismissed', async () => {
    (api.get as jest.Mock).mockResolvedValue(NOTICE_RESPONSE);
    renderBanner();

    expect(await screen.findByText('Planned maintenance from Oct 20 to Oct 20.')).toBeTruthy();
    expect(screen.getByRole('alert')).toHaveTextContent(NOTICE_RESPONSE.notices[0]!.message);
    const layout = StyleSheet.flatten(screen.getByTestId('service-notice-container').props.style);
    expect(layout).toMatchObject({ paddingTop: METRICS.insets.top + 8 });
    expect(layout.position).toBeUndefined();
    expect(api.get).toHaveBeenCalledWith('/api/status/notices', expect.anything());
    fireEvent.press(screen.getByText('Details'));
    expect(openUntrustedUrlInAppBrowser).toHaveBeenCalledWith(
      expect.stringMatching(/\/maintenance\?from=mobile$/),
    );
    fireEvent.press(screen.getByLabelText('Dismiss this notice'));
    expect(screen.queryByTestId('service-notice')).toBeNull();
  });

  // mobile/VQ-11: a boxed card with an icon and an outlined button took two lines on a Pro and
  // three on an iPhone SE. The notice is one line and its link is plain text.
  it('draws one line with a plain link, no box and no icon', async () => {
    (api.get as jest.Mock).mockResolvedValue(NOTICE_RESPONSE);
    renderBanner();

    const message = await screen.findByText(NOTICE_RESPONSE.notices[0]!.message);
    expect(message.props.numberOfLines).toBe(1);
    const banner = StyleSheet.flatten(screen.getByTestId('service-notice').props.style);
    expect(banner.borderWidth).toBeUndefined();
    expect(screen.getByRole('link', { name: 'Details' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Details' })).toBeNull();
  });

  it.each(['background', 'inactive'] as const)(
    'skips refresh while %s and fetches when the app becomes active',
    async (state) => {
      jest.useFakeTimers();
      AppState.currentState = state;
      const subscription = jest.spyOn(AppState, 'addEventListener');
      jest.mocked(api.get).mockResolvedValue(NOTICE_RESPONSE);
      renderBanner();

      jest.runOnlyPendingTimers();
      expect(api.get).not.toHaveBeenCalled();
      expect(screen.queryByTestId('service-notice')).toBeNull();

      const listener = subscription.mock.calls.find(([event]) => event === 'change')?.[1];
      expect(listener).toBeDefined();
      AppState.currentState = 'active';
      listener?.('active');

      expect(await screen.findByText(NOTICE_RESPONSE.notices[0]!.message)).toBeTruthy();
      expect(api.get).toHaveBeenCalledTimes(1);
    },
  );

  it('shows no billing notice in a build that sells nothing in the app', async () => {
    jest.mocked(api.get).mockResolvedValue({
      notices: [
        {
          id: 'incident:billing',
          kind: 'incident',
          tone: 'warning',
          scope: 'billing',
          message:
            'Billing is having a problem right now, so upgrades and billing changes may not go through. We are working on it.',
          href: '/status',
          linkLabel: 'Status',
        },
        NOTICE_RESPONSE.notices[0]!,
      ],
    });
    renderBanner();

    expect(await screen.findByText(NOTICE_RESPONSE.notices[0]!.message)).toBeTruthy();
    expect(screen.queryByText(/Billing is having a problem/)).toBeNull();
    expect(screen.queryByText('Status')).toBeNull();
  });

  it('does not reach the cloud in Local Mode', async () => {
    useChatAppModeStore.setState({ appMode: 'local' });
    renderBanner();
    await waitFor(() => expect(screen.queryByTestId('service-notice')).toBeNull());
    expect(api.get).not.toHaveBeenCalled();
  });
});
