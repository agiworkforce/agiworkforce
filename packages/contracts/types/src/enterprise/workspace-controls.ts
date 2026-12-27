import type { SourceSurface } from '../suite-contracts';

export const WORKSPACE_FEATURES = [
  'work',
  'code',
  'research',
  'council',
  'skills',
  'plugins',
  'hooks',
  'browser',
  'computer_use',
  'filesystem',
  'remote_control',
  'schedules',
  'event_triggers',
  'projects',
  'artifact_connectors',
  'fast_mode',
] as const;

export type WorkspaceFeature = (typeof WORKSPACE_FEATURES)[number];

export type WorkspaceFeatureAccess = Readonly<Record<WorkspaceFeature, boolean>>;

/**
 * Features a workspace starts without until an administrator turns them on,
 * the way Claude holds fast mode off for Team and Enterprise until an Owner
 * enables it. Only the workspace layer can turn one on; overrides still only
 * narrow.
 */
export const OPT_IN_WORKSPACE_FEATURES: readonly WorkspaceFeature[] = Object.freeze(['fast_mode']);

export const DEFAULT_WORKSPACE_FEATURE_ACCESS: WorkspaceFeatureAccess = Object.freeze(
  Object.fromEntries(
    WORKSPACE_FEATURES.map((feature) => [feature, !OPT_IN_WORKSPACE_FEATURES.includes(feature)]),
  ) as Record<WorkspaceFeature, boolean>,
);

/**
 * Every feature on. This is what an organization that has never saved a policy
 * has in force, fast mode included: no row means no workspace control applies.
 * `DEFAULT_WORKSPACE_FEATURE_ACCESS` above is different, the base a SAVED policy
 * starts a feature from when it names none, so a saved workspace keeps fast mode
 * off until its Owner turns it on.
 */
export const UNRESTRICTED_WORKSPACE_FEATURE_ACCESS: WorkspaceFeatureAccess = Object.freeze(
  Object.fromEntries(WORKSPACE_FEATURES.map((feature) => [feature, true])) as Record<
    WorkspaceFeature,
    boolean
  >,
);

export const WORKSPACE_FEATURE_LABELS: Readonly<Record<WorkspaceFeature, string>> = Object.freeze({
  work: 'Tasks',
  code: 'Code',
  research: 'Research',
  council: 'Council',
  skills: 'Skills',
  plugins: 'Plugins',
  hooks: 'Hooks',
  browser: 'Browser',
  computer_use: 'Computer use',
  filesystem: 'Local files and commands',
  remote_control: 'Remote Control',
  schedules: 'Schedules',
  event_triggers: 'Event triggers',
  projects: 'Projects',
  artifact_connectors: 'Connected apps in artifacts',
  fast_mode: 'Fast mode',
});

export const WORKSPACE_REASONING_EFFORTS = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const;

export type WorkspaceReasoningEffort = (typeof WORKSPACE_REASONING_EFFORTS)[number];

export function isWorkspaceFeature(value: unknown): value is WorkspaceFeature {
  return typeof value === 'string' && (WORKSPACE_FEATURES as readonly string[]).includes(value);
}

export function isWorkspaceReasoningEffort(value: unknown): value is WorkspaceReasoningEffort {
  return (
    typeof value === 'string' && (WORKSPACE_REASONING_EFFORTS as readonly string[]).includes(value)
  );
}

export function clampReasoningEffort<T extends string>(
  effort: T | undefined,
  maximum: WorkspaceReasoningEffort | null,
): T | WorkspaceReasoningEffort | undefined {
  if (!effort || !maximum || !isWorkspaceReasoningEffort(effort)) return effort;
  return WORKSPACE_REASONING_EFFORTS.indexOf(effort) > WORKSPACE_REASONING_EFFORTS.indexOf(maximum)
    ? maximum
    : effort;
}

// Code controls are the organization's answer for the Code surface specifically:
// which of its outbound connections an administrator permits at all.
export interface WorkspaceCodeControls {
  allowDesktopCloudSync: boolean;
  allowGithubConnection: boolean;
  allowMcpServers: boolean;
  allowAutomatedReview: boolean;
  allowedMcpServers: readonly string[];
  allowedEgressHosts: readonly string[];
  sessionRetentionDays: number | null;
}

