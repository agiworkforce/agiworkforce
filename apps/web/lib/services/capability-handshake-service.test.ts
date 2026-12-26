import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CAPABILITY_CONTRACT_ACCOUNT,
  CAPABILITY_CONTRACT_EXPECTATIONS,
  EffectiveCapabilityDocumentSchema,
} from '@agiworkforce/cloud-contracts';
import {
  ALL_PLATFORM_CAPABILITIES,
  BILLING_PLAN_UNRECOGNIZED_CODE,
  CAPABILITY_DOCUMENT_VERSION_UNRESOLVED,
  DEFAULT_WORKSPACE_FEATURE_ACCESS,
  SYNCED_APP_SURFACES,
  resolveCapabilityDecision,
} from '@agiworkforce/types';
import {
  ME_CAPABILITY_HANDSHAKE_VERSION,
  buildMeCapabilityHandshake,
  isMeCapabilityHandshakeStale,
  toWireCapabilityHandshake,
  userDisabledCapabilities,
  workspaceDisabledCapabilities,
} from './capability-handshake-service';

type TypesModule = typeof import('@agiworkforce/types');

const connectorRelease = vi.hoisted(() => ({ released: true, selective: false }));
vi.mock('@agiworkforce/types', async (importOriginal) => {
  const original = await importOriginal<TypesModule>();
  return {
    ...original,
    connectorsReleased: () => connectorRelease.released,
    connectorReleased: (id: unknown) =>
      connectorRelease.released || (connectorRelease.selective && original.connectorReleased(id)),
    hasReleasedConnectors: () =>
      connectorRelease.released || (connectorRelease.selective && original.hasReleasedConnectors()),
  };
});

const BASE_INPUT = {
  userId: 'user_1',
  surface: 'web' as const,
  cloudExecutionDeploymentEnabled: true,
  computedAt: '2026-07-15T00:00:00.000Z',
};

describe('buildMeCapabilityHandshake, document identity', () => {
  it('carries sessionId=userId, a schema-prefixed CONTENT version, and the injected computedAt', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium' });
    expect(document.sessionId).toBe('user_1');
    expect(document.version).not.toBe(ME_CAPABILITY_HANDSHAKE_VERSION);
    expect(document.version.startsWith(`${ME_CAPABILITY_HANDSHAKE_VERSION}#`)).toBe(true);
    expect(document.computedAt).toBe('2026-07-15T00:00:00.000Z');
  });

  it('defaults computedAt to now when not injected', () => {
    const before = Date.now();
    const document = buildMeCapabilityHandshake({
      userId: 'user_1',
      tier: 'free',
      surface: 'web',
      cloudExecutionDeploymentEnabled: true,
    });
    const after = Date.now();
    const computedAtMs = new Date(document.computedAt).getTime();
    expect(computedAtMs).toBeGreaterThanOrEqual(before);
    expect(computedAtMs).toBeLessThanOrEqual(after);
  });

  it('records real per-layer provenance, not opaque booleans', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium' });
    expect(document.sources.tier).toBe('tier:premium');
    expect(document.sources.surface).toBe('surface:web');
    expect(document.sources.model).toMatch(/^models\.json@/);
    expect(document.sources.settings).toBe('settings:none-configured');
  });
});

