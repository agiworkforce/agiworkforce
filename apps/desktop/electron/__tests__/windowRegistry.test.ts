import { describe, expect, it } from 'vitest';
import {
  WINDOW_CASCADE_OFFSET,
  broadcastRuntimeEvent,
  cascadeBounds,
  conversationIdFromRoute,
  frontShellEntry,
  newChatRouteFrom,
  planSignOut,
  resolveNavigationConflict,
  routeAfterConflict,
  type OpenWindow,
  type WindowBounds,
} from '../windowRegistry';
import { MIN_WINDOW_HEIGHT, MIN_WINDOW_WIDTH } from '../garnishCore';

const ADA_CHAT = '7f3c1a22-9d5b-4f61-a0c4-1b2e3d4f5a6b';

const WORK_AREA = { x: 0, y: 25, width: 1512, height: 920 };

function bounds(overrides: Partial<WindowBounds> = {}): WindowBounds {
  return { x: 100, y: 100, width: 1280, height: 800, ...overrides };
}

function windowOn(id: number, route: string, overrides: Partial<OpenWindow> = {}): OpenWindow {
  return { id, primary: false, route, bounds: bounds(), ...overrides };
}

describe('the route that names a conversation', () => {
  it('reads the conversation out of a chat route and ignores the rest', () => {
    expect(conversationIdFromRoute(`/chat/${ADA_CHAT}`)).toBe(ADA_CHAT);
    expect(conversationIdFromRoute(`/chat/${ADA_CHAT}?highlightMessage=12`)).toBe(ADA_CHAT);
    expect(conversationIdFromRoute(`/chat/${ADA_CHAT.toUpperCase()}`)).toBe(ADA_CHAT);
  });

  it('does not mistake a section of the chat rail for a conversation', () => {
    for (const route of [
      '/chat',
      '/chat/library',
      '/chat/library?surface=artifact',
      '/chat/projects',
      '/chat/projects/summer-launch',
      '/chat/study',
      '/settings',
      '/',
    ]) {
      expect(conversationIdFromRoute(route), route).toBeNull();
    }
  });
});

describe('New Chat of the window menu', () => {
  it('starts a Code chat on the pages of Code and an ordinary one everywhere else', () => {
    for (const route of ['/code', '/code?connect=github', `/code/${ADA_CHAT}`]) {
      expect(newChatRouteFrom(route), route).toBe('/code');
    }
    for (const route of [null, '/chat', `/chat/${ADA_CHAT}`, '/chat/code', '/codec']) {
      expect(newChatRouteFrom(route), String(route)).toBe('/chat');
    }
  });
});

describe('a window that navigates onto a conversation another one holds', () => {
  it('leaves the conversation with the window that had it', () => {
    const windows = [windowOn(1, '/chat', { primary: true }), windowOn(2, `/chat/${ADA_CHAT}`)];

    expect(resolveNavigationConflict(windows, 1, `/chat/${ADA_CHAT}`)).toEqual({ focus: 2 });
  });

  it('says nothing about a window navigating within its own conversation', () => {
    const windows = [windowOn(1, `/chat/${ADA_CHAT}`, { primary: true })];

    expect(
      resolveNavigationConflict(windows, 1, `/chat/${ADA_CHAT}?highlightMessage=4`),
    ).toBeNull();
  });

  it('says nothing about a route no conversation is behind', () => {
    const windows = [
      windowOn(1, '/chat/library', { primary: true }),
      windowOn(2, `/chat/${ADA_CHAT}`),
    ];

    expect(resolveNavigationConflict(windows, 1, '/chat/library?surface=artifact')).toBeNull();
    expect(resolveNavigationConflict(windows, 2, '/settings')).toBeNull();
  });
});

describe('the shell window an app-menu command acts on', () => {
  const shells = new Map([
    [1, 'primary'],
    [2, 'secondary'],
  ]);

  it('is the focused shell window', () => {
    expect(frontShellEntry(shells, 2, 1)).toBe('secondary');
  });

  it('is nothing when a detached panel is focused, never the primary', () => {
    expect(frontShellEntry(shells, 99, 1)).toBeNull();
  });

  it('is the primary only when no window is focused', () => {
    expect(frontShellEntry(shells, null, 1)).toBe('primary');
    expect(frontShellEntry(shells, null, null)).toBeNull();
  });
});

