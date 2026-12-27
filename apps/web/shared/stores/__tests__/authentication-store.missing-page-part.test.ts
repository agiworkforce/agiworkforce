import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { signOutSdk } from '@/lib/identity/__tests__/sign-out-sdk-fixture';

vi.mock('@/features/chat/stores/research-panel-store', () => new Promise(() => undefined));

import { useAuthStore } from '../authentication-store';

const DRAFT_KEY = 'agi-composer-draft:v1:next';
const ACCOUNT = { id: 'user-a', email: 'a@example.com', role: 'user' };

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(window, 'Clerk');
  localStorage.clear();
});

it('clears this browser after a log out although one part of the page never arrives', async () => {
  const sdk = signOutSdk();
  Object.defineProperty(window, 'Clerk', { configurable: true, value: sdk.clerk });
  useAuthStore.getState().updateUser(ACCOUNT);
  localStorage.setItem(DRAFT_KEY, '{"accountId":"user-a","text":"private words"}');

  const loggedOut = vi.fn();
  const attempt = useAuthStore.getState().logout().then(loggedOut);
  await vi.waitFor(() => expect(sdk.state.alive).toEqual([]));
  await vi.waitFor(() => expect(loggedOut).toHaveBeenCalled(), { timeout: 15_000 });
  await attempt;
  expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  expect(useAuthStore.getState().user).toBeNull();
}, 60_000);
