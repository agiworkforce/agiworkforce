'use client';

import type { QueryClient } from '@tanstack/react-query';
import { canonicalRoutePath } from '@shared/components/layout/analytics-route';
import { applyCacheScope } from '@shared/stores/authentication-store';
import type { RequestAuthority } from '@/lib/identity/request-authority';

/** Pages that show one thing of the workspace that is left, and the list they belong to. */
const LIST_OF_WORKSPACE_ITEM: Readonly<Record<string, string>> = {
  '/chat/[sessionId]': '/chat',
  '/chat/agents/[id]': '/chat/agents',
  '/chat/agents/[id]/edit': '/chat/agents',
  '/chat/computer/[agentId]': '/chat/agents',
  '/chat/projects/[id]': '/chat/projects',
  '/chat/sites/[token]': '/chat/sites',
  '/code/[sessionId]': '/code',
  '/code/[sessionId]/security': '/code',
};

/** Where the person goes on after the switch, or null to stay on the page they are on. */
export function workspaceSwitchDestination(pathname: string): string | null {
  return LIST_OF_WORKSPACE_ITEM[canonicalRoutePath(pathname)] ?? null;
}

function navigateAfterWorkspaceSwitch(destination: string | null): void {
  if (destination) {
    window.location.replace(destination);
    return;
  }
  window.location.reload();
}

export async function finalizeWorkspaceSwitch(
  queryClient: QueryClient,
  activeOrganizationId: string | null,
  authority: RequestAuthority,
  navigate: (destination: string | null) => void = navigateAfterWorkspaceSwitch,
  accountId: string = authority.session.userId,
): Promise<void> {
  // Cancel first so a response issued under the previous workspace cannot repopulate the cache.
  authority.assertCurrent();
  await queryClient.cancelQueries();
  authority.assertCurrent();
  await applyCacheScope(
    {
      accountId,
      workspaceId: activeOrganizationId,
    },
    authority.isCurrent,
  );
  authority.assertCurrent();
  queryClient.clear();
  navigate(workspaceSwitchDestination(window.location.pathname));
}
