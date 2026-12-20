import { createInstance } from 'i18next';
import { resources } from '@agiworkforce/i18n';
import {
  canUseBillingPlanCapability,
  getBillingPlanProductLimits,
  type BillingPlanTier,
} from '@agiworkforce/types';
import { formatBytes } from '@shared/utils/format';
import { beforeAll, describe, expect, it } from 'vitest';
import { individualPlanFeatures, type PricingT } from './plan-card-copy';
import { planCodeFeatureLabel } from './plan-display';

let t: PricingT;

beforeAll(async () => {
  const instance = createInstance();
  await instance.init({
    lng: 'en',
    resources,
    ns: ['pricing', 'models'],
    defaultNS: 'pricing',
    interpolation: { escapeValue: false },
  });
  t = instance.getFixedT('en', 'pricing') as PricingT;
});

function storageOf(plan: BillingPlanTier): string {
  const bytes = getBillingPlanProductLimits(plan)?.knowledgeStorageBytes;
  if (typeof bytes !== 'number') throw new Error(`${plan} has no knowledge storage`);
  return formatBytes(bytes, 0);
}

describe('plan card projects and storage line', () => {
  it('states the project count and the storage for a plan with a project limit', () => {
    const projects = getBillingPlanProductLimits('free')?.projects;
    expect(typeof projects).toBe('number');
    expect(individualPlanFeatures('free', t)).toContain(
      `${projects} projects with ${storageOf('free')} of knowledge storage`,
    );
  });

  it('states no set limit and the storage for a plan whose projects are unlimited', () => {
    for (const plan of ['basic', 'premium'] as const) {
      expect(getBillingPlanProductLimits(plan)?.projects, plan).toBe('unlimited');
      expect(individualPlanFeatures(plan, t), `${plan} card`).toContain(
        `Projects with no set limit and ${storageOf(plan)} of storage`,
      );
    }
  });
});

describe('plan card Code line', () => {
  it('lists Code on every plan card whose plan includes it, from the plan display source', () => {
    for (const plan of ['basic', 'premium', 'max', 'ultra'] as const) {
      const label = planCodeFeatureLabel(plan);
      expect(label, plan).not.toBeNull();
      expect(individualPlanFeatures(plan, t), `${plan} card`).toContain(label);
    }
    expect(planCodeFeatureLabel('free')).toBeNull();
    expect(individualPlanFeatures('free', t)).not.toContain('Code');
  });
});

describe('the Free card summary', () => {
  it('lists what the catalog gives Free and leaves every number to the comparison table', () => {
    const lines = individualPlanFeatures('free', t, 'summary');
    expect(lines.slice(0, 8)).toEqual([
      'Chat with everyday AI models',
      'Web search and file uploads',
      'Projects and knowledge storage',
      'Memory that carries across your chats',
      'Voice conversations',
      'Skills, and Word, Excel, PowerPoint, PDF and text files',
      'Connectors for the apps available now',
      'Code that runs in a sandbox',
    ]);
    for (const line of lines.slice(0, 8)) expect(line).not.toMatch(/\d/);
    expect(lines[8]).toMatch(/^Local models and your own API keys, always free\./);
    expect(lines[9]).toBe('No credit card required');
    expect(lines).toHaveLength(10);
  });

  it('keeps numbers off every plan card, which the pricing page leaves to the comparison', () => {
    for (const plan of ['free', 'basic', 'premium', 'max', 'ultra'] as const) {
      for (const line of individualPlanFeatures(plan, t, 'summary')) {
        expect(line, `${plan} card`).not.toMatch(/\d/);
      }
    }
  });

  it('names nothing the catalog leaves out of Free', () => {
    const text = individualPlanFeatures('free', t, 'summary').join('\n');
    expect(canUseBillingPlanCapability('free', 'image_generation')).toBe(false);
    expect(canUseBillingPlanCapability('free', 'deep_research')).toBe(false);
    expect(text).not.toMatch(/image|deep research|remote control|scheduled/i);
  });
});
