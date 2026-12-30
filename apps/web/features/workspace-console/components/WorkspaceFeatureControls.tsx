'use client';

import { useState } from 'react';
import { AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS } from '@agiworkforce/compliance';
import { useConfirmAction, useUnsavedChangesGuard } from '@agiworkforce/ui';
import {
  WORKSPACE_FEATURE_LABELS,
  WORKSPACE_POLICY_OVERRIDE_SUBJECT_LABELS,
  WORKSPACE_REASONING_EFFORTS,
  MODEL_FAMILY_REGISTRY,
  getModelMetadataById,
  isAutoModeModelId,
  isModelLive,
  modelDisplayNameById,
  REMOTE_CONTROL_COMING_SOON_LABEL,
  REMOTE_CONTROL_RELEASE_STATE,
  remoteControlReleased,
  type RemoteControlReleaseState,
  type WorkspaceControls,
  type WorkspaceControlsLayer,
  type WorkspaceFeature,
  type WorkspacePolicyOverride,
  type WorkspacePolicyOverrideSubject,
  type WorkspaceReasoningEffort,
} from '@agiworkforce/types';

import {
  useUpdateWorkspacePolicy,
  useWorkspacePolicy,
  useTeamMembers,
} from '@/features/settings/hooks/use-settings-queries';
import { useModelPolicy } from '../hooks/use-model-policy';
import { useServerDraftSync } from '../hooks/use-server-draft-sync';
import {
  useDeletePolicyOverride,
  usePolicyOverrides,
  useUpsertPolicyOverride,
  useWorkspaceGroups,
  useWorkspaceRoles,
} from '../hooks/use-workspace-roles';
import { WorkspacePolicyDiagnostics } from './WorkspacePolicyDiagnostics';
import { WorkspaceToolApprovals } from './WorkspaceToolApprovals';

export const GOVERNED_FEATURES: readonly WorkspaceFeature[] = [
  'work',
  'code',
  'research',
  'council',
  'projects',
  'skills',
  'plugins',
  'hooks',
  'browser',
  'computer_use',
  'filesystem',
  'remote_control',
  'schedules',
  'event_triggers',
  'artifact_connectors',
  'fast_mode',
];

const fastModeOptions = Object.values(MODEL_FAMILY_REGISTRY).flatMap(({ activeModelId }) => {
  const model = getModelMetadataById(activeModelId);
  return model?.fastTier ? [`${model.name} at ${model.fastTier.priceMultiplier}x the usage`] : [];
});

const FEATURE_HINTS: Readonly<Partial<Record<WorkspaceFeature, string>>> = {
  work: 'Multi-step tasks in chat.',
  code: 'Cloud Code sessions, their agent, commands and notebooks.',
  research: 'Research mode in chat.',
  council: 'Several models working on one chat request as a team. Uses much more than one answer.',
  projects: 'Creating projects, and the knowledge and instructions they carry.',
  skills: 'Choosing, offering, creating and installing skills.',
  plugins: 'Installing plugins, and plugin skills in chat.',
  hooks: 'Plugin and settings hooks running on the desktop app and the CLI.',
  browser: 'The Chrome extension acting on web pages.',
  computer_use: 'The desktop app controlling the screen, mouse and keyboard.',
  filesystem:
    'Chats in the desktop app reading and changing files, and running commands, in folders a member chose.',
  remote_control: 'Pairing a phone to a desktop, and driving a session from it.',
  schedules: 'Creating schedules, and scheduled runs.',
  event_triggers: 'Triggers that start a task when a connected account fires an event.',
  artifact_connectors:
    "Published artifacts reading and changing data in a member's connected apps.",
  fast_mode: `${fastModeOptions.length ? `Faster answers from ${fastModeOptions.join(', ')}. ` : ''}Billed to usage credits. Members can use it only while its switch is on.`,
};

/** Remote Control is refused by the server until it ships, so its switch is disabled and says so. */
export function featureComingSoon(
  feature: WorkspaceFeature,
  remoteControl: RemoteControlReleaseState = REMOTE_CONTROL_RELEASE_STATE,
): boolean {
  return feature === 'remote_control' && !remoteControlReleased(remoteControl);
}

