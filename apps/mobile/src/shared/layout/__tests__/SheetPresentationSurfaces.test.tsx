/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { Dimensions, Modal, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { render } from '@testing-library/react-native';

let mockWindow = { width: 393, height: 852 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ ...mockWindow, scale: 2, fontScale: 1 }),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }),
}));

jest.mock('lucide-react-native', () => {
  const { View } = require('react-native');
  const Icon = (props: Record<string, unknown>) => <View {...props} />;
  return new Proxy({}, { get: (_target, name) => (name === '__esModule' ? true : Icon) });
});

jest.mock('@/lib/mmkv', () => ({
  whenMmkvReady: jest.fn((callback: () => void) => callback()),
  rehydrateWhenMmkvReady: jest.fn(),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
  storage: {
    getString: jest.fn().mockReturnValue(undefined),
    getNumber: jest.fn().mockReturnValue(undefined),
    set: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock('@/lib/safeOpenURL', () => ({
  openInAppBrowser: jest.fn().mockResolvedValue(true),
  openUntrustedUrlInAppBrowser: jest.fn().mockResolvedValue(true),
  isAllowedExternalUrl: () => true,
}));

jest.mock('@/services/connectors', () => ({
  fetchConnectorCredentialStatus: jest.fn(() => new Promise(() => undefined)),
  saveConnectorApiKey: jest.fn(),
}));

import { ActionMenuSheet } from '@/src/features/conversation-actions';
import {
  LibraryFeaturePromoSheet,
  useLibraryPromoStore,
} from '@/src/features/library/LibraryFeaturePromoSheet';
import { FORM_COLUMN_MAX_WIDTH, READING_COLUMN_MAX_WIDTH } from '../contentColumn';
import {
  FORM_SHEET_MAX_HEIGHT_FRACTION,
  FORM_SHEET_MAX_WIDTH,
  MENU_CARD_MAX_WIDTH,
} from '../sheetPresentation';
import { sheetRadius } from '@/src/ui/theme/tokens';
import { TraitLevelSheet } from '@/src/features/settings/personalization/TraitLevelSheet';
import { AddMemorySheet } from '@/src/features/settings/components/AddMemorySheet';
import { ConnectorApiKeySheet } from '@/src/features/settings/cloud-connectors/ConnectorApiKeySheet';

const IPAD_PRO_13_LANDSCAPE = { width: 1376, height: 1032 };
const IPHONE_15_PRO = { width: 393, height: 852 };

const realDimensionsGet = Dimensions.get.bind(Dimensions);
let screenSpy: jest.SpyInstance | null = null;

function onDevice(window: { width: number; height: number }, screen = window) {
  mockWindow = window;
  screenSpy?.mockRestore();
  screenSpy = jest
    .spyOn(Dimensions, 'get')
    .mockImplementation((dim) =>
      dim === 'screen' ? { ...screen, scale: 2, fontScale: 1 } : realDimensionsGet(dim),
    );
}

afterEach(() => {
  screenSpy?.mockRestore();
  screenSpy = null;
});

function styleOf(node: { props: { style?: unknown } }): Record<string, unknown> {
  return { ...StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) };
}

const menu = {
  visible: true,
  title: 'Launch checklist',
  close: jest.fn(),
  actions: [
    { key: 'rename', label: 'Rename', run: jest.fn() },
    { key: 'delete', label: 'Delete', destructive: true, run: jest.fn() },
  ],
};

describe('chat action menu', () => {
  it('stays a bottom sheet on an iPhone', () => {
    onDevice(IPHONE_15_PRO);
    const view = render(<ActionMenuSheet menu={menu} />);

    expect(view.UNSAFE_getByType(Modal).props.animationType).toBe('slide');
    expect(styleOf(view.getByLabelText('Dismiss chat actions')).justifyContent).toBe('flex-end');
    expect(styleOf(view.getByTestId('chat-actions-sheet'))).toMatchObject({
      maxWidth: READING_COLUMN_MAX_WIDTH,
      borderTopLeftRadius: 20,
      paddingBottom: 8 + 34,
    });
  });

  it('is a compact card centred over the whole window on an iPad', () => {
    onDevice(IPAD_PRO_13_LANDSCAPE);
    const view = render(<ActionMenuSheet menu={menu} />);

    expect(view.UNSAFE_getByType(Modal).props.animationType).toBe('fade');
    expect(styleOf(view.getByLabelText('Dismiss chat actions'))).toMatchObject({
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    });
    const card = styleOf(view.getByTestId('chat-actions-sheet'));
    expect(card).toMatchObject({ width: MENU_CARD_MAX_WIDTH, borderRadius: 20 });
    expect(card.width).toBe(FORM_COLUMN_MAX_WIDTH);
    expect(card.paddingBottom).toBeUndefined();
  });
});

describe('settings level picker', () => {
  const trait = { key: 'warmth', label: 'Warmth' } as const;

  it('stays the bottom sheet it always was on an iPhone', () => {
    onDevice(IPHONE_15_PRO);
    const view = render(
      <TraitLevelSheet trait={trait} level="default" onSelect={jest.fn()} onClose={jest.fn()} />,
    );

    expect(styleOf(view.getByTestId('trait-level-backdrop')).justifyContent).toBe('flex-end');
    expect(styleOf(view.getByTestId('trait-level-panel')).maxWidth).toBe(READING_COLUMN_MAX_WIDTH);
    const surface = styleOf(view.getByTestId('trait-level-surface'));
    expect(surface).toMatchObject({ borderTopLeftRadius: 20, borderTopRightRadius: 20 });
    expect(surface.borderRadius).toBeUndefined();
    expect(view.UNSAFE_getByType(Modal).props.supportedOrientations).toBeUndefined();
  });

  it('is a menu-width card centred over the whole window on an iPad', () => {
    onDevice(IPAD_PRO_13_LANDSCAPE);
    const view = render(
      <TraitLevelSheet trait={trait} level="default" onSelect={jest.fn()} onClose={jest.fn()} />,
    );

    expect(styleOf(view.getByTestId('trait-level-backdrop'))).toMatchObject({
      alignItems: 'center',
      justifyContent: 'center',
    });
    expect(styleOf(view.getByTestId('trait-level-panel'))).toMatchObject({
      width: MENU_CARD_MAX_WIDTH,
    });
    expect(styleOf(view.getByTestId('trait-level-surface'))).toMatchObject({
      borderRadius: 20,
      maxHeight: Math.round(IPAD_PRO_13_LANDSCAPE.height * FORM_SHEET_MAX_HEIGHT_FRACTION),
    });
    expect(view.UNSAFE_getByType(Modal).props.supportedOrientations).toEqual([
      'portrait',
      'landscape',
    ]);
  });
});

describe('settings text-entry sheets', () => {
  const memory = (
    <AddMemorySheet
      open
      editingMemory={null}
      onClose={jest.fn()}
      onSave={jest.fn().mockResolvedValue(null)}
      onUpdate={jest.fn().mockResolvedValue(null)}
    />
  );
  const connector = (
    <ConnectorApiKeySheet
      credentialsPath="/api/connectors/fixture/credentials"
      connectorName="Fixture"
      onClose={jest.fn()}
      onConnected={jest.fn()}
    />
  );

  it('keep their bottom sheets, grabber included, on an iPhone', () => {
    onDevice(IPHONE_15_PRO);
    const memoryView = render(memory);
    expect(styleOf(memoryView.getByTestId('add-memory-backdrop')).justifyContent).toBe('flex-end');
    expect(styleOf(memoryView.getByTestId('add-memory-surface'))).toMatchObject({
      maxWidth: READING_COLUMN_MAX_WIDTH,
      borderTopLeftRadius: 18,
      paddingTop: 10,
    });
    expect(memoryView.getByTestId('add-memory-grabber')).toBeTruthy();
    memoryView.unmount();

    const connectorView = render(connector);
    expect(styleOf(connectorView.getByTestId('connector-key-surface'))).toMatchObject({
      maxWidth: READING_COLUMN_MAX_WIDTH,
      borderTopLeftRadius: 20,
      paddingBottom: 20 + 34,
    });
    expect(connectorView.UNSAFE_getByType(Modal).props.animationType).toBe('slide');
  });

  it('are form-sheet cards with no grabber over the whole window on an iPad', () => {
    onDevice(IPAD_PRO_13_LANDSCAPE);
    const memoryView = render(memory);
    expect(styleOf(memoryView.getByTestId('add-memory-backdrop'))).toMatchObject({
      alignItems: 'center',
      justifyContent: 'center',
    });
    expect(styleOf(memoryView.getByTestId('add-memory-surface'))).toMatchObject({
      width: FORM_SHEET_MAX_WIDTH,
      borderRadius: 18,
    });
    expect(memoryView.queryByTestId('add-memory-grabber')).toBeNull();
    memoryView.unmount();

    const connectorView = render(connector);
    expect(styleOf(connectorView.getByTestId('connector-key-surface'))).toMatchObject({
      width: FORM_SHEET_MAX_WIDTH,
      borderRadius: 20,
      paddingBottom: 20,
    });
    expect(connectorView.UNSAFE_getByType(Modal).props.animationType).toBe('fade');
  });
});

describe('Library first-visit tip', () => {
  beforeEach(() => {
    useLibraryPromoStore.setState({ hydrated: true, seen: false });
  });

  it('stays a bottom sheet on an iPhone', () => {
    onDevice(IPHONE_15_PRO);
    const view = render(<LibraryFeaturePromoSheet />);

    expect(styleOf(view.getByTestId('library-promo-sheet'))).toMatchObject({
      maxWidth: READING_COLUMN_MAX_WIDTH,
      borderTopLeftRadius: 28,
    });
    expect(styleOf(view.getByLabelText('Learn more')).maxWidth).toBeUndefined();
  });

  it('is a centred card with a form-width button on an iPad', () => {
    onDevice(IPAD_PRO_13_LANDSCAPE);
    const view = render(<LibraryFeaturePromoSheet />);

    expect(styleOf(view.getByTestId('library-promo-sheet'))).toMatchObject({
      width: FORM_SHEET_MAX_WIDTH,
      borderRadius: sheetRadius,
    });
    expect(styleOf(view.getByLabelText('Learn more'))).toMatchObject({
      maxWidth: FORM_COLUMN_MAX_WIDTH,
      alignSelf: 'center',
    });
  });
});
