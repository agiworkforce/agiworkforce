import { describe, expect, it } from 'vitest';
import { projectSourceAccess } from './project-source-access';

describe('projectSourceAccess', () => {
  it('reads a project the caller owns as owner', () => {
    expect(projectSourceAccess({ isOrgShared: false, sharedAccess: null })).toBe('owner');
    expect(projectSourceAccess({})).toBe('owner');
  });

  it('reads a project shared with Can edit as editor', () => {
    expect(projectSourceAccess({ isOrgShared: true, sharedAccess: 'write' })).toBe('editor');
  });

  it('reads a project shared with Can view, or with no grant named, as viewer', () => {
    expect(projectSourceAccess({ isOrgShared: true, sharedAccess: 'read' })).toBe('viewer');
    expect(projectSourceAccess({ isOrgShared: true, sharedAccess: null })).toBe('viewer');
  });
});
