import { describe, expect, it } from 'vitest';
import {
  cliEnvironment,
  createServiceOriginChangeDetector,
} from '../integrations/serviceEnvironment';

describe('cliEnvironment', () => {
  it('gives the CLI the bare origin and the device-grant base of the configured service', () => {
    const env = cliEnvironment({ PATH: '/bin' }, 'https://staging.agiworkforce.com');

    expect(env).toMatchObject({
      PATH: '/bin',
      AGIWORKFORCE_API_BASE: 'https://staging.agiworkforce.com',
      AGI_AUTH_BASE: 'https://staging.agiworkforce.com/api',
    });
  });

  it('lets the configured service win over a value inherited from the editor environment', () => {
    const env = cliEnvironment(
      { AGIWORKFORCE_API_BASE: 'https://agiworkforce.com', AGI_AUTH_BASE: 'https://other.example' },
      'http://localhost:3000',
    );

    expect(env['AGIWORKFORCE_API_BASE']).toBe('http://localhost:3000');
    expect(env['AGI_AUTH_BASE']).toBe('http://localhost:3000/api');
  });

  it('keeps only the origin when the setting is the full endpoint path', () => {
    const env = cliEnvironment({}, 'http://localhost:3000/api/llm/v1');

    expect(env['AGIWORKFORCE_API_BASE']).toBe('http://localhost:3000');
  });

  it('leaves the inherited environment alone when no service is configured', () => {
    const inherited = { PATH: '/bin' };

    expect(cliEnvironment(inherited, undefined)).toBe(inherited);
  });
});

describe('createServiceOriginChangeDetector', () => {
  it('reports a change once, and stays quiet when the effective service is the same', () => {
    let origin = 'https://agiworkforce.com';
    const changed = createServiceOriginChangeDetector(() => origin);

    expect(changed()).toBe(false);
    origin = 'http://localhost:3000';
    expect(changed()).toBe(true);
    expect(changed()).toBe(false);
    origin = 'https://agiworkforce.com';
    expect(changed()).toBe(true);
  });
});
