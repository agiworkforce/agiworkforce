import { describe, expect, it } from 'vitest';
import {
  CONNECTORS_COMING_SOON_MESSAGE,
  connectorReleased,
  connectorsAvailabilityNote,
  hasReleasedConnectors,
} from '@agiworkforce/types';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import { USE_CASE_CONTENT } from '../use-cases-content';

describe('the sales use case says which connectors are open from the release registry', () => {
  const tools = USE_CASE_CONTENT['sales-teams']?.ledgerRows.find((row) => row.label === 'Tools');
  const value = String(tools?.value ?? '');

  it('carries the registry note and never the blanket sentence while any connector is open', () => {
    const note = connectorsAvailabilityNote();
    if (note) expect(value).toContain(note);
    if (hasReleasedConnectors()) expect(value).not.toContain(CONNECTORS_COMING_SOON_MESSAGE);
    expect(value).not.toMatch(/When they open/u);
  });

  it('says CRM connectors are not open only while no CRM connector is released', () => {
    const crmOpen = CONNECTORS.some(
      (connector) => connector.category === 'CRM' && connectorReleased(connector.id),
    );
    expect(value.includes('CRM connectors are not open yet.')).toBe(
      !crmOpen && hasReleasedConnectors(),
    );
  });
});
