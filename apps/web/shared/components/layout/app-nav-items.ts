/**
 * The ONE primary-rail definition for the signed-in web app.
 *
 * `WebChatPage` and `WebAppShell` both call `buildAppNavItems`, so adding,
 * removing, or reordering a destination is a one-place change, and `isActive`
 * is derived from the live pathname instead of being asserted.
 *
 * NO router, store, or React import lives here, the caller supplies `navigate`
 * (its own `router.push`), which keeps this module a pure data definition
 * that can be unit-tested.
 */

import {
  Activity,
  BookOpen,
  CalendarClock,
  FolderOpen,
  Globe,
  LibraryBig,
  MessageSquare,
  PanelsTopLeft,
  ShieldCheck,
} from '@agiworkforce/icons';
import { Bot } from 'lucide-react';
import type { SidebarIconComponent, SidebarNavItem } from '@agiworkforce/ui';
import type { WorkspaceFeature } from '@agiworkforce/types';

/**
 * Sections that live UNDER `/chat` but are their own rail destination. A
 * pathname matching one of these is not the Chat surface, so `chat-home` must
 * not claim it; every other `/chat/...` path is a conversation and IS Chat.
 */
const CHAT_SECTION_PREFIXES = [
  '/chat/images',
  '/chat/projects',
  '/chat/artifacts',
  '/chat/library',
  '/chat/sites',
  '/chat/finance',
  '/chat/health',
  '/chat/schedules',
  '/chat/live-artifacts',
  '/chat/agents',
  '/chat/customize',
  '/chat/study',
] as const;

