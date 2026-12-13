import { describe, expect, it, vi } from 'vitest';
import {
  canAccessModelForSubscriptionTier,
  getAutoRoutingProfiles,
  getVoiceLiveBackendModel,
  isModelLive,
  listCanonicalModels,
  listChatModels,
} from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import {
  costlierLiveVoiceBackend,
  liveVoiceSessionPriceModel,
  resolveLiveVoiceBackend,
} from '../live-voice-backend';
import { liveVoiceBackendAllowanceMicrousd } from '../live-voice-billing';

const PAID = 'premium';
const LIVE_PROVIDER = 'openai';
const PAID_BACKEND = getVoiceLiveBackendModel(PAID);
const FREE_BACKEND = getVoiceLiveBackendModel('free');
const rate = (id: string) => liveVoiceBackendAllowanceMicrousd(60, id);

const live = listChatModels().filter(isModelLive);
const delegable = (tier: string) =>
  live.filter(
    (model) =>
      String(model.provider) === LIVE_PROVIDER &&
      model.capabilities.tools &&
      canAccessModelForSubscriptionTier(model.id, tier),
  );
const eligible = delegable(PAID).find((model) => model.id !== PAID_BACKEND)!;
const TOP = 'max';
const costlier = delegable(TOP).find((model) => rate(model.id) > rate(PAID_BACKEND))!;
const otherProvider = live.find(
  (model) =>
    String(model.provider) !== LIVE_PROVIDER && canAccessModelForSubscriptionTier(model.id, PAID),
)!;
const paidOnly = delegable(PAID).find(
  (model) => !canAccessModelForSubscriptionTier(model.id, 'free'),
)!;
const notChat = listCanonicalModels().find(
  (model) =>
    String(model.provider) === LIVE_PROVIDER &&
    isModelLive(model) &&
    !['chat', 'code', 'reasoning', 'multimodal', 'search'].includes(model.modelType),
);

describe('resolveLiveVoiceBackend', () => {
  it('delegates to the picked model when chat would let this plan use it', () => {
    expect(eligible).toBeDefined();
    expect(
      resolveLiveVoiceBackend({
        requested: eligible.id,
        planTier: PAID,
        liveProvider: LIVE_PROVIDER,
      }),
    ).toEqual({ model: expect.objectContaining({ id: eligible.id }), honoured: true });
  });

  it('keeps the plan backend when nothing, or Auto, is picked', () => {
    expect(
      resolveLiveVoiceBackend({ requested: null, planTier: PAID, liveProvider: LIVE_PROVIDER })
        .model.id,
    ).toBe(PAID_BACKEND);
    const auto = getAutoRoutingProfiles()[0]!.id;
    expect(
      resolveLiveVoiceBackend({ requested: auto, planTier: PAID, liveProvider: LIVE_PROVIDER })
        .model.id,
    ).toBe(PAID_BACKEND);
  });

  it('never delegates to another provider, which GPT-Live cannot call', () => {
    expect(otherProvider).toBeDefined();
    expect(
      resolveLiveVoiceBackend({
        requested: otherProvider.id,
        planTier: PAID,
        liveProvider: LIVE_PROVIDER,
      }),
    ).toEqual({ model: expect.objectContaining({ id: PAID_BACKEND }), honoured: false });
  });

  it('holds a plan to the models chat allows it, whatever the browser asks for', () => {
    expect(paidOnly).toBeDefined();
    expect(
      resolveLiveVoiceBackend({
        requested: paidOnly.id,
        planTier: 'free',
        liveProvider: LIVE_PROVIDER,
      }),
    ).toEqual({ model: expect.objectContaining({ id: FREE_BACKEND }), honoured: false });
  });

  it('refuses a model that is not a chat model, and an unknown id', () => {
    if (notChat) {
      expect(
        resolveLiveVoiceBackend({
          requested: notChat.id,
          planTier: PAID,
          liveProvider: LIVE_PROVIDER,
        }).honoured,
      ).toBe(false);
    }
    expect(
      resolveLiveVoiceBackend({
        requested: 'not-a-model',
        planTier: PAID,
        liveProvider: LIVE_PROVIDER,
      }).model.id,
    ).toBe(PAID_BACKEND);
  });
});

describe('pricing a session by its backend', () => {
  it('prices a session at the backend it recorded, and an old row at the plan slot', () => {
    expect(liveVoiceSessionPriceModel({ backendPriceModelId: costlier.id }, PAID)).toBe(
      costlier.id,
    );
    expect(liveVoiceSessionPriceModel({ backendPriceModelId: null }, PAID)).toBe(PAID_BACKEND);
  });

  it('only ever raises the price model', () => {
    expect(costlier).toBeDefined();
    expect(costlierLiveVoiceBackend(PAID_BACKEND, costlier.id)).toBe(costlier.id);
    expect(costlierLiveVoiceBackend(costlier.id, PAID_BACKEND)).toBe(costlier.id);
  });
});