describe('buildMeCapabilityHandshake, tier-layer honesty (the required property)', () => {
  it('free tier: grants search, voice and connectors while keeping Deep Research paid (D-2026-12-07-04)', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'free' });
    expect(document.granted).toContain('canUseWebSearch');
    expect(document.granted).not.toContain('canUseDeepResearch');
    expect(document.granted).toContain('canUseVoice');
    expect(document.granted).toContain('canUseConnectors');
    expect(document.deniedBy.canUseConnectors).toBeUndefined();
    expect(document.deniedBy.canUseDeepResearch).toEqual(['tier']);
    expect(document.deniedBy.canUseImages).toEqual(['tier']);
  });

  it.each(['free', 'premium', 'team', 'enterprise'])('%s tier: grants connectors', (tier) => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier });
    expect(document.granted).toContain('canUseConnectors');
  });

  it('free tier still grants universal capabilities no tier field restricts (free users can chat)', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'free' });
    expect(document.granted).toContain('canChat');
    expect(document.granted).toContain('canUploadFiles');
    expect(document.granted).toContain('canUseMarketplace');
    expect(document.granted).toContain('canUseBilling');
    expect(document.granted).toContain('canUseCloudModels');
  });

  it('premium tier: grants search, voice, connectors and deep research (D-2026-09-28-11)', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium' });
    expect(document.granted).toContain('canUseWebSearch');
    expect(document.granted).toContain('canUseVoice');
    expect(document.granted).toContain('canUseConnectors');
    expect(document.granted).toContain('canUseDeepResearch');
    expect(document.deniedBy.canUseDeepResearch).toBeUndefined();
  });

  it('max tier: grants deep research too', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'max' });
    expect(document.granted).toContain('canUseDeepResearch');
  });

  it('enterprise tier grants deep research under its negotiated limits', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'enterprise' });
    expect(document.granted).toContain('canUseDeepResearch');
  });

  it.each(['premium', 'max', 'ultra', 'team', 'team_premium', 'enterprise'])(
    '%s tier: grants Council on web and desktop, and not on mobile, which cannot start one',
    (tier) => {
      const granted = (surface: 'web' | 'desktop' | 'mobile') =>
        buildMeCapabilityHandshake({ ...BASE_INPUT, tier, surface }).granted;
      expect(granted('web')).toContain('canUseCouncil');
      expect(granted('desktop')).toContain('canUseCouncil');
      expect(granted('mobile')).not.toContain('canUseCouncil');
    },
  );

  it('free tier: Council is denied by the plan, and bought credits do not open it (D-2026-12-26-04)', () => {
    for (const creditsPay of [false, true]) {
      const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'free', creditsPay });
      expect(document.granted).not.toContain('canUseCouncil');
      expect(document.deniedBy.canUseCouncil).toEqual(['tier']);
    }
  });

  it('a missing tier string reads as the free policy, not an open grant', () => {
    const missing = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: null });
    expect(missing.granted).toContain('canUseWebSearch');
    expect(missing.sources.tier).toBe('tier:free');
  });

  // fecbc03ffa: an unrecognised stored plan key is refused as billing_plan_unrecognized, never read as Free.
  it('refuses an unknown tier string rather than granting anything for it', () => {
    expect(() => buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'not_a_real_tier' })).toThrow(
      expect.objectContaining({ code: BILLING_PLAN_UNRECOGNIZED_CODE, raw: 'not_a_real_tier' }),
    );
  });
});

describe('buildMeCapabilityHandshake, surface layer (web denies desktop-only capabilities regardless of tier)', () => {
  it('never grants desktop-only capabilities on the web surface even for the highest tier', () => {
    const document = buildMeCapabilityHandshake({
      ...BASE_INPUT,
      tier: 'enterprise',
      surface: 'web',
    });
    for (const desktopOnly of [
      'canUseWorkingDirectory',
      'canUseFileSystem',
      'canRunLocalCode',
      'canUseTerminal',
      'canUseLocalMcp',
      'canUseLocalModels',
    ] as const) {
      expect(document.granted).not.toContain(desktopOnly);
      expect(document.deniedBy[desktopOnly]).toContain('surface');
    }
  });

  it('grants desktop-only capabilities on the desktop surface (same tier, different surface)', () => {
    const webDoc = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'max', surface: 'web' });
    const desktopDoc = buildMeCapabilityHandshake({
      ...BASE_INPUT,
      tier: 'max',
      surface: 'desktop',
    });
    expect(webDoc.granted).not.toContain('canUseFileSystem');
    expect(desktopDoc.granted).toContain('canUseFileSystem');
  });
});

