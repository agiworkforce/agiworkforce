import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';
import { STATIC_SEGMENTS_BESIDE_PARAMS } from './analytics-route';
import { APP_NAV_DESTINATIONS, buildAppNavItems } from './app-nav-items';

/**
 * The rail offers an admin destination only to an org admin or owner, and only
 * one that role can actually open. `/admin` itself is the platform-operator
 * console (allowlisted Clerk ids, everyone else is redirected to `/`), so the
 * rail points at the org-scoped directory-sync page instead of advertising a
 * console that bounces the user straight back out.
 */

function build(isAdmin: boolean | undefined) {
  return buildAppNavItems({
    pathname: '/chat',
    navigate: vi.fn(),
    ...(isAdmin === undefined ? {} : { isAdmin }),
  });
}

describe('app rail · rows', () => {
  it('names the page of every row, so the list can draw it as a link', () => {
    const navigate = vi.fn();
    const rows = buildAppNavItems({
      pathname: '/chat',
      navigate,
      isAdmin: true,
      healthSpaceAvailable: true,
      agentPins: [
        {
          id: 'pin',
          label: 'Assistant',
          icon: () => null,
          href: '/chat/agents/a',
          threadPath: null,
        },
      ],
    });
    expect(rows.map((row) => row.href)).toEqual([
      ...APP_NAV_DESTINATIONS.filter((destination) => !destination.onSwitch).map(
        ({ href }) => href,
      ),
      '/chat/agents/a',
    ]);
    for (const row of rows) {
      row.onClick();
      expect(navigate).toHaveBeenLastCalledWith(row.href);
    }
  });
});

describe('app rail · Chat', () => {
  const chat = APP_NAV_DESTINATIONS.find((destination) => destination.id === 'chat-home');

  it('is the start page and every conversation', () => {
    expect(chat?.isActive('/chat')).toBe(true);
    expect(chat?.isActive('/chat/abc')).toBe(true);
    expect(chat?.isActive('/models')).toBe(false);
  });

  it.each(STATIC_SEGMENTS_BESIDE_PARAMS['/chat']!)('is not the page /chat/%s', (page) => {
    expect(chat?.isActive(`/chat/${page}`)).toBe(false);
  });
});

describe('app rail · admin destination', () => {
  it('is absent for an ordinary user', () => {
    expect(build(false).map((item) => item.id)).not.toContain('admin');
  });

  it('is absent when the caller says nothing, so a new surface cannot leak it', () => {
    expect(build(undefined).map((item) => item.id)).not.toContain('admin');
  });

  it('is offered to an admin', () => {
    expect(build(true).map((item) => item.id)).toContain('admin');
  });

  it('is the only admin-gated destination, and points at the org-scoped page', () => {
    const gated = APP_NAV_DESTINATIONS.filter((destination) => destination.adminOnly);
    expect(gated.map((destination) => destination.href)).toEqual(['/admin/directory-sync']);
  });

  it('never offers the platform-operator console, which redirects an org admin away', () => {
    const offered = APP_NAV_DESTINATIONS.filter((destination) => destination.adminOnly);
    expect(offered.map((destination) => destination.href)).not.toContain('/admin');
  });

  it('marks itself active anywhere under /admin', () => {
    const admin = APP_NAV_DESTINATIONS.find((destination) => destination.id === 'admin');
    expect(admin?.isActive('/admin')).toBe(true);
    expect(admin?.isActive('/admin/directory-sync')).toBe(true);
    expect(admin?.isActive('/chat')).toBe(false);
  });

  it('leaves every other destination visible to everyone', () => {
    const ordinary = build(false).map((item) => item.id);
    const asAdmin = build(true).map((item) => item.id);
    expect(asAdmin.filter((id) => id !== 'admin')).toEqual(ordinary);
  });
});

