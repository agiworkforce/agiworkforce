import {
  IMPROVEMENT_SURFACES,
  type ImprovementSurface,
} from '@agiworkforce/cloud-contracts/improvement';

/** Which apps ship a file. Shared packages that every app bundles name them all. */
const SHIPPED_BY: readonly { readonly prefix: string; readonly surfaces: ImprovementSurface[] }[] =
  [
    { prefix: 'apps/web/', surfaces: ['web'] },
    { prefix: 'apps/desktop/', surfaces: ['desktop'] },
    { prefix: 'apps/mobile/', surfaces: ['mobile'] },
    { prefix: 'apps/extension/', surfaces: ['chrome'] },
    { prefix: 'apps/extension-vscode/', surfaces: ['vscode'] },
    { prefix: 'apps/cli/', surfaces: ['cli'] },
    { prefix: 'crates/', surfaces: ['cli'] },
    { prefix: 'services/', surfaces: ['web'] },
    {
      prefix: 'packages/ui/unified-chat/',
      surfaces: ['web', 'desktop', 'mobile', 'chrome', 'vscode'],
    },
  ];

function shippedBy(file: string): readonly ImprovementSurface[] {
  return SHIPPED_BY.find(({ prefix }) => file.startsWith(prefix))?.surfaces ?? [];
}

/**
 * The apps a fix must reach before the problem is fixed for everyone: the ones the reports
 * named, or, when they named none, the ones that ship the changed files. Anything else in
 * the repository is served by the web app or shared with it.
 */
export function affectedSurfaces(
  issueSurfaces: readonly ImprovementSurface[],
  changedFiles: readonly string[],
): ImprovementSurface[] {
  const named = issueSurfaces.filter((surface) => surface !== 'other');
  const found = new Set<ImprovementSurface>(named);
  const shipping = new Set(changedFiles.flatMap(shippedBy));
  if (found.size === 0) for (const surface of shipping) found.add(surface);
  // The desktop app shows the hosted web app, so a web change reaches it only through a web release.
  if (found.has('desktop') && shipping.has('web')) found.add('web');
  if (found.size === 0) found.add('web');
  return IMPROVEMENT_SURFACES.filter((surface) => found.has(surface));
}
