'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { WORKSPACE_CONSOLE_SECTIONS } from '../console-sections';

function isActive(pathname: string, href: string): boolean {
  if (href === '/workspace') return pathname === '/workspace';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function WorkspaceConsoleNav({ pages }: { pages: readonly string[] }) {
  const pathname = usePathname() ?? '/workspace';
  const mobileDetailsRef = useRef<HTMLDetailsElement>(null);
  const mobileSummaryRef = useRef<HTMLElement>(null);
  const currentPage = WORKSPACE_CONSOLE_SECTIONS.flatMap((section) => section.links).find((link) =>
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

  const sections = WORKSPACE_CONSOLE_SECTIONS.map((section) => ({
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
                className="flex min-h-11 items-start gap-2.5 rounded-md px-3 py-2 transition-colors md:min-h-9 pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{
                  background: active ? 'var(--chat-surface-selected)' : 'transparent',
                  color: active ? 'var(--text-1)' : 'var(--text-2)',
                }}
              >
                <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium leading-tight">{link.label}</span>
                  <span
                    className="text-caption leading-snug md:sr-only"
                    style={{ color: 'var(--text-3)' }}
                  >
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
        className="group rounded-lg border border-border bg-background md:hidden"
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
        <div className="border-t border-border p-2">{navigation}</div>
      </details>
      <div className="hidden md:block">{navigation}</div>
    </>
  );
}