export function featureHint(
  feature: WorkspaceFeature,
  remoteControl: RemoteControlReleaseState = REMOTE_CONTROL_RELEASE_STATE,
): string | undefined {
  if (featureComingSoon(feature, remoteControl)) return REMOTE_CONTROL_COMING_SOON_LABEL;
  return FEATURE_HINTS[feature];
}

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

const primaryButton =
  'min-h-8 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';
const secondaryButton =
  'min-h-8 rounded-md border px-3 py-1.5 text-xs transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';

/** A model whose provider each member turns on by name, so a workspace cannot choose it for them. */
function answersOnlyByName(modelId: string): boolean {
  const provider = getModelMetadataById(modelId)?.provider;
  return provider !== undefined && AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS.has(provider);
}

function parseCountries(input: string): string[] {
  return [
    ...new Set(
      input
        .split(/[\s,]+/)
        .map((code) => code.trim().toUpperCase())
        .filter((code) => /^[A-Z]{2}$/.test(code)),
    ),
  ].sort();
}

export function describeLayer(layer: WorkspaceControlsLayer): string {
  const parts: string[] = [];
  for (const feature of GOVERNED_FEATURES) {
    const value = layer.featureAccess?.[feature];
    if (typeof value === 'boolean') {
      parts.push(`${WORKSPACE_FEATURE_LABELS[feature]} ${value ? 'on' : 'off'}`);
    }
  }
  if (layer.maxReasoningEffort !== undefined) {
    parts.push(
      layer.maxReasoningEffort
        ? `reasoning up to ${layer.maxReasoningEffort}`
        : 'no reasoning limit',
    );
  }
  if (layer.allowedCountries?.length) parts.push(`only from ${layer.allowedCountries.join(', ')}`);
  else if (layer.countryRestrictionActive === true) parts.push('no countries permitted');
  return parts.join(', ') || 'No changes';
}

