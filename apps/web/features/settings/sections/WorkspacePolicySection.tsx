'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { ChipInput, useConfirmAction, useUnsavedChangesGuard } from '@agiworkforce/ui';
import {
  centsFromCredits,
  creditsFromCents,
  formatCredits,
  type PrivacyMode,
  type SecretHandlingMode,
  type SyncedAppSurface,
} from '@agiworkforce/types';
import {
  useUpdateWorkspacePolicy,
  useWorkspacePolicy,
  type WorkspaceAdminPolicy,
} from '../hooks/use-settings-queries';
import { isValidIpOrCidr } from '../schemas/settings-validation';
import { useMfaStatus } from '../hooks/use-mfa-readers';
import { formatRelativeTime } from '@agiworkforce/utils/format';

type PolicyDraft = Omit<
  WorkspaceAdminPolicy,
  'organizationId' | 'updatedAt' | 'controls' | 'revision' | 'monthlySpendCapCents'
> & { monthlySpendCapCredits: number | null };

const cardStyle = {
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-lg)',
  background: 'var(--bg-elev)',
  overflow: 'hidden',
} as const;

const headerStyle = {
  padding: 'var(--space-4) var(--space-5)',
  borderBottom: '1px solid var(--settings-border)',
} as const;

const rowStyle = {
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'space-between',
  gap: 'var(--space-4)',
  padding: 'var(--space-3) var(--space-5)',
  borderBottom: '1px solid var(--settings-border)',
} as const;

const buttonStyle = {
  minHeight: 32,
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-md)',
  background: 'var(--bg-base)',
  color: 'var(--text-1)',
  fontSize: 12,
  padding: 'var(--space-1) var(--space-3)',
  cursor: 'pointer',
} as const;

const fieldInputStyle = {
  minHeight: 30,
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-md)',
  background: 'var(--bg-base)',
  color: 'var(--text-1)',
  fontSize: 12,
  padding: 'var(--space-1) var(--space-2)',
} as const;

const MAX_MONTHLY_SPEND_CAP_CENTS = 100_000_000;
const MAX_MONTHLY_SPEND_CAP_CREDITS = creditsFromCents(MAX_MONTHLY_SPEND_CAP_CENTS);
const MAX_IP_ALLOW_LIST_ENTRIES = 100;

const PRIVACY_MODES: { value: PrivacyMode; label: string; hint: string }[] = [
  { value: 'local', label: 'Local', hint: 'On-device models. Nothing leaves the machine.' },
  {
    value: 'byok',
    label: 'Your own keys',
    hint: "Calls go direct to the provider on your org's keys.",
  },
  {
    value: 'managed',
    label: 'Cloud',
    hint: 'AGI-hosted inference, metered to your workspace.',
  },
];

const SYNC_SURFACES: { value: SyncedAppSurface; label: string }[] = [
  { value: 'web', label: 'Web' },
  { value: 'desktop', label: 'Desktop' },
  { value: 'mobile', label: 'Mobile' },
];

const DEVELOPER_SURFACES: { key: keyof PolicyDraft; label: string }[] = [
  { key: 'allowCliCloudSync', label: 'CLI' },
  { key: 'allowVsCodeCloudSync', label: 'VS Code' },
  { key: 'allowChromeCloudSync', label: 'Chrome extension' },
];

const SECRET_HANDLING_MODES: { value: SecretHandlingMode; label: string; hint: string }[] = [
  {
    value: 'warn',
    label: 'Warn',
    hint: 'The member sees a warning and can still send the message as written.',
  },
  {
    value: 'redact',
    label: 'Redact',
    hint: 'The secret is removed from the message before it is sent, and the member is told how many were removed.',
  },
  {
    value: 'block',
    label: 'Block',
    hint: 'The message is not sent until the member removes the secret.',
  },
];

