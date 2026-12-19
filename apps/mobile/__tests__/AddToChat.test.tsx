/* eslint-disable @typescript-eslint/no-require-imports */

import React from 'react';
import { Dimensions, Modal, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';

let mockWindowWidth = 750;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWindowWidth, height: 1334, scale: 2, fontScale: 1 }),
}));

const mockVideoSlot: { modelId: string | undefined } = { modelId: undefined };

jest.mock('@/src/features/billing/nativePurchaseAvailability', () => {
  const actual = jest.requireActual('@/src/features/billing/nativePurchaseAvailability');
  const override: { value: boolean | null } = { value: null };
  return {
    override,
    get NATIVE_PURCHASES_AVAILABLE() {
      return override.value ?? actual.NATIVE_PURCHASES_AVAILABLE;
    },
  };
});
const mockNativePurchases = jest.requireMock<{ override: { value: boolean | null } }>(
  '@/src/features/billing/nativePurchaseAvailability',
).override;

jest.mock('@agiworkforce/types', () =>
  jest
    .requireActual('../test-utils/videoSlotMock')
    .withVideoGenerationSlot(
      jest.requireActual('@agiworkforce/types'),
      () => mockVideoSlot.modelId,
    ),
);

const mockFetchConnectorDirectory = jest.fn();
jest.mock('@/services/connectors', () => ({
  fetchConnectorDirectory: () => mockFetchConnectorDirectory(),
}));

jest.mock('@/src/features/library/libraryClient', () => ({ fetchLibraryPage: jest.fn() }));

const mockSheetMethods = {
  snapToIndex: jest.fn(),
  snapToPosition: jest.fn(),
  expand: jest.fn(),
  collapse: jest.fn(),
  close: jest.fn(),
  forceClose: jest.fn(),
};

jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const { View } = require('react-native');

  const BottomSheet = React.forwardRef(
    (
      {
        children,
        index,
        onChange,
        onAnimate,
        onClose,
        style,
        backdropComponent: Backdrop,
      }: {
        children: React.ReactNode;
        index?: number;
        style?: unknown;
        onChange: (index: number) => void;
        onAnimate?: (fromIndex: number, toIndex: number) => void;
        onClose?: () => void;
        backdropComponent?: React.ComponentType<Record<string, never>>;
      },
      ref: React.Ref<unknown>,
    ) => {
      React.useImperativeHandle(ref, () => mockSheetMethods);
      return (
        <View
          testID="bottom-sheet"
          index={index}
          style={style as never}
          onChange={onChange}
          onAnimate={onAnimate}
          onClose={onClose}
        >
          {Backdrop ? <Backdrop /> : null}
          {children}
        </View>
      );
    },
  );
  BottomSheet.displayName = 'BottomSheet';

  return {
    __esModule: true,
    default: BottomSheet,
    BottomSheetBackdrop: () => <View testID="bottom-sheet-backdrop" />,
    BottomSheetScrollView: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
  };
});

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'Light', Medium: 'Medium', Heavy: 'Heavy' },
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}));

jest.mock('lucide-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Icon = ({ testID, ...props }: Record<string, unknown>) => (
    <View testID={testID} {...props} />
  );
  return new Proxy(
    {},
    {
      get: (_target, name) => {
        if (name === '__esModule') return true;
        return (props: Record<string, unknown>) => (
          <Icon testID={`icon-${String(name)}`} {...props} />
        );
      },
    },
  );
});

jest.mock('../lib/mmkv', () => ({
  storage: { getString: jest.fn(), set: jest.fn(), delete: jest.fn() },
  whenMmkvReady: jest.fn((cb) => cb()),
  rehydrateWhenMmkvReady: jest.fn((store, _name) => {
    if (store && store.persist && typeof store.persist.rehydrate === 'function')
      store.persist.rehydrate();
  }),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn(async () => null),
  getAuthHeaders: jest.fn(async () => ({})),
  refreshAuthSession: jest.fn(async () => false),
  clearAuthSession: jest.fn(async () => undefined),
  getCurrentUser: jest.fn(async () => null),
  getCurrentUserId: jest.fn(async () => null),
}));

jest.mock('../services/api', () => ({
  api: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));

jest.mock('../services/streaming', () => ({
  streamChat: jest.fn(),
}));

const mockWaitlistStoreState = {
  joined: false,
  rank: undefined as number | undefined,
};

jest.mock('../src/features/waitlist', () => {
  return {
    useWaitlistStore: (selector: (state: typeof mockWaitlistStoreState) => unknown) =>
      selector(mockWaitlistStoreState),
  };
});

jest.mock('../src/features/chat/components/StyleSelector', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    StyleSelector: React.forwardRef((_props: unknown, _ref: React.Ref<unknown>) => (
      <View testID="style-selector" />
    )),
  };
});

jest.mock('../src/features/image/components/AuthorizedImage', () => {
  const { View } = require('react-native');
  return {
    AuthorizedImage: ({
      uri,
      onUnavailableChange,
    }: {
      uri: string;
      onUnavailableChange?: (unavailable: boolean) => void;
    }) => <View testID={`library-picture:${uri}`} onUnavailableChange={onUnavailableChange} />,
  };
});

import { AddToChatSheet } from '../src/features/chat/components/AddToChatSheet';
import { useChatStore } from '../stores/chatStore';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useProjectStore } from '../src/features/projects/store';
import { useCloudProjectStore } from '../stores/projects/cloudProjectStore';
import { fetchLibraryPage } from '@/src/features/library/libraryClient';
import {
  activateCloudAccount,
  invalidateCloudAccount,
  __resetCloudAccountSessionForTests,
} from '@/src/features/auth/services/cloudAccountSession';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useModelStore } from '../src/features/model-picker/store';
import { useTierStore } from '../src/features/billing/store';
import { useCloudUsageStore } from '../src/features/settings/cloud-usage/store';
import type { UsageSnapshot } from '../services/usage';
import { useChatViewStore } from '../stores/chat/chatViewStore';
import { useAuthStore } from '../src/features/auth/store';
import * as Clipboard from 'expo-clipboard';
import { listMediaModels } from '../src/features/chat/actions/mediaMode';
import {
  PRODUCT_NAMES,
  getModelMetadataById,
  isModelLive,
  modelsCatalog,
} from '@agiworkforce/types';
import { ownerHandler } from '../test-utils/ownerProps';
import {
  SYNTHETIC_RETIRED_VIDEO_MODEL_ID,
  requireLiveVideoModelId,
  requireMobileCloudModel,
} from '../test-utils/modelFixtures';
import { FEATURES } from '../lib/v1FeatureFlags';
import type BottomSheet from '@gorhom/bottom-sheet';
import {
  FORM_SHEET_MAX_HEIGHT_FRACTION,
  FORM_SHEET_MAX_WIDTH,
} from '../src/shared/layout/sheetPresentation';
import { sheetRadius } from '../src/ui/theme/tokens';

const SEARCH_CAPABLE_MODEL_ID = requireMobileCloudModel(
  (model) => getModelMetadataById(model.id)?.capabilities.search === true,
  'search-capable Mobile Cloud model',
).id;
const SEARCH_UNSUPPORTED_MODEL_ID = requireMobileCloudModel(
  (model) => getModelMetadataById(model.id)?.capabilities.search !== true,
  'Mobile Cloud model without search support',
).id;
const RESEARCH_CAPABLE_MODEL_ID = requireMobileCloudModel((model) => {
  const capabilities = getModelMetadataById(model.id)?.capabilities;
  return capabilities?.research === true && capabilities.search === true;
}, 'research-and-search-capable Mobile Cloud model').id;

