import { useCallback, useEffect, useRef, useState } from 'react';
import { LIBRARY_DEFAULT_SORT, type LibrarySort } from '@agiworkforce/cloud-contracts';
import { useAuthStore } from '@/src/features/auth/store';
import {
  deleteLibraryAsset,
  fetchLibraryPage,
  LIBRARY_PAGE_SIZE,
  permanentlyDeleteLibraryAsset,
  restoreLibraryAsset,
  type LibraryAsset,
  type LibraryScope,
} from './libraryClient';
import { useLibraryCacheStore } from './libraryCacheStore';

export interface LibraryAssetsState {
  assets: LibraryAsset[];
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  showingCachedPage: boolean;
  signedOut: boolean;
  storageUsedBytes: number | null;
  storageLimitBytes: number | null;
  downloadUsedBytes: number | null;
  downloadLimitBytes: number | null;
  refresh: () => void;
  revalidate: () => void;
  loadMore: () => void;
  removeAsset: (id: string) => Promise<void>;
  restoreAsset: (id: string) => Promise<void>;
  permanentlyDeleteAsset: (id: string) => Promise<void>;
}

const NO_STORAGE = {
  ownerId: null,
  used: null,
  limit: null,
  downloadUsed: null,
  downloadLimit: null,
};

const LIBRARY_LOAD_ERROR = 'The Library could not be reached. Pull to try again.';

