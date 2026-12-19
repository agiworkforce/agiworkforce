import { describe, expect, it, vi } from 'vitest';
import type { McpSkill } from '@agiworkforce/mcp';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';

vi.mock('server-only', () => ({}));

import { offeredConnectorSkills } from '@/lib/user-connector-tools';

function skill(name: string): McpSkill {
  return {
    uri: `skill://x/${name}/SKILL.md`,
    name,
    description: `${name} skill`,
    frontmatter: { name, description: `${name} skill` },
    resources: [],
  };
}

function tool(serverId: string, extra: Partial<WebMcpToolDef> = {}): WebMcpToolDef {
  return {
    qualifiedName: `mcp__${serverId}__search`,
    serverId,
    toolName: 'search',
    description: 'search',
    origin: 'connector',
    serverLabel: `${serverId} label`,
    inputSchema: {},
    ...extra,
  };
}

describe('offeredConnectorSkills', () => {
  it('offers a server' + "'" + 's skills only while one of its tools is offered', () => {
    const published = new Map([
      ['crm', { label: 'crm', skills: [skill('deal-review')] }],
      // Withheld by policy, a block or the plan ceiling: no tool reached the offer.
      ['blocked', { label: 'blocked', skills: [skill('anything')] }],
    ]);
    const offered = offeredConnectorSkills(published, [tool('crm')]);
    expect(offered).toEqual([
      expect.objectContaining({
        connectorId: 'crm',
        connectorLabel: 'crm label',
        googleUserData: false,
      }),
    ]);
  });

  it('marks a Google server' + "'" + 's skills as Google data', () => {
    const published = new Map([
      ['google-drive', { label: 'Drive', skills: [skill('drive-notes')] }],
      ['custom-g', { label: 'Custom', skills: [skill('custom-notes')] }],
    ]);
    const offered = offeredConnectorSkills(published, [
      tool('google-drive'),
      tool('custom-g', { googleUserData: true }),
    ]);
    expect(offered.map((entry) => entry.googleUserData)).toEqual([true, true]);
  });
});
