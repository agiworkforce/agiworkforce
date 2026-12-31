import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const layout = readFileSync(resolve(__dirname, '..', 'app/(app)/_layout.tsx'), 'utf8');

describe('the always dark routes in the app drawer', () => {
  it.each(['voice', 'camera', 'scan'])(
    'does not let an edge swipe pull the themed drawer over %s',
    (name) => {
      expect(layout).toContain('const DARK_SCREEN = { ...FULL_SCREEN, swipeEnabled: false };');
      expect(layout).toContain("const FULL_SCREEN = { ...HIDDEN, drawerType: 'front' as const };");
      expect(layout).toContain(`<Drawer.Screen name="${name}" options={DARK_SCREEN} />`);
    },
  );

  it('keeps the edge swipe on the chat routes', () => {
    expect(layout).toContain('<Drawer.Screen name="(tabs)" options={HIDDEN} />');
    expect(layout).toContain("const HIDDEN = { drawerItemStyle: { display: 'none' as const } };");
  });
});
