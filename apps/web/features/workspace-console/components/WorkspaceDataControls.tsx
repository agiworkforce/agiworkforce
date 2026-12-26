'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Download, Gavel, ShieldAlert } from 'lucide-react';
import { useConfirmAction } from '@agiworkforce/ui';

import {
  useCreateLegalHold,
  useLegalHolds,
  useReleaseLegalHold,
  type LegalHold,
  type LegalHoldScope,
  type RetentionBacklog,
  type RetentionSweepRecord,
} from '../hooks/use-legal-holds';
import { MemberPicker, memberDisplayName } from '@shared/components/people/MemberPicker';
import { useTeamMembers } from '@/features/settings/hooks/use-settings-queries';
import { toUserMessage } from '@/lib/user-error-message';
import { shortDateTime } from '@shared/utils/format';

const cardStyle = {
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-lg)',
  background: 'var(--bg-elev)',
} as const;

const controlStyle = {
  minHeight: 32,
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-md)',
  background: 'var(--bg-base)',
  color: 'var(--text-1)',
  fontSize: 12,
  padding: 'var(--space-1) var(--space-2)',
} as const;

function when(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : shortDateTime(date);
}

/**
 * Outcome carries the meaning an auditor scans for, so it is encoded in form as
 * well as in text. `aborted` in particular must not read like a routine empty
 * run: it means the sweep refused to delete because it could not establish what
 * was under hold.
 */