const CODE_CAPABLE_MODEL_ID = requireMobileCloudModel(
  (model) => getModelMetadataById(model.id)?.capabilities.codeExecution === true,
  'code-execution-capable Mobile Cloud model',
).id;

function resetStores() {
  useChatStore.setState({
    conversations: [],
    messages: {},
    chatMode: 'chat',
    chatStyle: 'normal',
    features: {
      webSearch: true,
      imageGen: true,
      health: false,
      codeExecution: true,
      research: false,
    },
  });
  useChatCloudMessageStore.setState({ conversations: [], messages: {} });
  useProjectStore.setState({
    projects: [],
    activeProjectId: null,
  });
  useCloudProjectStore.setState({ projects: [], activeProjectId: null });
  useChatAppModeStore.setState({ appMode: 'local' });
  useChatViewStore.setState({
    mediaMode: 'text',
    selectedMediaModel: {},
    styleConversationId: null,
    runAsTaskByConversation: {},
  });
  useAuthStore.setState({ isClerkSignedIn: true });
  useModelStore.setState({ selectedModel: SEARCH_CAPABLE_MODEL_ID });
  useTierStore.setState({
    tier: 'free',
    codeExecutionAvailable: false,
    genericWebSearchAvailable: false,
    grantedCapabilities: [],
  } as never);
}

const defaultProps = {
  destinationKey: 'new-chat',
  onCamera: jest.fn(),
  onPhotos: jest.fn(),
  onFile: jest.fn(),
  onOpenCloudAccess: jest.fn(),
  onOpenStyleSelector: jest.fn(),
  onOpenProjectPicker: jest.fn(),
  onAttachFromLibrary: jest.fn(),
};

function renderSheet(overrides = {}) {
  return render(<AddToChatSheet {...defaultProps} {...overrides} />);
}