// A rail entry whose href has no page behind it is a 404 with an icon, and a
// shipped screen with no rail entry is unreachable without typing the URL.
// /skills was the latter: indexed, linked from marketing, the target of two
// redirects, and absent from the rail. Both directions are asserted here.
describe('app rail · every destination resolves to a real route', () => {
  const APP_DIR = path.resolve(__dirname, '../../../app');

  const pageFor = (href: string) => {
    const segments = href.replace(/^\//, '').split('/');
    return ['page.tsx', 'page.ts'].some((basename) =>
      existsSync(path.join(APP_DIR, ...segments, basename)),
    );
  };

  const routed = APP_NAV_DESTINATIONS.filter((d) => typeof d.href === 'string');

  it('covers the destinations that navigate somewhere', () => {
    expect(routed.length).toBeGreaterThan(4);
  });

  it.each(routed.map((d) => [d.id, d.href as string]))('%s -> %s exists', (_id, href) => {
    expect(pageFor(href), `${href} has no page.tsx`).toBe(true);
  });

  // Founder decision 2026-08-29: the rail carries neither Skills nor Customize.
  // Skills keeps its own Settings pane and /skills route; Settings is reached
  // from the account menu.
  it('carries neither Skills nor Customize', () => {
    const ids = APP_NAV_DESTINATIONS.map((d) => d.id);
    expect(ids).not.toContain('skills');
    expect(ids).not.toContain('customize');
  });

  // Founder decision 2026-09-01: the rail carries no Tasks entry. The /tasks
  // route itself is deliberately left shipped, so run notifications and deep
  // links still resolve; only the rail destination is withdrawn.
  it('carries no Tasks destination', () => {
    const ids = APP_NAV_DESTINATIONS.map((d) => d.id);
    expect(ids).not.toContain('tasks');
    expect(APP_NAV_DESTINATIONS.map((d) => d.href)).not.toContain('/tasks');
  });

  // Founder decision 2026-09-06: Code left the rail. It is its own top-level
  // route with its own sidebar, so a rail entry beside that sidebar was the
  // second of two navigation columns on one screen. The sidebar's ">_" control
  // and the command palette are how it is reached now.
  it('carries no Code destination', () => {
    const ids = APP_NAV_DESTINATIONS.map((d) => d.id);
    expect(ids).not.toContain('code');
    expect(APP_NAV_DESTINATIONS.map((d) => d.href)).not.toContain('/chat/code');
    expect(APP_NAV_DESTINATIONS.map((d) => d.href)).not.toContain('/code');
  });

  it('routes every destination, with no modal-only entry left behind', () => {
    expect(APP_NAV_DESTINATIONS.every((d) => typeof d.href === 'string' && d.href.length > 0)).toBe(
      true,
    );
  });
});

describe('app rail · workspace feature controls', () => {
  it('drops a destination whose feature the workspace turned off', () => {
    const ids = buildAppNavItems({
      pathname: '/chat',
      navigate: vi.fn(),
      disabledFeatures: ['schedules'],
    }).map((item) => item.id);
    expect(ids).not.toContain('schedules');
    expect(ids).toContain('library');
  });

  it('keeps every destination when no feature is turned off', () => {
    const ids = buildAppNavItems({ pathname: '/chat', navigate: vi.fn() }).map((item) => item.id);
    expect(ids).toContain('schedules');
  });
});

describe('app rail · Scheduled', () => {
  const englishCommon = JSON.parse(
    readFileSync(
      path.resolve(__dirname, '../../../../../packages/ui/i18n/locales/en/common.json'),
      'utf8',
    ),
  ) as Record<string, string>;

  it('names the schedules destination Scheduled, matching the experience contract', () => {
    const scheduled = APP_NAV_DESTINATIONS.find((destination) => destination.id === 'schedules');
    expect(scheduled).toMatchObject({ label: 'Scheduled', href: '/chat/schedules' });
    expect(englishCommon[scheduled?.labelKey ?? '']).toBe('Scheduled');
  });

  it('renders Scheduled through the English dictionary', () => {
    const scheduled = buildAppNavItems({
      pathname: '/chat/schedules',
      navigate: vi.fn(),
      translate: (key, fallback) => englishCommon[key] ?? fallback,
    }).find((item) => item.id === 'schedules');
    expect(scheduled).toMatchObject({ label: 'Scheduled', isActive: true });
  });
});

describe('app rail · Study', () => {
  it('offers Study as its own destination', () => {
    const study = APP_NAV_DESTINATIONS.find((destination) => destination.id === 'study');
    expect(study).toMatchObject({ href: '/chat/study', hideable: true });
  });

  it('is the active entry on its own route, and Chat is not', () => {
    const chat = APP_NAV_DESTINATIONS.find((destination) => destination.id === 'chat-home');
    const study = APP_NAV_DESTINATIONS.find((destination) => destination.id === 'study');
    expect(study?.isActive('/chat/study')).toBe(true);
    expect(chat?.isActive('/chat/study')).toBe(false);
  });

  it('does not claim a conversation route', () => {
    const study = APP_NAV_DESTINATIONS.find((destination) => destination.id === 'study');
    expect(study?.isActive('/chat/abc')).toBe(false);
  });

  it('can be hidden from the rail like every other optional destination', () => {
    const ids = buildAppNavItems({
      pathname: '/chat',
      navigate: vi.fn(),
      hiddenIds: ['study'],
    }).map((item) => item.id);
    expect(ids).not.toContain('study');
  });
});

describe('app rail · Projects', () => {
  it('offers Projects to every account on every route, including once a conversation is open', () => {
    for (const pathname of ['/chat', '/chat/abc', '/chat/library', '/models']) {
      for (const isAdmin of [true, false]) {
        const projects = buildAppNavItems({ pathname, navigate: vi.fn(), isAdmin }).find(
          (item) => item.id === 'projects',
        );
        expect(projects, `${pathname} admin=${isAdmin}`).toBeDefined();
      }
    }
  });

  it('opens the projects hub and marks itself current anywhere under it', () => {
    const navigate = vi.fn();
    const projects = buildAppNavItems({ pathname: '/chat/projects/p1', navigate }).find(
      (item) => item.id === 'projects',
    );
    expect(projects?.isActive).toBe(true);
    projects?.onClick();
    expect(navigate).toHaveBeenCalledWith('/chat/projects');
  });
});

describe('app rail · Models', () => {
  it('has no Models entry: the founder removed it from the sidebar on 2026-09-21', () => {
    for (const isAdmin of [true, false]) {
      const ids = buildAppNavItems({ pathname: '/chat', navigate: vi.fn(), isAdmin }).map(
        (item) => item.id,
      );
      expect(ids).not.toContain('models');
    }
  });
});

describe('app rail · Live artifacts', () => {
  it('opens the live artifacts page and is the only active entry there', () => {
    const navigate = vi.fn();
    const items = buildAppNavItems({ pathname: '/chat/live-artifacts', navigate });
    const live = items.find((item) => item.id === 'live-artifacts');
    expect(live).toMatchObject({ label: 'Live artifacts', isActive: true });
    expect(items.filter((item) => item.isActive)).toHaveLength(1);
    live?.onClick();
    expect(navigate).toHaveBeenCalledWith('/chat/live-artifacts');
  });

  it('can be hidden from the rail', () => {
    const ids = buildAppNavItems({
      pathname: '/chat',
      navigate: vi.fn(),
      hiddenIds: ['live-artifacts'],
    }).map((item) => item.id);
    expect(ids).not.toContain('live-artifacts');
  });
});

describe('app rail · main list and More', () => {
  it('lists Scheduled first, then Projects and Library, and everything else under More', () => {
    const items = buildAppNavItems({
      pathname: '/chat',
      navigate: vi.fn(),
      healthSpaceAvailable: true,
    });
    const direct = items.filter((item) => item.group !== 'more').map((item) => item.id);
    const more = items.filter((item) => item.group === 'more').map((item) => item.id);
    expect(direct).toEqual(['schedules', 'projects', 'library']);
    expect(more).toEqual(['sites', 'health', 'study', 'live-artifacts', 'agents']);
  });

  it('puts the admin destination under More too', () => {
    const items = buildAppNavItems({ pathname: '/chat', navigate: vi.fn(), isAdmin: true });
    expect(items.find((item) => item.id === 'admin')?.group).toBe('more');
  });
});

describe('app rail · pinned agents', () => {
  const pin = {
    id: 'agent:assistant',
    label: 'Assistant',
    icon: () => null,
    href: '/chat/thread-1',
    threadPath: '/chat/thread-1',
    indicator: { label: 'Working', tone: 'info' as const },
  };

  it('puts the agents under the destinations with their status, and opens the thread', () => {
    const navigate = vi.fn();
    const items = buildAppNavItems({ pathname: '/chat', navigate, agentPins: [pin] });
    const listed = items.filter((item) => item.group !== 'more');
    expect(listed.slice(0, 3).map((item) => item.id)).toEqual(['schedules', 'projects', 'library']);
    expect(listed.at(-1)).toMatchObject({
      id: 'agent:assistant',
      label: 'Assistant',
      isActive: false,
      indicator: { label: 'Working', tone: 'info' },
    });
    listed.at(-1)?.onClick();
    expect(navigate).toHaveBeenCalledWith('/chat/thread-1');
  });

  it('marks the agent row, and it alone, active on its thread', () => {
    const items = buildAppNavItems({
      pathname: '/chat/thread-1',
      navigate: vi.fn(),
      agentPins: [pin],
    });
    expect(items.find((item) => item.id === 'agent:assistant')?.isActive).toBe(true);
    expect(items.filter((item) => item.isActive)).toHaveLength(1);
  });
});
