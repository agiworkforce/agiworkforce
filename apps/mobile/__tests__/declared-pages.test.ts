import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const APP = join(__dirname, '..', 'app', '(app)');

function pagesIn(directory: string, prefix = ''): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (!entry.isDirectory()) {
      return entry.name.startsWith('_layout.') ? [] : [prefix + entry.name.replace(/\.tsx$/, '')];
    }
    return existsSync(join(path, '_layout.tsx'))
      ? [prefix + entry.name]
      : pagesIn(path, `${prefix}${entry.name}/`);
  });
}

// The drawer and the tabs send a person who opens a page that is not declared to the first
// declared one, without a word.
it.each([
  ['drawer', 'Drawer', APP],
  ['tabs', 'Tabs', join(APP, '(tabs)')],
])('declares every page of the %s', (_name, navigator, directory) => {
  const layout = readFileSync(join(directory, '_layout.tsx'), 'utf8');
  const declared = [...layout.matchAll(new RegExp(`<${navigator}\\.Screen name="([^"]+)"`, 'g'))];

  expect(declared.map(([, page]) => page).sort()).toEqual(pagesIn(directory).sort());
});