describe('buildMeCapabilityHandshake, model/deployment layer for cloud execution', () => {
  it('denies canUseCloudExecution when the E2B deployment flag is off, even at max tier', () => {
    const document = buildMeCapabilityHandshake({
      ...BASE_INPUT,
      tier: 'max',
      cloudExecutionDeploymentEnabled: false,
    });
    expect(document.granted).not.toContain('canUseCloudExecution');
    expect(document.deniedBy.canUseCloudExecution).toContain('model');
  });

  it('grants canUseCloudExecution when the deployment flag is on (current catalog has code-execution models)', () => {
    const document = buildMeCapabilityHandshake({
      ...BASE_INPUT,
      tier: 'max',
      cloudExecutionDeploymentEnabled: true,
    });
    expect(document.granted).toContain('canUseCloudExecution');
  });
});

describe('toWireCapabilityHandshake', () => {
  it('produces a payload that validates against the live EffectiveCapabilityDocumentSchema', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'free' });
    const wire = toWireCapabilityHandshake(document);
    const parsed = EffectiveCapabilityDocumentSchema.safeParse(wire);
    expect(parsed.success).toBe(true);
  });

  it('preserves every value across the readonly -> mutable normalization', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium' });
    const wire = toWireCapabilityHandshake(document);
    expect(wire.granted.slice().sort()).toEqual([...document.granted].sort());
    expect(wire.deniedBy).toEqual(document.deniedBy);
    expect(wire.sessionId).toBe(document.sessionId);
    expect(wire.sources).toEqual(document.sources);
  });
});

describe('capability-document versioning + staleness (W5 tail, replaces placeholder versions)', () => {
  it('is stable across identical inputs (idempotent recomputation, no counter storage)', () => {
    const a = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium' });
    const b = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium' });
    expect(a.version).toBe(b.version);
  });

  it('identifies POLICY content, not the user: same tier/surface/flags hash identically across users', () => {
    const a = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium' });
    const b = buildMeCapabilityHandshake({ ...BASE_INPUT, userId: 'user_2', tier: 'premium' });
    expect(a.version).toBe(b.version);
    expect(a.sessionId).not.toBe(b.sessionId);
  });

  it('bumps on a tier change, a surface change, and a deployment-flag flip', () => {
    const base = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium' }).version;

    expect(buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'free' }).version).not.toBe(base);
    expect(
      buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium', surface: 'desktop' }).version,
    ).not.toBe(base);
    expect(
      buildMeCapabilityHandshake({
        ...BASE_INPUT,
        tier: 'premium',
        cloudExecutionDeploymentEnabled: false,
      }).version,
    ).not.toBe(base);
  });

  it('staleness: a snapshot taken at version N is fresh against N and stale against N+1', () => {
    const atPro = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium' });
    const snapshotRef = { version: atPro.version };

    expect(isMeCapabilityHandshakeStale(snapshotRef, atPro)).toBe(false);

    const afterUpgrade = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'max' });
    expect(isMeCapabilityHandshakeStale(snapshotRef, afterUpgrade)).toBe(true);
  });

  it('the unresolved session-label placeholder is ALWAYS stale (forces a re-handshake)', () => {
    const current = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium' });
    expect(
      isMeCapabilityHandshakeStale({ version: CAPABILITY_DOCUMENT_VERSION_UNRESOLVED }, current),
    ).toBe(true);
  });
});

