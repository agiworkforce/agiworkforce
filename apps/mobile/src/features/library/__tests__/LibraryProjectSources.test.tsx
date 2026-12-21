/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import {
  LibraryListResponseSchema,
  LIBRARY_ITEM_SOURCES,
  type LibraryItem,
} from '@agiworkforce/cloud-contracts';
import { actionMenuLabels, chooseActionMenuItem } from '@/test-utils/actionMenu';
import { API_URL } from '@/lib/constants';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useNavigation: () => ({ openDrawer: jest.fn(), navigate: jest.fn(), goBack: jest.fn() }),
  useFocusEffect: (cb: () => void | (() => void)) => {
    const React = require('react');
    // eslint-disable-next-line react-hooks/exhaustive-deps
    React.useEffect(() => cb(), []);
  },
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ openDrawer: jest.fn() }),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('expo-image', () => {
  const RN = require('react-native');
  return { Image: (props: Record<string, unknown>) => <RN.View {...props} /> };
});

jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  return new Proxy({}, { get: () => (props: Record<string, unknown>) => <RN.View {...props} /> });
});

jest.mock('@/src/ui/theme', () => {
  const actual = jest.requireActual('@/src/ui/theme/tokens');
  return {
    useThemeColors: () => actual.lightColors,
    useTheme: () => ({ colors: actual.lightColors, isDark: false }),
  };
});

jest.mock('@/src/navigation/openNearestDrawer', () => ({ openNearestDrawer: jest.fn() }));

jest.mock('@/stores/chatStore', () => ({
  useChatStore: (selector: (state: { conversations: never[]; messages: object }) => unknown) =>
    selector({ conversations: [], messages: {} }),
}));

jest.mock('@/src/features/chat/store/appModeStore', () => ({
  useChatAppModeStore: (selector: (state: { appMode: 'cloud' }) => unknown) =>
    selector({ appMode: 'cloud' }),
}));

jest.mock('@/src/features/artifacts/store', () => ({
  useArtifactStore: (
    selector: (state: {
      artifacts: never[];
      cloudArtifacts: never[];
      cloudArtifactsOwnerId: null;
    }) => unknown,
  ) => selector({ artifacts: [], cloudArtifacts: [], cloudArtifactsOwnerId: null }),
  mergeMobileArtifactsForGallery: () => [],
  accentColorForKind: () => '#fff',
}));

jest.mock('@/src/features/auth/store', () => ({
  useAuthStore: (selector: (state: { clerkUserId: null }) => unknown) =>
    selector({ clerkUserId: null }),
}));

jest.mock('@/src/features/auth/services/accountScopedUiState', () => ({
  captureAccountScopedUiState: () => ({ scope: 'cloud' }),
  isAccountScopedUiStateOwned: () => true,
}));

jest.mock('@/services/authSession', () => ({
  getAuthHeaders: async () => ({ Authorization: 'Bearer test-session' }),
}));

const mockPreview = jest.fn();
jest.mock('@/src/features/chat/components/ImageFullScreen', () => ({
  ImageFullScreen: (props: { visible: boolean; onDelete?: () => void }) => {
    mockPreview(props);
    return null;
  },
}));

jest.mock('@/src/features/chat/components/ReportFlagButton', () => ({ ReportSheet: () => null }));

jest.mock('@/src/features/library/MediaJobsSection', () => ({ MediaJobsSection: () => null }));

const mockStageAttachments = jest.fn();
jest.mock('@/src/features/chat/composerHandoff', () => ({
  ...jest.requireActual('@/src/features/chat/composerHandoff'),
  stageComposerAttachments: (...args: unknown[]) => mockStageAttachments(...args),
}));

const mockDownload = jest.fn();
jest.mock('@/services/fileCreation', () => ({
  ...jest.requireActual('@/services/fileCreation'),
  downloadGeneratedFile: (...args: unknown[]) => mockDownload(...args),
  shareFile: jest.fn(),
}));