function WorkspaceDefaults({
  controls,
  canEdit: canManage,
  configured,
}: {
  controls: WorkspaceControls;
  canEdit: boolean;
  configured: boolean;
}) {
  const canEdit = canManage && configured;
  const update = useUpdateWorkspacePolicy();
  const models = useModelPolicy();
  const [draft, setDraft] = useState(controls);
  const [countries, setCountries] = useState(controls.allowedCountries.join(', '));
  const [countriesEdited, setCountriesEdited] = useState(false);

  useServerDraftSync(
    controls,
    (acknowledged) =>
      countries === acknowledged.allowedCountries.join(', ') &&
      JSON.stringify(draft) === JSON.stringify(acknowledged),
    (incoming) => {
      setDraft(incoming);
      setCountries(incoming.allowedCountries.join(', '));
      setCountriesEdited(false);
    },
  );

  const allowedCountries = parseCountries(countries);
  const invalidCountries = countries
    .split(/[\s,]+/)
    .some((country) => country.length > 0 && !/^[A-Za-z]{2}$/.test(country));
  const countriesChanged =
    countriesEdited ||
    JSON.stringify(allowedCountries) !== JSON.stringify(controls.allowedCountries);
  const next: WorkspaceControls = {
    ...draft,
    allowedCountries,
    countryRestrictionActive: countriesChanged
      ? allowedCountries.length > 0
      : controls.countryRestrictionActive,
  };
  const dirty = invalidCountries || JSON.stringify(next) !== JSON.stringify(controls);
  const { dialog: discardDialog } = useUnsavedChangesGuard({
    dirty: dirty && !update.isPending,
    description:
      'Your changes to the workspace features and defaults have not been saved. If you leave now, they will be lost.',
  });
  const defaultModels = (models.data?.catalog.models ?? []).filter(
    (model) => model.live && !answersOnlyByName(model.id),
  );
  const chosenModelId = draft.defaultModelId;
  const chosenModel = chosenModelId ? getModelMetadataById(chosenModelId) : null;
  const unlistedModelId =
    chosenModelId &&
    !isAutoModeModelId(chosenModelId) &&
    !defaultModels.some((model) => model.id === chosenModelId)
      ? chosenModelId
      : null;
  const unlistedNote = !chosenModel
    ? ' (retired)'
    : isModelLive(chosenModel)
      ? ''
      : ' (not available)';
  const ignoredDefaultModelId =
    chosenModelId && answersOnlyByName(chosenModelId) ? chosenModelId : null;

  return (
    <section style={cardStyle} aria-labelledby="workspace-feature-controls-heading">
      <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--settings-border)' }}>
        <h2
          id="workspace-feature-controls-heading"
          className="text-h5"
          style={{ color: 'var(--text-1)' }}
        >
          Features and defaults
        </h2>
        <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
          A feature switched off is refused by the server on every surface, for every member without
          an exception below. Members already using it are stopped on their next request.
        </p>
      </div>
      <ul className="flex flex-col">
        {GOVERNED_FEATURES.map((feature) => (
          <li
            key={feature}
            className="flex items-start justify-between gap-4 border-b px-5 py-3"
            style={{ borderColor: 'var(--settings-border)' }}
          >
            <div className="min-w-0">
              <p className="text-sm" style={{ color: 'var(--text-1)' }}>
                {WORKSPACE_FEATURE_LABELS[feature]}
              </p>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--text-3)' }}>
                {featureHint(feature)}
              </p>
            </div>
            <input
              type="checkbox"
              role="switch"
              aria-label={`Allow ${WORKSPACE_FEATURE_LABELS[feature]}`}
              className="mt-1 h-4 w-4 shrink-0"
              checked={draft.featureAccess[feature]}
              disabled={!canEdit || update.isPending || featureComingSoon(feature)}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  featureAccess: { ...current.featureAccess, [feature]: event.target.checked },
                }))
              }
            />
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-5 py-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs" style={{ color: 'var(--text-3)' }}>
          Default model, used when a member leaves the model on Auto
          <select
            value={draft.defaultModelId ?? ''}
            aria-describedby={ignoredDefaultModelId ? 'workspace-default-model-ignored' : undefined}
            disabled={!canEdit || update.isPending}
            onChange={(event) =>
              setDraft((current) => ({ ...current, defaultModelId: event.target.value || null }))
            }
            style={controlStyle}
          >
            <option value="">Auto</option>
            {unlistedModelId ? (
              <option value={unlistedModelId}>
                {`${modelDisplayNameById(unlistedModelId)}${unlistedNote}`}
              </option>
            ) : null}
            {defaultModels.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs" style={{ color: 'var(--text-3)' }}>
          Highest reasoning level
          <select
            value={draft.maxReasoningEffort ?? ''}
            disabled={!canEdit || update.isPending}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                maxReasoningEffort: (event.target.value || null) as WorkspaceReasoningEffort | null,
              }))
            }
            style={controlStyle}
          >
            <option value="">No limit</option>
            {WORKSPACE_REASONING_EFFORTS.map((effort) => (
              <option key={effort} value={effort}>
                {effort}
              </option>
            ))}
          </select>
        </label>
        <label
          className="flex flex-col gap-1 text-xs sm:col-span-2"
          style={{ color: 'var(--text-3)' }}
        >
          Allowed countries, as two-letter codes. Saving an empty list allows every country; a
          request whose country cannot be determined is refused once any are listed.
          <input
            value={countries}
            aria-invalid={invalidCountries}
            aria-describedby={invalidCountries ? 'workspace-country-error' : undefined}
            disabled={!canEdit || update.isPending}
            placeholder="US, DE"
            onChange={(event) => {
              setCountries(event.target.value);
              setCountriesEdited(true);
            }}
            style={controlStyle}
          />
        </label>
        {ignoredDefaultModelId ? (
          <p id="workspace-default-model-ignored" className="text-xs sm:col-span-2">
            {`${modelDisplayNameById(ignoredDefaultModelId)} is not used as the default. Each member must choose it by name, so a message left on Auto is answered by Auto. Choose Auto or another model here.`}
          </p>
        ) : null}
        {invalidCountries ? (
          <p id="workspace-country-error" role="alert" className="text-xs sm:col-span-2">
            Use two-letter country codes separated by spaces or commas.
          </p>
        ) : null}
        {controls.countryRestrictionActive === true && controls.allowedCountries.length === 0 ? (
          <div className="text-xs sm:col-span-2">
            <p>No countries are currently permitted by the stored restriction.</p>
            <button
              type="button"
              disabled={!canEdit || update.isPending}
              onClick={() => {
                setCountries('');
                setCountriesEdited(true);
              }}
            >
              Clear country restriction
            </button>
          </div>
        ) : null}
      </div>
      {canManage && !configured ? (
        <p className="px-5 pb-4 text-xs" style={{ color: 'var(--text-3)' }}>
          Save the workspace policy above first. Until it exists nothing here is enforced.
        </p>
      ) : null}
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-3 px-5 pb-4">
          <button
            type="button"
            className={primaryButton}
            disabled={!dirty || invalidCountries || update.isPending}
            onClick={() => {
              if (invalidCountries) return;
              const patch: Partial<WorkspaceControls> = { ...next };
              delete patch.countryRestrictionActive;
              if (!countriesChanged) delete patch.allowedCountries;
              if (next.defaultModelId === controls.defaultModelId) delete patch.defaultModelId;
              update.mutate({ controls: patch });
            }}
          >
            {update.isPending ? 'Saving…' : 'Save features and defaults'}
          </button>
        </div>
      ) : null}
      {discardDialog}
    </section>
  );
}

