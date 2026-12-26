'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import {
  ShieldCheck,
  UserCog,
  Users,
  Share2,
  KeyRound,
  SlidersHorizontal,
  Boxes,
  PlugZap,
  ScrollText,
  Gavel,
  BarChart3,
  CreditCard,
  Server,
  Puzzle,
  Terminal,
  ChevronDown,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface ConsoleLink {
  href: string;
  label: string;
  icon: LucideIcon;
  hint: string;
}

/**
 * Grouped by the question an administrator arrives with, not by the service
 * that happens to answer it. "Who is in here", "what may they reach", "what did
 * they do", "what does it cost".
 */
const SECTIONS: { title: string; links: ConsoleLink[] }[] = [
  {
    title: 'Workspace',
    links: [
      {
        href: '/workspace',
        label: 'Overview',
        icon: ShieldCheck,
        hint: 'Security posture and recommendations',
      },
    ],
  },
  {
    title: 'People',
    links: [
      {
        href: '/workspace/people',
        label: 'Members',
        icon: Users,
        hint: 'Roles, invitations, seats',
      },
      {
        href: '/workspace/roles',
        label: 'Roles',
        icon: UserCog,
        hint: 'Permissions, custom roles, groups',
      },
      {
        href: '/workspace/identity',
        label: 'Identity',
        icon: KeyRound,
        hint: 'Domains, SCIM provisioning',
      },
    ],
  },
  {
    title: 'Controls',
    links: [
      {
        href: '/workspace/policy',
        label: 'Policy',
        icon: SlidersHorizontal,
        hint: 'Privacy, compute, features, exceptions',
      },
      {
        href: '/workspace/models',
        label: 'Models',
        icon: Boxes,
        hint: 'Approved models and providers',
      },
      {
        href: '/workspace/connectors',
        label: 'Connectors',
        icon: PlugZap,
        hint: 'Approved integrations and websites',
      },
      {
        href: '/workspace/code',
        label: 'Code',
        icon: Terminal,
        hint: 'GitHub, MCP servers, desktop sync, review',
      },
      {
        href: '/workspace/mcp',
        label: 'MCP servers',
        icon: Server,
        hint: 'Servers this workspace publishes to its members',
      },
      {
        href: '/workspace/plugins',
        label: 'Plugins',
        icon: Puzzle,
        hint: 'Plugins this workspace publishes, and who gets them',
      },
      {
        href: '/workspace/sharing',
        label: 'Sharing',
        icon: Share2,
        hint: 'Shared projects, conversations, artifacts and connectors',
      },
    ],
  },
  {
    title: 'Records',
    links: [
      { href: '/workspace/audit', label: 'Audit', icon: ScrollText, hint: 'Trail and export' },
      {
        href: '/workspace/data',
        label: 'Data',
        icon: Gavel,
        hint: 'Legal holds and retention sweeps',
      },
      {
        href: '/workspace/usage',
        label: 'Usage',
        icon: BarChart3,
        hint: 'Spend by member, model, provider',
      },
      {
        href: '/workspace/billing',
        label: 'Billing',
        icon: CreditCard,
        hint: 'Plan, seats, invoices',
      },
    ],
  },
];

function isActive(pathname: string, href: string): boolean {
  if (href === '/workspace') return pathname === '/workspace';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function WorkspaceConsoleNav({ pages }: { pages: readonly string[] }) {
  const pathname = usePathname() ?? '/workspace';
  const mobileDetailsRef = useRef<HTMLDetailsElement>(null);
  const mobileSummaryRef = useRef<HTMLElement>(null);
  const currentPage = SECTIONS.flatMap((section) => section.links).find((link) =>
    isActive(pathname, link.href),
  );

  useEffect(() => {
    if (!mobileDetailsRef.current?.open) return;
    mobileDetailsRef.current.open = false;
    mobileSummaryRef.current?.focus();
  }, [pathname]);

  const closeMobileNavigation = (target: HTMLElement) => {
    const details = target.closest('details');
    if (!details) return;
    details.open = false;
    mobileSummaryRef.current?.focus();
  };

  const sections = SECTIONS.map((section) => ({
    ...section,
    links: section.links.filter((link) => pages.includes(link.href)),
  })).filter((section) => section.links.length > 0);

  const navigation = (
    <nav aria-label="Workspace administration" className="flex flex-col gap-6">
      {sections.map((section) => (
        <div key={section.title} className="flex flex-col gap-1">
          <p className="px-3 pb-1 text-caption font-medium" style={{ color: 'var(--text-3)' }}>
            {section.title}
          </p>
          {section.links.map((link) => {
            const active = isActive(pathname, link.href);
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={(event) => closeMobileNavigation(event.currentTarget)}
                aria-current={active ? 'page' : undefined}
                className="flex min-h-11 items-start gap-2.5 rounded-md px-3 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{
                  background: active ? 'var(--bg-hover)' : 'transparent',
                  color: active ? 'var(--text-1)' : 'var(--text-2)',
                }}
              >
                <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium leading-tight">{link.label}</span>
                  <span className="text-caption leading-snug" style={{ color: 'var(--text-3)' }}>
                    {link.hint}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <>
      <details
        ref={mobileDetailsRef}
        className="group rounded-lg border border-border/70 bg-background md:hidden"
      >
        <summary
          ref={mobileSummaryRef}
          aria-label={`Workspace administration, current page: ${currentPage?.label ?? 'Overview'}`}
          className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden"
        >
          <span className="min-w-0">
            <span className="block text-caption font-medium text-muted-foreground">
              Administration
            </span>
            <span className="block truncate text-sm font-semibold text-foreground">
              {currentPage?.label ?? 'Overview'}
            </span>
          </span>
          <ChevronDown
            aria-hidden
            className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="border-t border-border/70 p-2">{navigation}</div>
      </details>
      <div className="hidden md:block">{navigation}</div>
    </>
  );
}
