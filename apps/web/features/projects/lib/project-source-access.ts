import type { ResourceRole } from '@agiworkforce/types';

export type ProjectSourceAccess = Extract<ResourceRole, 'owner' | 'editor' | 'viewer'>;

interface ProjectSharing {
  isOrgShared?: boolean | null;
  sharedAccess?: 'read' | 'write' | null;
}

/**
 * The project routes set `isOrgShared` only for a project shared with the
 * caller, never for one the caller owns, so an owner reads as not shared even
 * after sharing the project out.
 */
export function projectSourceAccess(project: ProjectSharing): ProjectSourceAccess {
  if (project.isOrgShared !== true) return 'owner';
  return project.sharedAccess === 'write' ? 'editor' : 'viewer';
}
