import { settingsSectionPath } from '@/features/settings/lib/web-settings-sections';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { BackToChatRow } from '@shared/components/BackToChatRow';
import { PageTitle } from '@shared/components/PaneTitle';
import { Building2, AlertTriangle, Lock } from 'lucide-react';
import type { OrganizationPermission } from '@agiworkforce/types';

import { consolePagesFor } from '../lib/console-access';
import { WorkspaceConsoleNav } from './WorkspaceConsoleNav';

export type ConsoleRole = 'owner' | 'admin' | 'member' | 'viewer';

function EmptyFrame({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <>
      <BackToChatRow />
      <main
        id="main-content"
        className="mx-auto flex min-h-[70vh] w-full max-w-lg flex-col items-center justify-center gap-4 px-6 text-center max-md:px-4"
      >
        <div
          className="flex h-11 w-11 items-center justify-center rounded-full"
          style={{ background: 'var(--bg-hover)', color: 'var(--text-2)' }}
        >
          {icon}
        </div>
        <PageTitle>{title}</PageTitle>
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-3)' }}>
          {body}
        </p>
        {action}
      </main>
    </>
  );
}

function PrimaryLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      {children}
    </Link>
  );
}

export function WorkspaceConsoleShell({
  role,
  permissions,
  organizationId,
  membershipUnavailable,
  children,
}: {
  role: ConsoleRole | null;
  permissions: readonly OrganizationPermission[];
  organizationId: string | null;
  membershipUnavailable: boolean;
  children: ReactNode;
}) {
  if (membershipUnavailable) {
    return (
      <EmptyFrame
        icon={<AlertTriangle aria-hidden className="h-5 w-5" />}
        title="Workspace administration is temporarily unavailable"
        body="We could not read your workspace membership. This is a service fault on our side, not a change to your access. Try again in a moment."
        action={<PrimaryLink href="/workspace">Retry</PrimaryLink>}
      />
    );
  }

  if (!role || !organizationId) {
    return (
      <EmptyFrame
        icon={<Building2 aria-hidden className="h-5 w-5" />}
        title="No workspace selected"
        body="This console administers a shared workspace. You are currently in your personal account, which has no members, roles, or shared resources to administer. Switch to a workspace, or create one in workspace settings."
        action={
          <PrimaryLink href={settingsSectionPath('team')}>Open workspace settings</PrimaryLink>
        }
      />
    );
  }

  const pages = consolePagesFor(role, permissions);
  if (pages.length === 0) {
    return (
      <EmptyFrame
        icon={<Lock aria-hidden className="h-5 w-5" />}
        title="You do not administer this workspace"
        body={`Workspace administration is for owners, admins and people whose role includes it. Your role here is "${role}". An owner or admin can change that.`}
        action={<PrimaryLink href="/chat">Back to chat</PrimaryLink>}
      />
    );
  }

  return (
    <>
      <BackToChatRow />
      <div className="mx-auto flex w-full max-w-content flex-col gap-4 px-gutter-compact py-4 md:flex-row md:gap-10 md:px-gutter-regular md:py-10">
        <aside className="w-full shrink-0 md:w-60">
          <WorkspaceConsoleNav pages={pages} />
        </aside>
        <main id="main-content" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </>
  );
}
