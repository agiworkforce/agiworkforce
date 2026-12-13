/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { Modal, NativeModules, StyleSheet, View } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';

// Wide enough to pin the sidebar, so a header beside it gets no leading inset.
let mockWindowWidth = 1366;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWindowWidth, height: 1024, scale: 2, fontScale: 1 }),
}));

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  return new Proxy({}, { get: () => (props: Record<string, unknown>) => <RN.View {...props} /> });
});

jest.mock('@/src/ui/theme', () => {
  const actual = jest.requireActual('@/src/ui/theme/tokens');
  return { ...actual, cardRadius: 12, useThemeColors: () => actual.lightColors };
});

jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@react-native-community/slider', () => () => null);
const mockReadGeneratedImageBase64 = jest.fn();
jest.mock('@/services/fileCreation', () => ({
  readGeneratedImageBase64: (...args: unknown[]) => mockReadGeneratedImageBase64(...args),
}));

import { ScreenHeader } from '@/src/shared/components/cloud-screen';
import { PasskeysSection } from '@/src/features/settings/account-security/PasskeysSection';
import { ImageAreaEditor } from '@/src/features/image/components/ImageAreaEditor';
import { ImageChangeSheet } from '@/src/features/image/components/ImageChangeSheet';
import { useSettingsStore } from '@/stores/settingsStore';
import { resetWindowControlsInsetForTests } from '@/src/platform/windowControls';

const LEADING = 74;
const TRAILING = 40;
const originalModule = NativeModules.AGIWindowControls;

function flat(node: ReactTestInstance): Record<string, unknown> {
  return StyleSheet.flatten(node.props.style) as Record<string, unknown>;
}

function headerRowOf(backButton: ReactTestInstance): ReactTestInstance {
  let node: ReactTestInstance | null = backButton.parent;
  while (node && flat(node).flexDirection !== 'row') node = node.parent;
  if (!node) throw new Error('no header row above the back button');
  return node;
}

beforeEach(() => {
  resetWindowControlsInsetForTests();
  NativeModules.AGIWindowControls = {
    getInsets: jest.fn().mockResolvedValue({ top: 0, leading: LEADING, trailing: 0 }),
  };
  act(() => useSettingsStore.setState({ sidebarCollapsed: false }));
  mockWindowWidth = 1366;
});

afterAll(() => {
  NativeModules.AGIWindowControls = originalModule;
  resetWindowControlsInsetForTests();
});

async function insetsRead() {
  await waitFor(() =>
    expect(NativeModules.AGIWindowControls.getInsets as jest.Mock).toHaveBeenCalled(),
  );
  await act(async () => {});
}

describe('a header beside the pinned sidebar', () => {
  it('leaves the leading edge to the sidebar', async () => {
    const screen = render(<ScreenHeader title="Settings" onBack={jest.fn()} />);
    await insetsRead();

    expect(flat(headerRowOf(screen.getByLabelText('Go back'))).paddingStart).toBeUndefined();
  });
});

