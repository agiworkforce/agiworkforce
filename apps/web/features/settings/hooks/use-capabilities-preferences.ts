import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MANAGED_CLOUD_ORGANIZATION_HEADER,
  MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
  managedCloudPreferencesNamespacePath,
} from '@agiworkforce/cloud-contracts';
import {
  PreferenceVersionConflictError,
  readOwnedPreferences,
  saveOwnedPreferenceNamespace,
  type PreferenceOwner,
} from '@/app/settings/_lib/preferences-client';
import { createRequestAuthority } from '@/lib/identity/request-authority';
import { useSessionSnapshot } from '@/lib/identity/useSessionSnapshot';
import { useAccountWorkspaces } from '@/features/workspaces/hooks/use-workspaces';
import {
  observeWorkspaceOwner,
  retryWorkspaceRead,
  workspaceOwnerIsCurrent,
} from '@/features/workspaces/lib/workspace-admission';
import { readAgainDelayMs } from '@/features/workspaces/lib/read-again';
import { usePreferenceOwner, usePreferenceView } from './use-preference-owner';
import { resetMemoryCapabilityCache } from '@/lib/runtime/memory-capability';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { toUserMessage } from '@/lib/user-error-message';
import {
  DEFAULT_TOOL_ACCESS_MODE,
  isToolAccessMode,
  TOOL_ACCESS_SETTING_KEY,
  type ToolAccessMode,
} from '@/lib/tool-access-mode';

export interface CapabilitiesSettings {
  memory: boolean;
  generateFromHistory: boolean;
  allowToolAssistedGeneration: boolean;
  searchPastChats: boolean;
  includeSensitiveTopics: boolean;
  cloudCodeExecution: boolean;
  artifacts: boolean;
  inlineVisualizations: boolean;
  toolAccess: ToolAccessMode;
}

type BooleanCapability = {
  [K in keyof CapabilitiesSettings]: CapabilitiesSettings[K] extends boolean ? K : never;
}[keyof CapabilitiesSettings];

export type CapabilitySwitch = 'artifacts' | 'inlineVisualizations' | 'toolAccess';

const CAPABILITY_SWITCHES: readonly CapabilitySwitch[] = [
  'artifacts',
  'inlineVisualizations',
  'toolAccess',
];

const NO_SWITCHES: readonly CapabilitySwitch[] = [];

type CapabilitiesPatch = Partial<CapabilitiesSettings>;

const CAPABILITIES_NAMESPACE = 'capabilities';

export const DEFAULT_CAPABILITIES_SETTINGS: CapabilitiesSettings = {
  memory: false,
  generateFromHistory: true,
  allowToolAssistedGeneration: false,
  searchPastChats: false,
  includeSensitiveTopics: false,
  cloudCodeExecution: true,
  artifacts: true,
  inlineVisualizations: true,
  toolAccess: DEFAULT_TOOL_ACCESS_MODE,
};

export interface UseCapabilitiesPreferencesResult {
  settings: CapabilitiesSettings;
  loaded: boolean;
  /** The workspace's own answer; null while it has not given one, which allows nothing. */
  organizationMemoryAllowed: boolean | null;
  /** Why there is no answer, once waiting for it is over: the read failed, or the page is out of date. */
  policyFailure: 'unread' | 'reload' | null;
  /**
   * A workspace is selected, so the memory switches are this member's switches for that
   * workspace, off until the member turns them on there.
   */
  inWorkspace: boolean;
  /** The switches the server says it applies; a switch it does not report stays hidden. */
  availableSwitches: readonly CapabilitySwitch[];
  saving: boolean;
  saveError: string | null;
  savedAt: number | null;
  loadError: string | null;
  retry: () => void;
  retrySave: (() => void) | null;
  setBoolean: (key: BooleanCapability, value: boolean) => void;
  setToolAccess: (mode: ToolAccessMode) => void;
}

