import { afterEach, expect, it, vi } from 'vitest';
import { subscribeToClerkSessionChange } from '../clerk-session';

const setSession = (value: string) => {
  document.cookie = `__client_uat=${value}; path=/`;
};

afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = '__client_uat=; path=/; max-age=0';
});

it('tells of an ended session when the browser does, without waiting for the next look', () => {
  const cookieStore = new EventTarget();
  vi.stubGlobal('cookieStore', cookieStore);
  setSession('1760000000');
  const told = vi.fn();
  const stop = subscribeToClerkSessionChange(told);

  cookieStore.dispatchEvent(new Event('change'));
  expect(told).not.toHaveBeenCalled();
  setSession('0');
  cookieStore.dispatchEvent(new Event('change'));
  expect(told).toHaveBeenCalledOnce();
  stop();
});
