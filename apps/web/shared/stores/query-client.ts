import React, { useEffect, useState } from 'react';
import {
  QueryClient,
  QueryClientProvider,
  QueryCache,
  MutationCache,
  type MutationFunctionContext,
  type MutationOptions,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import { translateUi } from '@agiworkforce/ui/translate';
import { clerkSessionSubject } from '@/lib/clerk-session';
import { offlineErrorMessage, toUserMessage } from '@/lib/user-error-message';
import { logger } from '@shared/lib/logger';

const ENABLE_REACT_QUERY_DEVTOOLS =
  process.env['NEXT_PUBLIC_ENABLE_REACT_QUERY_DEVTOOLS'] === 'true';

function getErrorMessage(error: unknown): string {
  return toUserMessage(error, 'Something went wrong. Try again.');
}

const OFFLINE_TOAST_ID = 'offline';

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

const queryCache = new QueryCache({
  onError: (error, query) => {
    logger.error(`[QueryError] ${query.queryKey.join('/')}:`, error);

    const errorMessage = (query.meta?.['errorMessage'] as string) || getErrorMessage(error);

    if (query.state.data !== undefined) {
      logger.warn(
        `[QueryError] Background refetch failed for ${query.queryKey.join('/')}, using cached data`,
      );
      return;
    }

    if (query.meta?.['silent']) return;

    if (isOffline()) {
      toast.error(offlineErrorMessage(), { id: OFFLINE_TOAST_ID });
      return;
    }

    toast.error(errorMessage);
  },
});

/**
 * Moves on when the signed-in account changes. A mutation keeps the epoch and
 * the session account it started under: once either has moved, it sends no new
 * attempt, and the callbacks in its options (useMutation and the defaults) are
 * skipped. Not fenced: callbacks passed to a single mutate call, and code after
 * an awaited mutateAsync, which still run for a request already sent. The
 * session account catches a switch the auth store has not noticed yet.
 */
let accountEpoch = 0;
const mutationAccounts = new WeakMap<
  MutationFunctionContext,
  { epoch: number; subject: string | null }
>();

export function retireAccountMutations(): void {
  accountEpoch += 1;
}

function belongsToRetiredAccount(context: MutationFunctionContext | undefined): boolean {
  const startedUnder = context ? mutationAccounts.get(context) : undefined;
  if (!startedUnder) return false;
  if (startedUnder.epoch !== accountEpoch) return true;
  const subject = clerkSessionSubject();
  return startedUnder.subject !== null && subject !== null && subject !== startedUnder.subject;
}

class AccountChangedError extends Error {
  constructor() {
    super(
      translateUi(
        'errors',
        'account.changedBeforeSave',
        'You switched accounts before this change was saved.',
      ),
    );
    this.name = 'AccountChangedError';
  }
}

type AnyFunction = (...args: any[]) => unknown;

const fencedWrappers = new WeakMap<AnyFunction, AnyFunction>();
const fencedFunctions = new WeakSet<AnyFunction>();

/** Memoised by the original, so options that did not change stay equal and wrapping twice is a no-op. */
function fenced<F extends AnyFunction>(
  original: F | undefined,
  contextIndex: number,
  whenRetired: () => unknown,
): F | undefined {
  if (!original || fencedFunctions.has(original)) return original;
  const known = fencedWrappers.get(original);
  if (known) return known as F;
  const wrapper = ((...args: unknown[]) =>
    belongsToRetiredAccount(args[contextIndex] as MutationFunctionContext | undefined)
      ? whenRetired()
      : original(...args)) as F;
  fencedWrappers.set(original, wrapper);
  fencedFunctions.add(wrapper);
  return wrapper;
}

function fenceMutationOptions<T extends MutationOptions<any, any, any, any>>(options: T): T {
  return {
    ...options,
    mutationFn: fenced(options.mutationFn, 1, () => Promise.reject(new AccountChangedError())),
    onSuccess: fenced(options.onSuccess, 3, () => undefined),
    onError: fenced(options.onError, 3, () => undefined),
    onSettled: fenced(options.onSettled, 4, () => undefined),
  };
}

class AccountFencedQueryClient extends QueryClient {
  /**
   * Offline, a read with nothing cached fails at once. Left to the library it
   * pauses, which is neither loading nor an error, so a screen would present
   * the missing answer as an empty one. A read with cached data still pauses
   * and keeps showing it.
   */
  override defaultQueryOptions(options: any): any {
    const defaulted = super.defaultQueryOptions(options);
    if (defaulted === options || defaulted.networkMode) return defaulted;
    const cached = this.getQueryCache().get(defaulted.queryHash)?.state.data;
    return cached === undefined ? { ...defaulted, networkMode: 'always' } : defaulted;
  }

  override defaultMutationOptions<T extends MutationOptions<any, any, any, any>>(options?: T): T {
    const defaulted = super.defaultMutationOptions(options);
    return defaulted === options ? defaulted : fenceMutationOptions(defaulted);
  }
}

const mutationCache = new MutationCache({
  onMutate: (_variables, _mutation, context) => {
    mutationAccounts.set(context, { epoch: accountEpoch, subject: clerkSessionSubject() });
  },
  onError: (error, _variables, _context, mutation, mutationContext) => {
    if (belongsToRetiredAccount(mutationContext)) {
      logger.debug(
        `[MutationError] ${mutation.options.mutationKey?.join('/') || 'unknown'} dropped after an account change`,
      );
      return;
    }
    logger.error(`[MutationError] ${mutation.options.mutationKey?.join('/') || 'unknown'}:`, error);

    const errorMessage = (mutation.meta?.['errorMessage'] as string) || getErrorMessage(error);

    if (!mutation.options.onError) {
      toast.error(errorMessage);
    }
  },
  onSuccess: (_data, _variables, _context, mutation) => {
    logger.debug(`[MutationSuccess] ${mutation.options.mutationKey?.join('/') || 'unknown'}`);
  },
});

export const queryClient: QueryClient = new AccountFencedQueryClient({
  queryCache,
  mutationCache,
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,

      gcTime: 10 * 60 * 1000,

      retry: (failureCount, error: unknown) => {
        if (isOffline()) return false;
        if (error && typeof error === 'object' && 'status' in error) {
          const status = (error as { status: number }).status;
          if (status >= 400 && status < 500) {
            return false;
          }
        }
        return failureCount < 3;
      },

      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),

      refetchOnWindowFocus: false,

      refetchOnReconnect: true,

      refetchInterval: false,

      throwOnError: false,
    },
    mutations: {
      // A change goes out once, when the person asks for it. Sent again after a lost
      // answer it could happen twice, and held while offline it would happen later.
      networkMode: 'always',
      retry: false,

      throwOnError: false,
    },
  },
});