describe('a full-window modal on an iPad with the sidebar pinned', () => {
  it('moves the ScreenHeader back button clear of the window controls', async () => {
    const screen = render(<ScreenHeader title="Passkeys" onBack={jest.fn()} coversWindow />);

    await waitFor(() =>
      expect(flat(headerRowOf(screen.getByLabelText('Go back')))).toMatchObject({
        paddingStart: 8 + LEADING,
      }),
    );
  });

  it('moves the Passkeys back button clear of the window controls in a compact window', async () => {
    mockWindowWidth = 700;
    const screen = render(
      <PasskeysSection
        keys={{ state: 'listed', items: [] }}
        webKeys={[]}
        open
        onOpenChange={jest.fn()}
        ownerId="person-a"
        withStepUp={jest.fn()}
        stepUpModal={<View />}
        onRetry={jest.fn()}
        onChanged={jest.fn()}
        onOpenWeb={jest.fn()}
      />,
    );

    await waitFor(() =>
      expect(flat(headerRowOf(screen.getByLabelText('Go back')))).toMatchObject({
        paddingStart: 8 + LEADING,
      }),
    );
  });

  it('shows Passkeys as a page sheet, not a full-window cover, in a regular-width window', async () => {
    const screen = render(
      <PasskeysSection
        keys={{ state: 'listed', items: [] }}
        webKeys={[]}
        open
        onOpenChange={jest.fn()}
        ownerId="person-a"
        withStepUp={jest.fn()}
        stepUpModal={<View />}
        onRetry={jest.fn()}
        onChanged={jest.fn()}
        onOpenWeb={jest.fn()}
      />,
    );
    await insetsRead();

    const modal = screen.UNSAFE_getByType(Modal);
    expect(modal.props.presentationStyle).toBe('pageSheet');
    expect(modal.props.allowSwipeDismissal).toBe(true);
    expect(flat(headerRowOf(screen.getByLabelText('Go back'))).paddingStart).toBeUndefined();
  });

  it('keeps the Passkeys sheet header free of Show sidebar and window insets with the sidebar hidden', async () => {
    act(() => useSettingsStore.setState({ sidebarCollapsed: true }));
    const screen = render(
      <PasskeysSection
        keys={{ state: 'listed', items: [] }}
        webKeys={[]}
        open
        onOpenChange={jest.fn()}
        ownerId="person-a"
        withStepUp={jest.fn()}
        stepUpModal={<View />}
        onRetry={jest.fn()}
        onChanged={jest.fn()}
        onOpenWeb={jest.fn()}
      />,
    );
    await insetsRead();

    expect(screen.UNSAFE_getByType(Modal).props.presentationStyle).toBe('pageSheet');
    expect(screen.queryByTestId('screen-header-show-sidebar')).toBeNull();
    expect(flat(headerRowOf(screen.getByLabelText('Go back'))).paddingStart).toBeUndefined();
  });

  it('moves the image area editor Cancel button clear of the window controls', async () => {
    mockReadGeneratedImageBase64.mockReturnValue(new Promise(() => undefined));
    const screen = render(
      <ImageAreaEditor
        imagePath="/api/files/22222222-2222-4222-8222-222222222222"
        visible
        onCancel={jest.fn()}
        onSubmit={jest.fn()}
      />,
    );

    await waitFor(() =>
      expect(flat(screen.getByTestId('image-area-editor.header'))).toMatchObject({
        paddingStart: 8 + LEADING,
      }),
    );
  });

  it('draws the image area editor header as before when the window shows no controls', async () => {
    NativeModules.AGIWindowControls = undefined;
    mockReadGeneratedImageBase64.mockReturnValue(new Promise(() => undefined));
    const screen = render(
      <ImageAreaEditor
        imagePath="/api/files/22222222-2222-4222-8222-222222222222"
        visible
        onCancel={jest.fn()}
        onSubmit={jest.fn()}
      />,
    );

    const header = flat(screen.getByTestId('image-area-editor.header'));
    expect(header.paddingHorizontal).toBe(8);
    expect(header.paddingStart).toBeUndefined();
  });

  it('moves the image change sheet Cancel button clear of the window controls', async () => {
    const screen = render(
      <ImageChangeSheet
        imagePath="/api/files/33333333-3333-4333-8333-333333333333"
        onCancel={jest.fn()}
        onSubmit={jest.fn()}
      />,
    );

    await waitFor(() =>
      expect(flat(headerRowOf(screen.getByLabelText('Cancel change')))).toMatchObject({
        paddingStart: 8 + LEADING,
      }),
    );
    expect(screen.getByTestId('image-change-sheet.header')).toBe(
      headerRowOf(screen.getByLabelText('Cancel change')),
    );
  });

  it.each([
    [
      'image area editor',
      'image-area-editor.header',
      () => {
        mockReadGeneratedImageBase64.mockReturnValue(new Promise(() => undefined));
        return (
          <ImageAreaEditor
            imagePath="/api/files/22222222-2222-4222-8222-222222222222"
            visible
            onCancel={jest.fn()}
            onSubmit={jest.fn()}
          />
        );
      },
    ],
    [
      'image change sheet',
      'image-change-sheet.header',
      () => (
        <ImageChangeSheet
          imagePath="/api/files/33333333-3333-4333-8333-333333333333"
          onCancel={jest.fn()}
          onSubmit={jest.fn()}
        />
      ),
    ],
  ] as const)(
    'keeps the %s header clear of window controls at the trailing edge',
    async (_name, headerTestId, element) => {
      NativeModules.AGIWindowControls = {
        getInsets: jest.fn().mockResolvedValue({ top: 0, leading: 0, trailing: TRAILING }),
      };
      const screen = render(element());

      await waitFor(() =>
        expect(flat(screen.getByTestId(headerTestId))).toMatchObject({
          paddingEnd: 8 + TRAILING,
        }),
      );
      expect(flat(screen.getByTestId(headerTestId)).paddingStart).toBeUndefined();
    },
  );

  it('draws the image change sheet header as before when the window shows no controls', async () => {
    NativeModules.AGIWindowControls = undefined;
    const screen = render(
      <ImageChangeSheet
        imagePath="/api/files/33333333-3333-4333-8333-333333333333"
        onCancel={jest.fn()}
        onSubmit={jest.fn()}
      />,
    );
    await act(async () => {});

    const header = flat(screen.getByTestId('image-change-sheet.header'));
    expect(header.paddingHorizontal).toBe(8);
    expect(header.paddingStart).toBeUndefined();
    expect(header.paddingEnd).toBeUndefined();
  });
});
