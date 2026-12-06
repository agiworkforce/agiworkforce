'use client';

import { useState } from 'react';
import { useUnsavedChangesGuard } from '@agiworkforce/ui';
import {
  AUTONOMOUS_TOOL_APPROVALS_ORGANIZATION_KEY,
  DEFAULT_TOOL_APPROVAL_POLICY,
  organizationPermitsAutonomousToolApprovals,
  toolApprovalPolicyOption,
} from '@agiworkforce/types';

import { useUpdateWorkspacePolicy } from '@/features/settings/hooks/use-settings-queries';
import { toUserMessage } from '@/lib/user-error-message';
import { useServerDraftSync } from '../hooks/use-server-draft-sync';

const cardStyle = {
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-lg)',
  background: 'var(--bg-elev)',
} as const;

const primaryButton =
  'min-h-8 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';

const AUTONOMOUS_LABEL = toolApprovalPolicyOption('autonomous').label;
const FALLBACK_LABEL = toolApprovalPolicyOption(DEFAULT_TOOL_APPROVAL_POLICY).label;

export function WorkspaceToolApprovals({
  metadata,
  canEdit: canManage,
  configured,
}: {
  metadata: Readonly<Record<string, unknown>> | null | undefined;
  canEdit: boolean;
  configured: boolean;
}) {
  const canEdit = canManage && configured;
  const update = useUpdateWorkspacePolicy();
  const permitted = organizationPermitsAutonomousToolApprovals(metadata);
  const [draft, setDraft] = useState(permitted);
  const dirty = draft !== permitted;

  useServerDraftSync(
    permitted,
    (acknowledged) => draft === acknowledged,
    (incoming) => setDraft(incoming),
  );
  const { dialog: discardDialog } = useUnsavedChangesGuard({
    dirty: dirty && !update.isPending,
    description:
      'Your change to running tools without asking has not been saved. If you leave now, it will be lost.',
  });

  return (
    <section style={cardStyle} aria-labelledby="workspace-tool-approvals-heading">
      <div className="flex items-start justify-between gap-4 px-5 py-3.5">
        <div className="min-w-0">
          <h2
            id="workspace-tool-approvals-heading"
            className="text-h5"
            style={{ color: 'var(--text-1)' }}
          >
            Running tools without asking
          </h2>
          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
            Switch this off and &ldquo;{AUTONOMOUS_LABEL}&rdquo; stops working for every member:
            from their next message they are asked, as with &ldquo;{FALLBACK_LABEL}&rdquo;.
          </p>
        </div>
        <input
          type="checkbox"
          role="switch"
          aria-label="Allow members to run actions without asking"
          className="mt-1 h-4 w-4 shrink-0"
          checked={draft}
          disabled={!canEdit || update.isPending}
          onChange={(event) => setDraft(event.target.checked)}
        />
      </div>
      {canManage && !configured ? (
        <p className="px-5 pb-4 text-xs" style={{ color: 'var(--text-3)' }}>
          Save the workspace policy first. Until it exists nothing here is enforced.
        </p>
      ) : null}
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-3 px-5 pb-4">
          <button
            type="button"
            className={primaryButton}
            disabled={!dirty || update.isPending}
            onClick={() =>
              update.mutate({ metadata: { [AUTONOMOUS_TOOL_APPROVALS_ORGANIZATION_KEY]: draft } })
            }
          >
            {update.isPending ? 'Saving…' : 'Save'}
          </button>
          {update.error ? (
            <p
              role="alert"
              className="text-xs"
              style={{ color: 'var(--settings-destructive-text)' }}
            >
              {toUserMessage(update.error, 'The setting could not be saved. Try again.')}
            </p>
          ) : null}
        </div>
      ) : null}
      {discardDialog}
    </section>
  );
}
