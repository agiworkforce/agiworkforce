import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const APP_DIR = path.join(__dirname, '..', 'app', '(app)');
const LAYOUT_FILE = '_layout.tsx';
const ROUTE_FILE = /\.tsx$/;

/** The routes a navigator owns: its page files, and each nested folder that has a layout of its own. */
function routesIn(directory: string, prefix = ''): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const full = path.join(directory, entry);
    if (statSync(full).isDirectory()) {
      return readdirSync(full).includes(LAYOUT_FILE)
        ? [`${prefix}${entry}`]
        : routesIn(full, `${prefix}${entry}/`);
    }
    return ROUTE_FILE.test(entry) && entry !== LAYOUT_FILE
      ? [`${prefix}${entry.replace(ROUTE_FILE, '')}`]
      : [];
  });
}

function declaredScreens(directory: string, navigator: 'Drawer' | 'Tabs'): string[] {
  const source = readFileSync(path.join(directory, LAYOUT_FILE), 'utf8');
  return [...source.matchAll(new RegExp(`<${navigator}\\.Screen\\s+name="([^"]+)"`, 'g'))].map(
    (match) => match[1]!,
  );
}

// Expo Router renders nothing for a drawer or tab route its layout does not
// declare, so a page file without a Screen entry opens as a blank page.
describe('drawer and tab layouts', () => {
  it('declares every page of the app drawer', () => {
    expect(declaredScreens(APP_DIR, 'Drawer').sort()).toEqual(routesIn(APP_DIR).sort());
  });

  it('declares every page of the tabs', () => {
    const tabs = path.join(APP_DIR, '(tabs)');
    expect(declaredScreens(tabs, 'Tabs').sort()).toEqual(routesIn(tabs).sort());
  });
});
