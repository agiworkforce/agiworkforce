import { act, render } from '@testing-library/react';
import { createElement } from 'react';
import { vi } from 'vitest';

import { flushMicrotasks, releaseLocaleReads } from '@/app/i18n/__tests__/held-locale-backend';

type Namespace = 'appearance' | 'language' | 'custom_commands';
type PreferencesClientModule = typeof import('@/app/settings/_lib/preferences-client');

/** What each account saved on the server, by namespace. */
export const accounts: Record<string, Partial<Record<Namespace, Record<string, unknown>>>> = {};
/** Every save, with the account the session named when it was sent. */
export const writes: Array<{ user: string; namespace: string; patch: unknown }> = [];

export const session = { isLoaded: true, isSignedIn: true, userId: 'user_a' };
export const appTheme = { theme: 'system', setTheme: () => undefined };

const heldAccounts = new Set<string>();
const heldReads: Array<() => void> = [];

export function holdReadsOf(user: string): void {
  heldAccounts.add(user);
}

export function answerHeldReads(): void {
  heldAccounts.clear();
  for (const answer of heldReads.splice(0)) answer();
}

export async function preferencesClient(
  importOriginal: () => Promise<PreferencesClientModule>,
): Promise<PreferencesClientModule> {
  return {
    ...(await importOriginal()),
    fetchStoredPreferenceNamespace: (async (namespace: Namespace) => {
      const user = session.userId;
      const stored = () => accounts[user]?.[namespace] ?? {};
      if (!heldAccounts.has(user)) return stored();
      return new Promise<Record<string, unknown>>((resolve) =>
        heldReads.push(() => resolve(stored())),
      );
    }) as PreferencesClientModule['fetchStoredPreferenceNamespace'],
    savePreferenceNamespace: (async (namespace: string, patch: unknown) => {
      writes.push({ user: session.userId, namespace, patch });
      return { version: null };
    }) as PreferencesClientModule['savePreferenceNamespace'],
  };
}

export function languageWritesInto(user: string): unknown[] {
  return writes
    .filter((write) => write.user === user && write.namespace === 'language')
    .map((write) => write.patch);
}

export async function step(action: () => void = () => undefined): Promise<void> {
  await act(async () => {
    action();
    await flushMicrotasks();
  });
}

/** Lets every language bundle asked for so far load, the way the lazy backend answers. */
export async function bundlesLoad(): Promise<void> {
  for (let round = 0; round < 3; round += 1) await step(releaseLocaleReads);
}

/**
 * Mounts the sync signed in as `user` after the startup language restore has settled, then
 * lets that account's read answer. A language bundle the read asks for is left loading.
 */
export async function mountSignedInAs(
  user: string,
  CloudSettingsSync: () => null,
): Promise<ReturnType<typeof render>> {
  session.userId = user;
  holdReadsOf(user);
  const view = render(createElement(CloudSettingsSync));
  await step();
  await step(() => vi.runOnlyPendingTimers());
  await bundlesLoad();
  await step(answerHeldReads);
  return view;
}

export async function switchTo(
  view: ReturnType<typeof render>,
  user: string,
  CloudSettingsSync: () => null,
): Promise<void> {
  session.userId = user;
  view.rerender(createElement(CloudSettingsSync));
  await step();
}
