'use client';

import { useCallback, useEffect, useState } from 'react';
import { useConfirmAction, translateUiPlural } from '@agiworkforce/ui';
import { MANAGED_CLOUD_ORGANIZATION_HEADER } from '@agiworkforce/cloud-contracts';
import { getCsrfToken } from '@/lib/client/csrf';
import { responseErrorMessage } from '@/shared/utils/api-error';
import { PageTitle } from '@shared/components/PaneTitle';
import { shortDateTime } from '@shared/utils/format';

interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  memberCount: number;
  currentUserRole: string;
}

interface DeletionStatus {
  pending: boolean;
  requestedAt: string | null;
  scheduledFor: string | null;
  canCancel: boolean;
}

const NO_PENDING_DELETION: DeletionStatus = {
  pending: false,
  requestedAt: null,
  scheduledFor: null,
  canCancel: false,
};

function formatTimestamp(value: string | null): string {
  if (!value) return 'an unknown date';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'an unknown date' : shortDateTime(parsed);
}

/**
 * The confirmation names the three things "are you sure" leaves out: what
 * stops working, who loses it, and whether it can be taken back. The member
 * count is read from the workspace rather than written into the sentence,
 * because "everyone" reads very differently to an owner with 40 colleagues.
 */
function deletionConsequence(workspace: WorkspaceSummary): string {
  const others = Math.max(workspace.memberCount - 1, 0);
  const whoLosesAccess =
    others === 0
      ? 'You are the only member, so you are the only one who loses it.'
      : translateUiPlural(
          'settings',
          'counts.colleaguesSignedOut',
          others,
          {
            one: 'All {{members}} members lose it, not only you: {{count}} colleague will be signed out of this workspace.',
            other:
              'All {{members}} members lose it, not only you: {{count}} colleagues will be signed out of this workspace.',
          },
          { members: workspace.memberCount },
        );
  const membersTold =
    others === 0
      ? ''
      : ' We tell every member now and again before that date, so they can export what they need.';
  return (
    `Every chat, project, file, connector and API key in ${workspace.name} is scheduled for ` +
    `permanent erasure. The audit trail is kept without its link to the workspace. ` +
    `${whoLosesAccess} Nothing is deleted today: you can ` +
    `cancel from this page until the scheduled date, and after it nobody can restore any of it.${membersTold}`
  );
}

