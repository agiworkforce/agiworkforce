import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAdsStore } from '../ads-store';
import {
  FakeIntersectionObserver,
  MESSAGE_ID,
  Thread,
  installRoutes,
  patchMessage,
  resetAdsState,
  seedChat,
  setAdsFlag,
  type FlagState,
} from './AdsTestKit';

type CsrfModule = typeof import('@/lib/client/csrf');
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({ ...headers, 'x-csrf-token': 'test' }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const OFF_STATES: FlagState[] = ['absent', 'empty', 'false', 'undefined'];

beforeEach(() => {
  FakeIntersectionObserver.install();
  resetAdsState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SponsoredSlot with the switch off', () => {
  it.each(OFF_STATES)(
    'asks nothing and renders nothing when ads.serving is %s, even as an answer finishes',
    (state) => {
      const routes = installRoutes();
      setAdsFlag(state);
      seedChat();

      const { container } = render(<Thread />);
      patchMessage(MESSAGE_ID, { isStreaming: false });

      expect(routes.spy).not.toHaveBeenCalled();
      expect(container.querySelector('[data-testid="sponsored-card"]')).toBeNull();
      expect(container.querySelector('[data-message]')?.childElementCount).toBe(0);
      expect(useAdsStore.getState().byMessage).toEqual({});
      expect(FakeIntersectionObserver.instances).toHaveLength(0);
    },
  );
});
