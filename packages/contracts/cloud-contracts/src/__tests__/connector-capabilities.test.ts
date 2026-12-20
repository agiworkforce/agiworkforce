import { describe, expect, it } from 'vitest';

import {
  ConnectorCapabilityCatalogSchema,
  connectorToolAvailability,
} from '../connector-capabilities';

function catalog(tool: Record<string, unknown>) {
  return {
    connectorId: 'gmail',
    connectorLabel: 'Gmail',
    source: 'oauth',
    generatedAt: 1,
    protocolEra: 'modern',
    capabilityKeys: ['tools'],
    tasksSupported: false,
    tools: [{ name: 'label_message', visibility: 'model', hasApp: false, ...tool }],
    resources: [],
    resourceTemplates: [],
    prompts: [],
    apps: [],
    discoveryErrors: [],
  };
}

describe('connector tool availability on the capability catalog', () => {
  it('reads a payload from a server that does not send availability as available', () => {
    const parsed = ConnectorCapabilityCatalogSchema.parse(catalog({}));
    expect(parsed.tools[0]?.availability).toBeUndefined();
    expect(connectorToolAvailability(parsed.tools[0]!)).toBe('available');
  });

  it('carries a withheld tool', () => {
    const parsed = ConnectorCapabilityCatalogSchema.parse(
      catalog({ availability: 'not-requested' }),
    );
    expect(connectorToolAvailability(parsed.tools[0]!)).toBe('not-requested');
  });

  it('keeps the catalog when a newer server sends a value this client does not know', () => {
    const parsed = ConnectorCapabilityCatalogSchema.safeParse(catalog({ availability: 'later' }));
    expect(parsed.success).toBe(true);
    expect(parsed.success && connectorToolAvailability(parsed.data.tools[0]!)).toBe('available');
  });
});
