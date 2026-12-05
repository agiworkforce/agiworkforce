import {
  enforcesProductionSafeguards,
  isNextProductionBuild,
  resolveDeploymentEnvironment,
} from '@agiworkforce/utils/deployment-environment';

export type EnvironmentSource = Readonly<Record<string, string | undefined>>;

export type DeploymentEnvironment = 'production' | 'preview' | 'development' | 'test' | 'build';

// "Which deployment is this" has one owner, the shared resolver, which never
// takes production from NODE_ENV. This adds only the build phase, so a
// production build is never mistaken for a production runtime.
export function deploymentEnvironment(env: EnvironmentSource = process.env): DeploymentEnvironment {
  if (isNextProductionBuild(env)) return 'build';
  return resolveDeploymentEnvironment(env);
}

/**
 * Whether production's restrictions apply here. Every caller tightens a check
 * with it, so it errs towards production: a compiled runtime that declares
 * nothing, or a production claim the region could not verify, still counts.
 * Never use it to grant access to anything; ask `deploymentEnvironment` then.
 */
export function isProductionRuntime(env: EnvironmentSource = process.env): boolean {
  return enforcesProductionSafeguards(env);
}
