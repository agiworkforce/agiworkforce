import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';
import { connectorsReleased, hasReleasedConnectors } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import {
  SCHEDULES_PLAN_FEATURE,
  productArtifactConnectors,
  productCapabilityFacts,
  productPlanLockedFeatures,
} from '../product-capability-facts';
import { assembleChatSystemPrompt } from '../chat-system-prompt-assembly';
import { chatSystemPromptSection, chatSystemPromptSections } from '../chat-system-prompt';
import { buildMeCapabilityHandshake } from '@/lib/services/capability-handshake-service';

const FIXTURE = path.resolve(
  import.meta.dirname,
  '../../../../../tools/evals/datasets/fixtures/product-capabilities.json',
);

const evalFacts = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Record<string, readonly string[]>;

const PLAN_LOCKED_FIXTURE = path.resolve(
  import.meta.dirname,
  '../../../../../tools/evals/datasets/fixtures/plan-locked-features.json',
);

const evalPlanLocked = JSON.parse(readFileSync(PLAN_LOCKED_FIXTURE, 'utf8')) as Record<
  string,
  readonly string[]
>;

const NO_EXCLUSIONS = {
  closedCapabilities: [],
  userDisabledCapabilities: [],
  workspaceDisabledCapabilities: [],
};

function facts(
  tier: string,
  surface = 'web',
  cloudExecutionDeploymentEnabled = true,
  allowSelectiveConnectors = true,
) {
  return productCapabilityFacts({
    userId: 'user-1',
    tier,
    surface,
    cloudExecutionDeploymentEnabled,
    allowSelectiveConnectors,
    exclusions: NO_EXCLUSIONS,
  });
}

describe('the product capabilities the chat prompt describes', () => {
  it.each(['free', 'premium'])('matches what the eval corpus renders for %s on web', (tier) => {
    expect(facts(tier)).toEqual(evalFacts[tier]);
  });

  it('gives Free no image generation, Deep Research, Council or AGI Work, and Premium all four', () => {
    for (const capability of [
      'canUseImages',
      'canUseDeepResearch',
      'canUseCouncil',
      'canUseAgiWork',
    ] as const) {
      expect(facts('free')).not.toContain(capability);
      expect(facts('premium')).toContain(capability);
    }
  });

  it('describes selective ordinary-chat connectors on every cloud plan, Free included', () => {
    expect(connectorsReleased()).toBe(false);
    expect(hasReleasedConnectors()).toBe(true);
    for (const tier of ['free', 'premium', 'max']) {
      expect(facts(tier)).toContain('canUseConnectors');
    }
    expect(facts('byok')).not.toContain('canUseConnectors');
  });

  it('keeps artifact connector guidance on the full-release gate', () => {
    for (const tier of ['free', 'premium', 'max']) {
      expect(productArtifactConnectors(tier, facts(tier))).toBe(false);
    }
  });

  it('withholds selective connectors by default and for an explicitly closed context', () => {
    const input = {
      userId: 'user-1',
      tier: 'premium',
      surface: 'web' as const,
      cloudExecutionDeploymentEnabled: true,
      exclusions: NO_EXCLUSIONS,
    };
    expect(buildMeCapabilityHandshake(input).granted).toContain('canUseConnectors');
    const generic = productCapabilityFacts(input);
    expect(generic).not.toContain('canUseConnectors');
    expect(facts('premium', 'web', true, false)).toEqual(generic);
    expect(generic).toEqual(
      facts('premium').filter((capability) => capability !== 'canUseConnectors'),
    );
  });

  it.each([
    'closedCapabilities',
    'userDisabledCapabilities',
    'workspaceDisabledCapabilities',
  ] as const)('preserves %s for selective connector facts', (exclusion) => {
    const narrowed = productCapabilityFacts({
      userId: 'user-1',
      tier: 'premium',
      surface: 'web',
      cloudExecutionDeploymentEnabled: true,
      allowSelectiveConnectors: true,
      exclusions: { ...NO_EXCLUSIONS, [exclusion]: ['canUseConnectors'] },
    });
    expect(narrowed).not.toContain('canUseConnectors');
    expect(narrowed).toEqual(
      facts('premium').filter((capability) => capability !== 'canUseConnectors'),
    );
  });

  it('renders ordinary-chat availability without artifact connector instructions', () => {
    const sections = chatSystemPromptSections(7);
    const connectorLine = chatSystemPromptSection(sections, 'product_capability.canUseConnectors');
    const artifactGuidance = chatSystemPromptSection(sections, 'artifact_runtime_connectors');
    expect(connectorLine.length).toBeGreaterThan(0);
    expect(artifactGuidance.length).toBeGreaterThan(0);
    const render = (allowSelectiveConnectors: boolean) => {
      const capabilities = facts('premium', 'web', true, allowSelectiveConnectors);
      return assembleChatSystemPrompt(
        sections,
        {
          toolNames: [],
          productCapabilities: capabilities,
          artifactConnectors: productArtifactConnectors('premium', capabilities),
        },
        { utc: '2026-11-01T12:00:00.000Z' },
      ).body;
    };
    expect(render(true)).toContain(`- ${connectorLine}`);
    expect(render(true)).not.toContain(artifactGuidance);
    expect(render(false)).not.toContain(`- ${connectorLine}`);
    expect(render(false)).not.toContain(artifactGuidance);
  });

  it('claims no code run when the deployment has no sandboxes', () => {
    expect(facts('premium', 'web', false)).not.toContain('canUseCloudExecution');
  });

  it('reads an unknown surface as web rather than granting it more', () => {
    expect(facts('free', 'chrome')).toEqual(facts('free', 'web'));
  });

  it('leaves out what an operator, the account or its workspace switched off', () => {
    const open = facts('premium');
    for (const capability of ['canUseWebSearch', 'canUseCloudExecution', 'canUseDeepResearch']) {
      expect(open).toContain(capability);
    }

    const narrowed = productCapabilityFacts({
      userId: 'user-1',
      tier: 'premium',
      surface: 'web',
      cloudExecutionDeploymentEnabled: true,
      allowSelectiveConnectors: true,
      exclusions: {
        closedCapabilities: ['canUseWebSearch'],
        userDisabledCapabilities: ['canUseCloudExecution'],
        workspaceDisabledCapabilities: ['canUseDeepResearch'],
      },
    });

    expect(narrowed).not.toContain('canUseWebSearch');
    expect(narrowed).not.toContain('canUseCloudExecution');
    expect(narrowed).not.toContain('canUseDeepResearch');
    expect(narrowed).toEqual(
      open.filter(
        (capability) =>
          !['canUseWebSearch', 'canUseCloudExecution', 'canUseDeepResearch'].includes(capability),
      ),
    );
  });
});