type TriState = 'inherit' | 'on' | 'off';

function PolicyExceptions({ organizationId }: { organizationId: string }) {
  const overrides = usePolicyOverrides(true);
  const roles = useWorkspaceRoles();
  const groups = useWorkspaceGroups();
  const members = useTeamMembers(organizationId);
  const upsert = useUpsertPolicyOverride();
  const remove = useDeletePolicyOverride();
  const { confirm, dialog } = useConfirmAction();

  const [subjectType, setSubjectType] = useState<WorkspacePolicyOverrideSubject>('user');
  const [subjectId, setSubjectId] = useState('');
  const [features, setFeatures] = useState<Partial<Record<WorkspaceFeature, TriState>>>({});
  const [effort, setEffort] = useState<string>('inherit');

  const subjects: { id: string; label: string }[] =
    subjectType === 'user'
      ? (members.data ?? []).map((member) => ({
          id: member.userId,
          label: member.name || member.email,
        }))
      : subjectType === 'group'
        ? (groups.data?.groups ?? []).map((group) => ({ id: group.id, label: group.displayName }))
        : (roles.data?.roles ?? [])
            .filter((role) => role.key !== 'primary_owner')
            .map((role) => ({ id: role.id, label: role.name }));

  function subjectLabel(override: WorkspacePolicyOverride): string {
    const pool =
      override.subjectType === 'user'
        ? (members.data ?? []).map((m) => ({ id: m.userId, label: m.name || m.email }))
        : override.subjectType === 'group'
          ? (groups.data?.groups ?? []).map((g) => ({ id: g.id, label: g.displayName }))
          : override.subjectType === 'role'
            ? (roles.data?.roles ?? []).map((r) => ({ id: r.id, label: r.name }))
            : [];
    const label =
      pool.find((entry) => entry.id === override.subjectId)?.label ?? override.subjectId;
    return `${WORKSPACE_POLICY_OVERRIDE_SUBJECT_LABELS[override.subjectType]}: ${label}`;
  }

  const layer: WorkspaceControlsLayer = {
    featureAccess: Object.fromEntries(
      Object.entries(features)
        .filter(([, value]) => value !== 'inherit')
        .map(([feature, value]) => [feature, value === 'on']),
    ),
    ...(effort === 'inherit'
      ? {}
      : {
          maxReasoningEffort: (effort === 'none-limit'
            ? null
            : effort) as WorkspaceReasoningEffort | null,
        }),
  };
  const hasChanges = Object.keys(layer.featureAccess ?? {}).length > 0 || effort !== 'inherit';

  return (
    <section style={cardStyle} aria-labelledby="workspace-policy-exceptions-heading">
      {dialog}
      <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--settings-border)' }}>
        <h2
          id="workspace-policy-exceptions-heading"
          className="text-h5"
          style={{ color: 'var(--text-1)' }}
        >
          Exceptions
        </h2>
        <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
          Personal exceptions beat groups, groups beat roles, roles beat defaults. Ties go to the
          stricter setting.
        </p>
      </div>
      {overrides.isError || roles.isError || groups.isError || members.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 px-5 py-3 text-xs">
          <span style={{ color: 'var(--settings-destructive-text)' }}>
            {overrides.isError
              ? 'The exceptions could not be loaded, so none are listed here.'
              : 'Some people, groups or roles could not be loaded.'}
          </span>
          <button
            type="button"
            className={secondaryButton}
            style={{ borderColor: 'var(--settings-border)', color: 'var(--text-1)' }}
            onClick={() => {
              for (const query of [overrides, roles, groups, members]) {
                if (query.isError) void query.refetch();
              }
            }}
          >
            Try again
          </button>
        </div>
      ) : null}
      <ul className="flex flex-col">
        {(overrides.data?.overrides ?? []).map((override) => (
          <li
            key={override.id}
            className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-3"
            style={{ borderColor: 'var(--settings-border)' }}
          >
            <div className="min-w-0">
              <p className="text-sm" style={{ color: 'var(--text-1)' }}>
                {subjectLabel(override)}
              </p>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--text-3)' }}>
                {describeLayer(override.layer)}
              </p>
            </div>
            <button
              type="button"
              className={secondaryButton}
              disabled={remove.isPending}
              style={{ borderColor: 'var(--settings-border)', color: 'var(--text-1)' }}
              onClick={() =>
                confirm({
                  title: 'Remove this exception?',
                  description: `${subjectLabel(override)} goes back to the workspace defaults on their next request. Anything this exception switched on for them stops working.`,
                  confirmLabel: 'Remove exception',
                  onConfirm: () => remove.mutate(override.id),
                })
              }
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-3 px-5 py-4">
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Exception applies to"
            value={subjectType}
            onChange={(event) => {
              setSubjectType(event.target.value as WorkspacePolicyOverrideSubject);
              setSubjectId('');
            }}
            style={controlStyle}
          >
            <option value="user">A person</option>
            <option value="group">A directory group</option>
            <option value="role">A role</option>
          </select>
          <select
            aria-label="Who the exception applies to"
            value={subjectId}
            onChange={(event) => setSubjectId(event.target.value)}
            style={{ ...controlStyle, minWidth: 0, flex: 1 }}
          >
            <option value="">Choose…</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.label}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {GOVERNED_FEATURES.map((feature) => (
            <label
              key={feature}
              className="flex items-center justify-between gap-2 text-xs"
              style={{ color: 'var(--text-2)' }}
            >
              {WORKSPACE_FEATURE_LABELS[feature]}
              <select
                value={features[feature] ?? 'inherit'}
                onChange={(event) =>
                  setFeatures((current) => ({
                    ...current,
                    [feature]: event.target.value as TriState,
                  }))
                }
                style={controlStyle}
              >
                <option value="inherit">Workspace default</option>
                <option value="on">On</option>
                <option value="off">Off</option>
              </select>
            </label>
          ))}
          <label
            className="flex items-center justify-between gap-2 text-xs"
            style={{ color: 'var(--text-2)' }}
          >
            Highest reasoning level
            <select
              value={effort}
              onChange={(event) => setEffort(event.target.value)}
              style={controlStyle}
            >
              <option value="inherit">Workspace default</option>
              <option value="none-limit">No limit</option>
              {WORKSPACE_REASONING_EFFORTS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={primaryButton}
            disabled={!subjectId || !hasChanges || upsert.isPending}
            onClick={() =>
              upsert.mutate(
                { subjectType, subjectId, layer },
                {
                  onSuccess: () => {
                    setFeatures({});
                    setEffort('inherit');
                  },
                },
              )
            }
          >
            {upsert.isPending ? 'Saving…' : 'Save exception'}
          </button>
          {upsert.error || remove.error ? (
            <p
              role="alert"
              className="text-xs"
              style={{ color: 'var(--settings-destructive-text)' }}
            >
              {(upsert.error ?? remove.error)?.message}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export function WorkspaceFeatureControls() {
  const policy = useWorkspacePolicy();
  const overview = policy.data ?? null;
  if (!overview) return null;

  return (
    <div className="flex flex-col gap-6">
      <WorkspaceDefaults
        controls={overview.policy.controls}
        canEdit={overview.canManagePolicy}
        configured={overview.configured}
      />
      <WorkspaceToolApprovals
        metadata={overview.policy.metadata}
        canEdit={overview.canManagePolicy}
        configured={overview.configured}
      />
      {overview.canManagePolicy && overview.configured ? (
        <PolicyExceptions organizationId={overview.organizationId} />
      ) : null}
      {overview.canManagePolicy ? (
        <WorkspacePolicyDiagnostics organizationId={overview.organizationId} />
      ) : null}
    </div>
  );
}
