import { stat } from 'node:fs/promises';
import * as path from 'node:path';

/** Whether `cwd` is inside a git work tree, which is what checkpoints are kept in. */
export async function isInsideGitWorkTree(cwd: string): Promise<boolean> {
  let directory = path.resolve(cwd);
  for (;;) {
    try {
      await stat(path.join(directory, '.git'));
      return true;
    } catch {
      const parent = path.dirname(directory);
      if (parent === directory) return false;
      directory = parent;
    }
  }
}