describe('where a window goes back to after a clash', () => {
  const OTHER_CHAT = '0b9d4e51-3c7a-4a08-8f12-6d5e4c3b2a19';

  it('returns to the route it came from', () => {
    expect(routeAfterConflict(`/chat/${OTHER_CHAT}`, `/chat/${ADA_CHAT}`)).toBe(
      `/chat/${OTHER_CHAT}`,
    );
    expect(routeAfterConflict('/chat/library', `/chat/${ADA_CHAT}`)).toBe('/chat/library');
  });

  it('starts a new chat when it came from the conflicting conversation itself', () => {
    expect(routeAfterConflict(`/chat/${ADA_CHAT}`, `/chat/${ADA_CHAT}?highlightMessage=4`)).toBe(
      '/chat',
    );
  });
});

describe('where a second window opens', () => {
  it('steps off the window it was opened from rather than landing on it', () => {
    const from = bounds({ x: 200, y: 200, width: 900, height: 600 });

    expect(cascadeBounds(from, [from], WORK_AREA)).toMatchObject({
      x: 200 + WINDOW_CASCADE_OFFSET,
      y: 200 + WINDOW_CASCADE_OFFSET,
    });
  });

  it('steps again rather than stacking exactly on a window that is already there', () => {
    const from = bounds({ x: 200, y: 200, width: 900, height: 600 });
    const second = { ...from, x: 200 + WINDOW_CASCADE_OFFSET, y: 200 + WINDOW_CASCADE_OFFSET };

    expect(cascadeBounds(from, [from, second], WORK_AREA)).toMatchObject({
      x: 200 + WINDOW_CASCADE_OFFSET * 2,
      y: 200 + WINDOW_CASCADE_OFFSET * 2,
    });
  });

  it('keeps the whole window on the screen instead of stepping it off the edge', () => {
    const from = bounds({ x: 1400, y: 880, width: 1280, height: 800 });
    const opened = cascadeBounds(from, [], WORK_AREA);

    expect(opened.x + opened.width).toBeLessThanOrEqual(WORK_AREA.x + WORK_AREA.width);
    expect(opened.y + opened.height).toBeLessThanOrEqual(WORK_AREA.y + WORK_AREA.height);
    expect(opened.x).toBeGreaterThanOrEqual(WORK_AREA.x);
    expect(opened.y).toBeGreaterThanOrEqual(WORK_AREA.y);
  });

  it('never opens smaller than the layout can draw', () => {
    const opened = cascadeBounds(bounds({ width: 120, height: 90 }), [], WORK_AREA);

    expect(opened.width).toBe(MIN_WINDOW_WIDTH);
    expect(opened.height).toBe(MIN_WINDOW_HEIGHT);
  });
});

describe('what the account changing does to the windows that are open', () => {
  it('closes every window but one, and keeps the primary', () => {
    const windows = [
      windowOn(1, '/chat', { primary: true }),
      windowOn(2, `/chat/${ADA_CHAT}`),
      windowOn(3, '/chat/library'),
    ];

    expect(planSignOut(windows)).toEqual({ close: [2, 3], keep: 1 });
  });

  it('keeps one window even when no primary is left', () => {
    expect(planSignOut([windowOn(7, `/chat/${ADA_CHAT}`), windowOn(9, '/chat')])).toEqual({
      close: [9],
      keep: 7,
    });
  });

  it('has nothing to do when no window is open', () => {
    expect(planSignOut([])).toEqual({ close: [], keep: null });
  });
});

describe('who a runtime event reaches', () => {
  function target(destroyed = false) {
    const received: { channel: string; event: unknown }[] = [];
    return {
      received,
      isDestroyed: () => destroyed,
      send: (channel: string, event: unknown) => received.push({ channel, event }),
    };
  }

  it('reaches every open window, not only the first', () => {
    const targets = [target(), target(), target()];
    const changed = { kind: 'workspace-changed', rootId: 'root-1' };

    expect(broadcastRuntimeEvent(targets, 'agi:runtime-event', changed)).toBe(3);
    for (const one of targets) {
      expect(one.received).toEqual([{ channel: 'agi:runtime-event', event: changed }]);
    }
  });

  it('steps over a window that has been torn down', () => {
    const open = target();
    const gone = target(true);

    expect(broadcastRuntimeEvent([gone, open], 'agi:runtime-event', { kind: 'policy' })).toBe(1);
    expect(gone.received).toEqual([]);
    expect(open.received).toHaveLength(1);
  });
});
