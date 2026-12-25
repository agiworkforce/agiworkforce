import { beforeEach, describe, expect, it, vi } from 'vitest';

type TypesModule = typeof import('@agiworkforce/types');

const catalog = vi.hoisted(() => ({
  slots: {} as Record<string, string | null>,
  pickable: true,
}));

vi.mock('@agiworkforce/types', async (load) => {
  const actual = await load<TypesModule>();
  return {
    ...actual,
    findRoutingSlotModel: (slot: string) => catalog.slots[slot] ?? null,
    isExecutableImageModel: (model: Parameters<typeof actual.isExecutableImageModel>[0]) =>
      catalog.pickable && actual.isExecutableImageModel(model),
    isExecutableVideoModel: (model: Parameters<typeof actual.isExecutableVideoModel>[0]) =>
      catalog.pickable && actual.isExecutableVideoModel(model),
  };
});

import { billingPlanCapabilityPlanLabels, getModels } from '@agiworkforce/types';
import {
  capabilityNote,
  capabilityService,
  mediaPlansSentence,
  pickableModels,
  readAloudNote,
} from '../served-capabilities';
import { planFeatureLabel } from '@/features/billing/lib/plan-capability-release';

const VIDEO_PLANS = billingPlanCapabilityPlanLabels('video_generation');

beforeEach(() => {
  catalog.slots = {};
  catalog.pickable = true;
});

describe('served capabilities', () => {
  it('needs no note while the catalog names the model', () => {
    catalog.slots = { video_generation: 'any-video-model' };
    expect(capabilityService('video')).toBe('automatic');
    expect(capabilityNote('video')).toBeNull();
    expect(mediaPlansSentence('video')).toBe(
      `Video generation is included on ${VIDEO_PLANS} plans.`,
    );
    expect(planFeatureLabel('video_generation')).toBe('Video generation');
  });

  it('says the person chooses when only a menu offers models', () => {
    expect(capabilityService('video')).toBe('pick');
    expect(capabilityNote('video')).toBe(
      'You choose the video model yourself. Automatic does not choose one.',
    );
    expect(planFeatureLabel('video_generation')).toBe('Video generation');
  });

  it('says it is not available when nothing can do it', () => {
    catalog.pickable = false;
    expect(capabilityService('video')).toBe('none');
    expect(capabilityNote('video')).toBe('Not available at the moment: no video model is offered.');
    expect(planFeatureLabel('video_generation')).toBe(
      'Video generation: not available at the moment',
    );
    expect(capabilityNote('image')).toBe('Not available at the moment: no image model is offered.');
  });

  it('counts no speech model as pickable, because the product has no menu for one', () => {
    expect(getModels({ modelTypes: ['tts'] }).length).toBeGreaterThan(0);
    expect(pickableModels('read_aloud')).toEqual([]);
    expect(capabilityService('read_aloud')).toBe('none');
    expect(readAloudNote()).toBe('Read message aloud uses your device’s own voice.');
    catalog.slots = { voice_speech: 'any-speech-model' };
    expect(readAloudNote()).toContain('uses a cloud voice');
  });
});