function OutcomeChip({ sweep }: { sweep: RetentionSweepRecord }) {
  const outcomeText = sweep.outcome.replace(/_/g, ' ');
  const sentenceOutcome = `${outcomeText.charAt(0).toUpperCase()}${outcomeText.slice(1)}`;
  const label = sweep.dryRun ? `${sentenceOutcome} (dry run)` : sentenceOutcome;
  const alarming = sweep.outcome === 'aborted' || sweep.outcome === 'failed';

  return (
    <span
      style={{
        fontSize: 12,
        whiteSpace: 'nowrap',
        color: alarming ? 'var(--settings-destructive-text)' : 'var(--text-2)',
        border: '1px solid var(--settings-border)',
        borderRadius: 'var(--radius-sm)',
        padding: 'var(--space-1) var(--space-2)',
      }}
    >
      {label}
    </span>
  );
}

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex min-w-[8rem] flex-col gap-0.5">
      <dt className="text-xs" style={{ color: 'var(--text-3)' }}>
        {label}
      </dt>
      <dd
        className="text-sm font-medium tabular-nums"
        style={{ color: 'var(--text-1)', margin: 0 }}
      >
        {value}
      </dd>
      {hint ? (
        <p className="text-xs" style={{ color: 'var(--text-3)' }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The sweep has always known how far behind it is. Until this it said so only in
 * its own return value, so a workspace could not tell a deletion in progress
 * from one that had quietly stopped.
 */
function BacklogStrip({ backlog }: { backlog: RetentionBacklog }) {
  if (!backlog.enforced) return null;

  const caughtUp = backlog.pendingDeletions === 0;
  const noneDue =
    backlog.retentionDays === null
      ? 'No conversation is past the retention window.'
      : `No conversation is older than the ${backlog.retentionDays}-day window.`;
  const completion = backlog.estimatedCompletionAt
    ? when(backlog.estimatedCompletionAt)
    : 'Known after two sweeps set a pace';

  return (
    <div
      role="group"
      aria-label="Deletion backlog"
      className="border-b px-5 py-3.5"
      style={{ borderColor: 'var(--settings-border)' }}
    >
      <dl className="flex flex-wrap gap-x-10 gap-y-4" style={{ margin: 0 }}>
        <Figure
          label="Waiting to be deleted"
          value={caughtUp ? 'Nothing' : backlog.pendingDeletions.toLocaleString()}
          {...(caughtUp
            ? {
                hint:
                  backlog.lastSweptAt === null
                    ? noneDue
                    : 'The sweep has reached the whole retention window.',
              }
            : { hint: `Older than the ${backlog.retentionDays}-day window.` })}
        />
        {backlog.heldFromDeletion > 0 ? (
          <Figure
            label="Held from deletion"
            value={backlog.heldFromDeletion.toLocaleString()}
            hint="Kept by a legal hold, however old."
          />
        ) : null}
        {caughtUp ? null : (
          <>
            <Figure
              label="Sweeps still to run"
              value={backlog.runsRemaining.toLocaleString()}
              hint={`Each run deletes at most ${backlog.perRunCeiling.toLocaleString()}.`}
            />
            <Figure label="Estimated to finish" value={completion} />
          </>
        )}
      </dl>
    </div>
  );
}

function HoldExportLink({ hold }: { hold: LegalHold }) {
  return (
    <a
      href={`/api/settings/organization/legal-holds/${encodeURIComponent(hold.id)}/export`}
      download
      aria-label={`Export records held by ${hold.name}`}
      className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{ borderColor: 'var(--settings-border)', color: 'var(--text-1)' }}
    >
      <Download size={13} aria-hidden="true" />
      Export records
    </a>
  );
}

function HoldRow({
  hold,
  subject,
  onRelease,
  releasing,
}: {
  hold: LegalHold;
  subject: string;
  onRelease: (hold: LegalHold) => void;
  releasing: boolean;
}) {
  const released = hold.releasedAt !== null;

  return (
    <li
      className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start sm:justify-between"
      style={{ borderColor: 'var(--settings-border)' }}
    >
      <div className="min-w-0">
        <p className="text-sm font-medium" style={{ color: 'var(--text-1)' }}>
          {hold.name}
        </p>
        <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
          {hold.scope === 'organization' ? 'Whole workspace' : `Member ${subject}`}
          {', '}
          Placed {when(hold.createdAt)}
          {released ? `, released ${when(hold.releasedAt as string)}` : ''}
        </p>
        {hold.reason ? (
          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-2)' }}>
            {hold.reason}
          </p>
        ) : null}
      </div>
      {released ? (
        <div className="flex shrink-0 items-center gap-2">
          <HoldExportLink hold={hold} />
          <span className="text-xs" style={{ color: 'var(--text-3)' }}>
            Released
          </span>
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-2">
          <HoldExportLink hold={hold} />
          <button
            type="button"
            disabled={releasing}
            onClick={() => onRelease(hold)}
            className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            style={{
              borderColor: 'var(--settings-border)',
              color: 'var(--settings-destructive-text)',
            }}
          >
            {releasing ? 'Releasing…' : 'Release hold'}
          </button>
        </div>
      )}
    </li>
  );
}

export function WorkspaceDataControls() {
  const { data, isPending, isError, error, refetch } = useLegalHolds();
  const create = useCreateLegalHold();
  const release = useReleaseLegalHold();
  const members = useTeamMembers(data?.organizationId);
  const memberById = new Map((members.data ?? []).map((member) => [member.userId, member]));
  const subjectOf = (hold: LegalHold): string => {
    if (!hold.subjectUserId) return 'unknown';
    const member = memberById.get(hold.subjectUserId);
    return member ? memberDisplayName(member) : hold.subjectUserId;
  };

  const [name, setName] = useState('');
  const [reason, setReason] = useState('');
  const [scope, setScope] = useState<LegalHoldScope>('organization');
  const [subjectUserId, setSubjectUserId] = useState('');
  const [releasingId, setReleasingId] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirmAction();

  // The two-step arm this replaced put the consequence in a line beside the
  // button and then accepted the second click on that same button, so a double
  // click released a hold without the warning ever being read.
  const askToRelease = (hold: LegalHold) => {
    confirm({
      title: `Release the hold "${hold.name}"?`,
      description:
        hold.scope === 'organization'
          ? 'Every record this hold was preserving for the whole workspace becomes eligible for the retention sweep again, and the sweep deletes on its own schedule. Releasing cannot be undone, and a new hold does not bring back what has already been swept.'
          : `Every record this hold was preserving for ${hold.subjectUserId ? subjectOf(hold) : 'that member'} becomes eligible for the retention sweep again, and the sweep deletes on its own schedule. Releasing cannot be undone, and a new hold does not bring back what has already been swept.`,
      confirmLabel: 'Release hold',
      cancelLabel: 'Keep hold',
      destructive: true,
      onConfirm: () => {
        setReleasingId(hold.id);
        return new Promise<void>((resolve) => {
          release.mutate(hold.id, {
            onSettled: () => {
              setReleasingId(null);
              resolve();
            },
          });
        });
      },
    });
  };

  if (isPending) {
    return (
      <div
        role="status"
        style={{ ...cardStyle, padding: 'var(--space-5)', color: 'var(--text-3)', fontSize: 13 }}
      >
        Loading legal holds…
      </div>
    );
  }

  if (isError) {
    return (
      <div style={{ ...cardStyle, padding: 'var(--space-5)' }}>
        <p className="text-sm font-medium" style={{ color: 'var(--text-1)' }}>
          We could not load your legal holds
        </p>
        <p className="mt-1.5 text-xs" style={{ color: 'var(--text-3)' }}>
          {toUserMessage(error, 'Could not load the data controls.')}
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-3 rounded-md border px-3 py-1.5 text-xs transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{ borderColor: 'var(--settings-border)', color: 'var(--text-1)' }}
        >
          Try again
        </button>
      </div>
    );
  }

  if (data === null) {
    return (
      <div style={{ ...cardStyle, padding: 'var(--space-5)' }}>
        <p className="text-sm font-medium" style={{ color: 'var(--text-1)' }}>
          You do not administer this workspace
        </p>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
          Placing and releasing legal holds is limited to owners and admins.
        </p>
      </div>
    );
  }

  const active = data.holds.filter((hold) => hold.releasedAt === null);
  const past = data.holds.filter((hold) => hold.releasedAt !== null);
  const canSubmit =
    name.trim().length > 0 &&
    (scope === 'organization' || subjectUserId.trim().length > 0) &&
    !create.isPending;

  return (
    <div className="flex flex-col gap-6">
      <section style={cardStyle} aria-labelledby="holds-heading">
        <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--settings-border)' }}>
          <h2 id="holds-heading" className="text-h5" style={{ color: 'var(--text-1)' }}>
            Legal holds
          </h2>
          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
            A hold suspends retention for its subject. Held conversations survive the sweep however
            old they are, and the sweep refuses to delete anything at all if it cannot read the hold
            set.
          </p>
        </div>

        {active.length === 0 && past.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
            <Gavel aria-hidden className="h-5 w-5" style={{ color: 'var(--text-3)' }} />
            <p className="text-sm font-medium" style={{ color: 'var(--text-1)' }}>
              No legal holds
            </p>
            <p className="max-w-sm text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
              Place a hold when records must be preserved beyond your retention window, for
              litigation, an investigation, or a regulatory request.
            </p>
          </div>
        ) : (
          <ul className="divide-y" style={{ borderColor: 'var(--settings-border)' }}>
            {[...active, ...past].map((hold) => (
              <HoldRow
                key={hold.id}
                hold={hold}
                subject={subjectOf(hold)}
                releasing={release.isPending && releasingId === hold.id}
                onRelease={askToRelease}
              />
            ))}
          </ul>
        )}

        <div
          className="flex flex-col gap-3 border-t px-5 py-4"
          style={{ borderColor: 'var(--settings-border)' }}
        >
          <p className="text-xs font-medium" style={{ color: 'var(--text-3)' }}>
            Place a hold
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Matter name"
              aria-label="Legal hold name"
              maxLength={200}
              style={{ ...controlStyle, flex: '1 1 200px' }}
            />
            <select
              value={scope}
              onChange={(event) => setScope(event.target.value as LegalHoldScope)}
              aria-label="Legal hold scope"
              style={controlStyle}
            >
              <option value="organization">Whole workspace</option>
              <option value="member">One member</option>
            </select>
            {scope === 'member' ? (
              <div className="min-w-0" style={{ flex: '1 1 240px' }}>
                {members.isError ? (
                  <p
                    role="alert"
                    className="text-xs"
                    style={{ color: 'var(--settings-destructive-text)' }}
                  >
                    {toUserMessage(members.error, 'Workspace members could not be loaded.')}{' '}
                    <button
                      type="button"
                      onClick={() => void members.refetch()}
                      className="underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Try again
                    </button>
                  </p>
                ) : (
                  <MemberPicker
                    label="Held member"
                    multiple={false}
                    members={members.data ?? []}
                    selectedIds={subjectUserId ? [subjectUserId] : []}
                    onChange={(userIds) => setSubjectUserId(userIds[0] ?? '')}
                    disabled={members.isPending}
                  />
                )}
              </div>
            ) : null}
          </div>
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Reason (recorded with the hold)"
            aria-label="Legal hold reason"
            maxLength={2000}
            style={controlStyle}
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() =>
                create.mutate(
                  {
                    name: name.trim(),
                    reason: reason.trim() || null,
                    scope,
                    subjectUserId: scope === 'member' ? subjectUserId.trim() : null,
                  },
                  {
                    onSuccess: () => {
                      setName('');
                      setReason('');
                      setSubjectUserId('');
                    },
                  },
                )
              }
              className="rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              {create.isPending ? 'Placing…' : 'Place hold'}
            </button>
            {create.isError ? (
              <span className="text-xs" style={{ color: 'var(--settings-destructive-text)' }}>
                {toUserMessage(create.error, 'Could not place this legal hold. Try again.')}
              </span>
            ) : null}
            {release.isError ? (
              <span className="text-xs" style={{ color: 'var(--settings-destructive-text)' }}>
                {toUserMessage(release.error, 'Could not release this legal hold. Try again.')}
              </span>
            ) : null}
          </div>
        </div>
      </section>

      <section style={cardStyle} aria-labelledby="sweeps-heading">
        <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--settings-border)' }}>
          <h2 id="sweeps-heading" className="text-h5" style={{ color: 'var(--text-1)' }}>
            Retention sweeps
          </h2>
          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
            What each sweep deleted, withheld or declined, as a record for auditors.
          </p>
        </div>

        <BacklogStrip backlog={data.backlog} />

        {data.sweeps.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
            <ShieldAlert aria-hidden className="h-5 w-5" style={{ color: 'var(--text-3)' }} />
            <p className="text-sm font-medium" style={{ color: 'var(--text-1)' }}>
              No sweep has run
            </p>
            {data.backlog.enforced ? (
              <p className="max-w-sm text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
                Retention is enforced for this workspace. The first sweep will appear here once it
                has run.
              </p>
            ) : (
              <p className="max-w-sm text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
                Retention is not enforced for this workspace, so nothing is being deleted. Turn it
                on in{' '}
                <Link
                  href="/workspace/policy"
                  style={{ color: 'var(--chat-accent-primary-text)', textDecoration: 'underline' }}
                >
                  policy
                </Link>{' '}
                once you are ready for permanent deletion.
              </p>
            )}
          </div>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-start text-xs" style={{ borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ color: 'var(--text-3)' }}>
                  <th className="px-5 py-2 font-medium">When</th>
                  <th className="px-5 py-2 font-medium">Outcome</th>
                  <th className="px-5 py-2 text-end font-medium">Deleted</th>
                  <th className="px-5 py-2 text-end font-medium">Held</th>
                  <th className="px-5 py-2 font-medium">Note</th>
                </tr>
              </thead>
              <tbody>
                {data.sweeps.map((sweep) => (
                  <tr key={sweep.id} style={{ borderTop: '1px solid var(--settings-border)' }}>
                    <td
                      className="whitespace-nowrap px-5 py-2.5"
                      style={{ color: 'var(--text-2)' }}
                    >
                      {when(sweep.createdAt)}
                    </td>
                    <td className="px-5 py-2.5">
                      <OutcomeChip sweep={sweep} />
                    </td>
                    <td
                      className="px-5 py-2.5 text-end tabular-nums"
                      style={{ color: 'var(--text-1)' }}
                    >
                      {sweep.conversationsDeleted}
                    </td>
                    <td
                      className="px-5 py-2.5 text-end tabular-nums"
                      style={{ color: 'var(--text-1)' }}
                    >
                      {sweep.conversationsHeld}
                    </td>
                    <td className="px-5 py-2.5" style={{ color: 'var(--text-3)' }}>
                      {sweep.error ?? `${sweep.retentionDays}-day window`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {confirmDialog}
    </div>
  );
}
