import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const webRoot = resolve(import.meta.dirname, '../../../..');

/**
 * The sidebar's "New project" is rendered by two shells. Both open the create dialog over the
 * page the person is on; the address `?new=1` opens it on the projects page.
 */
describe('New project keeps its meaning across shells', () => {
  it.each(['shared/components/layout/WebAppShell.tsx', 'features/chat/pages/WebChatPage.tsx'])(
    'opens the dialog in place: %s',
    (file) => {
      const shell = readFileSync(resolve(webRoot, file), 'utf8');
      const handler = shell.slice(shell.indexOf('const handleProjectCreate')).slice(0, 200);
      expect(handler).toContain('setCreateProjectOpen(true)');
      expect(handler).not.toContain('router.push');
      expect(shell).toContain('<CreateProjectDialog');
    },
  );

  it('the projects page opens its dialog for that intent', () => {
    const page = readFileSync(resolve(webRoot, 'app/chat/projects/page.tsx'), 'utf8');
    expect(page).toContain("searchParams.get('new') === '1'");
    expect(page).toContain('<CreateProjectDialog open={createOpen}');
  });
});
