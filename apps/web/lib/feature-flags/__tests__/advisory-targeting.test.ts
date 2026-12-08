import { describe, expect, it } from 'vitest';

import {
  advisoryTargetingRefusal,
  evaluateFlagsWithAdvisoryScope,
  mayCarryAdvisoryConditions,
  namesAdvisoryDimension,
  withoutAdvisoryDimensions,
} from '../advisory-flag-scope';
import { evaluateFlag, type FlagSubject } from '../evaluate-flags';
import {
  FlagConditionsSchema,
  FlagDefinitionInputSchema,
  type FlagDefinition,
  type FlagRule,
} from '../flag-definition';

const NOW = Date.parse('2026-12-08T12:00:00.000Z');

function subject(over: Partial<FlagSubject> = {}): FlagSubject {
  return {
    userId: 'user_1',
    workspaceId: null,
    role: null,
    plan: 'free',
    region: null,
    country: 'US',
    surface: 'web',
    clientVersion: null,
    deviceClass: 'mobile',
    os: 'ios',
    ...over,
  };
}

function definition(key: string, conditions: FlagRule['conditions']): FlagDefinition {
  return {
    key,
    description: '',
    killSwitch: false,
    variants: ['on', 'off'],
    defaultVariant: 'off',
    rules: [{ id: 'r1', conditions, bucketBy: 'user', variant: 'on' }],
    expiresAt: null,
    version: 1,
    archivedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('device class and operating system conditions', () => {
  const mobileOnly = definition('beta.compact_composer', { deviceClasses: ['mobile', 'tablet'] });
  const iosOnly = definition('beta.ios_haptics', { operatingSystems: ['ios'] });

  it('matches a subject whose derived value is listed', () => {
    expect(evaluateFlag(mobileOnly, subject(), {}, NOW).variant).toBe('on');
    expect(evaluateFlag(iosOnly, subject(), {}, NOW).variant).toBe('on');
  });

  it('does not match a subject whose value is another one', () => {
    expect(evaluateFlag(mobileOnly, subject({ deviceClass: 'desktop' }), {}, NOW).variant).toBe(
      'off',
    );
    expect(evaluateFlag(iosOnly, subject({ os: 'android' }), {}, NOW).variant).toBe('off');
  });

  it('fails to no match when the value is unknown, null or absent', () => {
    for (const unknown of [
      { deviceClass: 'unknown', os: 'unknown' },
      { deviceClass: null, os: null },
    ]) {
      expect(evaluateFlag(mobileOnly, subject(unknown), {}, NOW).variant).toBe('off');
      expect(evaluateFlag(iosOnly, subject(unknown), {}, NOW).variant).toBe('off');
    }
    const { deviceClass: _device, os: _os, ...withoutFacts } = subject();
    expect(evaluateFlag(mobileOnly, withoutFacts, {}, NOW).variant).toBe('off');
  });

  it('leaves a rule that names neither condition matching everyone, known or not', () => {
    const open = definition('beta.everyone', {});
    expect(
      evaluateFlag(open, subject({ deviceClass: 'unknown', os: 'unknown' }), {}, NOW).variant,
    ).toBe('on');
  });

  it('needs both when both are named', () => {
    const both = definition('beta.android_tablet', {
      deviceClasses: ['tablet'],
      operatingSystems: ['android'],
    });
    expect(
      evaluateFlag(both, subject({ deviceClass: 'tablet', os: 'android' }), {}, NOW).variant,
    ).toBe('on');
    expect(evaluateFlag(both, subject({ deviceClass: 'tablet', os: 'ios' }), {}, NOW).variant).toBe(
      'off',
    );
  });

  it('cannot name unknown, an unlisted system or a version as a target', () => {
    for (const bad of [
      { deviceClasses: ['unknown'] },
      { operatingSystems: ['unknown'] },
      { operatingSystems: ['windows 11'] },
      { operatingSystems: ['ios17'] },
      { deviceClasses: ['watch'] },
    ]) {
      expect(FlagConditionsSchema.safeParse(bad).success).toBe(false);
    }
    expect(
      FlagConditionsSchema.safeParse({
        deviceClasses: ['mobile'],
        operatingSystems: ['ios', 'android'],
      }).success,
    ).toBe(true);
  });

  it('round-trips through the stored definition schema', () => {
    const parsed = FlagDefinitionInputSchema.safeParse({
      key: 'beta.compact_composer',
      rules: [{ id: 'r1', conditions: { deviceClasses: ['mobile'] }, variant: 'on' }],
    });
    expect(parsed.success).toBe(true);
  });
});

describe('advisory dimensions are allowed on an explicit list of flags and denied everywhere else', () => {
  const ALLOWED = ['experiment.compact_composer.v1', 'ui.compact_composer'];
  const DENIED = [
    'billing.upgrades_open',
    'platform.lever.free_daily_cap',
    'routing.something',
    'rollout.web.ring',
    'capability.chat',
    'model.some-model',
    'provider.some-provider',
    'tenant.lockdown',
    // Not owned by a control, and not on the list: denied because nothing allowed them.
    'guest.free_chat',
    'prompt.system_v2',
    'beta.compact_composer',
    'composer.voice_mode',
    'uiextra.thing',
  ];

  it('allows only experiment.* and ui.* to carry a device class or an operating system', () => {
    for (const key of ALLOWED) expect(mayCarryAdvisoryConditions(key), key).toBe(true);
    for (const key of DENIED) expect(mayCarryAdvisoryConditions(key), key).toBe(false);
  });

  it('refuses to save an advisory condition on a denied flag and allows an allowed one', () => {
    for (const key of DENIED) {
      const denied = definition(key, { deviceClasses: ['desktop'] });
      expect(namesAdvisoryDimension(denied)).toBe(true);
      expect(advisoryTargetingRefusal(denied), key).toMatch(/can be set by the caller/);
      expect(
        advisoryTargetingRefusal(definition(key, { operatingSystems: ['ios'] })),
        `${key} os`,
      ).not.toBeNull();
    }
    for (const key of ALLOWED) {
      expect(
        advisoryTargetingRefusal(definition(key, { operatingSystems: ['ios'] })),
        key,
      ).toBeNull();
    }
  });

  it('still lets a denied flag use every ordinary condition', () => {
    for (const key of DENIED) {
      expect(advisoryTargetingRefusal(definition(key, { plans: ['free'] })), key).toBeNull();
    }
  });

  it('withholds the dimensions at evaluation, so a stored rule on a denied flag matches nobody', () => {
    for (const key of DENIED) {
      const stored = definition(key, { deviceClasses: ['mobile'] });
      const result = evaluateFlagsWithAdvisoryScope([stored], subject(), [], NOW);
      expect(result[key]?.variant, key).toBe('off');
    }
  });

  it('lets an allowed flag see them', () => {
    for (const key of ALLOWED) {
      const stored = definition(key, { deviceClasses: ['mobile'] });
      const result = evaluateFlagsWithAdvisoryScope([stored], subject(), [], NOW);
      expect(result[key]?.variant, key).toBe('on');
    }
  });

  it('serves a denied flag the same answer whatever the device claims to be', () => {
    const owned = definition('guest.free_chat', { plans: ['free'] });
    const mobile = evaluateFlagsWithAdvisoryScope(
      [owned],
      subject({ deviceClass: 'mobile' }),
      [],
      NOW,
    );
    const desktop = evaluateFlagsWithAdvisoryScope(
      [owned],
      subject({ deviceClass: 'desktop', os: 'linux' }),
      [],
      NOW,
    );
    expect(mobile).toEqual(desktop);
  });

  it('strips both fields from a subject', () => {
    expect(withoutAdvisoryDimensions(subject())).toMatchObject({
      deviceClass: null,
      os: null,
      userId: 'user_1',
    });
  });
});
