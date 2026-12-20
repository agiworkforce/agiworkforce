import { describe, expect, it } from 'vitest';
import {
  BILLING_PLAN_CAPABILITY_LABELS,
  BILLING_PLAN_CAPABILITY_TIERS,
  CONNECTORS_COMING_SOON_MESSAGE,
  billingPlanCapabilityPlanLabels,
  PRIVACY_MODE_DISPLAY,
} from '@agiworkforce/types';
import {
  AVAILABLE_NOW_LABEL,
  COMING_SOON_LABEL,
  SURFACE_STATUS,
  type SurfaceStatusMap,
} from '@/lib/surface-status';
import {
  CURRENT_RELEASE_STATE,
  connectorFeatureNote,
  planCapabilityEntitlementHint,
  planCapabilityLabel,
  planCapabilityReleased,
  type ProductReleaseState,
} from './plan-capability-release';
import { getBillingPlanDisplay, summarizePlanChange } from './plan-display';
const CLOUD = PRIVACY_MODE_DISPLAY.managed.label;

const LAUNCH: ProductReleaseState = {
  surfaces: Object.fromEntries(
    Object.keys(SURFACE_STATUS).map((surface) => [
      surface,
      surface === 'web' ? AVAILABLE_NOW_LABEL : COMING_SOON_LABEL,
    ]),
  ) as SurfaceStatusMap,
  connectors: 'coming_soon',
  remoteControl: 'coming_soon',
};

const EVERYTHING_RELEASED: ProductReleaseState = {
  surfaces: Object.fromEntries(
    Object.keys(SURFACE_STATUS).map((surface) => [surface, AVAILABLE_NOW_LABEL]),
  ) as SurfaceStatusMap,
  connectors: 'released',
  remoteControl: 'released',
};