describe('BILL-15, effective-entitlement limits on the existing /api/me handshake', () => {
  const RESETS = {
    billingPeriodEndsAt: '2026-09-01T00:00:00.000Z',
    rollingFiveHourResetsAt: '2026-08-17T05:00:00.000Z',
    rollingWeeklyResetsAt: '2026-08-24T00:00:00.000Z',
  };

  it('publishes no plan usage budget, in credits or cents (owner decision 2026-12-02)', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium', resets: RESETS });

    expect(document.limits.map((limit) => limit.id)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^managed_usage_/)]),
    );
    expect(document.limits.some((limit) => limit.unit === 'usage_cents')).toBe(false);
  });

  it('carries every tier-policy cap that actually exists, sourced to the tier that set it', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'free', resets: RESETS });
    const tierLimits = document.limits.filter((limit) => limit.policySource === 'tier:free');
    expect(tierLimits.length).toBeGreaterThan(0);
    for (const limit of tierLimits) {
      expect(limit.limit).not.toBeNull();
    }
  });

  it('publishes no monthly token cap, which nothing enforces, on any tier', () => {
    for (const tier of ['free', 'premium', 'team', 'max', 'ultra', 'enterprise']) {
      const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier, resets: RESETS });
      expect(
        document.limits.map((limit) => limit.id),
        tier,
      ).not.toContain('tokens_per_month');
    }
  });

  it('publishes a voice minute cap for Free only, since paid voice draws on the usage budget', () => {
    const voiceCap = (tier: string) =>
      buildMeCapabilityHandshake({ ...BASE_INPUT, tier, resets: RESETS }).limits.find(
        (limit) => limit.id === 'voice_minutes_per_month',
      );
    expect(voiceCap('free')?.limit).toBe(10);
    for (const tier of ['premium', 'team', 'max', 'ultra']) {
      expect(voiceCap(tier), tier).toBeUndefined();
    }
  });

  it('differs by tier: free and max do not publish the same caps', () => {
    const free = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'free', resets: RESETS });
    const max = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'max', resets: RESETS });
    expect(free.limits).not.toEqual(max.limits);
  });

  it('resolves a decision with the deniedBy layer sourceId as policySource', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'free', resets: RESETS });
    const denied = resolveCapabilityDecision(document, 'canUseDeepResearch');
    expect(denied.allowed).toBe(false);
    expect(denied.policySource).toBe('tier:free');

    const allowed = resolveCapabilityDecision(document, 'canUseWebSearch');
    expect(allowed.allowed).toBe(true);
    expect(allowed.policySource).toBeNull();
  });

  it('attaches no usage budget to the cloud-model capability', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium', resets: RESETS });
    const decision = resolveCapabilityDecision(document, 'canUseCloudModels');
    expect(decision.limits.map((limit) => limit.id)).not.toContain(
      'managed_usage_rolling_five_hour_cents',
    );
  });

  it('versions POLICY, not the clock: a changed resetsAt must not bump the version', () => {
    const a = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium', resets: RESETS });
    const b = buildMeCapabilityHandshake({
      ...BASE_INPUT,
      tier: 'premium',
      resets: { ...RESETS, rollingFiveHourResetsAt: '2026-08-18T09:30:00.000Z' },
    });
    expect(a.version).toBe(b.version);
  });

  it('survives the wire schema with limits intact', () => {
    const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium', resets: RESETS });
    const parsed = EffectiveCapabilityDocumentSchema.safeParse(toWireCapabilityHandshake(document));
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.limits.length).toBe(document.limits.length);
    }
  });
});

describe('BILL-15, one decision for one account across every synced surface', () => {
  const resets = {
    billingPeriodEndsAt: CAPABILITY_CONTRACT_ACCOUNT.billingPeriodEndsAt,
    rollingFiveHourResetsAt: CAPABILITY_CONTRACT_ACCOUNT.rollingFiveHourResetsAt,
    rollingWeeklyResetsAt: CAPABILITY_CONTRACT_ACCOUNT.rollingWeeklyResetsAt,
  };

  it.each(SYNCED_APP_SURFACES)(
    'surface %s resolves the contract account exactly as the contract declares',
    (surface) => {
      const document = buildMeCapabilityHandshake({
        userId: CAPABILITY_CONTRACT_ACCOUNT.userId,
        tier: CAPABILITY_CONTRACT_ACCOUNT.tier,
        surface,
        cloudExecutionDeploymentEnabled:
          CAPABILITY_CONTRACT_ACCOUNT.cloudExecutionDeploymentEnabled,
        computedAt: CAPABILITY_CONTRACT_ACCOUNT.computedAt,
        resets,
      });
      for (const [capabilityId, expected] of Object.entries(CAPABILITY_CONTRACT_EXPECTATIONS)) {
        const decision = resolveCapabilityDecision(
          document,
          capabilityId as keyof typeof CAPABILITY_CONTRACT_EXPECTATIONS,
        );
        expect({ allowed: decision.allowed, policySource: decision.policySource }).toEqual(
          expected,
        );
      }
    },
  );

  it('publishes identical limits for the contract account on every surface', () => {
    const documents = SYNCED_APP_SURFACES.map((surface) =>
      buildMeCapabilityHandshake({
        userId: CAPABILITY_CONTRACT_ACCOUNT.userId,
        tier: CAPABILITY_CONTRACT_ACCOUNT.tier,
        surface,
        cloudExecutionDeploymentEnabled:
          CAPABILITY_CONTRACT_ACCOUNT.cloudExecutionDeploymentEnabled,
        computedAt: CAPABILITY_CONTRACT_ACCOUNT.computedAt,
        resets,
      }),
    );
    for (const document of documents) {
      expect(document.limits).toEqual(documents[0]?.limits);
    }
  });
});