function planLocked(
  tier: string,
  overrides: Partial<Parameters<typeof productPlanLockedFeatures>[0]> = {},
) {
  return productPlanLockedFeatures({
    userId: 'user-1',
    tier,
    surface: 'web',
    cloudExecutionDeploymentEnabled: true,
    allowSelectiveConnectors: true,
    exclusions: NO_EXCLUSIONS,
    schedulesOffered: true,
    ...overrides,
  });
}

describe('the features a plan leaves out, for the chat prompt', () => {
  it.each(['free', 'premium'])('matches what the eval corpus renders for %s on web', (tier) => {
    expect(planLocked(tier)).toEqual(evalPlanLocked[tier]);
  });

  it('tells a Free turn that schedules need another plan, and not connected apps or Office files (D-2026-12-07-04)', () => {
    expect(planLocked('free')).toContain(SCHEDULES_PLAN_FEATURE);
    expect(planLocked('free')).not.toContain('canUseConnectors');
    expect(planLocked('free')).not.toContain('officeFiles');
    expect(facts('free')).toContain('canUseConnectors');
  });

  it('lists nothing the plan already includes', () => {
    for (const tier of ['free', 'premium', 'max']) {
      const granted: readonly string[] = facts(tier);
      expect(planLocked(tier).filter((feature) => granted.includes(feature))).toEqual([]);
    }
    // Scheduled tasks start at Premium (owner decision 2026-12-01).
    expect(planLocked('free')).toContain(SCHEDULES_PLAN_FEATURE);
    expect(planLocked('free')).not.toContain('canUseConnectors');
  });

  it('lists only what a self-serve paid plan grants on the same surface', () => {
    const paid = new Set<string>(
      ['premium', 'max', 'ultra', 'team'].flatMap((tier) => facts(tier)),
    );
    for (const feature of planLocked('free')) {
      if (feature === SCHEDULES_PLAN_FEATURE) continue;
      expect(paid.has(feature), feature).toBe(true);
    }
  });

  it('leaves out connected apps where no plan could use them on this turn', () => {
    expect(planLocked('free', { allowSelectiveConnectors: false })).not.toContain(
      'canUseConnectors',
    );
  });

  it('leaves out schedules where the turn could not set one up on any plan', () => {
    expect(planLocked('free', { schedulesOffered: false })).not.toContain(SCHEDULES_PLAN_FEATURE);
  });

  it('leaves out what an operator, the account or its workspace switched off', () => {
    const narrowed = planLocked('free', {
      exclusions: {
        closedCapabilities: ['canUseImages'],
        userDisabledCapabilities: [],
        workspaceDisabledCapabilities: ['canUseDeepResearch'],
      },
    });
    expect(planLocked('free')).toContain('canUseImages');
    expect(narrowed).not.toContain('canUseImages');
    expect(narrowed).not.toContain('canUseDeepResearch');
  });
});
