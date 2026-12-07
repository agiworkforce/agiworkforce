import { describe, expect, it } from 'vitest';

import {
  declaredDeploymentEnvironment,
  enforcesProductionSafeguards,
  isNextProductionBuild,
  resolveDeployment,
  resolveDeploymentEnvironment,
} from '../deploymentEnvironment';

// What a Vercel function sees: the environment and, at runtime only, a region.
const VERCEL_PRODUCTION_RUNTIME = {
  VERCEL: '1',
  VERCEL_ENV: 'production',
  VERCEL_REGION: 'platform-region',
  NODE_ENV: 'production',
};

// What `vercel pull` writes for production: the same claim, no region.
const PULLED_PRODUCTION_FILE = { VERCEL: '1', VERCEL_ENV: 'production', NODE_ENV: 'production' };

const BUILD_PHASE = { NEXT_PHASE: 'phase-production-build' };

describe('resolveDeployment', () => {
  it('reads a Vercel production runtime with its region as production', () => {
    expect(resolveDeployment(VERCEL_PRODUCTION_RUNTIME)).toEqual({
      environment: 'production',
      declaredBy: 'vercel',
      buildPhase: false,
      unverifiedProductionClaim: false,
    });
  });

  it('reads a pulled production env file without the region as development', () => {
    expect(resolveDeployment(PULLED_PRODUCTION_FILE)).toEqual({
      environment: 'development',
      declaredBy: null,
      buildPhase: false,
      unverifiedProductionClaim: true,
    });
    expect(resolveDeploymentEnvironment({ ...PULLED_PRODUCTION_FILE, VERCEL_REGION: '   ' })).toBe(
      'development',
    );
  });

  it('keeps a pulled production file under a test runner as test', () => {
    expect(resolveDeploymentEnvironment({ VERCEL_ENV: 'production', NODE_ENV: 'test' })).toBe(
      'test',
    );
  });

  it('reads a preview deployment as preview, whatever NODE_ENV says', () => {
    expect(resolveDeploymentEnvironment({ VERCEL: '1', VERCEL_ENV: 'preview' })).toBe('preview');
    expect(resolveDeploymentEnvironment({ VERCEL_ENV: 'preview', NODE_ENV: 'production' })).toBe(
      'preview',
    );
  });

  it('reads a compiled build started locally as development', () => {
    expect(resolveDeployment({ NODE_ENV: 'production', PORT: '3000' })).toEqual({
      environment: 'development',
      declaredBy: null,
      buildPhase: false,
      unverifiedProductionClaim: false,
    });
  });

  it('never grants production from NODE_ENV alone', () => {
    expect(resolveDeploymentEnvironment({ NODE_ENV: 'production' })).toBe('development');
    expect(resolveDeploymentEnvironment({ NODE_ENV: 'PRODUCTION' })).toBe('development');
  });

  it('honours AGI_DEPLOY_ENV in a self-hosted container', () => {
    expect(resolveDeployment({ AGI_DEPLOY_ENV: 'production', NODE_ENV: 'production' })).toEqual({
      environment: 'production',
      declaredBy: 'self-hosted',
      buildPhase: false,
      unverifiedProductionClaim: false,
    });
    expect(resolveDeploymentEnvironment({ AGI_DEPLOY_ENV: ' Preview ' })).toBe('preview');
  });

  it('ignores AGI_DEPLOY_ENV wherever a Vercel variable is present', () => {
    expect(
      resolveDeploymentEnvironment({ ...PULLED_PRODUCTION_FILE, AGI_DEPLOY_ENV: 'production' }),
    ).toBe('development');
    expect(resolveDeploymentEnvironment({ VERCEL: '1', AGI_DEPLOY_ENV: 'production' })).toBe(
      'development',
    );
    expect(
      resolveDeploymentEnvironment({ VERCEL_ENV: 'preview', AGI_DEPLOY_ENV: 'production' }),
    ).toBe('preview');
  });

  it('does not verify a production build on Vercel, but says it is one', () => {
    expect(resolveDeployment({ ...PULLED_PRODUCTION_FILE, ...BUILD_PHASE })).toEqual({
      environment: 'development',
      declaredBy: null,
      buildPhase: true,
      unverifiedProductionClaim: true,
    });
    expect(resolveDeployment({ NODE_ENV: 'production', ...BUILD_PHASE })).toEqual({
      environment: 'development',
      declaredBy: null,
      buildPhase: true,
      unverifiedProductionClaim: false,
    });
  });

  it('treats any Vercel marker as Vercel, so AGI_DEPLOY_ENV cannot ride beside one', () => {
    expect(
      resolveDeploymentEnvironment({ VERCEL_DEPLOYMENT_ID: 'dpl_x', AGI_DEPLOY_ENV: 'production' }),
    ).toBe('development');
  });

  it('ignores a name it does not recognise and falls back by NODE_ENV', () => {
    expect(resolveDeploymentEnvironment({ VERCEL_ENV: 'staging', NODE_ENV: 'test' })).toBe('test');
    expect(resolveDeploymentEnvironment({ AGI_DEPLOY_ENV: 'staging' })).toBe('development');
    expect(resolveDeploymentEnvironment({ NODE_ENV: 'test' })).toBe('test');
    expect(resolveDeploymentEnvironment({})).toBe('development');
  });
});