export type WorkspaceCodeControlKey = keyof WorkspaceCodeControls;

export const WORKSPACE_CODE_CONTROL_KEYS = [
  'allowDesktopCloudSync',
  'allowGithubConnection',
  'allowMcpServers',
  'allowAutomatedReview',
  'allowedMcpServers',
  'allowedEgressHosts',
  'sessionRetentionDays',
] as const satisfies readonly WorkspaceCodeControlKey[];

export const WORKSPACE_CODE_TOGGLE_KEYS = [
  'allowDesktopCloudSync',
  'allowGithubConnection',
  'allowMcpServers',
  'allowAutomatedReview',
] as const;

export type WorkspaceCodeToggleKey = (typeof WORKSPACE_CODE_TOGGLE_KEYS)[number];

export const WORKSPACE_CODE_CONTROL_LABELS: Readonly<Record<WorkspaceCodeControlKey, string>> =
  Object.freeze({
    allowDesktopCloudSync: 'Desktop cloud sync',
    allowGithubConnection: 'GitHub connection',
    allowMcpServers: 'MCP servers',
    allowAutomatedReview: 'Automated pull request review',
    allowedMcpServers: 'Allowed MCP servers',
    allowedEgressHosts: 'Allowed network hosts',
    sessionRetentionDays: 'Code session retention',
  });

export const WORKSPACE_CODE_CONTROL_HINTS: Readonly<Record<WorkspaceCodeControlKey, string>> =
  Object.freeze({
    allowDesktopCloudSync: 'The desktop app syncing Code sessions to the cloud.',
    allowGithubConnection: 'Connecting a GitHub account or installing the GitHub app.',
    allowMcpServers: 'Code sessions reaching MCP servers at all.',
    allowAutomatedReview: 'The GitHub app reviewing pull requests on its own.',
    allowedMcpServers: 'Empty allows every MCP server the egress policy already permits.',
    allowedEgressHosts: 'Empty allows every host the session egress policy already permits.',
    sessionRetentionDays: 'Empty keeps Code sessions for the workspace retention period.',
  });

export const DEFAULT_WORKSPACE_CODE_CONTROLS: WorkspaceCodeControls = Object.freeze({
  allowDesktopCloudSync: true,
  allowGithubConnection: true,
  allowMcpServers: true,
  allowAutomatedReview: true,
  allowedMcpServers: Object.freeze([]) as readonly string[],
  allowedEgressHosts: Object.freeze([]) as readonly string[],
  sessionRetentionDays: null,
});

export type WorkspaceCodeControlsLayer = Partial<WorkspaceCodeControls>;

/**
 * An organisation's restrictions on who serves a request and where, kept as
 * separate dimensions: model developer, inference operator, gateway,
 * processing location and storage location. They are different requirements
 * and must never collapse into one provider or region rule.
 *
 * Allow-lists are `null` or absent when unrestricted and a list when
 * restricted, so an empty list allows nothing (`allowedGateways: []` means
 * direct connections only). Layers narrow allow-lists by intersection and
 * extend block lists by union, so a lower layer can only tighten. Entries are
 * registry ids, validated when saved. `evaluateRouteAccess` in
 * `@agiworkforce/routing` is the only reader.
 *
 * Administrators set these; ordinary members are never shown the locations.
 */
export interface InferenceRouteRestrictions {
  allowedDevelopers?: readonly string[] | null;
  blockedDevelopers?: readonly string[] | null;
  allowedOperators?: readonly string[] | null;
  blockedOperators?: readonly string[] | null;
  allowedGateways?: readonly string[] | null;
  blockedGateways?: readonly string[] | null;
  processingLocations?: readonly string[] | null;
  storageLocations?: readonly string[] | null;
}

export const INFERENCE_ALLOW_KEYS = [
  'allowedDevelopers',
  'allowedOperators',
  'allowedGateways',
  'processingLocations',
  'storageLocations',
] as const satisfies readonly (keyof InferenceRouteRestrictions)[];

export const INFERENCE_BLOCK_KEYS = [
  'blockedDevelopers',
  'blockedOperators',
  'blockedGateways',
] as const satisfies readonly (keyof InferenceRouteRestrictions)[];