/**
 * Empties the cache once no account is signed in. Active queries go back to
 * pending without fetching, so nothing is asked for as a visitor; each one
 * reads again when its screen mounts or its key changes. A read in flight is
 * cancelled, so its answer never lands.
 */
export async function forgetAccountQueries(): Promise<void> {
  await queryClient.cancelQueries();
  queryClient.removeQueries({ type: 'inactive' });
  for (const query of queryClient.getQueryCache().getAll()) query.reset();
}

interface QueryProviderProps {
  children: React.ReactNode;
}

function QueryDevtools() {
  const [Devtools, setDevtools] = useState<React.ComponentType<Record<string, unknown>> | null>(
    null,
  );

  useEffect(() => {
    if (process.env.NODE_ENV !== 'development' || !ENABLE_REACT_QUERY_DEVTOOLS) return;

    let mounted = true;
    void import('@tanstack/react-query-devtools').then((mod) => {
      if (mounted) setDevtools(() => mod.ReactQueryDevtools);
    });

    return () => {
      mounted = false;
    };
  }, []);

  return Devtools
    ? React.createElement(Devtools, {
        initialIsOpen: false,
        buttonPosition: 'bottom-right',
      })
    : null;
}

export const QueryProvider: React.FC<QueryProviderProps> = ({ children }) => {
  return React.createElement(
    QueryClientProvider,
    { client: queryClient },
    children,
    React.createElement(QueryDevtools),
  );
};

export const queryKeys = {
  billing: {
    all: () => ['billing'] as const,
    plan: (userId: string) => ['billing', 'plan', userId] as const,
    upgradeWaitlist: (userId: string) => ['billing', 'upgrade-waitlist', userId] as const,
  },

  settings: {
    preferences: (userId?: string) => ['settings', 'preferences', userId] as const,
    apiKeys: (userId?: string) => ['settings', 'apiKeys', userId] as const,
    accountDeletionStatus: () => ['settings', 'accountDeletionStatus'] as const,
  },

  connectors: {
    permissions: () => ['connectors', 'permissions'] as const,
  },

  media: {
    availability: () => ['media', 'availability'] as const,
  },

  skills: {
    catalog: () => ['skills', 'catalog'] as const,
  },
} as const;