describe('buildMeCapabilityHandshake, operator kill switches', () => {
  const CLOSED = ['canUseDesktopAutomation'] as const;
  // Desktop, because Computer Use is a capability the web surface never grants:
  // a switch cannot be observed closing something already closed.
  const DESKTOP_INPUT = { ...BASE_INPUT, surface: 'desktop' as const };

  it('removes a switched-off capability from the document', () => {
    const open = buildMeCapabilityHandshake({ ...DESKTOP_INPUT, tier: 'premium' });
    const closed = buildMeCapabilityHandshake({
      ...DESKTOP_INPUT,
      tier: 'premium',
      closedCapabilities: CLOSED,
    });

    expect(resolveCapabilityDecision(open, 'canUseDesktopAutomation').allowed).toBe(true);
    expect(resolveCapabilityDecision(closed, 'canUseDesktopAutomation').allowed).toBe(false);
  });

  it('leaves every other capability exactly as it was', () => {
    const open = buildMeCapabilityHandshake({ ...DESKTOP_INPUT, tier: 'premium' });
    const closed = buildMeCapabilityHandshake({
      ...DESKTOP_INPUT,
      tier: 'premium',
      closedCapabilities: CLOSED,
    });

    for (const capability of ALL_PLATFORM_CAPABILITIES) {
      if (capability === 'canUseDesktopAutomation') continue;
      expect(resolveCapabilityDecision(closed, capability).allowed, `${capability} changed`).toBe(
        resolveCapabilityDecision(open, capability).allowed,
      );
    }
  });

  it('names the switch as the reason rather than leaving it to be guessed', () => {
    const closed = buildMeCapabilityHandshake({
      ...DESKTOP_INPUT,
      tier: 'premium',
      closedCapabilities: CLOSED,
    });

    expect(closed.sources.settings).toBe('kill-switch:canUseDesktopAutomation');
    expect(closed.deniedBy.canUseDesktopAutomation).toContain('settings');
  });

  it('changes the document version, so every client refetches on a flip', () => {
    const open = buildMeCapabilityHandshake({ ...DESKTOP_INPUT, tier: 'premium' });
    const closed = buildMeCapabilityHandshake({
      ...DESKTOP_INPUT,
      tier: 'premium',
      closedCapabilities: CLOSED,
    });

    expect(closed.version).not.toBe(open.version);
    expect(isMeCapabilityHandshakeStale({ version: open.version }, closed)).toBe(true);
  });

  it('is identical to an untouched document when no switch is thrown', () => {
    const none = buildMeCapabilityHandshake({
      ...DESKTOP_INPUT,
      tier: 'premium',
      closedCapabilities: [],
    });

    expect(none.sources.settings).toBe('settings:none-configured');
    expect(none.version).toBe(
      buildMeCapabilityHandshake({ ...DESKTOP_INPUT, tier: 'premium' }).version,
    );
  });
});