export type InferenceRestrictionKey =
  (typeof INFERENCE_ALLOW_KEYS)[number] | (typeof INFERENCE_BLOCK_KEYS)[number];

function normalizeInferenceIds(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim().toLowerCase()).filter(Boolean))].sort();
}

/**
 * One layer applied to the restrictions so far: an allow-list intersects (an
 * empty result denies everything rather than reopening), a block list unions.
 * Returns the keys this layer narrowed, for the blocking-rule trail.
 */
export function narrowInferenceRestrictions(
  base: InferenceRouteRestrictions | null | undefined,
  layer: InferenceRouteRestrictions | null | undefined,
): { restrictions: InferenceRouteRestrictions | null; narrowed: InferenceRestrictionKey[] } {
  const next: InferenceRouteRestrictions = { ...(base ?? {}) };
  const narrowed: InferenceRestrictionKey[] = [];
  for (const key of INFERENCE_ALLOW_KEYS) {
    const incoming = layer?.[key];
    if (!Array.isArray(incoming)) continue;
    const current = next[key];
    const merged = Array.isArray(current)
      ? normalizeInferenceIds(current).filter((entry) =>
          normalizeInferenceIds(incoming).includes(entry),
        )
      : normalizeInferenceIds(incoming);
    if (!Array.isArray(current) || merged.length !== current.length) narrowed.push(key);
    next[key] = merged;
  }
  for (const key of INFERENCE_BLOCK_KEYS) {
    const incoming = layer?.[key];
    if (!Array.isArray(incoming) || incoming.length === 0) continue;
    const current = Array.isArray(next[key]) ? (next[key] as readonly string[]) : [];
    const merged = normalizeInferenceIds([...current, ...incoming]);
    if (merged.length !== normalizeInferenceIds(current).length) narrowed.push(key);
    next[key] = merged;
  }
  const restricted =
    INFERENCE_ALLOW_KEYS.some((key) => Array.isArray(next[key])) ||
    INFERENCE_BLOCK_KEYS.some((key) => (next[key]?.length ?? 0) > 0);
  return { restrictions: restricted ? next : null, narrowed };
}

export interface WorkspaceControls {
  featureAccess: WorkspaceFeatureAccess;
  defaultModelId: string | null;
  maxReasoningEffort: WorkspaceReasoningEffort | null;
  allowedCountries: readonly string[];
  // Derived state distinguishes a closed intersection from an unrestricted configured empty list.
  countryRestrictionActive?: boolean;
  allowedSurfaces: readonly SourceSurface[] | null;
  /** Route restrictions; absent or null restricts nothing. */
  inference?: InferenceRouteRestrictions | null;
}

export const DEFAULT_WORKSPACE_CONTROLS: WorkspaceControls & {
  countryRestrictionActive: boolean;
} = Object.freeze({
  featureAccess: DEFAULT_WORKSPACE_FEATURE_ACCESS,
  defaultModelId: null,
  maxReasoningEffort: null,
  allowedCountries: Object.freeze([]) as readonly string[],
  countryRestrictionActive: false,
  allowedSurfaces: null,
});

export interface WorkspaceControlsLayer {
  featureAccess?: Partial<Record<WorkspaceFeature, boolean>>;
  defaultModelId?: string | null;
  maxReasoningEffort?: WorkspaceReasoningEffort | null;
  allowedCountries?: readonly string[];
  countryRestrictionActive?: boolean;
  allowedSurfaces?: readonly SourceSurface[] | null;
  code?: WorkspaceCodeControlsLayer;
  inference?: InferenceRouteRestrictions | null;
}

// The settings scopes below the workspace, most general first.
export const WORKSPACE_POLICY_OVERRIDE_SUBJECTS = [
  'role',
  'group',
  'project',
  'device',
  'user',
] as const;

export type WorkspacePolicyOverrideSubject = (typeof WORKSPACE_POLICY_OVERRIDE_SUBJECTS)[number];

export const WORKSPACE_POLICY_OVERRIDE_SUBJECT_LABELS: Readonly<
  Record<WorkspacePolicyOverrideSubject, string>
> = Object.freeze({
  role: 'Role',
  group: 'Directory group',
  project: 'Project',
  device: 'Device',
  user: 'Person',
});

