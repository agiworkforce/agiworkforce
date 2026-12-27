import { describe, expect, it } from 'vitest';

import {
  ENTERPRISE_SSO_COMING_SOON_CODE,
  ENTERPRISE_SSO_COMING_SOON_DETAIL,
  ENTERPRISE_SSO_COMING_SOON_LABEL,
  ENTERPRISE_SSO_COMING_SOON_MESSAGE,
  ENTERPRISE_SSO_RELEASE_STATE,
  ENTERPRISE_SSO_RELEASE_STATES,
  ENTERPRISE_SSO_RELEASED_MESSAGE,
  enterpriseSsoAvailabilityNote,
  enterpriseSsoListLabel,
  enterpriseSsoReleased,
} from '../sso-release';

describe('enterprise single sign-on release state', () => {
  it('ships as coming soon until the founder turns it on', () => {
    expect(ENTERPRISE_SSO_RELEASE_STATE).toBe('coming_soon');
    expect(enterpriseSsoReleased()).toBe(false);
  });

  it('reads released only for the released state', () => {
    expect(ENTERPRISE_SSO_RELEASE_STATES).toEqual(['released', 'coming_soon']);
    expect(enterpriseSsoReleased('released')).toBe(true);
    expect(enterpriseSsoReleased('coming_soon')).toBe(false);
  });

  it('says what is true in each state', () => {
    expect(enterpriseSsoAvailabilityNote('coming_soon')).toBe(ENTERPRISE_SSO_COMING_SOON_MESSAGE);
    expect(enterpriseSsoAvailabilityNote('released')).toBe(ENTERPRISE_SSO_RELEASED_MESSAGE);
    expect(enterpriseSsoListLabel('coming_soon')).toBe('Single sign-on (coming soon)');
    expect(enterpriseSsoListLabel('released')).toBe('Single sign-on');
    expect(ENTERPRISE_SSO_RELEASED_MESSAGE).not.toMatch(/coming soon/iu);
  });

  it('words the label and refusal in one line with no em dash', () => {
    expect(ENTERPRISE_SSO_COMING_SOON_CODE).toBe('sso_coming_soon');
    expect(ENTERPRISE_SSO_COMING_SOON_LABEL).toBe('Coming soon');
    for (const line of [ENTERPRISE_SSO_COMING_SOON_MESSAGE, ENTERPRISE_SSO_COMING_SOON_DETAIL]) {
      expect(line.includes(String.fromCharCode(0x2014))).toBe(false);
      expect(line).not.toContain('\n');
    }
  });
});
