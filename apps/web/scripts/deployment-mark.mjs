import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const COMMIT = /^[0-9a-f]{12,40}$/i;

/** @param {Record<string, string | undefined>} env */
function builtCommit(env) {
  const named = [env.AGI_RELEASE_SHA, env.VERCEL_GIT_COMMIT_SHA, env.GITHUB_SHA].find((value) =>
    COMMIT.test(value ?? ''),
  );
  if (named) return named;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'build';
  }
}

/**
 * The id of one build, which next.config.ts gives to Next as its deploymentId. It carries the time
 * because Vercel refuses a second deployment under an id the project has used before, and a commit
 * is built again on a retry. Vercel allows 32 letters, digits, hyphens and underscores.
 *
 * @param {Record<string, string | undefined>} env
 * @param {number} nowMs
 */
export function deploymentMark(env = process.env, nowMs = Date.now()) {
  return `${builtCommit(env).slice(0, 12).toLowerCase()}-${nowMs.toString(36)}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(deploymentMark());
}