// The shape a stored policy layer is written against, separate from the
// per-tenant revision that says which edit of the rules a value came from.
export const WORKSPACE_POLICY_SCHEMA_VERSION = 2;
export const WORKSPACE_POLICY_MIN_SCHEMA_VERSION = 1;

export const WORKSPACE_POLICY_SCOPES = [
  'workspace',
  ...WORKSPACE_POLICY_OVERRIDE_SUBJECTS,
] as const;

export type WorkspacePolicyScope = (typeof WORKSPACE_POLICY_SCOPES)[number];

export interface WorkspacePolicyOverride {
  id: string;
  organizationId: string;
  subjectType: WorkspacePolicyOverrideSubject;
  subjectId: string;
  layer: WorkspaceControlsLayer;
  updatedAt: string;
}

export type WorkspacePolicyBlockingRuleControl =
  'feature' | 'reasoning_effort' | 'country' | 'surface' | 'code' | 'inference';

// Which layer narrowed a control, so an administrator inspecting an effective
// value is told the rule that produced it and not only the value.
export interface WorkspacePolicyBlockingRule {
  control: WorkspacePolicyBlockingRuleControl;
  scope: WorkspacePolicyScope;
  overrideId: string | null;
  subjectId: string | null;
  feature?: WorkspaceFeature;
  codeControl?: WorkspaceCodeControlKey;
  inferenceControl?: InferenceRestrictionKey;
  reason: string;
}

export interface ResolvedWorkspaceControls extends WorkspaceControls {
  countryRestrictionActive: boolean;
  appliedOverrideIds: readonly string[];
}

export function isWorkspaceCountryRestrictionActive(
  controls: Pick<WorkspaceControlsLayer, 'allowedCountries' | 'countryRestrictionActive'>,
): boolean {
  return controls.countryRestrictionActive === true || Boolean(controls.allowedCountries?.length);
}

export function isWorkspaceCountryAllowed(
  controls: Pick<WorkspaceControls, 'allowedCountries' | 'countryRestrictionActive'>,
  country: string | null | undefined,
): boolean {
  if (!isWorkspaceCountryRestrictionActive(controls)) return true;
  const normalized = country?.trim().toUpperCase();
  return Boolean(normalized) && controls.allowedCountries.includes(normalized as string);
}

// A resolved policy plus the rule version it came from and what narrowed it.
export interface EffectiveWorkspacePolicy extends ResolvedWorkspaceControls {
  revision: number;
  blockingRules: readonly WorkspacePolicyBlockingRule[];
}

interface LayerOrigin {
  scope: WorkspacePolicyScope;
  overrideId: string | null;
  subjectId: string | null;
}

function narrowWithLayer(
  base: WorkspaceControls,
  layer: WorkspaceControlsLayer,
  origin: LayerOrigin,
  rules: WorkspacePolicyBlockingRule[],
): WorkspaceControls {
  const featureAccess = { ...base.featureAccess };
  for (const feature of WORKSPACE_FEATURES) {
    if (layer.featureAccess?.[feature] !== false) continue;
    if (featureAccess[feature] === false) continue;
    featureAccess[feature] = false;
    rules.push({ control: 'feature', ...origin, feature, reason: 'feature_disabled' });
  }

  let maxReasoningEffort = base.maxReasoningEffort;
  const cap = layer.maxReasoningEffort;
  if (
    cap != null &&
    (maxReasoningEffort === null ||
      WORKSPACE_REASONING_EFFORTS.indexOf(cap) <
        WORKSPACE_REASONING_EFFORTS.indexOf(maxReasoningEffort))
  ) {
    maxReasoningEffort = cap;
    rules.push({ control: 'reasoning_effort', ...origin, reason: 'reasoning_effort_capped' });
  }

  let allowedCountries = base.allowedCountries;
  let countryRestrictionActive = isWorkspaceCountryRestrictionActive(base);
  const layerCountries = layer.allowedCountries ?? [];
  if (isWorkspaceCountryRestrictionActive(layer)) {
    const next = !countryRestrictionActive
      ? [...layerCountries]
      : allowedCountries.filter((country) => layerCountries.includes(country));
    if (!countryRestrictionActive || next.length !== allowedCountries.length) {
      allowedCountries = next;
      rules.push({ control: 'country', ...origin, reason: 'region_not_allowed' });
    }
    countryRestrictionActive = true;
  }

  let allowedSurfaces = base.allowedSurfaces;
  const layerSurfaces = layer.allowedSurfaces;
  if (layerSurfaces) {
    const next =
      allowedSurfaces === null
        ? [...layerSurfaces]
        : allowedSurfaces.filter((surface) => layerSurfaces.includes(surface));
    if (allowedSurfaces === null || next.length !== allowedSurfaces.length) {
      allowedSurfaces = next;
      rules.push({ control: 'surface', ...origin, reason: 'surface_not_allowed' });
    }
  }

  const inference = narrowInferenceRestrictions(base.inference, layer.inference);
  for (const inferenceControl of inference.narrowed) {
    rules.push({
      control: 'inference',
      ...origin,
      inferenceControl,
      reason: 'inference_restricted',
    });
  }

  return {
    featureAccess,
    defaultModelId: base.defaultModelId,
    maxReasoningEffort,
    allowedCountries,
    countryRestrictionActive,
    allowedSurfaces,
    inference: inference.restrictions,
  };
}

