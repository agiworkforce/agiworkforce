import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { FIRST_PARTY_MCP_TARGETS } from '@/lib/connectors/directory/first-party';

import published from './vendor-tool-lists.fixture.json';

/**
 * The tool names each vendor documents for its MCP server, read on the date the fixture
 * records. A directory entry may name only tools its vendor documents.
 */
describe('first-party tool names that vendors document', () => {
  it.each(Object.entries(published.tools))(
    'lists only documented %s tools',
    (connectorId, tools) => {
      const target = FIRST_PARTY_MCP_TARGETS.find((entry) => entry.connectorId === connectorId);
      expect(target, connectorId).toBeDefined();
      const documented = new Set(tools);
      expect(target?.toolNames.filter((name) => !documented.has(name))).toEqual([]);
      expect(target?.toolNames.length).toBeGreaterThan(0);
    },
  );
});