const PROJECT_ID = '66666666-6666-4666-8666-666666666666';
const FILE_ID = '77777777-7777-4777-8777-777777777777';
const PROJECT_ITEM: LibraryItem = {
  id: FILE_ID,
  file_name: 'lighthouse notes.txt',
  mime_type: 'text/plain',
  kind: 'file',
  byte_count: 412,
  uri: `/api/projects/${PROJECT_ID}/knowledge-files/${FILE_ID}`,
  surface: 'file',
  previewable: true,
  origin: 'uploaded',
  source_surface: 'web',
  provider: null,
  model: null,
  prompt: null,
  created_at: '2026-12-09T10:00:00.000Z',
  updated_at: '2026-12-09T10:05:00.000Z',
  conversation_id: null,
  source: 'project',
  project: { id: PROJECT_ID, name: 'QA Garden' },
};

const mockAssets: unknown[] = [];
const mockRemoveAsset = jest.fn();
const mockUseLibraryAssets = jest.fn();
jest.mock('@/src/features/library/useLibraryAssets', () => ({
  useLibraryAssets: (...args: unknown[]) => {
    mockUseLibraryAssets(...args);
    return {
      assets: mockAssets,
      loading: false,
      refreshing: false,
      loadingMore: false,
      hasMore: false,
      error: null,
      showingCachedPage: false,
      signedOut: false,
      storageUsedBytes: null,
      storageLimitBytes: null,
      downloadUsedBytes: null,
      downloadLimitBytes: null,
      refresh: jest.fn(),
      revalidate: jest.fn(),
      loadMore: jest.fn(),
      removeAsset: mockRemoveAsset,
      restoreAsset: jest.fn(),
      permanentlyDeleteAsset: jest.fn(),
    };
  },
}));

import { LibraryScreen, scopeForFilter } from '@/src/features/library';
import {
  isLibraryManagedAsset,
  libraryListPath,
  mapLibraryItem,
} from '@/src/features/library/libraryClient';