describe('AddToChatSheet', () => {
  describe('on a phone and on an iPad', () => {
    const realDimensionsGet = Dimensions.get.bind(Dimensions);
    const originalOS = Platform.OS;

    let screenSpy: jest.SpyInstance | null = null;

    function setScreen(width: number, height: number) {
      screenSpy = jest
        .spyOn(Dimensions, 'get')
        .mockImplementation((dim) =>
          dim === 'screen' ? { width, height, scale: 2, fontScale: 1 } : realDimensionsGet(dim),
        );
    }

    function openFormSheet(overrides = {}) {
      const hostRef: { current: BottomSheet | null } = { current: null };
      const view = render(
        <AddToChatSheet {...defaultProps} {...overrides} ref={hostRef as never} />,
      );
      act(() => hostRef.current?.snapToIndex(0));
      return { view, hostRef };
    }

    afterEach(() => {
      mockWindowWidth = 750;
      screenSpy?.mockRestore();
      screenSpy = null;
      Object.defineProperty(Platform, 'OS', { get: () => originalOS, configurable: true });
    });

    it.each([
      [402, 874, 0],
      [852, 393, 66],
    ])(
      'keeps the bottom sheet in the reading column of a %d point phone window',
      (width, height, inset) => {
        setScreen(width, height);
        mockWindowWidth = width;
        const view = renderSheet();

        expect(StyleSheet.flatten(view.getByTestId('bottom-sheet').props.style)).toEqual({
          marginHorizontal: inset,
        });
        expect(view.queryByTestId('add-to-chat-form-sheet')).toBeNull();
      },
    );

    it.each([820, 1032, 1376])(
      'opens as a centred form sheet over the whole %d point iPad window',
      (width) => {
        setScreen(1376, 1032);
        mockWindowWidth = width;
        const { view } = openFormSheet();

        expect(view.queryByTestId('bottom-sheet')).toBeNull();
        expect(view.UNSAFE_getByType(Modal).props.visible).toBe(true);
        expect(view.getByTestId('add-to-chat-scrim', { includeHiddenElements: true })).toBeTruthy();
        expect(
          StyleSheet.flatten(view.getByTestId('add-to-chat-form-sheet').props.style),
        ).toMatchObject({
          width: FORM_SHEET_MAX_WIDTH,
          maxHeight: Math.round(1334 * FORM_SHEET_MAX_HEIGHT_FRACTION),
          borderRadius: sheetRadius,
        });
        expect(view.getByTestId('add-to-chat-form-sheet').props.accessibilityViewIsModal).toBe(
          true,
        );
      },
    );

    it('closes the form sheet from its close button and from the dimmed window', () => {
      setScreen(1376, 1032);
      mockWindowWidth = 1376;
      const { view, hostRef } = openFormSheet();

      fireEvent.press(view.getByTestId('add-to-chat-close'));
      expect(view.UNSAFE_getByType(Modal).props.visible).toBe(false);

      act(() => hostRef.current?.snapToIndex(0));
      expect(view.UNSAFE_getByType(Modal).props.visible).toBe(true);

      fireEvent.press(view.getByTestId('add-to-chat-scrim', { includeHiddenElements: true }));
      expect(view.UNSAFE_getByType(Modal).props.visible).toBe(false);
    });

    it('on an iPad, opens the camera only after the form sheet has been dismissed', () => {
      Object.defineProperty(Platform, 'OS', { get: () => 'ios', configurable: true });
      setScreen(1376, 1032);
      mockWindowWidth = 1376;
      const onCamera = jest.fn();
      const { view } = openFormSheet({ onCamera });

      fireEvent.press(view.getByText('Camera'));

      expect(view.UNSAFE_getByType(Modal).props.visible).toBe(false);
      expect(onCamera).not.toHaveBeenCalled();

      act(() => view.UNSAFE_getByType(Modal).props.onDismiss());
      expect(onCamera).toHaveBeenCalledTimes(1);
    });

    function renderResizable() {
      const hostRef: { current: BottomSheet | null } = { current: null };
      const element = () => <AddToChatSheet {...defaultProps} ref={hostRef as never} />;
      const view = render(element());
      return { view, hostRef, rerender: () => view.rerender(element()) };
    }

    it('gives Back and the screen back when the window widens to a card under an open bottom sheet', () => {
      const { BackHandler } = require('react-native');
      const remove = jest.fn();
      const add = jest
        .spyOn(BackHandler, 'addEventListener')
        .mockImplementation(() => ({ remove }));
      setScreen(1376, 1032);
      mockWindowWidth = 744;
      const { view, hostRef, rerender } = renderResizable();
      fireEvent(view.getByTestId('bottom-sheet'), 'change', 0);
      expect(add).toHaveBeenCalledTimes(1);

      mockWindowWidth = 1032;
      rerender();

      expect(remove).toHaveBeenCalledTimes(1);
      expect(view.UNSAFE_getByType(Modal).props.visible).toBe(false);
      act(() => hostRef.current?.snapToIndex(0));
      expect(view.UNSAFE_getByType(Modal).props.visible).toBe(true);
      add.mockRestore();
    });

    it('on Android, opens the card after a picker launched from the bottom sheet and the window widened', () => {
      Object.defineProperty(Platform, 'OS', { get: () => 'android', configurable: true });
      jest.useFakeTimers();
      try {
        setScreen(1376, 1032);
        mockWindowWidth = 744;
        const { view, hostRef, rerender } = renderResizable();
        fireEvent(view.getByTestId('bottom-sheet'), 'change', 0);
        fireEvent.press(view.getByText('Camera'));
        act(() => jest.runOnlyPendingTimers());
        expect(defaultProps.onCamera).toHaveBeenCalled();

        mockWindowWidth = 1032;
        rerender();
        act(() => hostRef.current?.snapToIndex(0));

        expect(view.UNSAFE_getByType(Modal).props.visible).toBe(true);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  it('reloads an open Library on destination changes and revokes old row callbacks', async () => {
    activateCloudAccount('picker-owner');
    useChatAppModeStore.setState({ appMode: 'cloud' });
    (fetchLibraryPage as jest.Mock)
      .mockResolvedValueOnce({
        assets: [
          {
            id: 'old',
            kind: 'document',
            fileName: 'old.pdf',
            uri: '/api/files/old',
            mimeType: 'application/pdf',
          },
        ],
        hasMore: false,
        nextOffset: null,
      })
      .mockImplementation(() => new Promise(() => {}));
    const onAttachFromLibrary = jest.fn();
    const view = renderSheet({ destinationKey: 'first', onAttachFromLibrary });
    fireEvent(view.getByTestId('bottom-sheet'), 'change', 0);
    const row = await view.findByLabelText('Attach old.pdf from Library');
    const stalePress = ownerHandler(row, 'onPress');
    view.rerender(
      <AddToChatSheet
        {...defaultProps}
        destinationKey="second"
        onAttachFromLibrary={onAttachFromLibrary}
      />,
    );
    expect(view.queryByLabelText('Attach old.pdf from Library')).toBeNull();
    act(() => stalePress());
    expect(onAttachFromLibrary).not.toHaveBeenCalled();
    expect(fetchLibraryPage).toHaveBeenCalledTimes(2);
    expect(fetchLibraryPage).toHaveBeenLastCalledWith({ limit: 12, kind: ['image', 'file'] });
  });

  it('does not restore a settled Library cache after an account transition', async () => {
    activateCloudAccount('picker-owner');
    useChatAppModeStore.setState({ appMode: 'cloud' });
    (fetchLibraryPage as jest.Mock)
      .mockResolvedValueOnce({
        assets: [
          {
            id: 'old',
            kind: 'document',
            fileName: 'private.pdf',
            uri: '/api/files/old',
            mimeType: 'application/pdf',
          },
        ],
        hasMore: false,
        nextOffset: null,
      })
      .mockImplementation(() => new Promise(() => {}));
    const view = renderSheet();
    fireEvent(view.getByTestId('bottom-sheet'), 'change', 0);
    await view.findByLabelText('Attach private.pdf from Library');
    act(() => {
      invalidateCloudAccount();
      useChatAppModeStore.setState({ appMode: 'local' });
    });
    act(() => {
      activateCloudAccount('next-owner');
      useChatAppModeStore.setState({ appMode: 'cloud' });
    });
    expect(view.queryByLabelText('Attach private.pdf from Library')).toBeNull();
    expect(fetchLibraryPage).toHaveBeenCalledTimes(2);
  });

  it('shows a Library image as its picture with no file name, and a file by its name', async () => {
    activateCloudAccount('picker-owner');
    useChatAppModeStore.setState({ appMode: 'cloud' });
    (fetchLibraryPage as jest.Mock).mockResolvedValue({
      assets: [
        {
          id: 'photo',
          kind: 'image',
          fileName: 'IMG_0002.jpg',
          uri: '/api/files/photo',
          mimeType: 'image/jpeg',
          sourceLabel: 'mobile',
        },
        {
          id: 'plan',
          kind: 'document',
          fileName: 'plan.pdf',
          uri: '/api/files/plan',
          mimeType: 'application/pdf',
          sourceLabel: 'mobile',
        },
      ],
      hasMore: false,
      nextOffset: null,
    });
    const onAttachFromLibrary = jest.fn();
    const view = renderSheet({ onAttachFromLibrary });
    fireEvent(view.getByTestId('bottom-sheet'), 'change', 0);

    const picture = await view.findByLabelText('Attach IMG_0002.jpg from Library');
    expect(view.getByTestId('library-picture:/api/files/photo')).toBeTruthy();
    expect(view.queryByText('IMG_0002.jpg')).toBeNull();
    expect(view.getByText('plan.pdf')).toBeTruthy();
    expect(view.queryByTestId('library-picture:/api/files/plan')).toBeNull();

    fireEvent.press(picture);
    expect(onAttachFromLibrary).toHaveBeenCalledTimes(1);
    expect(onAttachFromLibrary.mock.calls[0][0]).toMatchObject({
      fileName: 'IMG_0002.jpg',
      mimeType: 'image/jpeg',
    });
  });

  describe('Library picture thumbnails', () => {
    const photoAsset = {
      id: 'photo',
      kind: 'image',
      fileName: 'IMG_0002.jpg',
      uri: '/api/files/photo',
      mimeType: 'image/jpeg',
      sourceLabel: 'mobile',
    };

    async function openSheetWith(asset: Record<string, unknown>) {
      activateCloudAccount('picker-owner');
      useChatAppModeStore.setState({ appMode: 'cloud' });
      (fetchLibraryPage as jest.Mock).mockResolvedValue({
        assets: [asset],
        hasMore: false,
        nextOffset: null,
      });
      const onAttachFromLibrary = jest.fn();
      const view = renderSheet({ onAttachFromLibrary });
      fireEvent(view.getByTestId('bottom-sheet'), 'change', 0);
      await view.findByLabelText('Attach IMG_0002.jpg from Library');
      return { view, onAttachFromLibrary };
    }

    it('draws the thumbnail and attaches the full file', async () => {
      const { view, onAttachFromLibrary } = await openSheetWith({
        ...photoAsset,
        thumbnailUri: '/api/files/photo/thumbnail',
      });

      expect(view.getByTestId('library-picture:/api/files/photo/thumbnail')).toBeTruthy();
      expect(view.queryByTestId('library-picture:/api/files/photo')).toBeNull();

      fireEvent.press(view.getByLabelText('Attach IMG_0002.jpg from Library'));
      expect(onAttachFromLibrary.mock.calls[0][0]).toMatchObject({ uri: '/api/files/photo' });
    });

    it('draws the full file once when the thumbnail is unavailable', async () => {
      const { view } = await openSheetWith({
        ...photoAsset,
        thumbnailUri: '/api/files/photo/thumbnail',
      });

      fireEvent(
        view.getByTestId('library-picture:/api/files/photo/thumbnail'),
        'unavailableChange',
        true,
      );

      expect(view.getByTestId('library-picture:/api/files/photo')).toBeTruthy();
      expect(view.queryByTestId('library-picture:/api/files/photo/thumbnail')).toBeNull();
    });

    it('draws the full file for a picture with no thumbnail', async () => {
      const { view } = await openSheetWith(photoAsset);

      expect(view.getByTestId('library-picture:/api/files/photo')).toBeTruthy();
      fireEvent(view.getByTestId('library-picture:/api/files/photo'), 'unavailableChange', true);
      expect(view.getByTestId('library-picture:/api/files/photo')).toBeTruthy();
    });
  });

  it('revokes a retained row callback when the same scope is reopened', async () => {
    activateCloudAccount('picker-owner');
    useChatAppModeStore.setState({ appMode: 'cloud' });
    (fetchLibraryPage as jest.Mock).mockResolvedValue({
      assets: [
        {
          id: 'old',
          kind: 'document',
          fileName: 'old.pdf',
          uri: '/api/files/old',
          mimeType: 'application/pdf',
        },
      ],
      hasMore: false,
      nextOffset: null,
    });
    const onAttachFromLibrary = jest.fn();
    const view = renderSheet({ onAttachFromLibrary });
    fireEvent(view.getByTestId('bottom-sheet'), 'change', 0);
    const stalePress = ownerHandler(
      await view.findByLabelText('Attach old.pdf from Library'),
      'onPress',
    );
    fireEvent(view.getByTestId('bottom-sheet'), 'change', -1);
    act(() => stalePress());
    expect(onAttachFromLibrary).not.toHaveBeenCalled();
    fireEvent(view.getByTestId('bottom-sheet'), 'change', 0);
    await waitFor(() => expect(fetchLibraryPage).toHaveBeenCalledTimes(2));
    await act(async () => {});
    act(() => stalePress());
    expect(onAttachFromLibrary).not.toHaveBeenCalled();
    fireEvent.press(view.getByLabelText('Attach old.pdf from Library'));
    expect(onAttachFromLibrary).toHaveBeenCalledTimes(1);
  });

  it.each(['success', 'error'])(
    'ignores a stale request %s after a newer destination loads',
    async (outcome) => {
      activateCloudAccount('picker-owner');
      useChatAppModeStore.setState({ appMode: 'cloud' });
      let resolveOld!: (value: unknown) => void;
      let rejectOld!: (reason: Error) => void;
      const oldPage = new Promise((resolve, reject) => {
        resolveOld = resolve;
        rejectOld = reject;
      });
      const page = (name: string) => ({
        assets: [
          {
            id: name,
            kind: 'document',
            fileName: name,
            uri: `/api/files/${name}`,
            mimeType: 'application/pdf',
          },
        ],
        hasMore: false,
        nextOffset: null,
      });
      (fetchLibraryPage as jest.Mock)
        .mockReturnValueOnce(oldPage)
        .mockResolvedValue(page('current.pdf'));
      const view = renderSheet({ destinationKey: 'first' });
      fireEvent(view.getByTestId('bottom-sheet'), 'change', 0);
      view.rerender(<AddToChatSheet {...defaultProps} destinationKey="second" />);
      await view.findByLabelText('Attach current.pdf from Library');
      await act(async () => {
        if (outcome === 'success') resolveOld(page('stale.pdf'));
        else rejectOld(new Error('stale request'));
      });
      expect(view.queryByLabelText('Attach stale.pdf from Library')).toBeNull();
      expect(view.queryByText('Your Library could not load.')).toBeNull();
      expect(view.getByLabelText('Attach current.pdf from Library')).toBeTruthy();
    },
  );

  beforeEach(() => {
    __resetCloudAccountSessionForTests();
    resetStores();
    mockVideoSlot.modelId = requireLiveVideoModelId();
    mockWaitlistStoreState.joined = false;
    mockWaitlistStoreState.rank = undefined;
    jest.clearAllMocks();
  });

  describe('attachment row', () => {
    it('renders an explicit close button', () => {
      const { getByLabelText } = renderSheet();

      expect(getByLabelText('Close Add to Chat')).toBeTruthy();
    });

    it('renders only locally supported attachment cards in Local Mode', () => {
      const { getByText, queryByText } = renderSheet();

      expect(getByText('Camera')).toBeTruthy();
      expect(getByText('Photos')).toBeTruthy();
      expect(queryByText('File')).toBeNull();
      expect(queryByText('Skills')).toBeNull();
    });

    it('reattaches a document from the active Local Library projection', () => {
      const onAttachFromLibrary = jest.fn();
      useChatStore.setState({
        conversations: [
          {
            id: 'local-chat',
            title: 'Launch planning',
            createdAt: '2026-07-30T10:00:00.000Z',
            updatedAt: '2026-07-30T10:05:00.000Z',
            messageCount: 1,
            pinned: false,
            executionMode: 'local',
          },
        ],
        messages: {
          'local-chat': [
            {
              id: 'message-1',
              conversationId: 'local-chat',
              role: 'user',
              content: 'Review this',
              createdAt: '2026-07-30T10:01:00.000Z',
              attachments: [
                {
                  url: 'file:///documents/launch-plan.pdf',
                  mimeType: 'application/pdf',
                  fileName: 'launch-plan.pdf',
                  fileSize: 2048,
                },
              ],
            },
          ],
        },
      });

      const { getByLabelText, getByText } = renderSheet({ onAttachFromLibrary });

      expect(getByText('Attach from Library')).toBeTruthy();
      fireEvent.press(getByLabelText('Attach launch-plan.pdf from Library'));
      expect(onAttachFromLibrary).toHaveBeenCalledWith(
        expect.objectContaining({
          uri: 'file:///documents/launch-plan.pdf',
          mimeType: 'application/pdf',
          fileName: 'launch-plan.pdf',
          fileSize: 2048,
        }),
      );
    });

    it('does not leak Cloud Library documents into Local mode', () => {
      useChatCloudMessageStore.setState({
        conversations: [
          {
            id: 'cloud-chat',
            title: 'Private Cloud chat',
            createdAt: '2026-07-30T10:00:00.000Z',
            updatedAt: '2026-07-30T10:05:00.000Z',
            messageCount: 1,
            pinned: false,
            executionMode: 'cloud',
          },
        ],
        messages: {
          'cloud-chat': [
            {
              id: 'message-cloud',
              conversationId: 'cloud-chat',
              role: 'user',
              content: 'Cloud only',
              createdAt: '2026-07-30T10:01:00.000Z',
              attachments: [
                {
                  url: '/api/files/cloud-only',
                  mimeType: 'application/pdf',
                  fileName: 'cloud-only.pdf',
                  assetId: 'cloud-only',
                },
              ],
            },
          ],
        },
      });

      const { queryByText } = renderSheet();

      expect(queryByText('cloud-only.pdf')).toBeNull();
    });
  });

  describe('mode selector', () => {
    it('does not render duplicate mode controls in Add to Chat', () => {
      const { queryByLabelText, queryByText } = renderSheet();

      expect(queryByLabelText('Chat mode, selected')).toBeNull();
      expect(queryByLabelText('Research mode')).toBeNull();
      expect(queryByLabelText('Create mode')).toBeNull();
      expect(queryByText('Chat (default)')).toBeNull();
    });

    it('offers Paste image when the clipboard holds one', async () => {
      (Clipboard.hasImageAsync as jest.Mock).mockResolvedValueOnce(true);
      const onPasteImage = jest.fn();
      const { findByText } = renderSheet({ onPasteImage });

      fireEvent.press(await findByText('Paste image'));
      expect(onPasteImage).toHaveBeenCalled();
    });

    it('offers Study and learn in Cloud mode', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });

      const { getByText } = renderSheet();

      expect(getByText('Study and learn')).toBeTruthy();
    });

    it('tells the composer before it leaves for Study or Connectors', async () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({ grantedCapabilities: ['canUseConnectors'] });
      mockFetchConnectorDirectory.mockResolvedValue({
        connectors: [],
        available: [],
        entries: [],
        policy: null,
      });
      const onStartComposerRoundTrip = jest.fn();

      const { getByText, getByLabelText } = renderSheet({ onStartComposerRoundTrip });

      fireEvent.press(getByText('Study and learn'));
      expect(onStartComposerRoundTrip).toHaveBeenCalledTimes(1);

      await waitFor(() => expect(getByLabelText('Connectors')).toBeTruthy());
      fireEvent.press(getByLabelText('Connectors'));
      expect(onStartComposerRoundTrip).toHaveBeenCalledTimes(2);
    });

    it('lets this chat turn web search and each connected app on or off', async () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({ grantedCapabilities: ['canUseWebSearch', 'canUseConnectors'] });
      mockFetchConnectorDirectory.mockResolvedValue({
        connectors: [
          {
            id: 'conn-1',
            connectorId: 'gmail',
            toolConnectorId: 'gmail',
            authType: 'oauth',
            connectedAt: '2026-10-01T00:00:00.000Z',
            updatedAt: '2026-10-01T00:00:00.000Z',
            source: 'oauth',
          },
        ],
        available: [],
        entries: [],
        policy: null,
      });
      useChatViewStore.setState({
        styleConversationId: 'chat-42',
        disabledConnectorIdsByConversation: {},
      });

      const { getByLabelText, queryByLabelText, findByText } = renderSheet();

      fireEvent(getByLabelText('Web search on'), 'valueChange', false);
      expect(useChatViewStore.getState().features.webSearch).toBe(false);

      const connectors = getByLabelText('Connectors');
      expect(await findByText('1 on')).toBeTruthy();
      expect(queryByLabelText('Gmail on')).toBeNull();
      fireEvent.press(connectors);
      fireEvent(getByLabelText('Gmail on'), 'valueChange', false);
      expect(useChatViewStore.getState().disabledConnectorIdsByConversation).toEqual({
        'chat-42': ['gmail'],
      });
      expect(within(getByLabelText('Connectors')).getByText('Off')).toBeTruthy();
      expect(getByLabelText('Manage connectors')).toBeTruthy();
    });

    it('never offers a connection whose authorization expired as usable in this chat', async () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({ grantedCapabilities: ['canUseConnectors'] });
      const connection = {
        authType: 'oauth',
        connectedAt: '2026-10-01T00:00:00.000Z',
        updatedAt: '2026-10-01T00:00:00.000Z',
        source: 'oauth',
      };
      mockFetchConnectorDirectory.mockResolvedValue({
        connectors: [
          { ...connection, id: 'conn-1', connectorId: 'gmail', health: 'needs-reauthorization' },
          { ...connection, id: 'conn-2', connectorId: 'notion', needsReauthorization: true },
          { ...connection, id: 'conn-3', connectorId: 'linear' },
        ],
        available: [],
        entries: [],
        policy: null,
      });
      useChatViewStore.setState({
        styleConversationId: 'chat-42',
        disabledConnectorIdsByConversation: {},
      });

      const { getByLabelText, queryByLabelText, findByText } = renderSheet();

      expect(await findByText('1 on')).toBeTruthy();
      fireEvent.press(getByLabelText('Connectors'));
      expect(getByLabelText('Linear on')).toBeTruthy();
      expect(queryByLabelText('Gmail on')).toBeNull();
      expect(queryByLabelText('Notion on')).toBeNull();
    });

    it('offers Run as task for this chat on a plan with Work, as web does', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({ tier: 'max' });
      useChatViewStore.setState({ styleConversationId: 'chat-42' });

      const { getByLabelText, queryByText } = renderSheet();

      fireEvent(getByLabelText('Run as task off'), 'valueChange', true);
      expect(useChatViewStore.getState().runAsTaskByConversation).toEqual({ 'chat-42': true });
      expect(queryByText('Not on your plan')).toBeNull();
    });

    it('shows a Free account the plan notice for Run as task, with no purchase control', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({ tier: 'free', lastRefreshedAt: '2026-12-13T00:00:00.000Z' });

      const { getByLabelText, getByTestId, queryByText, queryByLabelText } = renderSheet();

      expect(queryByLabelText('Run as task off')).toBeNull();
      fireEvent.press(getByLabelText('Run as task, Not on your plan'));
      expect(getByTestId('add-to-chat.run-as-task.plan-notice')).toHaveTextContent(
        new RegExp(`^${PRODUCT_NAMES.work} is included in `),
      );
      expect(queryByText(/upgrade|buy|subscribe/i)).toBeNull();
      expect(useChatViewStore.getState().runAsTaskByConversation).toEqual({});
    });

    it('waits for the plan before calling Run as task locked', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({
        tier: 'free',
        lastRefreshedAt: null,
        capabilityHandshakeReceived: false,
      });

      const { queryByText } = renderSheet();

      expect(queryByText('Run as task')).toBeNull();
    });

    it('offers no Run as task in Local Mode', () => {
      useTierStore.setState({ tier: 'max' });

      const { queryByText } = renderSheet();

      expect(queryByText('Run as task')).toBeNull();
    });
  });

  describe('feature toggles', () => {
    it('hides controls that live elsewhere or are disabled', () => {
      const { queryByText } = renderSheet();

      expect(queryByText('Temporary chat')).toBeNull();
      expect(queryByText('Web search')).toBeNull();
      expect(queryByText('Create image')).toBeNull();
      expect(queryByText('Create video')).toBeNull();
      expect(queryByText('AGI Work')).toBeNull();
      expect(queryByText('Run code')).toBeNull();
      expect(queryByText('Computer use')).toBeNull();
      expect(queryByText('Health')).toBeNull();
      expect(queryByText('Beta')).toBeNull();
      expect(queryByText(/Extended thinking/i)).toBeNull();
      expect(queryByText('Medium')).toBeNull();
    });

    it('shows the Image row in Cloud mode only', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({ tier: 'premium', grantedCapabilities: ['canUseImages'] });
      const { getByText } = renderSheet();
      expect(getByText('Create image')).toBeTruthy();
    });

    it('hides Image below Premium so the option cannot promise a denied request', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({ tier: 'basic' });

      const { queryByText } = renderSheet();

      expect(queryByText('Create image')).toBeNull();
    });

    it('hides Image when the server capability handshake denies it', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({ tier: 'premium', grantedCapabilities: [] });

      const { queryByText } = renderSheet();

      expect(queryByText('Create image')).toBeNull();
    });

    it('hides Video below Ultra', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({ tier: 'premium', grantedCapabilities: ['canUseImages'] });

      const { queryByText } = renderSheet();

      expect(queryByText('Create video')).toBeNull();
    });

    it('folds the file types under one Create file row, each with its file-type icon', () => {
      const features = FEATURES as { codeExecution: boolean };
      const previous = features.codeExecution;
      features.codeExecution = true;
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useModelStore.setState({ selectedModel: SEARCH_CAPABLE_MODEL_ID });
      useTierStore.setState({
        tier: 'max',
        grantedCapabilities: ['canUseImages', 'canUseCloudExecution'],
        codeExecutionAvailable: true,
      } as never);

      try {
        const { getByLabelText, queryByLabelText } = renderSheet({ offersOutputFormat: true });
        expect(queryByLabelText('Document')).toBeNull();
        fireEvent.press(getByLabelText('Create file'));
        for (const [label, icon] of [
          ['Document', 'icon-FileText'],
          ['Presentation', 'icon-MonitorPlay'],
          ['Spreadsheet', 'icon-FileSpreadsheet'],
        ] as const) {
          expect(within(getByLabelText(label)).getByTestId(icon)).toBeTruthy();
        }

        fireEvent.press(getByLabelText('Spreadsheet'));
        expect(within(getByLabelText('Create file')).getByText('Spreadsheet')).toBeTruthy();
        fireEvent.press(getByLabelText('Spreadsheet, selected'));
        expect(within(getByLabelText('Create file')).queryByText('Spreadsheet')).toBeNull();
      } finally {
        features.codeExecution = previous;
      }
    });

    it('offers Run code per chat only while the Settings permission allows code execution', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useModelStore.setState({ selectedModel: CODE_CAPABLE_MODEL_ID });
      useTierStore.setState({
        tier: 'max',
        grantedCapabilities: ['canUseCloudExecution'],
        codeExecutionAvailable: true,
      } as never);
      useChatViewStore.setState({ styleConversationId: 'chat-42', runCodeByConversation: {} });

      const permitted = renderSheet();
      expect(permitted.getByText('Run code')).toBeTruthy();
      fireEvent(permitted.getByLabelText('Run code off'), 'valueChange', true);
      expect(useChatViewStore.getState().runCodeByConversation).toEqual({ 'chat-42': true });
      permitted.unmount();

      useChatStore.setState({
        features: {
          webSearch: true,
          imageGen: true,
          health: false,
          codeExecution: false,
          research: false,
        },
      });
      const { queryByText } = renderSheet();
      expect(queryByText('Run code')).toBeNull();
    });

    it('shows the Video row on an entitled plan in a build with video generation', () => {
      const features = FEATURES as { videoGen: boolean };
      features.videoGen = true;
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({
        tier: 'ultra',
        grantedCapabilities: ['canUseImages', 'canUseVideoGeneration'],
      });

      try {
        const { getByText } = renderSheet();
        expect(getByText('Create video')).toBeTruthy();
      } finally {
        features.videoGen = false;
      }
    });

    it.each([
      [false, false, /counts toward your usage/],
      [true, false, /counts toward your usage/],
      [false, true, /counts toward your usage/],
      [true, true, /^About .*credits/],
    ])(
      'prices a video in credits only when credits will pay in a build that sells them (credits: %s, store purchases: %s)',
      (nextRequestInCredits, nativePurchases, expected) => {
        mockNativePurchases.value = nativePurchases;
        const features = FEATURES as { videoGen: boolean };
        features.videoGen = true;
        useChatAppModeStore.setState({ appMode: 'cloud' });
        useTierStore.setState({
          tier: 'ultra',
          grantedCapabilities: ['canUseImages', 'canUseVideoGeneration'],
        });
        useChatViewStore.setState({ mediaMode: 'video' });
        useCloudUsageStore.setState({
          snapshot: { nextRequestInCredits } as unknown as UsageSnapshot,
        });

        try {
          const { getByTestId } = renderSheet();
          const text = getByTestId('video-cost-estimate').props.children as string;
          expect(text).toMatch(expected);
          if (!nextRequestInCredits || !nativePurchases) expect(text).not.toMatch(/credit/i);
        } finally {
          mockNativePurchases.value = null;
          features.videoGen = false;
          useCloudUsageStore.getState().clear();
        }
      },
    );

    it.each([false, true])(
      'labels image models with a credit price only in a build that sells credits (store purchases: %s)',
      (nativePurchases) => {
        mockNativePurchases.value = nativePurchases;
        useChatAppModeStore.setState({ appMode: 'cloud' });
        useTierStore.setState({ tier: 'premium', grantedCapabilities: ['canUseImages'] });
        useChatViewStore.setState({ mediaMode: 'image' });

        try {
          const { getByText, queryAllByText } = renderSheet();
          expect(getByText('Image model')).toBeTruthy();
          const priced = queryAllByText(/credits? per image/);
          if (nativePurchases) {
            expect(priced.length).toBeGreaterThan(0);
          } else {
            expect(priced).toHaveLength(0);
            expect(queryAllByText(/credit/i)).toHaveLength(0);
          }
        } finally {
          mockNativePurchases.value = null;
        }
      },
    );

    it('hides the Video row when the video slot has no live model and none was chosen', () => {
      const features = FEATURES as { videoGen: boolean };
      features.videoGen = true;
      mockVideoSlot.modelId = SYNTHETIC_RETIRED_VIDEO_MODEL_ID;
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({
        tier: 'ultra',
        grantedCapabilities: ['canUseImages', 'canUseVideoGeneration'],
      });

      try {
        const { queryByText } = renderSheet();
        expect(queryByText('Create video')).toBeNull();
      } finally {
        features.videoGen = false;
      }
    });

    it('keeps the Video row when the user chose a live video model and the slot is retired', () => {
      const features = FEATURES as { videoGen: boolean };
      features.videoGen = true;
      mockVideoSlot.modelId = SYNTHETIC_RETIRED_VIDEO_MODEL_ID;
      useChatViewStore.setState({
        mediaMode: 'text',
        selectedMediaModel: { video: requireLiveVideoModelId() },
      });
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({
        tier: 'ultra',
        grantedCapabilities: ['canUseImages', 'canUseVideoGeneration'],
      });

      try {
        const { getByText } = renderSheet();
        expect(getByText('Create video')).toBeTruthy();
      } finally {
        features.videoGen = false;
      }
    });

    it('hides the Video row in the store build even on an entitled plan', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({
        tier: 'ultra',
        grantedCapabilities: ['canUseImages', 'canUseVideoGeneration'],
      });

      const { queryByText } = renderSheet();

      expect(queryByText('Create video')).toBeNull();
    });

    it('hides the Video row when only the image capability is granted', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({ tier: 'ultra', grantedCapabilities: ['canUseImages'] });

      const { queryByText } = renderSheet();

      expect(queryByText('Create video')).toBeNull();
    });

    it('updates the selected video-model row immediately after the user picks another model', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({
        tier: 'ultra',
        grantedCapabilities: ['canUseImages', 'canUseVideoGeneration'],
      });
      useChatViewStore.setState({ mediaMode: 'video', selectedMediaModel: {} });
      const candidates = listMediaModels('video');
      expect(candidates.length).toBeGreaterThan(1);
      const first = getModelMetadataById(candidates[0]);
      const second = getModelMetadataById(candidates[1]);
      expect(first).not.toBeNull();
      expect(second).not.toBeNull();

      const { getByLabelText } = renderSheet();
      const firstRow = getByLabelText(new RegExp(`^${first!.name},.*selected$`));
      const secondRow = getByLabelText(new RegExp(`^${second!.name},`));
      expect(firstRow.props.accessibilityState.selected).toBe(true);
      expect(secondRow.props.accessibilityState.selected).toBe(false);

      fireEvent.press(secondRow);

      expect(getByLabelText(new RegExp(`^${first!.name},`)).props.accessibilityState.selected).toBe(
        false,
      );
      expect(
        getByLabelText(new RegExp(`^${second!.name},.*selected$`)).props.accessibilityState
          .selected,
      ).toBe(true);
    });

    it('clears a non-executable persisted media selection after render without an update loop', async () => {
      const nonLiveVideoModel = Object.values(modelsCatalog.models).find(
        (model) =>
          model.modelType === 'video' &&
          model.capabilities.videoGen === true &&
          !isModelLive(model),
      );
      expect(nonLiveVideoModel).toBeDefined();
      useChatViewStore.setState({
        mediaMode: 'video',
        selectedMediaModel: { video: nonLiveVideoModel!.id },
      });

      renderSheet();

      await waitFor(() => {
        expect(useChatViewStore.getState().selectedMediaModel.video).toBeUndefined();
      });
    });

    it('does not render a Web search toggle for an unsupported model', () => {
      useModelStore.setState({ selectedModel: SEARCH_UNSUPPORTED_MODEL_ID });
      const { queryByText } = renderSheet();

      expect(queryByText('Web search')).toBeNull();
      expect(queryByText('Create image')).toBeNull();
    });

    it('shows Web search only for a model the turn would send it to', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useTierStore.setState({ tier: 'max', grantedCapabilities: ['canUseWebSearch'] } as never);
      useModelStore.setState({ selectedModel: SEARCH_UNSUPPORTED_MODEL_ID });

      const unsupported = renderSheet();
      expect(unsupported.queryByText('Web search')).toBeNull();
      unsupported.unmount();

      useModelStore.setState({ selectedModel: SEARCH_CAPABLE_MODEL_ID });
      const capable = renderSheet();
      expect(capable.getByLabelText('Web search on')).toBeTruthy();
    });

    it('keeps Web search out of the + sheet when a Cloud generic backend is available', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useModelStore.setState({ selectedModel: SEARCH_UNSUPPORTED_MODEL_ID });
      useTierStore.setState({ genericWebSearchAvailable: true });

      const { queryByText } = renderSheet();

      expect(queryByText('Web search')).toBeNull();
    });

    it('hides the Deep research row by default (local mode, free tier, non-research model)', () => {
      const { queryByText } = renderSheet();
      expect(queryByText('Deep research')).toBeNull();
    });

    it('shows Deep research in Cloud for a research+search model on a paid plan', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useModelStore.setState({ selectedModel: RESEARCH_CAPABLE_MODEL_ID });
      useTierStore.setState({
        tier: 'max',
        grantedCapabilities: ['canUseDeepResearch'],
      } as never);

      const { getByText } = renderSheet();
      expect(getByText('Deep research')).toBeTruthy();
    });

    it('hides Deep research for a free account even with a research-capable model', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useModelStore.setState({ selectedModel: RESEARCH_CAPABLE_MODEL_ID });
      useTierStore.setState({ tier: 'free' });

      const { queryByText } = renderSheet();
      expect(queryByText('Deep research')).toBeNull();
    });

    it('hides Deep research when the server handshake denies it even on Premium', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useModelStore.setState({ selectedModel: RESEARCH_CAPABLE_MODEL_ID });
      useTierStore.setState({ tier: 'premium', grantedCapabilities: [] } as never);

      const { queryByText } = renderSheet();

      expect(queryByText('Deep research')).toBeNull();
    });
  });

  describe('config links', () => {
    it('marks the tapped handoff row busy while the sheet closes', () => {
      const { getByText, queryByTestId, getByTestId } = renderSheet();

      expect(queryByTestId('config-link-pending-Choose style')).toBeNull();
      fireEvent.press(getByText('Project'));
      expect(getByTestId('config-link-pending-Project')).toBeTruthy();
      expect(queryByTestId('config-link-pending-Choose style')).toBeNull();
    });

    it('leaves the model to the composer', () => {
      const { queryByLabelText } = renderSheet();

      expect(queryByLabelText('Model')).toBeNull();
    });

    it('renders the local-safe config links', () => {
      const { getByText, queryByText } = renderSheet();

      expect(getByText('Project')).toBeTruthy();
      expect(getByText('Choose style')).toBeTruthy();
      expect(queryByText('Connectors')).toBeNull();
      expect(queryByText('Tool access')).toBeNull();
      expect(queryByText('Study and learn')).toBeNull();
    });

    it('shows current values on config links', () => {
      const { getByText } = renderSheet();

      expect(getByText('Choose')).toBeTruthy();
      expect(getByText('Normal')).toBeTruthy();
    });

    it('shows project name when a project is active', () => {
      useProjectStore.setState({
        projects: [
          {
            id: 'proj-1',
            name: 'My Project',
            description: 'Test',
            instructions: '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
        activeProjectId: 'proj-1',
      });

      const { getByText } = renderSheet();

      expect(getByText('My Project')).toBeTruthy();
    });

    it('shows the project of the open conversation instead of the global scope', () => {
      const now = new Date().toISOString();
      useProjectStore.setState({
        projects: [
          {
            id: 'proj-1',
            name: 'Scoped Project',
            description: '',
            instructions: '',
            createdAt: now,
            updatedAt: now,
          },
          {
            id: 'proj-2',
            name: 'Conversation Project',
            description: '',
            instructions: '',
            createdAt: now,
            updatedAt: now,
          },
        ],
        activeProjectId: 'proj-1',
      });

      const { getByText, queryByText } = renderSheet({ conversationProjectId: 'proj-2' });

      expect(getByText('Conversation Project')).toBeTruthy();
      expect(queryByText('Scoped Project')).toBeNull();
    });

    it('shows Choose for a conversation without a project even when a scope is active', () => {
      const now = new Date().toISOString();
      useProjectStore.setState({
        projects: [
          {
            id: 'proj-1',
            name: 'Scoped Project',
            description: '',
            instructions: '',
            createdAt: now,
            updatedAt: now,
          },
        ],
        activeProjectId: 'proj-1',
      });

      const { getByText, queryByText } = renderSheet({ conversationProjectId: null });

      expect(getByText('Choose')).toBeTruthy();
      expect(queryByText('Scoped Project')).toBeNull();
    });

    it('shows Choose in Cloud mode when the conversation project was deleted on this device', () => {
      const now = new Date().toISOString();
      const cloudProject = {
        id: 'cloud-proj',
        name: 'Deleted Cloud Project',
        description: null,
        instructions: null,
        color: null,
        isArchived: false,
        metadata: null,
        source: 'mobile' as const,
        createdAt: now,
        updatedAt: now,
        deletedAt: now,
      };
      useCloudProjectStore.setState({ projects: [cloudProject], activeProjectId: null });
      useChatAppModeStore.setState({ appMode: 'cloud' });

      const { getByText, queryByText } = renderSheet({ conversationProjectId: 'cloud-proj' });

      expect(queryByText('Deleted Cloud Project')).toBeNull();
      expect(getByText('Choose')).toBeTruthy();

      act(() => {
        useCloudProjectStore.setState({ projects: [{ ...cloudProject, deletedAt: null }] });
      });

      expect(getByText('Deleted Cloud Project')).toBeTruthy();
    });

    it('uses the Cloud project store without leaking a Local project name', () => {
      useProjectStore.setState({
        projects: [
          {
            id: 'proj-1',
            name: 'My Project',
            description: 'Test',
            instructions: '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
        activeProjectId: 'proj-1',
      });
      useChatAppModeStore.setState({ appMode: 'cloud' });

      const { queryByText } = renderSheet();

      expect(queryByText('Project')).toBeTruthy();
      expect(queryByText('My Project')).toBeNull();
      expect(queryByText('Choose style')).toBeTruthy();
    });
  });

  describe('hardware back', () => {
    it('closes the sheet on back only while it is open', () => {
      const { BackHandler } = require('react-native');
      const remove = jest.fn();
      const add = jest
        .spyOn(BackHandler, 'addEventListener')
        .mockImplementation(() => ({ remove }));
      const view = renderSheet();
      expect(add).not.toHaveBeenCalled();

      fireEvent(view.getByTestId('bottom-sheet'), 'change', 0);
      const handler = add.mock.calls.at(-1)?.[1] as () => boolean;

      expect(add).toHaveBeenCalledWith('hardwareBackPress', expect.any(Function));
      expect(handler()).toBe(true);
      expect(mockSheetMethods.close).toHaveBeenCalledTimes(1);

      fireEvent(view.getByTestId('bottom-sheet'), 'change', -1);
      expect(remove).toHaveBeenCalledTimes(1);
      add.mockRestore();
    });

    it('mounts no backdrop while closed and lets taps through as it closes', () => {
      const view = renderSheet();
      const backdropLayer = () =>
        view.queryByTestId('add-to-chat-backdrop-layer', { includeHiddenElements: true });

      expect(backdropLayer()).toBeNull();

      fireEvent(view.getByTestId('bottom-sheet'), 'animate', -1, 0);
      expect(view.getByTestId('bottom-sheet-backdrop')).toBeTruthy();
      expect(backdropLayer()?.props.pointerEvents).toBe('box-none');

      fireEvent(view.getByTestId('bottom-sheet'), 'animate', 0, -1);
      expect(backdropLayer()?.props.pointerEvents).toBe('none');
      expect(view.queryByTestId('bottom-sheet-backdrop')).toBeNull();

      fireEvent(view.getByTestId('bottom-sheet'), 'change', -1);
      expect(backdropLayer()).toBeNull();
    });

    it('answers back while the sheet slides open and lets it go when that opening is closed', () => {
      const { BackHandler } = require('react-native');
      const remove = jest.fn();
      const add = jest
        .spyOn(BackHandler, 'addEventListener')
        .mockImplementation(() => ({ remove }));
      const view = renderSheet();

      fireEvent(view.getByTestId('bottom-sheet'), 'animate', -1, 0);
      const handler = add.mock.calls.at(-1)?.[1] as () => boolean;

      expect(add).toHaveBeenCalledTimes(1);
      expect(handler()).toBe(true);
      expect(mockSheetMethods.close).toHaveBeenCalledTimes(1);

      fireEvent(view.getByTestId('bottom-sheet'), 'close');
      expect(remove).toHaveBeenCalledTimes(1);
      add.mockRestore();
    });
  });

  describe('opening a system picker', () => {
    const originalOS = Platform.OS;
    function setPlatform(os: 'ios' | 'android') {
      Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
    }

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
      Object.defineProperty(Platform, 'OS', { get: () => originalOS, configurable: true });
    });

    function openSheet(overrides = {}) {
      const hostRef: { current: BottomSheet | null } = { current: null };
      const view = render(
        <AddToChatSheet {...defaultProps} {...overrides} ref={hostRef as never} />,
      );
      fireEvent(view.getByTestId('bottom-sheet'), 'change', 0);
      return { view, hostRef };
    }

    function sheetDrawn(view: ReturnType<typeof render>) {
      return (
        view.queryByTestId('bottom-sheet') !== null ||
        view.queryByTestId('bottom-sheet-backdrop') !== null
      );
    }

    it.each([
      ['Photos', 'onPhotos'],
      ['Camera', 'onCamera'],
      ['File', 'onFile'],
    ] as const)(
      'on Android, takes the sheet and its dim layer out before %s opens',
      (label, handlerName) => {
        setPlatform('android');
        if (label === 'File') {
          activateCloudAccount('picker-owner');
          useChatAppModeStore.setState({ appMode: 'cloud' });
          (fetchLibraryPage as jest.Mock).mockImplementation(() => new Promise(() => {}));
        }
        const drawnAtLaunch: boolean[] = [];
        let opened: ReturnType<typeof openSheet> | null = null;
        const launch = jest.fn(() => {
          drawnAtLaunch.push(opened ? sheetDrawn(opened.view) : true);
        });
        opened = openSheet({ [handlerName]: launch });
        const { view } = opened;
        expect(view.getByTestId('bottom-sheet-backdrop')).toBeTruthy();

        fireEvent.press(view.getByText(label));

        expect(sheetDrawn(view)).toBe(false);
        expect(launch).not.toHaveBeenCalled();

        act(() => jest.runOnlyPendingTimers());

        expect(launch).toHaveBeenCalledTimes(1);
        expect(drawnAtLaunch).toEqual([false]);
        expect(mockSheetMethods.close).not.toHaveBeenCalled();
      },
    );

    it('on Android, gives Back back to the screen once the sheet is gone', () => {
      setPlatform('android');
      const { BackHandler } = require('react-native');
      const remove = jest.fn();
      const add = jest
        .spyOn(BackHandler, 'addEventListener')
        .mockImplementation(() => ({ remove }));
      const { view } = openSheet();
      expect(add).toHaveBeenCalledTimes(1);

      fireEvent.press(view.getByText('Photos'));

      expect(remove).toHaveBeenCalledTimes(1);
      act(() => jest.runOnlyPendingTimers());
      expect(add).toHaveBeenCalledTimes(1);
      add.mockRestore();
    });

    it('on Android, opens one picker for a double tap', () => {
      setPlatform('android');
      const onPhotos = jest.fn();
      const { view } = openSheet({ onPhotos });
      const press = ownerHandler(view.getByLabelText('Photos'), 'onPress');

      act(() => {
        press();
        press();
      });
      act(() => jest.runOnlyPendingTimers());

      expect(onPhotos).toHaveBeenCalledTimes(1);
    });

    it('on Android, opens a fresh sheet after the picker that closes with its X', () => {
      setPlatform('android');
      const onPhotos = jest.fn();
      const { view, hostRef } = openSheet({ onPhotos });
      fireEvent.press(view.getByText('Photos'));
      act(() => jest.runOnlyPendingTimers());
      act(() => hostRef.current?.close());
      expect(sheetDrawn(view)).toBe(false);

      act(() => hostRef.current?.snapToIndex(0));

      const sheet = view.getByTestId('bottom-sheet');
      expect(sheet.props.index).toBe(0);
      fireEvent(sheet, 'change', 0);
      expect(view.getByTestId('bottom-sheet-backdrop')).toBeTruthy();
      fireEvent.press(view.getByLabelText('Close Add to Chat'));
      expect(mockSheetMethods.close).toHaveBeenCalledTimes(1);

      fireEvent.press(view.getByText('Photos'));
      expect(sheetDrawn(view)).toBe(false);
      act(() => jest.runOnlyPendingTimers());
      expect(onPhotos).toHaveBeenCalledTimes(2);
    });

    it('on Android, drops the picker when the screen leaves before it opens', () => {
      setPlatform('android');
      const onPhotos = jest.fn();
      const { view } = openSheet({ onPhotos });

      fireEvent.press(view.getByText('Photos'));
      view.unmount();
      act(() => jest.runOnlyPendingTimers());

      expect(onPhotos).not.toHaveBeenCalled();
    });

    it('on iOS, closes the sheet and opens Photos at once', () => {
      setPlatform('ios');
      const onPhotos = jest.fn();
      const { view } = openSheet({ onPhotos });

      fireEvent.press(view.getByText('Photos'));

      expect(mockSheetMethods.close).toHaveBeenCalledTimes(1);
      expect(onPhotos).toHaveBeenCalledTimes(1);
      expect(view.getByTestId('bottom-sheet').props.index).toBe(-1);
    });
  });
});
