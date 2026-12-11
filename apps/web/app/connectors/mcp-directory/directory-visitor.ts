import { getRequestIdentity } from '@/lib/server/identity';
import { reportUnreadableIdentity } from '@/lib/server/unreadable-identity';

/**
 * Paths the proxy leaves out of its matcher (image extensions), so no session is
 * built for them and a read cannot resolve. A registry id may end in one.
 */
const OFF_PROXY_PATH = /\.(?:svg|png|jpe?g|gif|webp)$/iu;

/**
 * Whether the person reading a public directory page is signed in, so its calls
 * to action fit. `requestedPath` is the address that was asked for, when it
 * differs from the page's base: a path the proxy skips has no session, so it is
 * read as signed out without logging an error for a read that cannot succeed.
 */
export async function isDirectoryVisitorSignedIn(
  path: string,
  requestedPath: string = path,
): Promise<boolean> {
  if (OFF_PROXY_PATH.test(requestedPath)) return false;
  try {
    return (await getRequestIdentity()).isSignedIn;
  } catch (error) {
    reportUnreadableIdentity(error, path);
    return false;
  }
}
