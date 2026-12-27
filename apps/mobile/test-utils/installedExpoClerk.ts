import { createElement } from 'react';
import { act, render } from '@testing-library/react-native';
import type { getClerkInstance } from '@clerk/expo';
import type { SessionEndingClerk } from '@/services/endClerkSession';
import type { InstalledClerk, SignInService } from './installedClerk';

/**
 * The installed `ClerkProvider` of `@clerk/expo` as the root layout renders it, with the iOS and
 * Android half of the SDK (`@clerk/expo-native-components`) held in memory. That half owns the
 * token of the phone, keeps its own list of the sessions, and says so when the list changed.
 */

type Fetch = SignInService['fetch'];

interface NativeHalf {
  service: SignInService;
  token: string | null;
  sessionIds: string[];
  lastActive: string | null;
  listeners: Set<() => void>;
}

let phone: NativeHalf;
let phones = 0;

const listChanged = () => {
  for (const listener of phone.listeners) listener();
};

const CLERK_EXPO_MODULE = {
  bridgeVersion: 2,
  configure: async (_key: string, seed: string | null) => {
    phone.token ??= seed;
  },
  getDeviceToken: async () => phone.token,
  setDeviceToken: async (token: string | null, expected: string | null) => {
    if (phone.token !== expected) return false;
    phone.token = token;
    return true;
  },
  refreshClient: async () => {
    const answer = await phone.service.fetch('https://clerk.example.com/v1/client');
    const { response } = (await answer.json()) as {
      response: { sessions: { id: string }[]; last_active_session_id: string | null };
    };
    const sessionIds = response.sessions.map(({ id }) => id);
    const lastActive = response.last_active_session_id;
    if (sessionIds.join() === phone.sessionIds.join() && lastActive === phone.lastActive) return;
    Object.assign(phone, { sessionIds, lastActive });
    listChanged();
  },
  addListener: (_event: string, listener: () => void) => {
    const { listeners } = phone;
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  },
};

/** Lets the two halves of the SDK tell each other what changed, until both are quiet. */
export const settle = () =>
  act(async () => void (await new Promise((resolve) => setTimeout(resolve, 60))));

export async function openAppWithInstalledClerk(service: SignInService) {
  phone = { service, token: null, sessionIds: [], lastActive: null, listeners: new Set() };
  let answer: Fetch = service.fetch;
  const scope = globalThis as unknown as {
    fetch: unknown;
    expo: { modules: Record<string, unknown> };
  };
  scope.fetch = ((...args) => answer(...args)) as Fetch;
  scope.expo.modules['ClerkExpo'] = CLERK_EXPO_MODULE;
  // The SDK looks for its other half when it is loaded.
  const { ClerkProvider, getClerkInstance: instance } =
    jest.requireActual<typeof import('@clerk/expo')>('@clerk/expo');

  const stored = new Map<string, string>();
  const get = async (key: string) => stored.get(key) ?? null;
  const set = async (key: string, value: string) => void stored.set(key, value);
  const tokenCache = { getToken: get, saveToken: set };
  const resourceCache = () => ({ get, set });
  // The SDK keeps one instance for each key, so every key is another phone.
  phones += 1;
  const publishableKey = `pk_live_${Buffer.from(`clerk.phone-${phones}.example.com$`).toString('base64')}`;
  render(
    createElement(ClerkProvider, {
      publishableKey,
      tokenCache,
      __experimental_resourceCache: resourceCache,
      children: null,
    }),
  );
  await settle();

  return {
    clerk: instance({ publishableKey }) as unknown as InstalledClerk &
      SessionEndingClerk &
      ReturnType<typeof getClerkInstance>,
    /** What the SDK keeps on the phone for a start without a connection, by the name it gives it. */
    storedCopy: (name: 'client' | 'session_jwt') =>
      [...stored].find(([key]) => key.startsWith(`__clerk_cache_${name}`))?.[1] ?? null,
    nativeSessionIds: () => phone.sessionIds,
    phoneToken: () => phone.token,
    /** The iOS or Android half says that something changed, and the SDK looks up the sessions. */
    listChanged,
    /** The SDK asks for the list of sessions now, and the answer written now arrives on `arrive`. */
    delayedList: async () => {
      let arrive!: () => void;
      const arrived = new Promise<void>((resolve) => (arrive = resolve));
      const written = new Promise<void>((resolve) => {
        answer = async (...args) => {
          const response = await service.fetch(...args);
          if (!new URL(String(args[0])).pathname.endsWith('/client')) return response;
          answer = service.fetch;
          resolve();
          await arrived;
          return response;
        };
      });
      listChanged();
      await written;
      return { arrive };
    },
  };
}