function toDraft(policy: WorkspaceAdminPolicy): PolicyDraft {
  return {
    defaultPrivacyMode: policy.defaultPrivacyMode,
    allowedPrivacyModes: [...policy.allowedPrivacyModes],
    allowManagedCompute: policy.allowManagedCompute,
    requireLocalToByokPreview: policy.requireLocalToByokPreview,
    chatSyncSurfaces: [...policy.chatSyncSurfaces],
    allowCliCloudSync: policy.allowCliCloudSync,
    allowVsCodeCloudSync: policy.allowVsCodeCloudSync,
    allowChromeCloudSync: policy.allowChromeCloudSync,
    auditExportEnabled: policy.auditExportEnabled,
    retentionDays: policy.retentionDays,
    retentionEnforced: policy.retentionEnforced,
    externalSharingEnabled: policy.externalSharingEnabled,
    allowMemory: policy.allowMemory,
    secretHandling: policy.secretHandling,
    requireMfa: policy.requireMfa,
    monthlySpendCapCredits:
      policy.monthlySpendCapCents === null ? null : creditsFromCents(policy.monthlySpendCapCents),
    zeroDataRetentionOnly: policy.zeroDataRetentionOnly,
    allowProductAnalytics: policy.allowProductAnalytics,
    ipAllowList: [...policy.ipAllowList],
  };
}

function toPolicyPatch({ monthlySpendCapCredits, ...draft }: PolicyDraft) {
  return {
    ...draft,
    monthlySpendCapCents:
      monthlySpendCapCredits === null
        ? null
        : Math.min(
            Math.ceil(centsFromCredits(monthlySpendCapCredits)),
            MAX_MONTHLY_SPEND_CAP_CENTS,
          ),
  };
}

function keepEdits(
  previous: PolicyDraft,
  current: PolicyDraft,
  incoming: PolicyDraft,
): PolicyDraft {
  const next = { ...incoming };
  for (const key of Object.keys(incoming) as (keyof PolicyDraft)[]) {
    if (JSON.stringify(current[key]) !== JSON.stringify(previous[key])) {
      Object.assign(next, { [key]: current[key] });
    }
  }
  return next;
}

function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled: boolean;
  label: string;
}) {
  return (
    <input
      type="checkbox"
      role="switch"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
      style={{ width: 16, height: 16, cursor: disabled ? 'not-allowed' : 'pointer' }}
    />
  );
}

function Row({
  title,
  description,
  control,
}: {
  title: string;
  description: string;
  control: React.ReactNode;
}) {
  return (
    <div style={rowStyle}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-1)' }}>{title}</div>
        <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 'var(--space-1)' }}>
          {description}
        </div>
      </div>
      <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
        {control}
      </div>
    </div>
  );
}

