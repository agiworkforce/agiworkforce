import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getAllowedModelsForTier, getDefaultModelFor } from '@agiworkforce/types';

type FreeModelPromotionModule = typeof import('@features/chat/hooks/use-free-model-promotion');
vi.mock('@features/chat/hooks/use-free-model-promotion', async (importOriginal) => ({
  ...(await importOriginal<FreeModelPromotionModule>()),
  useFreeModelPromotion: () => ({ ready: true, promotion: null }),
}));

import { isBillingPolicyReady } from '@shared/stores/billing-policy';
import { isSelectableModelId, useModelStore } from '@shared/stores/model-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { usePlanReplacedModelNotice } from '../use-plan-replaced-model-notice';

const FREE_MODEL = getDefaultModelFor('free', 'chat');
const PAID_MODEL = getAllowedModelsForTier('premium_additions').find(isSelectableModelId)!;

const cookiesChange = (clientUat: string) => {
  document.cookie = `__client_uat=${clientUat}; path=/`;
  act(() => {
    window.dispatchEvent(new Event('online'));
  });
};
const openChatOnPaidModel = () =>
  renderHook(() => usePlanReplacedModelNotice('chat-1', PAID_MODEL, false));

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 500 })),
  );
  cookiesChange('1760000000');
  act(() => {
    useModelStore.getState().setSelectedModelId(FREE_MODEL);
    useBillingStore.setState({
      subscription: {
        tier: 'max',
        display_name: 'Max',
        status: 'active',
        current_period_end: null,
        plan_name: 'Max',
      },
      isLoading: false,
      initialized: true,
      error: null,
    });
  });
});

afterEach(() => {
  document.cookie = '__client_uat=; path=/; max-age=0';
  vi.unstubAllGlobals();
});

it('takes nobody for a person on Free once the session is over', () => {
  const chat = openChatOnPaidModel();
  expect(chat.result.current.notice).toBeNull();

  cookiesChange('0');
  expect(useBillingStore.getState().subscription).toBeNull();
  expect(isBillingPolicyReady(useBillingStore.getState())).toBe(false);
  expect(chat.result.current.notice).toBeNull();

  cookiesChange('1760000001');
  expect(useBillingStore.getState().unauthenticated).toBe(false);
});

it('still says it to a person whose plan is known to be Free', () => {
  const chat = openChatOnPaidModel();
  act(() => {
    useBillingStore.setState((state) => ({
      subscription: { ...state.subscription!, tier: 'free' },
    }));
  });
  expect(chat.result.current.notice?.text).toContain('is not available on your plan');
});
