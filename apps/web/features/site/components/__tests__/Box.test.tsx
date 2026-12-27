import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Box } from '../Box';

const WEB_ROOT = resolve(__dirname, '../../../..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(path);
    return entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx') ? [path] : [];
  });
}

describe('a box of the site', () => {
  it('holds words and nothing else beside its link', () => {
    render(<Box name="Projects" href="/features/projects" words="Chats and files together." />);

    const words = screen.getByRole('link', { name: 'Projects.' }).closest('.s-box-words');
    expect(words).toHaveTextContent(/^Projects\. Chats and files together\.$/);
    expect([...words!.querySelectorAll('*')].filter((part) => !part.textContent)).toEqual([]);
  });

  it('leaves no empty shape of a box behind on any page', () => {
    const empty = ['app', 'features/site']
      .flatMap((root) => sources(join(WEB_ROOT, root)))
      .filter((path) =>
        /className="s-box-[^"]*"[^>]*(?:\/>|>\s*<\/)/u.test(readFileSync(path, 'utf8')),
      )
      .map((path) => relative(WEB_ROOT, path));

    expect(empty).toEqual([]);
  });
});