describe('plan capability copy follows the release state', () => {
  it('describes the launch: web chat only, skills without connectors, no developer surfaces', () => {
    expect(CURRENT_RELEASE_STATE.connectors).toBe('coming_soon');
    expect(planCapabilityLabel('managed_chat', LAUNCH)).toBe(`${CLOUD} chat on the web`);
    expect(planCapabilityLabel('skills', LAUNCH)).toBe('Skills');
    expect(planCapabilityReleased('developer_surfaces', LAUNCH)).toBe(false);
    expect(planCapabilityReleased('connectors', LAUNCH)).toBe(false);
    expect(planCapabilityReleased('artifact_connectors', LAUNCH)).toBe(false);
    expect(planCapabilityReleased('remote_control', LAUNCH)).toBe(false);
    expect(CURRENT_RELEASE_STATE.remoteControl).toBe('coming_soon');
    expect(planCapabilityReleased('remote_control')).toBe(false);
    expect(planCapabilityReleased('remote_control', EVERYTHING_RELEASED)).toBe(true);
    expect(planCapabilityReleased('managed_chat', LAUNCH)).toBe(true);
    expect(connectorFeatureNote(LAUNCH)).toBe(CONNECTORS_COMING_SOON_MESSAGE);
  });

  it('names only the developer surfaces that have shipped', () => {
    const vscodeOnly: ProductReleaseState = {
      ...LAUNCH,
      surfaces: { ...LAUNCH.surfaces, vscode: AVAILABLE_NOW_LABEL },
    };
    expect(planCapabilityReleased('developer_surfaces', vscodeOnly)).toBe(true);
    expect(planCapabilityLabel('developer_surfaces', vscodeOnly)).toBe(`${CLOUD} in VS Code`);
    expect(planCapabilityLabel('developer_surfaces', EVERYTHING_RELEASED)).toBe(
      BILLING_PLAN_CAPABILITY_LABELS.developer_surfaces,
    );
  });

  it('names each surface as it ships and returns the catalog labels once everything has', () => {
    const desktop: ProductReleaseState = {
      ...LAUNCH,
      surfaces: { ...LAUNCH.surfaces, desktop: AVAILABLE_NOW_LABEL },
    };
    expect(planCapabilityLabel('managed_chat', desktop)).toBe(
      `${CLOUD} chat on the web and desktop`,
    );
    expect(planCapabilityLabel('managed_chat', EVERYTHING_RELEASED)).toBe(
      `${CLOUD} chat on the web, desktop, mobile and Chrome`,
    );
    expect(planCapabilityLabel('connectors', EVERYTHING_RELEASED)).toBe(
      BILLING_PLAN_CAPABILITY_LABELS.connectors,
    );
    expect(planCapabilityReleased('connectors', EVERYTHING_RELEASED)).toBe(true);
    expect(planCapabilityReleased('developer_surfaces', EVERYTHING_RELEASED)).toBe(true);
    expect(connectorFeatureNote(EVERYTHING_RELEASED)).toBeUndefined();
  });

  it('keeps unreleased capabilities and connector limits out of every plan feature list', () => {
    for (const plan of ['free', 'basic', 'premium', 'max', 'ultra', 'team'] as const) {
      const features = getBillingPlanDisplay(plan).features.join('\n');
      expect(features, plan).not.toMatch(/custom MCP server|connector/i);
      expect(features, plan).not.toContain(BILLING_PLAN_CAPABILITY_LABELS.managed_chat);
      if (!BILLING_PLAN_CAPABILITY_TIERS.developer_surfaces.includes(plan)) {
        expect(features, plan).not.toContain(BILLING_PLAN_CAPABILITY_LABELS.developer_surfaces);
      }
    }
    const released = getBillingPlanDisplay('premium', EVERYTHING_RELEASED).features;
    expect(released).toContain(BILLING_PLAN_CAPABILITY_LABELS.developer_surfaces);
    expect(released).toContain(BILLING_PLAN_CAPABILITY_LABELS.connectors);
    expect(getBillingPlanDisplay('free', EVERYTHING_RELEASED).features).toContain(
      BILLING_PLAN_CAPABILITY_LABELS.connectors,
    );
    expect(released.some((feature) => /custom MCP server/.test(feature))).toBe(true);
  });

  it('does not list losing what the account could never use on a downgrade', () => {
    const summary = summarizePlanChange('max', 'basic');
    expect(summary.lostCapabilities).toContain(BILLING_PLAN_CAPABILITY_LABELS.developer_surfaces);
    expect(summary.limits.map((row) => row.label)).not.toContain('Custom MCP servers');
    expect(summary.limits.map((row) => row.label)).not.toContain('Connector tools');

    const released = summarizePlanChange('max', 'basic', EVERYTHING_RELEASED);
    expect(released.lostCapabilities).toContain(BILLING_PLAN_CAPABILITY_LABELS.developer_surfaces);
    expect(released.limits.map((row) => row.label)).toContain('Custom MCP servers');
  });

  it('keeps Remote Control off every plan card while it is coming soon', () => {
    for (const plan of ['free', 'basic', 'premium', 'max', 'ultra', 'team'] as const) {
      expect(getBillingPlanDisplay(plan).features, plan).not.toContain('Remote Control');
    }
    expect(summarizePlanChange('basic', 'free').lostCapabilities).not.toContain('Remote Control');
    expect(summarizePlanChange('basic', 'free').lostCapabilities).not.toContain('Connectors');
  });

  it('lists Remote Control on every paid plan card and as lost on a move to Free once released', () => {
    expect(getBillingPlanDisplay('free', EVERYTHING_RELEASED).features).not.toContain(
      'Remote Control',
    );
    for (const plan of ['basic', 'premium', 'max', 'ultra', 'team'] as const) {
      expect(getBillingPlanDisplay(plan, EVERYTHING_RELEASED).features, plan).toContain(
        'Remote Control',
      );
    }
    expect(summarizePlanChange('basic', 'free', EVERYTHING_RELEASED).lostCapabilities).toContain(
      'Remote Control',
    );
    expect(
      summarizePlanChange('basic', 'free', EVERYTHING_RELEASED).lostCapabilities,
    ).not.toContain('Connectors');
  });

  it('never states a limit as unlimited', () => {
    for (const plan of ['free', 'basic', 'premium', 'max', 'ultra', 'team'] as const) {
      const display = getBillingPlanDisplay(plan, EVERYTHING_RELEASED);
      expect(display.features.join('\n'), plan).not.toMatch(/unlimited/i);
    }
    const change = summarizePlanChange('premium', 'free', EVERYTHING_RELEASED);
    expect(JSON.stringify(change)).not.toMatch(/unlimited/i);
    expect(change.limits.find((row) => row.label === 'Projects')?.from).toBe('No set limit');
  });

  it('names the plans that include a media capability from the catalog', () => {
    expect(planCapabilityEntitlementHint('image_generation')).toBe(
      `Image generation is available on ${billingPlanCapabilityPlanLabels('image_generation')}.`,
    );
    expect(planCapabilityEntitlementHint('video_generation')).toBe(
      `Video generation is available on ${billingPlanCapabilityPlanLabels('video_generation')}.`,
    );
  });
});