export function useLibraryAssets(
  search: string,
  sort: LibrarySort = LIBRARY_DEFAULT_SORT,
  scope: LibraryScope = {},
): LibraryAssetsState {
  const { origin, kind, deleted, sources } = scope;
  const filterKey = `${origin ?? ''}|${kind ?? ''}|${deleted ? 'deleted' : ''}`;
  const scopeKey = `${filterKey}|${sources?.join(',') ?? ''}`;
  const defaultScope = filterKey === '||';
  const ownerId = useAuthStore((state) => state.clerkUserId);
  const ownerIdRef = useRef(ownerId);
  ownerIdRef.current = ownerId;
  const rememberLibraryPage = useLibraryCacheStore((state) => state.rememberLibraryPage);
  const removeLibraryAsset = useLibraryCacheStore((state) => state.removeLibraryAsset);
  const readLibraryPage = useLibraryCacheStore((state) => state.readLibraryPage);
  const clearLibraryCache = useLibraryCacheStore((state) => state.clearLibraryCache);

  const [assets, setAssets] = useState<LibraryAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loadedScope, setLoadedScope] = useState<{
    ownerId: string;
    search: string;
    sort: LibrarySort;
    scopeKey: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [storage, setStorage] = useState<{
    ownerId: string | null;
    used: number | null;
    limit: number | null;
    downloadUsed: number | null;
    downloadLimit: number | null;
  }>(NO_STORAGE);
  const [showingCachedPage, setShowingCachedPage] = useState(false);
  const requestRef = useRef(0);
  const assetsRef = useRef(assets);
  assetsRef.current = assets;
  const removalEpochRef = useRef(0);

  const dropLoadedAsset = useCallback((id: string) => {
    const wasLoaded = assetsRef.current.some((asset) => asset.id === id);
    setAssets((current) => current.filter((asset) => asset.id !== id));
    if (!wasLoaded) return;
    removalEpochRef.current += 1;
    setNextOffset((current) => (current === null ? current : Math.max(0, current - 1)));
  }, []);

  const loadFirstPage = useCallback(
    async (mode: 'initial' | 'refresh' | 'silent') => {
      if (!ownerId) {
        requestRef.current += 1;
        clearLibraryCache();
        setAssets([]);
        setHasMore(false);
        setNextOffset(null);
        setLoadedScope(null);
        setStorage(NO_STORAGE);
        setShowingCachedPage(false);
        setError(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const request = requestRef.current + 1;
      requestRef.current = request;
      if (mode === 'refresh') setRefreshing(true);
      else if (mode === 'initial') setLoading(true);
      setLoadingMore(false);
      if (mode !== 'silent') {
        setError(null);
        setShowingCachedPage(false);
      }

      try {
        const page = await fetchLibraryPage({
          offset: 0,
          search,
          sort,
          origin,
          kind,
          deleted,
          ...(sources ? { sources } : {}),
        });
        if (requestRef.current !== request || ownerIdRef.current !== ownerId) return;
        setAssets(page.assets);
        setNextOffset(page.nextOffset);
        setHasMore(page.hasMore);
        setLoadedScope({ ownerId, search, sort, scopeKey });
        setShowingCachedPage(false);
        setError(null);
        if (!deleted) {
          setStorage({
            ownerId,
            used: page.storageUsedBytes ?? null,
            limit: page.storageLimitBytes ?? null,
            downloadUsed: page.downloadUsedBytes ?? null,
            downloadLimit: page.downloadLimitBytes ?? null,
          });
        }
        if (!search.trim() && sort === LIBRARY_DEFAULT_SORT && defaultScope)
          rememberLibraryPage(ownerId, page.assets);
      } catch {
        if (requestRef.current !== request || ownerIdRef.current !== ownerId) return;
        if (mode === 'silent') return;
        const cached =
          search.trim() || sort !== LIBRARY_DEFAULT_SORT || !defaultScope
            ? null
            : readLibraryPage(ownerId);
        setAssets(cached ?? []);
        if (!deleted) setStorage(NO_STORAGE);
        setLoadedScope({ ownerId, search, sort, scopeKey });
        setHasMore(false);
        setNextOffset(null);
        setShowingCachedPage(Boolean(cached));
        setError(LIBRARY_LOAD_ERROR);
      } finally {
        if (requestRef.current === request && ownerIdRef.current === ownerId) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [
      clearLibraryCache,
      defaultScope,
      deleted,
      kind,
      origin,
      ownerId,
      readLibraryPage,
      rememberLibraryPage,
      scopeKey,
      search,
      sort,
      sources,
    ],
  );

  useEffect(() => {
    void loadFirstPage('initial');
  }, [loadFirstPage]);

  const refresh = useCallback(() => {
    void loadFirstPage('refresh');
  }, [loadFirstPage]);

  const scopeLoaded =
    loadedScope?.ownerId === ownerId &&
    loadedScope.search === search &&
    loadedScope.sort === sort &&
    loadedScope.scopeKey === scopeKey;

  const revalidate = useCallback(() => {
    if (loading || refreshing || !scopeLoaded) return;
    void loadFirstPage('silent');
  }, [loadFirstPage, loading, refreshing, scopeLoaded]);

  const loadMore = useCallback(() => {
    if (
      !ownerId ||
      loadedScope?.ownerId !== ownerId ||
      loadedScope.search !== search ||
      loadedScope.sort !== sort ||
      loadedScope.scopeKey !== scopeKey ||
      !hasMore ||
      nextOffset === null ||
      loadingMore ||
      loading ||
      refreshing ||
      showingCachedPage
    )
      return;
    const request = requestRef.current;
    const removalEpoch = removalEpochRef.current;
    const offset = nextOffset;
    setLoadingMore(true);
    void fetchLibraryPage({
      offset,
      limit: LIBRARY_PAGE_SIZE,
      search,
      sort,
      origin,
      kind,
      deleted,
      ...(sources ? { sources } : {}),
    })
      .then((page) => {
        if (requestRef.current !== request || ownerIdRef.current !== ownerId) return;
        if (removalEpochRef.current !== removalEpoch) return;
        setAssets((current) => {
          const seen = new Set(current.map((asset) => asset.id));
          return [...current, ...page.assets.filter((asset) => !seen.has(asset.id))];
        });
        setNextOffset(page.nextOffset);
        setHasMore(page.hasMore);
      })
      .catch(() => {
        if (requestRef.current !== request || ownerIdRef.current !== ownerId) return;
        setError(LIBRARY_LOAD_ERROR);
        setHasMore(false);
      })
      .finally(() => {
        if (requestRef.current === request && ownerIdRef.current === ownerId) setLoadingMore(false);
      });
  }, [
    deleted,
    hasMore,
    kind,
    origin,
    scopeKey,
    loadedScope,
    loading,
    loadingMore,
    nextOffset,
    ownerId,
    refreshing,
    search,
    showingCachedPage,
    sort,
    sources,
  ]);

  const removeAsset = useCallback(
    async (id: string) => {
      if (!ownerId) return;
      await deleteLibraryAsset(id);
      if (ownerIdRef.current !== ownerId) return;
      dropLoadedAsset(id);
      removeLibraryAsset(ownerId, id);
    },
    [dropLoadedAsset, ownerId, removeLibraryAsset],
  );

  const restoreAsset = useCallback(
    async (id: string) => {
      if (!ownerId) return;
      await restoreLibraryAsset(id);
      if (ownerIdRef.current !== ownerId) return;
      dropLoadedAsset(id);
    },
    [dropLoadedAsset, ownerId],
  );

  const permanentlyDeleteAsset = useCallback(
    async (id: string) => {
      if (!ownerId) return;
      await permanentlyDeleteLibraryAsset(id);
      if (ownerIdRef.current !== ownerId) return;
      dropLoadedAsset(id);
      removeLibraryAsset(ownerId, id);
    },
    [dropLoadedAsset, ownerId, removeLibraryAsset],
  );

  return {
    assets: scopeLoaded ? assets : [],
    loading: loading || (Boolean(ownerId) && !scopeLoaded),
    refreshing,
    loadingMore,
    hasMore,
    error,
    showingCachedPage,
    signedOut: !ownerId,
    storageUsedBytes: storage.ownerId === ownerId ? storage.used : null,
    storageLimitBytes: storage.ownerId === ownerId ? storage.limit : null,
    downloadUsedBytes: storage.ownerId === ownerId ? storage.downloadUsed : null,
    downloadLimitBytes: storage.ownerId === ownerId ? storage.downloadLimit : null,
    refresh,
    revalidate,
    loadMore,
    removeAsset,
    restoreAsset,
    permanentlyDeleteAsset,
  };
}