function baseAsLayer(base: WorkspaceControls): WorkspaceControlsLayer {
  return {
    featureAccess: base.featureAccess,
    maxReasoningEffort: base.maxReasoningEffort,
    allowedCountries: base.allowedCountries,
    countryRestrictionActive: isWorkspaceCountryRestrictionActive(base),
    allowedSurfaces: base.allowedSurfaces,
    inference: base.inference ?? null,
  };
}

// Every layer may only narrow, so the order decides which restriction is
// reported first, never whether one still applies. defaultModelId is the one
// setting that is not a restriction, so the most specific layer that sets it
// wins; resolveDefaultModelId then checks it against the model policy.
export function resolveWorkspaceControls(
  base: WorkspaceControls,
  overrides: readonly WorkspacePolicyOverride[],
  revision = 0,
): EffectiveWorkspacePolicy {
  const blockingRules: WorkspacePolicyBlockingRule[] = [];
  const optedIn = Object.fromEntries(
    OPT_IN_WORKSPACE_FEATURES.filter((feature) => base.featureAccess[feature] === true).map(
      (feature) => [feature, true],
    ),
  );
  let resolved = narrowWithLayer(
    {
      ...DEFAULT_WORKSPACE_CONTROLS,
      featureAccess: { ...DEFAULT_WORKSPACE_CONTROLS.featureAccess, ...optedIn },
    },
    baseAsLayer(base),
    { scope: 'workspace', overrideId: null, subjectId: null },
    blockingRules,
  );
  let defaultModelId = base.defaultModelId;

  for (const subjectType of WORKSPACE_POLICY_OVERRIDE_SUBJECTS) {
    const tier = overrides
      .filter((override) => override.subjectType === subjectType)
      .sort((a, b) => a.subjectId.localeCompare(b.subjectId));
    let tierDefaultModelId: string | null | undefined;
    for (const override of tier) {
      resolved = narrowWithLayer(
        resolved,
        override.layer,
        { scope: subjectType, overrideId: override.id, subjectId: override.subjectId },
        blockingRules,
      );
      if (tierDefaultModelId === undefined && override.layer.defaultModelId !== undefined) {
        tierDefaultModelId = override.layer.defaultModelId;
      }
    }
    if (tierDefaultModelId !== undefined) defaultModelId = tierDefaultModelId;
  }

  return {
    ...resolved,
    countryRestrictionActive: isWorkspaceCountryRestrictionActive(resolved),
    defaultModelId,
    appliedOverrideIds: overrides.map((override) => override.id).sort(),
    revision,
    blockingRules,
  };
}

export interface WorkspaceCodeHostRestrictions {
  mcpRestrictionActive: boolean;
  egressRestrictionActive: boolean;
}

type WorkspaceCodeControlsWithRestrictions = WorkspaceCodeControls &
  Partial<WorkspaceCodeHostRestrictions>;

export interface EffectiveWorkspaceCodeControls
  extends WorkspaceCodeControls, WorkspaceCodeHostRestrictions {
  appliedOverrideIds: readonly string[];
  revision: number;
  blockingRules: readonly WorkspacePolicyBlockingRule[];
}

