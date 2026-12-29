import { spawnSync } from 'node:child_process';
import path from 'node:path';

const LAUNCH_SERVICES =
  '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';

/**
 * A packaged app becomes the one that opens the browser's sign-in links at its start. A copy under
 * test is taken off the system's list at its end, which gives them back to the installed app.
 */
export function giveSignInLinksBack(app) {
  if (path.basename(path.dirname(app)) === 'Applications') return;
  spawnSync(LAUNCH_SERVICES, ['-u', app], { stdio: 'ignore' });
}
