import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { APP_NAV_DESTINATIONS, buildAppNavItems } from '../app-nav-items';

function build(hiddenIds: string[], isAdmin = false) {
  return buildAppNavItems({
    pathname: '/chat',
    navigate: vi.fn(),
    isAdmin,
    hiddenIds,
  });
}

// Hiding a rail item must actually remove it, and must never be able to leave
// the user with no route back to their conversations.
describe('hiding sidebar destinations', () => {
  it('shows everything when nothing is hidden', () => {
    expect(build([]).map((i) => i.id)).toContain('library');
  });

  it('removes a hidden destination from the rail', () => {
    const ids = build(['library']).map((i) => i.id);
    expect(ids).not.toContain('library');
    expect(ids).toContain('projects');
  });

  it('draws no row for Chat, which the Home button and New chat lead to, hidden or not', () => {
    expect(build([]).map((i) => i.id)).not.toContain('chat-home');
    expect(build(['chat-home'])).toHaveLength(build([]).length);
  });

  it('can hide every row, because Home and New chat are not among them', () => {
    const everything = APP_NAV_DESTINATIONS.map((d) => d.id);
    expect(build(everything, true)).toEqual([]);
  });
  it('ignores an unknown id rather than throwing', () => {
    expect(() => build(['not-a-destination'])).not.toThrow();
    expect(build(['not-a-destination']).length).toBe(build([]).length);
  });

  it('still hides admin from non-admins regardless of the hidden list', () => {
    expect(build([]).map((i) => i.id)).not.toContain('admin');
    expect(build([], true).map((i) => i.id)).toContain('admin');
  });

  it('marks Chat as the only destination that is no choice', () => {
    const notHideable = APP_NAV_DESTINATIONS.filter((d) => !d.hideable).map((d) => d.id);
    expect(notHideable).toEqual(['chat-home']);
    expect(APP_NAV_DESTINATIONS.filter((d) => d.onSwitch).map((d) => d.id)).toEqual(notHideable);
  });
});

// The builder honouring `hiddenIds` is worth nothing if a shell forgets to pass
// it: the option defaults to `[]`, so the omission hides no items and throws no
// error. WebAppShell did exactly that, and the Settings toggle worked in the
// chat shell while doing nothing on every other route. Assert at the call site.
describe('every shell passes the hidden ids through', () => {
  const SHELLS = [
    'features/chat/pages/WebChatPage.tsx',
    'shared/components/layout/WebAppShell.tsx',
  ];

  const stripComments = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  it.each(SHELLS)('%s passes hiddenIds to buildAppNavItems', (relative) => {
    const source = stripComments(
      readFileSync(path.resolve(__dirname, '../../../..', relative), 'utf8'),
    );
    const callIndex = source.indexOf('buildAppNavItems({');
    expect(callIndex, `${relative} does not build the nav`).toBeGreaterThan(-1);
    const call = source.slice(callIndex, source.indexOf('})', callIndex));
    expect(call).toContain('hiddenIds');
  });
});