function narrowCodeWithLayer(
  base: WorkspaceCodeControlsWithRestrictions,
  layer: WorkspaceCodeControlsLayer & Partial<WorkspaceCodeHostRestrictions>,
  origin: LayerOrigin,
  rules: WorkspacePolicyBlockingRule[],
): WorkspaceCodeControls & WorkspaceCodeHostRestrictions {
  const next = {
    ...base,
    mcpRestrictionActive: base.mcpRestrictionActive === true || base.allowedMcpServers.length > 0,
    egressRestrictionActive:
      base.egressRestrictionActive === true || base.allowedEgressHosts.length > 0,
  };

  for (const key of WORKSPACE_CODE_TOGGLE_KEYS) {
    if (layer[key] !== false || next[key] === false) continue;
    next[key] = false;
    rules.push({ control: 'code', ...origin, codeControl: key, reason: 'code_control_disabled' });
  }

  for (const [key, activeKey] of [
    ['allowedMcpServers', 'mcpRestrictionActive'],
    ['allowedEgressHosts', 'egressRestrictionActive'],
  ] as const) {
    const allowed = layer[key] ?? [];
    if (layer[activeKey] !== true && allowed.length === 0) continue;
    const current = next[key];
    const active = next[activeKey];
    const merged = active ? current.filter((entry) => allowed.includes(entry)) : [...allowed];
    next[activeKey] = true;
    next[key] = merged;
    if (active && merged.length === current.length) continue;
    rules.push({ control: 'code', ...origin, codeControl: key, reason: 'code_control_narrowed' });
  }

  const retention = layer.sessionRetentionDays;
  if (
    retention != null &&
    (next.sessionRetentionDays === null || retention < next.sessionRetentionDays)
  ) {
    next.sessionRetentionDays = retention;
    rules.push({
      control: 'code',
      ...origin,
      codeControl: 'sessionRetentionDays',
      reason: 'code_retention_shortened',
    });
  }

  return next;
}

// Same narrow-only contract as resolveWorkspaceControls: a role, group, project,
// device or person layer may take a Code connection away and never give one back.
export function resolveWorkspaceCodeControls(
  base: WorkspaceCodeControlsWithRestrictions,
  overrides: readonly WorkspacePolicyOverride[],
  revision = 0,
): EffectiveWorkspaceCodeControls {
  const blockingRules: WorkspacePolicyBlockingRule[] = [];
  let resolved = narrowCodeWithLayer(
    DEFAULT_WORKSPACE_CODE_CONTROLS,
    base,
    { scope: 'workspace', overrideId: null, subjectId: null },
    blockingRules,
  );

  const applied: string[] = [];
  for (const subjectType of WORKSPACE_POLICY_OVERRIDE_SUBJECTS) {
    const tier = overrides
      .filter((override) => override.subjectType === subjectType)
      .sort((a, b) => a.subjectId.localeCompare(b.subjectId));
    for (const override of tier) {
      if (!override.layer.code) continue;
      applied.push(override.id);
      resolved = narrowCodeWithLayer(
        resolved,
        override.layer.code,
        { scope: subjectType, overrideId: override.id, subjectId: override.subjectId },
        blockingRules,
      );
    }
  }

  return { ...resolved, appliedOverrideIds: applied.sort(), revision, blockingRules };
}

function matchesAllowedHost(pattern: string, host: string): boolean {
  const normalized = host.trim().toLowerCase();
  const rule = pattern.trim().toLowerCase();
  if (!rule || !normalized) return false;
  return rule.startsWith('*.')
    ? normalized === rule.slice(2) || normalized.endsWith(rule.slice(1))
    : normalized === rule;
}

// An empty allow list is "the organization added no rule", not "deny everything";
// the surface's own egress policy still decides. A non-empty list is exhaustive.
export function isCodeHostAllowed(
  allowed: readonly string[],
  host: string | null | undefined,
): boolean {
  if (allowed.length === 0) return true;
  if (!host) return false;
  return allowed.some((pattern) => matchesAllowedHost(pattern, host));
}

export const WORKSPACE_CODE_POLICY_PATH = '/api/settings/organization/policy/code';

export interface WorkspaceCodePolicyResponse {
  organizationId: string;
  configured: boolean;
  canManagePolicy: boolean;
  controls: WorkspaceCodeControls;
  effective: EffectiveWorkspaceCodeControls;
}