describe('buildMeCapabilityHandshake, connectors before they launch', () => {
  beforeEach(() => {
    connectorRelease.released = false;
  });
  afterEach(() => {
    connectorRelease.released = true;
  });

  it.each(['free', 'premium', 'max', 'enterprise'])(
    'denies connectors on %s as coming soon, never as an upgrade',
    (tier) => {
      const document = buildMeCapabilityHandshake({ ...BASE_INPUT, tier });
      const decision = resolveCapabilityDecision(document, 'canUseConnectors');

      expect(decision.allowed).toBe(false);
      expect(decision.reason).toBe('feature_coming_soon');
      expect(decision.deniedByLayers[0]).toBe('model');
      expect(document.denialReasons?.canUseConnectors).toBe('feature_coming_soon');
    },
  );

  it('outranks the kill switch, which means a launched feature is broken', () => {
    const document = buildMeCapabilityHandshake({
      ...BASE_INPUT,
      tier: 'premium',
      closedCapabilities: ['canUseConnectors'],
    });

    expect(resolveCapabilityDecision(document, 'canUseConnectors').reason).toBe(
      'feature_coming_soon',
    );
  });

  it('carries the reason on the wire and leaves every other capability as it was', () => {
    const locked = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium' });
    connectorRelease.released = true;
    const released = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium' });

    const parsed = EffectiveCapabilityDocumentSchema.safeParse(toWireCapabilityHandshake(locked));
    expect(parsed.success).toBe(true);
    expect(parsed.data?.denialReasons?.['canUseConnectors']).toBe('feature_coming_soon');
    expect(resolveCapabilityDecision(released, 'canUseConnectors').allowed).toBe(true);
    for (const capability of ALL_PLATFORM_CAPABILITIES) {
      if (capability === 'canUseConnectors') continue;
      expect(resolveCapabilityDecision(locked, capability).allowed, `${capability} changed`).toBe(
        resolveCapabilityDecision(released, capability).allowed,
      );
    }
    expect(locked.version).not.toBe(released.version);
  });
});

describe('the exclusions /api/me and the chat prompt both hand the handshake', () => {
  it('names the capability each workspace feature switch closes', () => {
    expect(
      workspaceDisabledCapabilities({
        ...DEFAULT_WORKSPACE_FEATURE_ACCESS,
        research: false,
        council: false,
        plugins: false,
      }),
    ).toEqual(['canUseDeepResearch', 'canUseCouncil', 'canUsePlugins']);
    expect(workspaceDisabledCapabilities(DEFAULT_WORKSPACE_FEATURE_ACCESS)).toEqual([]);
    expect(workspaceDisabledCapabilities(null)).toEqual([]);
  });

  it('closes cloud code runs only when the account turned them off', () => {
    expect(userDisabledCapabilities({ allowed: false, reason: 'disabled' })).toEqual([
      'canUseCloudExecution',
    ]);
    expect(userDisabledCapabilities({ allowed: false, reason: 'unavailable' })).toEqual([]);
    expect(userDisabledCapabilities({ allowed: true })).toEqual([]);
  });
});

describe('selective connector capability discovery', () => {
  beforeEach(() => {
    connectorRelease.released = false;
    connectorRelease.selective = true;
  });
  afterEach(() => {
    connectorRelease.released = true;
    connectorRelease.selective = false;
  });
  it('advertises subset discovery while preserving tier and operator decisions', () => {
    const paid = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'premium' });
    const free = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'free' });
    const ownKey = buildMeCapabilityHandshake({ ...BASE_INPUT, tier: 'byok' });
    const closed = buildMeCapabilityHandshake({
      ...BASE_INPUT,
      tier: 'premium',
      closedCapabilities: ['canUseConnectors'],
    });
    expect(resolveCapabilityDecision(paid, 'canUseConnectors').allowed).toBe(true);
    expect(resolveCapabilityDecision(free, 'canUseConnectors').allowed).toBe(true);
    expect(resolveCapabilityDecision(ownKey, 'canUseConnectors').allowed).toBe(false);
    expect(ownKey.deniedBy.canUseConnectors).toContain('tier');
    expect(resolveCapabilityDecision(closed, 'canUseConnectors').allowed).toBe(false);
    expect(closed.deniedBy.canUseConnectors).toContain('settings');
  });
});
