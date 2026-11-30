export type EnvironmentSource = Readonly<Record<string, string | undefined>>;

export type DeploymentEnvironment = 'production' | 'preview' | 'development' | 'build' | 'test';

const BUILD_PHASE = 'phase-production-build';

// One owner for "which deployment is this". Reading NODE_ENV or VERCEL_ENV at a
// call site gets the build phase and preview deployments wrong.
export function deploymentEnvironment(env: EnvironmentSource = process.env): DeploymentEnvironment {
  if (env['NEXT_PHASE'] === BUILD_PHASE) return 'build';
  const vercelEnv = env['VERCEL_ENV'];
  if (vercelEnv === 'production') return 'production';
  if (vercelEnv === 'preview') return 'preview';
  if (vercelEnv === 'development') return 'development';
  const nodeEnv = env['NODE_ENV'];
  if (nodeEnv === 'test') return 'test';
  if (nodeEnv === 'production') return 'production';
  return 'development';
}

export function isProductionRuntime(env: EnvironmentSource = process.env): boolean {
  return deploymentEnvironment(env) === 'production';
}

// Made-up data may run only where no customer can see it: a developer's machine
// (including a locally compiled build) or a test run. Any Vercel production or
// preview deployment, or a Vercel runtime that names no environment, is not that.
export function isLocalOrTestRuntime(env: EnvironmentSource = process.env): boolean {
  if (env['NODE_ENV'] === 'test') return true;
  const vercelEnv = env['VERCEL_ENV'];
  if (vercelEnv === 'development') return true;
  return vercelEnv === undefined && env['VERCEL'] === undefined;
}
