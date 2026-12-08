import { describe, expect, it } from 'vitest';

import { evaluatePluginAliasesAccess } from '../plugins';

function policy(lists: { blockedPlugins?: string[]; allowedPlugins?: string[] }) {
  return {
    allowedConnectors: [],
    blockedConnectors: [],
    allowCustomConnectors: true,
    allowedPlugins: lists.allowedPlugins ?? [],
    blockedPlugins: lists.blockedPlugins ?? [],
  };
}

describe('evaluatePluginAliasesAccess', () => {
  it('refuses a plugin when a block names any of its aliases', () => {
    const blocked = policy({ blockedPlugins: ['new-name'] });
    expect(evaluatePluginAliasesAccess(blocked, ['old-name', 'new-name'])).toMatchObject({
      allowed: false,
      code: 'plugin_blocked',
    });
    expect(evaluatePluginAliasesAccess(blocked, ['old-name']).allowed).toBe(true);
  });

  it('admits a plugin when an allowlist names any alias, and refuses one it names under none', () => {
    const allowlist = policy({ allowedPlugins: ['Old-Name'] });
    expect(evaluatePluginAliasesAccess(allowlist, ['new-name', 'old-name']).allowed).toBe(true);
    expect(evaluatePluginAliasesAccess(allowlist, ['other'])).toMatchObject({
      allowed: false,
      code: 'plugin_not_allowed',
    });
  });

  it('lets a block win over an allowlist entry for another alias', () => {
    const both = policy({ allowedPlugins: ['old-name'], blockedPlugins: ['new-name'] });
    expect(evaluatePluginAliasesAccess(both, ['old-name', 'new-name']).code).toBe('plugin_blocked');
  });

  it('is ungoverned without a policy and refuses a governed plugin with no name', () => {
    expect(evaluatePluginAliasesAccess(null, []).code).toBe('ungoverned');
    expect(evaluatePluginAliasesAccess(policy({}), ['  ']).allowed).toBe(false);
  });
});