describe('project sources in the phone Library', () => {
  let alert: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockAssets.splice(0, mockAssets.length, mapLibraryItem(PROJECT_ITEM));
    mockDownload.mockResolvedValue('file:///cache/lighthouse-notes.txt');
    alert = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
  });

  afterEach(() => {
    alert.mockRestore();
  });

  describe('the library client', () => {
    it('reads a project row from the shared contract as a project source named after its project', () => {
      const page = LibraryListResponseSchema.parse({
        items: [PROJECT_ITEM],
        has_more: false,
        next_offset: null,
      });
      const asset = mapLibraryItem(page.items[0]!);

      expect(asset).toMatchObject({
        id: FILE_ID,
        kind: 'document',
        fileName: 'lighthouse notes.txt',
        uri: PROJECT_ITEM.uri,
        byteCount: 412,
        sourceLabel: 'QA Garden',
        managedInLibrary: false,
        project: { id: PROJECT_ID, name: 'QA Garden' },
      });
      expect(isLibraryManagedAsset(asset)).toBe(false);
    });

    it('treats a row from a server without sources, and a cached asset, as a Library file', () => {
      const { source: _source, project: _project, ...legacy } = PROJECT_ITEM;
      const asset = mapLibraryItem({ ...legacy, origin: 'uploaded' });

      expect(isLibraryManagedAsset(asset)).toBe(true);
      expect(asset.project).toBeUndefined();
      expect(asset.sourceLabel).toBe('Upload');
      expect(isLibraryManagedAsset({})).toBe(true);
    });

    it('asks for project sources only when a caller names them', () => {
      expect(libraryListPath({})).toBe('/api/library?limit=24&offset=0&sort=modified');
      expect(libraryListPath({ sources: LIBRARY_ITEM_SOURCES })).toBe(
        '/api/library?source=library%2Cproject&limit=24&offset=0&sort=modified',
      );
    });

    it('lists project sources on every Library filter except Recently deleted', () => {
      for (const filter of ['all', 'documents', 'uploads', 'generated'] as const) {
        expect({ filter, sources: scopeForFilter(filter, false).sources }).toEqual({
          filter,
          sources: LIBRARY_ITEM_SOURCES,
        });
      }
      expect(scopeForFilter('all', true)).toEqual({ deleted: true });
    });
  });

  describe('the Library screen', () => {
    it('asks the Library hook for project sources', () => {
      render(<LibraryScreen />);
      const [, , scope] = mockUseLibraryAssets.mock.calls.at(-1) as [string, string, object];
      expect(scope).toEqual({ sources: LIBRARY_ITEM_SOURCES });
    });

    it('names the project on the tile', () => {
      const screen = render(<LibraryScreen />);
      expect(screen.getByText(/QA Garden/)).toBeTruthy();
    });

    it('offers Open project and no Delete for a project source', () => {
      const screen = render(<LibraryScreen />);
      fireEvent(screen.getByTestId(`library-document-card-${FILE_ID}`), 'longPress');

      expect(actionMenuLabels()).toEqual(['Add to chat', 'Open project', 'Share']);
      chooseActionMenuItem('Open project');
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/(app)/projects/[id]',
        params: { id: PROJECT_ID },
      });
      expect(mockRemoveAsset).not.toHaveBeenCalled();
    });

    it('adds a project source to a new chat as its own copy of the bytes, not a Library id', async () => {
      const screen = render(<LibraryScreen />);
      fireEvent(screen.getByTestId(`library-document-card-${FILE_ID}`), 'longPress');
      chooseActionMenuItem('Add to chat');
      await act(async () => {});

      expect(mockDownload).toHaveBeenCalledWith(
        expect.stringMatching(new RegExp(`${PROJECT_ITEM.uri}$`)),
        'lighthouse notes.txt',
      );
      expect(mockStageAttachments).toHaveBeenCalledWith('new-chat', [
        {
          id: `library-${FILE_ID}`,
          uri: 'file:///cache/lighthouse-notes.txt',
          mimeType: 'text/plain',
          fileName: 'lighthouse notes.txt',
          fileSize: 412,
        },
      ]);
      expect(mockPush).toHaveBeenCalledWith('/(app)/(tabs)/chat');
    });

    it('says so when a project source cannot be downloaded for the chat', async () => {
      mockDownload.mockRejectedValue(new Error('offline'));
      const screen = render(<LibraryScreen />);
      fireEvent(screen.getByTestId(`library-document-card-${FILE_ID}`), 'longPress');
      chooseActionMenuItem('Add to chat');
      await act(async () => {});

      expect(mockStageAttachments).not.toHaveBeenCalled();
      expect(alert).toHaveBeenCalledWith(
        'Could not add this file',
        'The file could not be downloaded. Try again.',
      );
    });

    it('draws a project picture from its project, signed in', async () => {
      mockAssets.splice(
        0,
        mockAssets.length,
        mapLibraryItem({
          ...PROJECT_ITEM,
          kind: 'image',
          mime_type: 'image/png',
          file_name: 'bed.png',
        }),
      );
      const screen = render(<LibraryScreen />);
      await act(async () => {});

      expect(screen.getByLabelText('bed.png').props.source).toMatchObject({
        uri: `${API_URL}${PROJECT_ITEM.uri}`,
        headers: { Authorization: 'Bearer test-session' },
      });
    });

    it('offers no Delete in the full-screen preview of a project picture', () => {
      const picture = { ...PROJECT_ITEM, kind: 'image', mime_type: 'image/png' } as const;
      mockAssets.splice(0, mockAssets.length, mapLibraryItem({ ...picture, file_name: 'bed.png' }));
      render(<LibraryScreen initialImageId={FILE_ID} />);
      expect(mockPreview.mock.calls.at(-1)?.[0]).toMatchObject({
        visible: true,
        onDelete: undefined,
      });

      mockAssets.splice(
        0,
        mockAssets.length,
        mapLibraryItem({ ...picture, source: 'library', project: undefined }),
      );
      render(<LibraryScreen initialImageId={FILE_ID} />);
      expect(mockPreview.mock.calls.at(-1)?.[0]).toMatchObject({
        visible: true,
        onDelete: expect.any(Function),
      });
    });

    it('leaves a project source out of Select all, so a bulk delete never reaches it', () => {
      const screen = render(<LibraryScreen />);
      fireEvent.press(screen.getByLabelText('Library options'));
      chooseActionMenuItem('Select saved files');

      expect(screen.queryByLabelText('Select lighthouse notes.txt')).toBeNull();
      expect(screen.getByLabelText('Open lighthouse notes.txt')).toBeTruthy();
    });
  });
});
