import { releaseSha, type HostingEnvironment } from '../server/hosting';

const COMMIT_CHARS = 12;

/**
 * The build a browser bundle was made from, set by `next.config.ts` when the app is built. The
 * prefix keeps a commit that starts with digits from being read as a release number by what
 * compares client versions.
 */
export function builtWebVersion(env: HostingEnvironment): string | undefined {
  const named = env['NEXT_PUBLIC_APP_VERSION']?.trim();
  if (named) return named;
  const commit = releaseSha(env);
  return commit ? `web-${commit.slice(0, COMMIT_CHARS)}` : undefined;
}
