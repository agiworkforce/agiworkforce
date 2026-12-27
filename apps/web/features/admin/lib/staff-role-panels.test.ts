import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  CAPABILITIES,
  ORG_ADMIN,
  PLATFORM_ADMIN_ONLY,
  ROLE_CAPABILITIES,
  STAFF_ROLES,
  requirementFor,
  roleHasCapability,
} from './staff-capabilities';
import { ROLE_PANELS, STAFF_PANELS, STAFF_PANEL_IDS, panelsForRole } from './staff-role-panels';

const COMPONENTS = join(__dirname, '..', 'components');

describe('the panels each role page is built from', () => {
  it('describes every panel under its own id', () => {
    expect(Object.keys(STAFF_PANELS).sort()).toEqual([...STAFF_PANEL_IDS].sort());
    for (const id of STAFF_PANEL_IDS) expect(STAFF_PANELS[id].id).toBe(id);
  });

  it('names a panel file that exists', () => {
    for (const id of STAFF_PANEL_IDS) {
      const { file } = STAFF_PANELS[id];
      if (file) expect(existsSync(join(COMPONENTS, file)), `${id}: ${file}`).toBe(true);
    }
  });

  it('requires only capabilities the registry defines', () => {
    for (const id of STAFF_PANEL_IDS) {
      for (const capability of STAFF_PANELS[id].requires) {
        expect(CAPABILITIES, `${id} requires ${capability}`).toContain(capability);
      }
    }
  });

  it.each(STAFF_ROLES)(
    'draws every panel curated for %s, with none dropped for a missing capability',
    (role) => {
      expect(panelsForRole(role).map((panel) => panel.id)).toEqual([...ROLE_PANELS[role]]);
    },
  );

  it.each(STAFF_ROLES)('reads, for %s, only routes whose capability the role holds', (role) => {
    for (const panel of panelsForRole(role)) {
      for (const route of panel.routes) {
        const requirement = requirementFor(route);
        expect(requirement, `${role} ${panel.id} ${route}`).not.toBe(PLATFORM_ADMIN_ONLY);
        expect(requirement, `${role} ${panel.id} ${route}`).not.toBe(ORG_ADMIN);
        expect(
          roleHasCapability(role, requirement as never),
          `${role} reads ${route} (${requirement}) for ${panel.id}`,
        ).toBe(true);
      }
    }
  });

  it('never lists a panel for a role whose server would answer 404 to the panel', () => {
    for (const role of STAFF_ROLES) {
      for (const id of ROLE_PANELS[role]) {
        for (const capability of STAFF_PANELS[id].requires) {
          expect(ROLE_CAPABILITIES[role], `${role} ${id}`).toContain(capability);
        }
      }
    }
  });

  it('keeps each role off the panels of money, access and security it does not hold', () => {
    const forbidden: Record<string, readonly string[]> = {
      support: [
        'economics',
        'routeEconomics',
        'costOperations',
        'councilOperations',
        'killSwitches',
        'featureFlags',
        'testAccounts',
        'freeProgram',
      ],
      finance: [
        'councilOperations',
        'featureFlags',
        'killSwitches',
        'platformLevers',
        'testAccounts',
        'ticketQueue',
        'feedbackInbox',
      ],
      operations: [
        'economics',
        'costOperations',
        'accountLookup',
        'featureFlags',
        'testAccounts',
        'feedbackInbox',
      ],
      engineering: [
        'economics',
        'routeEconomics',
        'accountLookup',
        'refunds',
        'feedbackInbox',
        'ticketQueue',
      ],
      analyst: [
        'councilOperations',
        'accountLookup',
        'featureFlags',
        'killSwitches',
        'testAccounts',
        'refunds',
        'feedbackInbox',
        'ticketQueue',
      ],
    };
    for (const role of STAFF_ROLES) {
      const drawn = panelsForRole(role).map((panel) => panel.id as string);
      for (const id of forbidden[role] ?? [])
        expect(drawn, `${role} must not draw ${id}`).not.toContain(id);
    }
  });

  it('gives every role the overview, so each role has its own statistics', () => {
    for (const role of STAFF_ROLES) expect(ROLE_PANELS[role][0]).toBe('overview');
  });
});