export const WORKSPACE_POLICY_EFFECTIVE_PATH = '/api/settings/organization/policy/effective';
export const EFFECTIVE_WORKSPACE_POLICY_SCHEMA_VERSION = 3;

// A client cannot honour a control it is never told about, so the effective
// answer carries the Code controls beside the rest of the policy.
export interface EffectiveWorkspacePolicyResponse {
  schemaVersion?: number;
  organizationId: string | null;
  governed: boolean;
  revision: number;
  controls: EffectiveWorkspacePolicy | null;
  code: EffectiveWorkspaceCodeControls | null;
}

// What a Code surface is about to do, named so one function decides all of it
// and no call site compares a control key by hand.
export type WorkspaceCodeAct =
  | { act: 'open_cloud_session'; surface: SourceSurface | 'api' | 'unknown' }
  | { act: 'connect_github' }
  | { act: 'review_pull_request' }
  | { act: 'use_mcp_server'; server?: string | null }
  | { act: 'reach_host'; host?: string | null };

export type WorkspaceCodeDecisionCode =
  'allowed' | 'code_control_disabled' | 'code_host_not_allowed' | 'code_mcp_server_not_allowed';

export interface WorkspaceCodeDecision {
  allowed: boolean;
  code: WorkspaceCodeDecisionCode;
  reason: string;
  control: WorkspaceCodeControlKey | null;
}

const CODE_ACT_ALLOWED: WorkspaceCodeDecision = Object.freeze({
  allowed: true,
  code: 'allowed',
  reason: 'Allowed by workspace policy.',
  control: null,
});

function codeControlOff(control: WorkspaceCodeControlKey): WorkspaceCodeDecision {
  return {
    allowed: false,
    code: 'code_control_disabled',
    reason: `Your workspace administrator has turned off ${WORKSPACE_CODE_CONTROL_LABELS[control]} for Code.`,
    control,
  };
}

const CODE_ACT_TOGGLES: Readonly<
  Record<'connect_github' | 'review_pull_request', WorkspaceCodeControlKey>
> = Object.freeze({
  connect_github: 'allowGithubConnection',
  review_pull_request: 'allowAutomatedReview',
});

/**
 * Configured empty lists add no rule; an active empty effective intersection denies all.
 */
export function evaluateWorkspaceCodeAct(
  controls: WorkspaceCodeControlsWithRestrictions | null,
  act: WorkspaceCodeAct,
): WorkspaceCodeDecision {
  if (!controls) return CODE_ACT_ALLOWED;

  switch (act.act) {
    // The control is about the desktop app putting a session in the cloud, so a
    // session opened from anywhere else is not what it governs.
    case 'open_cloud_session': {
      if (act.surface !== 'desktop' || controls.allowDesktopCloudSync) return CODE_ACT_ALLOWED;
      return codeControlOff('allowDesktopCloudSync');
    }

    case 'connect_github':
    case 'review_pull_request': {
      const control = CODE_ACT_TOGGLES[act.act];
      return controls[control] ? CODE_ACT_ALLOWED : codeControlOff(control);
    }

    case 'use_mcp_server': {
      if (!controls.allowMcpServers) return codeControlOff('allowMcpServers');
      if (controls.allowedMcpServers.length === 0) {
        if (controls.mcpRestrictionActive !== true) return CODE_ACT_ALLOWED;
      } else if (isCodeHostAllowed(controls.allowedMcpServers, act.server)) return CODE_ACT_ALLOWED;
      return {
        allowed: false,
        code: 'code_mcp_server_not_allowed',
        reason:
          'Your workspace administrator has turned off MCP servers outside the list this workspace allows.',
        control: 'allowedMcpServers',
      };
    }

    case 'reach_host': {
      if (controls.allowedEgressHosts.length === 0) {
        if (controls.egressRestrictionActive !== true) return CODE_ACT_ALLOWED;
      } else if (isCodeHostAllowed(controls.allowedEgressHosts, act.host)) return CODE_ACT_ALLOWED;
      return {
        allowed: false,
        code: 'code_host_not_allowed',
        reason:
          'Your workspace administrator has turned off network hosts outside the list this workspace allows.',
        control: 'allowedEgressHosts',
      };
    }
  }
}