function knownCapabilities(value: unknown): CapabilitiesPatch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const source = value as Record<string, unknown>;
  const patch: CapabilitiesPatch = {};
  const booleanKeys = (
    Object.keys(DEFAULT_CAPABILITIES_SETTINGS) as Array<keyof CapabilitiesSettings>
  ).filter((key): key is BooleanCapability => key !== TOOL_ACCESS_SETTING_KEY);
  for (const key of booleanKeys) {
    if (typeof source[key] === 'boolean') patch[key] = source[key];
  }
  const toolAccess = source[TOOL_ACCESS_SETTING_KEY];
  if (isToolAccessMode(toolAccess)) patch.toolAccess = toolAccess;
  return patch;
}

function reportedSwitches(value: unknown): CapabilitySwitch[] {
  if (!Array.isArray(value)) return [];
  return CAPABILITY_SWITCHES.filter((key) => value.includes(key));
}

export function useCapabilitiesPreferences(): UseCapabilitiesPreferencesResult {
  const owner = usePreferenceOwner();
  const capture = usePreferenceView(owner);
  const [settings, setSettings] = useState<CapabilitiesSettings>(DEFAULT_CAPABILITIES_SETTINGS);
  const [loadedOwner, setLoadedOwner] = useState<PreferenceOwner | null>(null);
  const [stateOwner, setStateOwner] = useState(owner);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [rejected, setRejected] = useState<CapabilitiesPatch | null>(null);
  const lane = useMemo(
    () =>
      Object.assign(
        {
          acknowledged: DEFAULT_CAPABILITIES_SETTINGS,
          version: null as string | null,
          latestChoice: 0,
          pending: {} as CapabilitiesPatch,
          keyChoice: {} as Partial<Record<keyof CapabilitiesSettings, number>>,
          rejected: {} as CapabilitiesPatch,
          queue: Promise.resolve(),
        },
        { binding: { owner } },
      ),
    [owner],
  );
  const workspace = useAccountWorkspaces();
  const captureSession = useSessionSnapshot();
  const workspaceOwner = observeWorkspaceOwner(captureSession());
  const epoch = workspaceOwner?.epoch;
  const scopeKey = workspaceOwner?.scopeKey;
  const workspaceData = workspace.data;
  const organization =
    workspaceData?.activeOrganizationId ?? MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE;
  const policyCurrent = useCallback(
    () =>
      !!workspaceOwner &&
      epoch !== undefined &&
      workspaceOwner.phase === 'admitted' &&
      workspaceOwner.scopeKey === scopeKey &&
      !!workspaceData &&
      scopeKey ===
        JSON.stringify([
          workspaceData.scope,
          workspaceData.activeWorkspaceId,
          workspaceData.activeOrganizationId,
        ]) &&
      workspaceOwnerIsCurrent(workspaceOwner, epoch),
    [workspaceOwner, epoch, scopeKey, workspaceData],
  );
  const [policy, setPolicy] = useState<{
    current: () => boolean;
    allowed: boolean | null;
    switches: readonly CapabilitySwitch[];
  } | null>(null);
  const [policyReloadKey, setPolicyReloadKey] = useState(0);
  const failedReads = useRef(0);
  const [readAgain, setReadAgain] = useState<{ after: number } | null>(null);
  const noteFailedRead = useCallback((error: unknown) => {
    failedReads.current += 1;
    const after = readAgainDelayMs(error, failedReads.current);
    setReadAgain(after === null ? null : { after });
  }, []);

  useEffect(() => {
    if (!workspaceOwner || !policyCurrent()) return;
    const currentView = capture();
    const authority = createRequestAuthority(
      workspaceOwner.session,
      () => currentView() && policyCurrent(),
    );
    void authority
      .fetch(managedCloudPreferencesNamespacePath(CAPABILITIES_NAMESPACE), {
        cache: 'no-store',
        headers: { [MANAGED_CLOUD_ORGANIZATION_HEADER]: organization },
      })
      .then(async (response) => {
        if (!response.ok) {
          throw Object.assign(new Error('Could not load workspace memory policy'), {
            status: response.status,
          });
        }
        const data = (await response.json()) as {
          organizationMemoryAllowed?: unknown;
          availableSwitches?: unknown;
        };
        authority.assertCurrent();
        const allowed = data.organizationMemoryAllowed;
        if (typeof allowed !== 'boolean' && allowed !== null) {
          throw new Error('The workspace memory policy was not in the answer');
        }
        setPolicy({
          current: policyCurrent,
          allowed,
          switches: reportedSwitches(data.availableSwitches),
        });
        if (allowed === null) {
          noteFailedRead(new Error('The server could not read the workspace memory policy'));
        }
      })
      .catch((error: unknown) => {
        if (authority.isCurrent()) {
          setPolicy({ current: policyCurrent, allowed: null, switches: NO_SWITCHES });
          noteFailedRead(error);
        }
      });
    return () => authority.retire();
  }, [workspaceOwner, policyCurrent, organization, capture, policyReloadKey, noteFailedRead]);

  useEffect(() => {
    if (!owner) return;
    let cancelled = false;
    const viewCurrent = capture();
    const current = () => !cancelled && viewCurrent();
    if (!current()) return;
    setStateOwner(owner);
    setLoadedOwner(null);
    setSaveError(null);
    setRejected(null);
    lane.rejected = {};
    setSaving(false);
    setSavedAt(null);
    readOwnedPreferences(owner)
      .then((snapshot) => {
        if (!current()) return;
        const value = {
          ...DEFAULT_CAPABILITIES_SETTINGS,
          ...knownCapabilities(snapshot.settings[CAPABILITIES_NAMESPACE]),
        };
        lane.acknowledged = value;
        lane.version = snapshot.version;
        setSettings(value);
        setLoadedOwner(owner);
        setLoadError(null);
      })
      .catch((error) => {
        if (current()) {
          setLoadError(toUserMessage(error, 'Failed to load settings'));
          noteFailedRead(error);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey, owner, lane, capture, noteFailedRead]);

  const publishRejected = useCallback(() => {
    if (Object.keys(lane.rejected).length === 0) {
      setRejected(null);
      setSaveError(null);
      return;
    }
    setRejected({ ...lane.rejected });
  }, [lane]);

  const persist = useCallback(
    (patch: CapabilitiesPatch) => {
      if (!owner || loadedOwner !== owner) return;
      const current = capture();
      if (!current()) return;
      const choice = (lane.latestChoice += 1);
      for (const key of Object.keys(patch) as Array<keyof CapabilitiesSettings>) {
        lane.keyChoice[key] = choice;
        delete lane.rejected[key];
      }
      lane.pending = { ...lane.pending, ...patch };
      setSettings((current) => ({ ...current, ...patch }));
      setSaving(true);
      publishRejected();
      // One write at a time, and each write carries every choice made while the
      // one before it was in flight. Sending the changed keys rather than the
      // whole namespace is what stops a second tab's unrelated toggle from being
      // overwritten, and the revision precondition is what catches it when it is.
      lane.queue = lane.queue.then(async () => {
        if (!current()) return;
        const batch = lane.pending;
        lane.pending = {};
        const batchChoices = { ...lane.keyChoice };
        if (Object.keys(batch).length === 0) {
          if (choice === lane.latestChoice) setSaving(false);
          return;
        }
        try {
          let result;
          try {
            result = await saveOwnedPreferenceNamespace(owner, CAPABILITIES_NAMESPACE, batch, {
              merge: true,
              expectedVersion: lane.version,
            });
          } catch (error) {
            if (!(error instanceof PreferenceVersionConflictError)) throw error;
            if (!current()) return;
            lane.acknowledged = { ...lane.acknowledged, ...knownCapabilities(error.settings) };
            result = await saveOwnedPreferenceNamespace(owner, CAPABILITIES_NAMESPACE, batch, {
              merge: true,
              expectedVersion: error.version,
            });
          }
          if (!current()) return;
          lane.version = result?.version ?? null;
          lane.acknowledged = { ...lane.acknowledged, ...batch };
          for (const key of Object.keys(batch) as Array<keyof CapabilitiesSettings>) {
            delete lane.rejected[key];
          }
          setSettings({ ...lane.acknowledged, ...lane.pending });
          resetMemoryCapabilityCache();
          if ('cloudCodeExecution' in batch) void useBillingStore.getState().refreshUser();
          publishRejected();
          setSavedAt(Date.now());
        } catch (error) {
          if (!current()) return;
          // A key chosen again after this batch was taken is no longer this
          // batch's intent: the newer choice is already queued and owns the outcome.
          let rejectedHere = false;
          for (const key of Object.keys(batch) as Array<keyof CapabilitiesSettings>) {
            if (lane.keyChoice[key] !== batchChoices[key]) continue;
            Object.assign(lane.rejected, { [key]: batch[key] });
            rejectedHere = true;
          }
          // The optimistic value has to go back to what the server acknowledged,
          // or the control keeps claiming a preference the account does not hold.
          // Choices still waiting in the lane stay on screen.
          setSettings({ ...lane.acknowledged, ...lane.pending });
          publishRejected();
          if (rejectedHere) setSaveError(toUserMessage(error, 'Failed to save settings'));
        } finally {
          if (current() && choice === lane.latestChoice) setSaving(false);
        }
      });
    },
    [owner, loadedOwner, lane, capture, publishRejected],
  );

  const setBoolean = useCallback(
    (key: BooleanCapability, value: boolean) => {
      persist({ [key]: value });
    },
    [persist],
  );

  const setToolAccess = useCallback(
    (mode: ToolAccessMode) => {
      persist({ toolAccess: mode });
    },
    [persist],
  );

  const settingsUnread = stateOwner === owner && loadError !== null;
  const retry = useCallback(() => {
    if (workspaceOwner) retryWorkspaceRead(workspaceOwner);
    if (!capture()()) return;
    if (settingsUnread) setReloadKey((value) => value + 1);
    setPolicyReloadKey((value) => value + 1);
  }, [capture, settingsUnread, workspaceOwner]);

  const policyUnread = policy?.current() === true && policy.allowed === null;
  const unread = settingsUnread || policyUnread;
  useEffect(() => {
    if (!unread) failedReads.current = 0;
    if (!unread || !readAgain) return;
    const timer = setTimeout(() => {
      setReadAgain(null);
      if (settingsUnread) setReloadKey((value) => value + 1);
      if (policyUnread) setPolicyReloadKey((value) => value + 1);
    }, readAgain.after);
    return () => clearTimeout(timer);
  }, [unread, readAgain, settingsUnread, policyUnread]);

  const retrySave = useCallback(() => {
    if (rejected) persist(rejected);
  }, [rejected, persist]);

  return {
    settings:
      loadedOwner === owner && owner?.isCurrent() ? settings : DEFAULT_CAPABILITIES_SETTINGS,
    loaded: loadedOwner === owner && owner?.isCurrent() === true,
    organizationMemoryAllowed: policy?.current() === true ? policy.allowed : null,
    policyFailure: workspace.requiresReload
      ? 'reload'
      : workspace.readFailed || policyUnread
        ? 'unread'
        : null,
    inWorkspace: organization !== MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
    availableSwitches: policy?.current() === true ? policy.switches : NO_SWITCHES,
    saving: stateOwner === owner && saving,
    saveError: stateOwner === owner ? saveError : null,
    savedAt: stateOwner === owner ? savedAt : null,
    loadError: stateOwner === owner ? loadError : null,
    retry,
    retrySave: stateOwner === owner && rejected ? retrySave : null,
    setBoolean,
    setToolAccess,
  };
}
