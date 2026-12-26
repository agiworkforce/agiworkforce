import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const OWN_SERVER_CLAUSE = 'id="own-server"';

const WEB_ROOT = resolve(import.meta.dirname, '..');
const SUBPROCESSORS_PAGE = 'app/subprocessors/page.tsx';

/** An environment Vercel does not name counts as production: a false legal page is worse than a stopped build. */
export function hostingDisclosureProblem(env, subprocessorsPage) {
  if (!env.VERCEL) return null;
  if (env.VERCEL_ENV === 'preview' || env.VERCEL_ENV === 'development') return null;
  if (!subprocessorsPage.includes(OWN_SERVER_CLAUSE)) return null;
  return [
    'This is a production build on Vercel, and the legal pages say the app and its database run on',
    'our own server. Publishing it would make /subprocessors, /privacy, /dpa, /security and /trust',
    'untrue. Either move the service first (docs/MAC_STUDIO_SETUP.md), or restore the hosting',
    'wording that names Vercel and Neon, with a new date and policy version, and build again.',
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problem = hostingDisclosureProblem(
    process.env,
    readFileSync(resolve(WEB_ROOT, SUBPROCESSORS_PAGE), 'utf8'),
  );
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
}
