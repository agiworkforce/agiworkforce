import { realpath } from 'node:fs/promises';
import type { WorkspaceRoot, WorkspaceRootKind } from '@agiworkforce/local-runtime-contract';
import { findRepositoryRoot } from './gitService';
import { WorkspaceGrantRefused, grantRoot } from './workspaceStore';

export const WORKSPACE_PICKER_COPY: Record<
  WorkspaceRootKind,
  { title: string; buttonLabel: string; cancelled: string }
> = {
  folder: {
    title: 'Choose a project folder',
    buttonLabel: 'Approve folder',
    cancelled: 'No folder was chosen.',
  },
  repository: {
    title: 'Choose a git repository',
    buttonLabel: 'Approve repository',
    cancelled: 'No repository was chosen.',
  },
};

const NOT_A_REPOSITORY =
  'That folder is not inside a git repository. Choose the repository itself, or add it as a folder instead.';

const NOT_THE_REPOSITORY_ROOT =
  "That folder is not the top folder of its git repository, so it was not approved. Choose the repository's own folder, or add this one as a folder instead.";

/** The folder as the file system resolves it, so a link or a volume spelling does not read as a different folder. */
async function resolved(directory: string): Promise<string> {
  try {
    return await realpath(directory);
  } catch {
    return directory;
  }
}

/**
 * A repository is approved at the folder the person chose and nowhere else.
 * Git can name a different top level than the chosen folder (a subfolder, or a
 * `core.worktree` setting the repository itself carries), and approving that
 * would give Desktop a folder nobody picked, so any difference is refused.
 */
export async function grantPickedRoot(
  selected: string,
  kind: WorkspaceRootKind,
): Promise<WorkspaceRoot> {
  if (kind === 'folder') return grantRoot(selected);
  const repository = await findRepositoryRoot(selected);
  if (!repository) throw new WorkspaceGrantRefused(NOT_A_REPOSITORY);
  if ((await resolved(repository)) !== (await resolved(selected))) {
    throw new WorkspaceGrantRefused(NOT_THE_REPOSITORY_ROOT);
  }
  return grantRoot(selected, 'repository');
}