export default function WorkspaceDeletionPage() {
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const [workspace, setWorkspace] = useState<WorkspaceSummary | null>(null);
  const [deletion, setDeletion] = useState<DeletionStatus>(NO_PENDING_DELETION);
  const [typedConfirmation, setTypedConfirmation] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/settings/organization', { credentials: 'include' });
      if (!response.ok) {
        setError(await responseErrorMessage(response));
        return;
      }
      const body = (await response.json()) as {
        organization?: WorkspaceSummary | null;
        deletion?: DeletionStatus;
      };
      setWorkspace(body.organization ?? null);
      setDeletion(body.deletion ?? NO_PENDING_DELETION);
    } catch {
      setError('Could not reach the workspace settings API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const scheduleDeletion = useCallback(
    async (organizationId: string, confirmation: string) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const csrf = await getCsrfToken();
        const response = await fetch('/api/settings/organization', {
          method: 'DELETE',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': csrf,
            [MANAGED_CLOUD_ORGANIZATION_HEADER]: organizationId,
          },
          body: JSON.stringify({ confirm: confirmation }),
        });
        if (!response.ok) {
          setError(await responseErrorMessage(response));
          return;
        }
        const body = (await response.json()) as { message?: string };
        setNotice(body.message ?? 'Workspace deletion scheduled.');
        setTypedConfirmation('');
        await load();
      } catch {
        setError(
          'Could not confirm whether workspace deletion was scheduled. Check its current status before trying again.',
        );
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const cancelDeletion = useCallback(
    async (organizationId: string) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const csrf = await getCsrfToken();
        const response = await fetch('/api/settings/organization/deletion/cancel', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': csrf,
            [MANAGED_CLOUD_ORGANIZATION_HEADER]: organizationId,
          },
        });
        if (!response.ok) {
          setError(await responseErrorMessage(response));
          return;
        }
        const body = (await response.json()) as { message?: string };
        setNotice(body.message ?? 'Workspace deletion cancelled.');
        await load();
      } catch {
        setError(
          'Could not confirm whether workspace deletion was cancelled. Check its current status before trying again.',
        );
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const isOwner = workspace?.currentUserRole === 'owner';
  // The server takes the name or the slug; accepting only one of them here
  // would refuse a phrase it would have honoured.
  const confirmationMatches =
    workspace !== null &&
    (typedConfirmation.trim() === workspace.name || typedConfirmation.trim() === workspace.slug);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {confirmDialog}
      <main id="main-content" className="mx-auto flex max-w-3xl flex-col gap-8 px-6 py-12">
        <header>
          <PageTitle>Delete this workspace</PageTitle>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Deleting a workspace erases everything inside it for every member. It is deliberately
            slow: you type the workspace name to schedule it, and it stays cancellable here until
            the scheduled date passes.
          </p>
        </header>

        {error ? (
          <p
            role="alert"
            className="rounded-md border border-border bg-card p-3 text-sm text-danger-text"
          >
            {error}
          </p>
        ) : null}

        {notice ? (
          <p role="status" className="rounded-md border border-border bg-card p-3 text-sm">
            {notice}
          </p>
        ) : null}

        {loading ? <p className="text-sm text-muted-foreground">Loading this workspace…</p> : null}

        {!loading && !workspace && error ? (
          <button
            type="button"
            className="self-start text-sm underline"
            onClick={() => void load()}
          >
            Try again
          </button>
        ) : null}

        {!loading && !workspace && !error ? (
          <p className="text-sm text-muted-foreground">
            You are not in a workspace. Select one from the account menu first.
          </p>
        ) : null}

        {workspace ? (
          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="text-h4 text-foreground">{workspace.name}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {workspace.slug},{' '}
              {translateUiPlural('settings', 'counts.members', workspace.memberCount, {
                one: '{{count}} member',
                other: '{{count}} members',
              })}
            </p>

            {deletion.pending ? (
              <div className="mt-5 flex flex-col gap-3">
                <p className="text-sm text-foreground">
                  Deletion is scheduled for {formatTimestamp(deletion.scheduledFor)}.{' '}
                  {deletion.canCancel
                    ? 'Cancel before then and nothing is lost.'
                    : 'The cancellation window has closed. Deletion can no longer be cancelled here.'}
                </p>
                {deletion.canCancel ? (
                  <button
                    type="button"
                    disabled={busy || !isOwner}
                    onClick={() => void cancelDeletion(workspace.id)}
                    className="self-start rounded-md border border-border px-3 py-2 text-sm text-foreground disabled:opacity-50"
                  >
                    Cancel deletion and keep this workspace
                  </button>
                ) : null}
              </div>
            ) : (
              <form
                className="mt-5 flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  confirm({
                    title: `Schedule ${workspace.name} for deletion?`,
                    description: deletionConsequence(workspace),
                    confirmLabel: 'Schedule deletion',
                    onConfirm: () => scheduleDeletion(workspace.id, typedConfirmation.trim()),
                  });
                }}
              >
                <label
                  htmlFor="workspace-deletion-confirmation"
                  className="text-sm text-foreground"
                >
                  Type <span className="font-medium">{workspace.name}</span> to continue
                </label>
                <input
                  id="workspace-deletion-confirmation"
                  value={typedConfirmation}
                  onChange={(event) => setTypedConfirmation(event.target.value)}
                  autoComplete="off"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy || !confirmationMatches || !isOwner}
                  className="self-start rounded-md border border-border px-3 py-2 text-sm text-danger-text disabled:opacity-50"
                >
                  Schedule deletion
                </button>
                {!isOwner ? (
                  <p className="text-sm text-muted-foreground">
                    Only the workspace owner can delete it. Ask them, or transfer ownership first.
                  </p>
                ) : null}
              </form>
            )}
          </section>
        ) : null}
      </main>
    </div>
  );
}