export function WorkspacePolicySection() {
  const query = useWorkspacePolicy();
  const update = useUpdateWorkspacePolicy();
  const overview = query.data ?? null;
  const twoFactor = useMfaStatus();

  const [draft, setDraft] = useState<PolicyDraft | null>(null);

  const acknowledged = useRef<PolicyDraft | null>(null);
  const { confirm, dialog: retentionDialog } = useConfirmAction();

  useEffect(() => {
    if (!overview) return;
    const incoming = toDraft(overview.policy);
    const previous = acknowledged.current;
    acknowledged.current = incoming;
    setDraft((current) =>
      current && previous ? keepEdits(previous, current, incoming) : incoming,
    );
  }, [overview]);

  const canEdit = Boolean(overview?.canManagePolicy) && !update.isPending;

  const dirty = useMemo(() => {
    if (!overview || !draft) return false;
    if (!overview.configured) return true;
    return JSON.stringify(draft) !== JSON.stringify(toDraft(overview.policy));
  }, [overview, draft]);

  const edited = useMemo(() => {
    if (!overview || !draft) return false;
    return JSON.stringify(draft) !== JSON.stringify(toDraft(overview.policy));
  }, [overview, draft]);

  const { dialog: discardDialog } = useUnsavedChangesGuard({
    dirty: edited && !update.isPending,
    description:
      'Your changes to the workspace policy have not been saved. If you leave now, they will be lost.',
    onDiscard: () => {
      if (overview) setDraft(toDraft(overview.policy));
    },
  });

  const coherenceError = useMemo(() => {
    if (!draft) return null;
    if (!draft.allowedPrivacyModes.includes(draft.defaultPrivacyMode)) {
      return 'The default privacy mode must be one of the allowed modes.';
    }
    if (draft.allowManagedCompute && !draft.allowedPrivacyModes.includes('managed')) {
      return 'Allow the Cloud mode before turning on cloud compute, or members would be blocked by their own policy.';
    }
    if (draft.allowedPrivacyModes.length === 0) return 'Allow at least one privacy mode.';
    if (draft.chatSyncSurfaces.length === 0) return 'Allow at least one app surface.';
    return null;
  }, [draft]);

  if (query.isLoading) {
    return (
      <section style={cardStyle}>
        <div style={{ padding: 'var(--space-5)', fontSize: 13, color: 'var(--text-3)' }}>
          Loading workspace policy…
        </div>
      </section>
    );
  }

  if (query.isError) {
    return (
      <section style={cardStyle}>
        <div
          style={{
            padding: 'var(--space-5)',
            display: 'grid',
            justifyItems: 'start',
            gap: 'var(--space-3)',
          }}
        >
          <div style={{ fontSize: 13, color: 'var(--text-1)' }}>
            Workspace policy could not be loaded.
          </div>
          <button type="button" style={buttonStyle} onClick={() => void query.refetch()}>
            Try again
          </button>
        </div>
      </section>
    );
  }

  if (!overview || !draft) return null;

  function patch(next: Partial<PolicyDraft>) {
    setDraft((current) => (current ? { ...current, ...next } : current));
  }

  function togglePrivacyMode(mode: PrivacyMode, on: boolean) {
    if (!draft) return;
    const next = on
      ? [...new Set([...draft.allowedPrivacyModes, mode])]
      : draft.allowedPrivacyModes.filter((value) => value !== mode);
    patch({ allowedPrivacyModes: next });
  }

  function toggleSyncSurface(surface: SyncedAppSurface, on: boolean) {
    if (!draft) return;
    const next = on
      ? [...new Set([...draft.chatSyncSurfaces, surface])]
      : draft.chatSyncSurfaces.filter((value) => value !== surface);
    patch({ chatSyncSurfaces: next });
  }

  function save() {
    if (!draft || !overview) return;
    const deletesMore =
      draft.retentionEnforced &&
      (!overview.policy.retentionEnforced || draft.retentionDays < overview.policy.retentionDays);
    if (!deletesMore) {
      update.mutate(toPolicyPatch(draft));
      return;
    }
    confirm({
      title: `Permanently delete chats idle for ${draft.retentionDays} days?`,
      description:
        'Each night, chats of every member of this workspace that have been idle that long are deleted, except those under legal hold. Deleted chats cannot be recovered.',
      confirmLabel: 'Save and enforce',
      destructive: true,
      onConfirm: () => update.mutate(toPolicyPatch(draft)),
    });
  }

  return (
    <section style={cardStyle}>
      {discardDialog}
      {retentionDialog}
      <header style={headerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <ShieldCheck size={15} aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--text-1)' }}>
            Workspace policy
          </h3>
        </div>
        <p style={{ margin: 'var(--space-2) 0 0', fontSize: 12, color: 'var(--text-3)' }}>
          {overview.configured
            ? 'These rules bind every member of this workspace. Personal accounts are unaffected.'
            : 'No policy yet, so nothing is restricted. The values below match that; saving changes only what you change.'}
        </p>
      </header>

      {!overview.canManagePolicy ? (
        <div
          style={{ padding: 'var(--space-3) var(--space-5)', fontSize: 12, color: 'var(--text-3)' }}
        >
          Your role can see these but not change them. Ask an owner or admin.
        </div>
      ) : null}

      <Row
        title="Cloud compute"
        description="When off, members of this workspace cannot run Cloud turns, images, video, embeddings, or transcription."
        control={
          <Toggle
            label="Allow Cloud compute"
            checked={draft.allowManagedCompute}
            disabled={!canEdit}
            onChange={(next) => patch({ allowManagedCompute: next })}
          />
        }
      />

      <div style={{ ...rowStyle, display: 'block' }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-1)' }}>
          Allowed privacy modes
        </div>
        <div
          style={{
            fontSize: 12,
            color: 'var(--text-3)',
            margin: 'var(--space-1) 0 var(--space-3)',
          }}
        >
          A mode that is not allowed here is refused server-side, on every surface.
        </div>
        <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
          {PRIVACY_MODES.map((mode) => (
            <label
              key={mode.value}
              style={{
                display: 'flex',
                gap: 'var(--space-2)',
                alignItems: 'flex-start',
                fontSize: 12,
              }}
            >
              <input
                type="checkbox"
                checked={draft.allowedPrivacyModes.includes(mode.value)}
                disabled={!canEdit}
                onChange={(event) => togglePrivacyMode(mode.value, event.target.checked)}
                style={{ marginTop: 'var(--space-1)' }}
              />
              <span>
                <span style={{ color: 'var(--text-1)', fontWeight: 500 }}>{mode.label}</span>
                <span style={{ color: 'var(--text-3)', display: 'block' }}>{mode.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      <Row
        title="Default privacy mode"
        description="What a new conversation starts in for members of this workspace."
        control={
          <select
            aria-label="Default privacy mode"
            value={draft.defaultPrivacyMode}
            disabled={!canEdit}
            onChange={(event) => patch({ defaultPrivacyMode: event.target.value as PrivacyMode })}
            style={buttonStyle}
          >
            {PRIVACY_MODES.map((mode) => (
              <option key={mode.value} value={mode.value}>
                {mode.label}
              </option>
            ))}
          </select>
        }
      />

      <Row
        title="Preview before Local leaves the device"
        description="Members review the exact payload before Local moves to their own keys. The CLI does not enforce this yet."
        control={
          <Toggle
            label="Require a preview before Local moves to your own keys"
            checked={draft.requireLocalToByokPreview}
            disabled={!canEdit}
            onChange={(next) => patch({ requireLocalToByokPreview: next })}
          />
        }
      />

      <div style={{ ...rowStyle, display: 'block' }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-1)' }}>
          Apps that may reach the cloud
        </div>
        <div
          style={{
            fontSize: 12,
            color: 'var(--text-3)',
            margin: 'var(--space-1) 0 var(--space-3)',
          }}
        >
          Which apps members may sign in to and sync from. A deployment setting, not a security
          boundary.
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-4)' }}>
          {SYNC_SURFACES.map((surface) => (
            <label
              key={surface.value}
              style={{ display: 'flex', gap: 'var(--space-2)', fontSize: 12 }}
            >
              <input
                type="checkbox"
                checked={draft.chatSyncSurfaces.includes(surface.value)}
                disabled={!canEdit}
                onChange={(event) => toggleSyncSurface(surface.value, event.target.checked)}
              />
              <span style={{ color: 'var(--text-1)' }}>{surface.label}</span>
            </label>
          ))}
          {DEVELOPER_SURFACES.map((surface) => (
            <label
              key={surface.key}
              style={{ display: 'flex', gap: 'var(--space-2)', fontSize: 12 }}
            >
              <input
                type="checkbox"
                checked={Boolean(draft[surface.key])}
                disabled={!canEdit}
                onChange={(event) =>
                  patch({ [surface.key]: event.target.checked } as Partial<PolicyDraft>)
                }
              />
              <span style={{ color: 'var(--text-1)' }}>{surface.label}</span>
            </label>
          ))}
        </div>
      </div>

      <Row
        title="Public sharing"
        description={
          draft.externalSharingEnabled
            ? 'Members may publish a chat or an artifact to an anonymous public link.'
            : 'Off. No new public links. Existing links stay up until revoked.'
        }
        control={
          <Toggle
            checked={draft.externalSharingEnabled}
            disabled={!canEdit}
            label="Allow public sharing"
            onChange={(next) => setDraft({ ...draft, externalSharingEnabled: next })}
          />
        }
      />

      <Row
        title="Memory"
        description={
          draft.allowMemory
            ? 'Members may use memory here. Each member turns it on for this workspace in their own settings.'
            : 'Off for every member of this workspace.'
        }
        control={
          <Toggle
            checked={draft.allowMemory}
            disabled={!canEdit}
            label="Allow memory"
            onChange={(next) => setDraft({ ...draft, allowMemory: next })}
          />
        }
      />

      <Row
        title="Product analytics"
        description={
          draft.allowProductAnalytics
            ? 'Each member chooses in their own privacy settings. Nothing is recorded without consent.'
            : 'Off. No product usage events are recorded for anyone here.'
        }
        control={
          <Toggle
            checked={draft.allowProductAnalytics}
            disabled={!canEdit}
            label="Follow each member's product analytics choice"
            onChange={(next) => setDraft({ ...draft, allowProductAnalytics: next })}
          />
        }
      />

      <Row
        title="Audit export"
        description="Anyone whose role includes the audit trail can download it as JSONL. Each export is logged."
        control={
          <Toggle
            checked={draft.auditExportEnabled}
            disabled={!canEdit}
            label="Allow audit export"
            onChange={(next) => setDraft({ ...draft, auditExportEnabled: next })}
          />
        }
      />

      <Row
        title="Retention window"
        description="Days a chat is kept after its last activity. Nothing is deleted until enforced below."
        control={
          <input
            type="number"
            min={1}
            max={3650}
            value={draft.retentionDays}
            disabled={!canEdit}
            aria-label="Retention window in days"
            onChange={(event) => {
              const next = Number.parseInt(event.target.value, 10);
              if (Number.isFinite(next)) setDraft({ ...draft, retentionDays: next });
            }}
            style={{ width: 84, ...fieldInputStyle }}
          />
        }
      />

      {/*
       * The window and its enforcement are separate rows on purpose. Recording
       * a retention position is reversible; switching on the sweep permanently
       * deletes conversations. Collapsing them into one control would make an
       * owner adjusting a number the same gesture as authorising deletion.
       */}
      <Row
        title="Enforce retention"
        description={
          draft.retentionEnforced
            ? `Each night, chats idle for ${draft.retentionDays} days are permanently deleted, except under legal hold.`
            : 'Off. Nothing is deleted. Turning it on starts permanent deletion that cannot be undone.'
        }
        control={
          <Toggle
            checked={draft.retentionEnforced}
            disabled={!canEdit}
            label="Enforce the retention window"
            onChange={(next) => setDraft({ ...draft, retentionEnforced: next })}
          />
        }
      />

      {draft.retentionEnforced && !overview.policy.retentionEnforced ? (
        <div
          style={{
            margin: '0 var(--space-5) var(--space-1)',
            padding: 'var(--space-3) var(--space-3)',
            border: '1px solid var(--settings-border)',
            borderRadius: 'var(--radius-md)',
            color: 'var(--settings-destructive-text)',
            fontSize: 12,
            lineHeight: 1.6,
          }}
          role="status"
        >
          Saving this starts permanently deleting workspace conversations older than{' '}
          {draft.retentionDays} days. Deletion is not recoverable. Place a legal hold first if any
          records are subject to one.
        </div>
      ) : null}

      <Row
        title="Secrets typed into chat"
        description={
          SECRET_HANDLING_MODES.find((mode) => mode.value === draft.secretHandling)?.hint ?? ''
        }
        control={
          <select
            aria-label="Secret handling"
            value={draft.secretHandling}
            disabled={!canEdit}
            onChange={(event) =>
              patch({ secretHandling: event.target.value as SecretHandlingMode })
            }
            style={buttonStyle}
          >
            {SECRET_HANDLING_MODES.map((mode) => (
              <option key={mode.value} value={mode.value}>
                {mode.label}
              </option>
            ))}
          </select>
        }
      />

      <Row
        title="Require multi-factor authentication"
        description={
          !draft.requireMfa && twoFactor.data?.enrollmentAvailable !== true
            ? twoFactor.data?.enrollmentAvailable === false
              ? 'Unavailable. Members cannot set up an authenticator app yet, so this would lock them out.'
              : twoFactor.isLoading
                ? 'Checking whether members can set up an authenticator app.'
                : 'Could not confirm authenticator setup. Try again before turning this on.'
            : 'Members need multi-factor authentication to sign in to this workspace.'
        }
        control={
          <Toggle
            checked={draft.requireMfa}
            disabled={
              !canEdit || (!draft.requireMfa && twoFactor.data?.enrollmentAvailable !== true)
            }
            label="Require multi-factor authentication"
            onChange={(next) => patch({ requireMfa: next })}
          />
        }
      />

      <Row
        title="Monthly spend cap"
        description={
          draft.monthlySpendCapCredits === null
            ? 'No cap. AGI-cloud compute usage is unrestricted for this workspace.'
            : `AGI-cloud compute stops once this workspace's usage passes ${formatCredits(
                draft.monthlySpendCapCredits,
              )} for the month.`
        }
        control={
          <input
            type="number"
            min={1}
            max={MAX_MONTHLY_SPEND_CAP_CREDITS}
            step={1}
            value={draft.monthlySpendCapCredits ?? ''}
            disabled={!canEdit}
            aria-label="Monthly spend cap in credits"
            placeholder="No cap"
            onChange={(event) => {
              const raw = event.target.value;
              if (raw.trim() === '') {
                patch({ monthlySpendCapCredits: null });
                return;
              }
              const credits = Number.parseFloat(raw);
              if (!Number.isFinite(credits) || credits <= 0) return;
              patch({ monthlySpendCapCredits: Math.min(credits, MAX_MONTHLY_SPEND_CAP_CREDITS) });
            }}
            style={{ width: 100, ...fieldInputStyle }}
          />
        }
      />

      <Row
        title="Zero data retention only"
        description="Use only providers with zero data retention. Requests that cannot are refused, not rerouted."
        control={
          <Toggle
            checked={draft.zeroDataRetentionOnly}
            disabled={!canEdit}
            label="Require zero data retention providers"
            onChange={(next) => patch({ zeroDataRetentionOnly: next })}
          />
        }
      />

      <div style={{ ...rowStyle, display: 'block' }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-1)' }}>IP allow list</div>
        <div
          style={{
            fontSize: 12,
            color: 'var(--text-3)',
            margin: 'var(--space-1) 0 var(--space-3)',
          }}
        >
          {draft.ipAllowList.length === 0
            ? 'Empty. Members may sign in to this workspace from any address.'
            : 'Members may only sign in to this workspace from one of these addresses or blocks.'}{' '}
          Press Enter or type a comma to add an entry.
        </div>
        <ChipInput
          values={draft.ipAllowList}
          onChange={(ipAllowList) => patch({ ipAllowList })}
          label="Add an IP address or CIDR block"
          listLabel="IP allow list"
          removeLabel={(entry) => `Remove ${entry} from the allow list`}
          placeholder="203.0.113.0/24"
          disabled={!canEdit}
          maxItems={MAX_IP_ALLOW_LIST_ENTRIES}
          validate={(entry) =>
            isValidIpOrCidr(entry)
              ? null
              : 'Enter an IP address or CIDR block, such as 203.0.113.0/24.'
          }
          className="max-w-md"
        />
      </div>

      <div
        style={{
          padding: 'var(--space-3) var(--space-5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 'var(--space-3)',
        }}
      >
        <div
          style={{
            fontSize: 12,
            color: coherenceError ? 'var(--settings-destructive-text)' : 'var(--text-3)',
          }}
        >
          {coherenceError ??
            (overview.configured
              ? `Last changed ${formatRelativeTime(overview.policy.updatedAt)}`
              : 'Not yet configured.')}
        </div>
        <button
          type="button"
          style={{
            ...buttonStyle,
            opacity: !canEdit || !dirty || coherenceError ? 0.5 : 1,
            cursor: !canEdit || !dirty || coherenceError ? 'not-allowed' : 'pointer',
          }}
          disabled={!canEdit || !dirty || Boolean(coherenceError)}
          onClick={save}
        >
          {update.isPending ? 'Saving…' : overview.configured ? 'Save policy' : 'Apply policy'}
        </button>
      </div>
    </section>
  );
}
