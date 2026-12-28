import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isBillingPolicyReady } from './billing-policy';
import { useBillingStore } from './web-auth-store';

const TOKEN = `h.${btoa(JSON.stringify({ sub: 'user-1', sid: 'session-1' }))}.s`;
const ME = {
  id: 'user-1',
  email: 'user@example.com',
  name: 'User',
  avatar_url: null,
  created_at: null,
  updated_at: 0,
  plan: { tier: 'max', display_name: 'Max', status: 'active', current_period_end: null },
  feature_flags: { advanced_model_access: true },
  routing_preferences: {},
};
const planIsKnown = () => isBillingPolicyReady(useBillingStore.getState());
const planSeen: unknown[] = [];
let stopWatching: () => void;

function cookiesChange(clientUat: string, token: string | null) {
  document.cookie = `__client_uat=${clientUat}; path=/`;
  document.cookie = `__session=${token ?? ''}; path=/${token === null ? '; max-age=0' : ''}`;
  window.dispatchEvent(new Event('online'));
}

beforeEach(() => {
  cookiesChange('1760000000', TOKEN);
  cookiesChange('0', null);
  expect(planIsKnown()).toBe(false);
  planSeen.length = 0;
  stopWatching = useBillingStore.subscribe((state) => {
    if (isBillingPolicyReady(state)) planSeen.push(state.subscription?.tier ?? 'none');
  });
});

afterEach(() => {
  stopWatching();
  document.cookie = '__client_uat=; path=/; max-age=0';
  document.cookie = '__session=; path=/; max-age=0';
  vi.unstubAllGlobals();
});

it('names no plan while a session is back and its token is not', async () => {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      asked.push(document.cookie);
      return Response.json(ME);
    }),
  );
  cookiesChange('1760000001', null);
  expect(planIsKnown()).toBe(false);
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(planIsKnown()).toBe(false);
  expect(asked).toEqual([]);

  cookiesChange('1760000001', TOKEN);
  await vi.waitFor(() => expect(planIsKnown()).toBe(true));
  expect([...new Set(planSeen)]).toEqual(['max']);
  expect(asked).toHaveLength(1);
});

it('asks again after a failure, for it no longer takes the person for signed out', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 500 })),
  );
  cookiesChange('1760000001', TOKEN);
  await vi.waitFor(() => expect(useBillingStore.getState().error).not.toBeNull());
  expect(planIsKnown()).toBe(false);
  expect(useBillingStore.getState().unauthenticated).toBe(false);
  expect(planSeen).toEqual([]);
});