describe('declaredDeploymentEnvironment', () => {
  it('reports what a platform declared and nothing for a laptop', () => {
    expect(declaredDeploymentEnvironment(VERCEL_PRODUCTION_RUNTIME)).toBe('production');
    expect(declaredDeploymentEnvironment({ AGI_DEPLOY_ENV: 'preview' })).toBe('preview');
    expect(declaredDeploymentEnvironment(PULLED_PRODUCTION_FILE)).toBeUndefined();
    expect(declaredDeploymentEnvironment({ NODE_ENV: 'production' })).toBeUndefined();
    expect(declaredDeploymentEnvironment({ NODE_ENV: 'test' })).toBeUndefined();
  });
});

describe('isNextProductionBuild', () => {
  it('is true only during next build', () => {
    expect(isNextProductionBuild(BUILD_PHASE)).toBe(true);
    expect(isNextProductionBuild({ NEXT_PHASE: 'phase-production-server' })).toBe(false);
    expect(isNextProductionBuild({})).toBe(false);
  });
});

describe('enforcesProductionSafeguards', () => {
  it('applies wherever production cannot be ruled out', () => {
    expect(enforcesProductionSafeguards(VERCEL_PRODUCTION_RUNTIME)).toBe(true);
    expect(enforcesProductionSafeguards(PULLED_PRODUCTION_FILE)).toBe(true);
    expect(enforcesProductionSafeguards({ VERCEL_ENV: 'production', NODE_ENV: 'test' })).toBe(true);
    expect(enforcesProductionSafeguards({ NODE_ENV: 'production' })).toBe(true);
    expect(enforcesProductionSafeguards({ AGI_DEPLOY_ENV: 'production' })).toBe(true);
  });

  it('does not apply where a platform declared something other than production', () => {
    expect(enforcesProductionSafeguards({ VERCEL_ENV: 'preview', NODE_ENV: 'production' })).toBe(
      false,
    );
    expect(
      enforcesProductionSafeguards({ VERCEL_ENV: 'development', NODE_ENV: 'production' }),
    ).toBe(false);
    expect(
      enforcesProductionSafeguards({ AGI_DEPLOY_ENV: 'preview', NODE_ENV: 'production' }),
    ).toBe(false);
  });

  it('does not apply during next build, on a laptop dev server or under a test runner', () => {
    expect(enforcesProductionSafeguards({ ...PULLED_PRODUCTION_FILE, ...BUILD_PHASE })).toBe(false);
    expect(enforcesProductionSafeguards({ NODE_ENV: 'production', ...BUILD_PHASE })).toBe(false);
    expect(enforcesProductionSafeguards({ NODE_ENV: 'development' })).toBe(false);
    expect(enforcesProductionSafeguards({ NODE_ENV: 'test' })).toBe(false);
    expect(enforcesProductionSafeguards({})).toBe(false);
  });

  it('arms the safeguards on exactly the runtimes the resolver refuses production to', () => {
    for (const env of [PULLED_PRODUCTION_FILE, { NODE_ENV: 'production' }]) {
      expect(resolveDeploymentEnvironment(env)).toBe('development');
      expect(enforcesProductionSafeguards(env)).toBe(true);
    }
  });
});