function isChatSectionPath(pathname: string): boolean {
  return CHAT_SECTION_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** `/x` matches `/x` and `/x/anything`, never `/xyz`. */
function isUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * An agent pinned at the top of the rail: the person's assistant and their
 * recent agents. Built by the agents feature from the roster; this module only
 * places it and decides which row is active.
 */
export interface AppNavAgentPin {
  id: string;
  label: string;
  icon: SidebarIconComponent;
  /** The thread when the person has one, otherwise the page that opens it. */
  href: string;
  /** The thread's path, so the row is active while that thread is open. */
  threadPath: string | null;
  indicator?: SidebarNavItem['indicator'];
}

export interface AppNavDestination {
  id: string;
  label: string;
  labelKey: string;
  icon: SidebarIconComponent;
  /** Route pushed on click. */
  href: string;
  /** Derived from the live pathname, never hardcoded by a caller. */
  isActive: (pathname: string) => boolean;
  /**
   * Rendered only for an organisation admin or owner, and so it may only point
   * at an org-scoped route. Platform-operator surfaces are gated on an
   * allowlist this flag knows nothing about, so offering one here would be a
   * link that redirects straight back out.
   */
  adminOnly?: boolean;
  /**
   * Entries the user may hide from the rail. Chat is deliberately not
   * hideable: it is where "new chat" and the conversation list live, so a rail
   * without it has no way back to the product's main surface.
   */
  hideable?: boolean;
  /**
   * Listed under the rail's More row instead of directly. A destination the
   * person is on, or pinned, is lifted out of More by the sidebar.
   */
  more?: boolean;
  feature?: WorkspaceFeature;
  requiresHealthSpace?: boolean;
}

/**
 * The rail, in render order. Every signed-in surface shows all of these except
 * the entries marked `adminOnly`.
 */
export const APP_NAV_DESTINATIONS: readonly AppNavDestination[] = [
  {
    id: 'chat-home',
    label: 'Chat',
    labelKey: 'navChat',
    icon: MessageSquare,
    href: '/chat',
    isActive: (pathname) => isUnder(pathname, '/chat') && !isChatSectionPath(pathname),
  },
  // Persistent Projects entry (claude.ai parity). The Projects *section* in the
  // sidebar body only renders once the user has at least one project, so a
  // zero-project user would otherwise have no way to reach the hub.
  {
    id: 'projects',
    label: 'Projects',
    labelKey: 'navProjects',
    icon: FolderOpen,
    href: '/chat/projects',
    isActive: (pathname) => isUnder(pathname, '/chat/projects'),
    hideable: true,
  },
  // Library, one destination for everything the account has produced or
  // uploaded. The artifact/file split is a filter inside it, and
  // `/chat/artifacts` redirects onto it.
  {
    id: 'library',
    label: 'Library',
    labelKey: 'navLibrary',
    icon: LibraryBig,
    href: '/chat/library',
    isActive: (pathname) =>
      isUnder(pathname, '/chat/library') || isUnder(pathname, '/chat/artifacts'),
    hideable: true,
  },
  {
    id: 'sites',
    label: 'Sites',
    labelKey: 'navSites',
    icon: Globe,
    href: '/chat/sites',
    isActive: (pathname) => isUnder(pathname, '/chat/sites'),
    hideable: true,
    more: true,
  },
  {
    id: 'health',
    label: 'Health',
    labelKey: 'navHealth',
    icon: Activity,
    href: '/chat/health',
    isActive: (pathname) => isUnder(pathname, '/chat/health'),
    hideable: true,
    requiresHealthSpace: true,
    more: true,
  },
  {
    id: 'study',
    label: 'Study',
    labelKey: 'navStudy',
    icon: BookOpen,
    href: '/chat/study',
    isActive: (pathname) => isUnder(pathname, '/chat/study'),
    hideable: true,
    more: true,
  },
  {
    id: 'schedules',
    label: 'Scheduled',
    labelKey: 'navSchedules',
    icon: CalendarClock,
    href: '/chat/schedules',
    isActive: (pathname) => isUnder(pathname, '/chat/schedules'),
    hideable: true,
    feature: 'schedules',
    more: true,
  },
  {
    id: 'live-artifacts',
    label: 'Live artifacts',
    labelKey: 'navLiveArtifacts',
    icon: PanelsTopLeft,
    href: '/chat/live-artifacts',
    isActive: (pathname) => isUnder(pathname, '/chat/live-artifacts'),
    hideable: true,
    more: true,
  },
  {
    id: 'agents',
    label: 'Agents',
    labelKey: 'navAgents',
    icon: Bot,
    href: '/chat/agents',
    isActive: (pathname) => isUnder(pathname, '/chat/agents'),
    hideable: true,
  },
  // Admin, directory sync is the org-scoped page an admin or owner can
  // actually use. The console at `/admin` itself is platform-operator only
  // (AGI_PLATFORM_ADMIN_USER_IDS), matching the cross-tenant APIs it drives, so
  // sending an org admin there would bounce them back to `/`.
  {
    id: 'admin',
    label: 'Admin',
    labelKey: 'navAdmin',
    icon: ShieldCheck,
    href: '/admin/directory-sync',
    isActive: (pathname) => isUnder(pathname, '/admin'),
    hideable: true,
    adminOnly: true,
    more: true,
  },
];

/**
 * Bind the rail to a surface's router.
 *
 * `pathname` comes from `usePathname()`; pass it through unchanged so the
 * active entry tracks the real route.
 */
export function buildAppNavItems(options: {
  pathname: string;
  navigate: (href: string) => void;
  /** Whether the signed-in user holds the admin or owner role. */
  isAdmin?: boolean;
  /**
   * Destination ids the user chose to hide. A non-hideable entry stays whatever
   * this contains, so a stale or hand-edited value cannot empty the rail.
   */
  hiddenIds?: readonly string[];
  disabledFeatures?: readonly WorkspaceFeature[];
  healthSpaceAvailable?: boolean;
  translate?: (key: string, fallback: string) => string;
  /** The agents pinned above the destinations, assistant first. */
  agentPins?: readonly AppNavAgentPin[];
}): SidebarNavItem[] {
  const {
    pathname,
    navigate,
    isAdmin = false,
    hiddenIds = [],
    disabledFeatures = [],
    healthSpaceAvailable = false,
    translate,
    agentPins = [],
  } = options;
  const pinItems: SidebarNavItem[] = agentPins.map((pin) => ({
    id: pin.id,
    label: pin.label,
    icon: pin.icon,
    onClick: () => navigate(pin.href),
    isActive: pin.threadPath === pathname || pin.href === pathname,
    ...(pin.indicator ? { indicator: pin.indicator } : {}),
  }));
  const onAgentThread = pinItems.some((item) => item.isActive);
  const destinations = APP_NAV_DESTINATIONS.filter(
    (destination) => !destination.adminOnly || isAdmin,
  )
    .filter((destination) => !destination.requiresHealthSpace || healthSpaceAvailable)
    .filter(
      (destination) => !destination.feature || !disabledFeatures.includes(destination.feature),
    )
    .filter((destination) => !(destination.hideable && hiddenIds.includes(destination.id)))
    .map((destination) => {
      const { href } = destination;
      return {
        id: destination.id,
        label: translate ? translate(destination.labelKey, destination.label) : destination.label,
        icon: destination.icon,
        onClick: () => navigate(href),
        isActive:
          destination.isActive(pathname) && !(onAgentThread && destination.id === 'chat-home'),
        ...(destination.more ? { group: 'more' as const } : {}),
      };
    });
  return [...pinItems, ...destinations];
}
