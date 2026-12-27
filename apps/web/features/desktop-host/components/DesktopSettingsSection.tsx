'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DEFAULT_SESSION_COMPLETION_ALERTS,
  HOST_AGENT_NOTIFICATION_KINDS,
  HOST_AGENT_NOTIFICATION_MODES,
  HOST_SHORTCUT_CHOICES,
  HOST_SHORTCUT_KEYS,
  HOST_SHORTCUT_PREFERENCE_KEYS,
  NO_HOST_SHORTCUT,
  SESSION_COMPLETION_ALERT_LABELS,
  SESSION_COMPLETION_ALERTS,
  agentNotificationsWrite,
  describeAccelerator,
  describeHostPlatform,
  effectiveAgentNotifications,
  hostShortcutMayBeOff,
  type HostAgentNotificationKind,
  type HostAgentNotificationMode,
  type HostAgentNotificationPreferences,
  type HostPreferences,
  type HostPreferencesState,
  type HostShortcutKey,
  type DeveloperRuntimeStatus,
  type HostShortcutStatus,
  type SessionCompletionAlerts,
} from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { Switch } from '@agiworkforce/ui';
import { isImeComposingKey } from '@agiworkforce/unified-chat/ime-composition';
import { AGI_CODE_SETTINGS_PATH, EARLIER_CODE_SESSIONS_PATH } from '@/features/code/agi-code-tab';
import {
  SettingsPageLink,
  SettingsSectionLink,
} from '@/features/settings/components/SettingsSectionLink';
import { toUserMessage } from '@/lib/user-error-message';
import { noteAgiCodeSetting } from '../lib/agi-code';
import { useDesktopHost } from '../lib/host';
import { readDeveloperRuntimeStatus } from '../lib/runtime-client';
import { BackgroundActivitySection } from './BackgroundActivitySection';
import { DesktopPermissionsSection } from './DesktopPermissionsSection';
import { DesktopDownloadRows } from './DesktopDownloadRows';
import {
  DESKTOP_SETTINGS_BUTTON_CLASS,
  DesktopSettingsGroup,
  DesktopSettingsHeading,
  DesktopSettingsRow as Row,
} from './DesktopSettingsRow';
import { DesktopUpdateRow } from './DesktopUpdateRow';
import { QuickWriteSettings, type EditHostPreferences } from './QuickWriteSettings';

const HEADING = 'General desktop settings';
const HEADING_HINT = 'How the app behaves on this computer.';
const LOAD_FAILED = 'These settings could not be read from the app.';
const SAVE_FAILED = 'That setting was not saved.';
const NO_SHORTCUT_LABEL = 'No shortcut';

const STARTUP_LABEL = 'Run on startup';
const STARTUP_HINT = `Start ${PRODUCT_NAMES.desktop} when you log in to this computer.`;
const MENU_BAR_LABEL = 'Menu bar';
const MENU_BAR_HINT = `Show ${PRODUCT_NAMES.desktop} in the menu bar.`;
const STORAGE_LABEL = 'Storage';
const STORAGE_HINT =
  'Coding sessions, worktrees, logs and caches on this computer. Your chats are in your account.';
const STORAGE_MANAGE = 'Manage storage';
const VOICE_WITH_QUICK_WRITE_HINT =
  'Press it to start speaking and again to stop. With Quick Write on, it also works over other apps.';
const KEEP_AWAKE_LABEL = 'Keep computer awake';
const KEEP_AWAKE_HINT =
  'Stops idle sleep while an agent runs; the display can still turn off and closing the lid still sleeps.';
const COMPLETION_ALERTS_LABEL = 'Task finished alerts';
const COMPLETION_ALERTS_HINT =
  'Show a notification when a coding session on this computer finishes or stops.';
const APPROVAL_ALERTS_LABEL = 'Approval alerts';
const APPROVAL_ALERTS_HINT =
  'Show a notification when a coding session on this computer needs your approval.';
const CLI_PATH_LABEL = `${PRODUCT_NAMES.cli} path`;
const CLI_PATH_HINT = `Leave empty to use the ${PRODUCT_NAMES.cli} bundled with the app, or the agi on this computer’s PATH.`;
const CLI_PATH_PLACEHOLDER = 'agi';
const CLI_MISSING = `Not found on this computer. Install the ${PRODUCT_NAMES.cli} to run coding sessions here.`;
const CLI_RESOLVING = `Looking for the ${PRODUCT_NAMES.cli}…`;

const CLI_ACCOUNT_FAILED = `This account could not be given to the ${PRODUCT_NAMES.cli} on this computer.`;

const CLI_SOURCE_LABELS: Record<NonNullable<DeveloperRuntimeStatus['source']>, string> = {
  bundled: 'Bundled with the app',
  custom: 'Custom path',
  path: 'From PATH',
};

function cliStateLine(status: DeveloperRuntimeStatus): string {
  if (!status.available) return [CLI_MISSING, status.hint].filter(Boolean).join(' ');
  const where = `Using ${status.name} ${status.version} from ${status.path}`;
  const description = status.source ? `${CLI_SOURCE_LABELS[status.source]}. ${where}` : where;
  if (!status.accountSyncError) return description;
  return `${description}. ${CLI_ACCOUNT_FAILED} ${status.accountSyncError}`;
}

const SHORTCUT_ROWS: Record<HostShortcutKey, { label: string; hint: string }> = {
  quickAsk: {
    label: 'Quick Ask shortcut',
    hint: 'Message AGI from anywhere on your desktop.',
  },
  newChat: {
    label: 'New chat shortcut',
    hint: 'Open the main window on a new chat from anywhere on your desktop.',
  },
  screenshot: {
    label: 'Screenshot to chat shortcut',
    hint: 'Capture the whole display your pointer is on and attach it to the conversation.',
  },
  windowShot: {
    label: 'Window to chat shortcut',
    hint: 'Capture the window you are working in, not the whole screen, straight into a conversation.',
  },
  voice: {
    label: 'Voice shortcut',
    hint: 'Press it to start speaking to AGI from anywhere on your desktop, and again to stop.',
  },
  voiceNewChat: {
    label: 'Dictate new chat shortcut',
    hint: 'Open a new chat and speak your message, from anywhere on your desktop.',
  },
  pasteLast: {
    label: 'Paste last Quick Write shortcut',
    hint: 'Put the last text you dictated or asked for in again, wherever the cursor is.',
  },
  stop: {
    label: 'Stop agents shortcut',
    hint: 'Stop every running agent turn and take back screen control.',
  },
};

const NOTIFY_LABEL = 'Agent notifications';
const NOTIFY_HINT = 'When coding agents on this computer notify you.';
const NOTIFY_MODE_LABELS: Record<HostAgentNotificationMode, string> = {
  always: 'Always',
  unfocused: `Only when ${PRODUCT_NAMES.desktop} is in the background`,
  never: 'Never',
};
const NOTIFY_KIND_ROWS: Record<HostAgentNotificationKind, { label: string; hint: string }> = {
  approval: {
    label: 'Approval requests',
    hint: 'An agent is waiting for you to allow or deny a step.',
  },
  question: {
    label: 'Questions',
    hint: 'An agent asked you something before it carries on.',
  },
  'turn-complete': {
    label: 'Finished turns',
    hint: 'An agent finished what you asked.',
  },
  'turn-failed': {
    label: 'Failed turns',
    hint: 'An agent stopped because of an error.',
  },
};
const NOTIFY_SOUND_LABEL = 'Notification sound';
const NOTIFY_SOUND_HINT = 'Play the system sound with agent notifications.';
const DRAW_ATTENTION_LABEL = 'Draw attention';

function drawAttentionHint(platform: string): string {
  return platform.includes('darwin')
    ? `Bounce the Dock icon when an agent notifies you while ${PRODUCT_NAMES.desktop} is in the background.`
    : `Flash the taskbar button when an agent notifies you while ${PRODUCT_NAMES.desktop} is in the background.`;
}

/**
 * What the shell reports back about a chord it could not claim. `registered`
 * and `off` say nothing: the control already shows both.
 */
const STATUS_NOTE: Partial<Record<HostShortcutStatus, string>> = {
  duplicate: `Already used by another ${PRODUCT_NAMES.desktop} shortcut.`,
  taken: 'Already used by another app.',
  malformed: 'Not a shortcut this computer can register.',
};

function shortcutLabel(accelerator: string, platform: string): string {
  return accelerator === NO_HOST_SHORTCUT
    ? NO_SHORTCUT_LABEL
    : describeAccelerator(accelerator, platform);
}

function choicesFor(key: HostShortcutKey, current: string): string[] {
  const presets = [...HOST_SHORTCUT_CHOICES[key]];
  const known = current === NO_HOST_SHORTCUT || presets.includes(current);
  return [
    ...(known ? [] : [current]),
    ...presets,
    ...(hostShortcutMayBeOff(key) ? [NO_HOST_SHORTCUT] : []),
  ];
}

export function DesktopSettingsSection() {
  const host = useDesktopHost();
  const [state, setState] = useState<HostPreferencesState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cliStatus, setCliStatus] = useState<DeveloperRuntimeStatus | null>(null);
  const [cliWrites, setCliWrites] = useState(0);

  const cliReads = useRef(0);
  const resolveCli = useCallback(() => {
    if (!host) return;
    cliReads.current += 1;
    const read = cliReads.current;
    setCliStatus(null);
    readDeveloperRuntimeStatus()
      .catch((): DeveloperRuntimeStatus => ({
        available: false,
        name: '',
        version: null,
        path: null,
        hint: null,
        accountSyncError: null,
      }))
      .then((status) => {
        if (read === cliReads.current) setCliStatus(status);
      });
  }, [host]);

  useEffect(() => {
    resolveCli();
  }, [resolveCli]);

  const writes = useRef(0);

  useEffect(() => {
    if (!host) return;
    let cancelled = false;
    const refresh = (reportFailure: boolean) => {
      const writesBefore = writes.current;
      host
        .readPreferences()
        .then((next) => {
          if (!cancelled && writes.current === writesBefore) setState(next);
        })
        .catch((cause: unknown) => {
          if (!cancelled && reportFailure) setError(toUserMessage(cause, LOAD_FAILED));
        });
    };
    refresh(true);
    const onFocus = () => refresh(false);
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
    };
  }, [host]);

  const write = useCallback(
    (patch: Partial<HostPreferences>): Promise<void> => {
      if (!host) return Promise.resolve();
      setError(null);
      writes.current += 1;
      return host
        .writePreferences(patch)
        .then((next) => {
          setState(next);
          setError(next.refusal ?? null);
          noteAgiCodeSetting(next.preferences);
        })
        .catch((cause: unknown) => setError(toUserMessage(cause, SAVE_FAILED)));
    },
    [host],
  );

  const edits = useRef<Promise<unknown>>(Promise.resolve());
  const editPreferences = useCallback<EditHostPreferences>(
    (change) => {
      if (!host) return Promise.resolve({ preferences: null, failure: null });
      const run = edits.current.then(async () => {
        writes.current += 1;
        try {
          const fresh = await host.readPreferences();
          const next = await host.writePreferences(change(fresh.preferences));
          setState(next);
          return { preferences: next.preferences, failure: next.refusal ?? null };
        } catch (cause) {
          return { preferences: null, failure: toUserMessage(cause, SAVE_FAILED) };
        }
      });
      edits.current = run;
      return run;
    },
    [host],
  );

  const editNotifications = useCallback(
    async (
      edit: (current: HostAgentNotificationPreferences) => HostAgentNotificationPreferences,
    ): Promise<void> => {
      setError(null);
      const { failure } = await editPreferences((saved) =>
        agentNotificationsWrite(edit(effectiveAgentNotifications(saved))),
      );
      setError(failure);
    },
    [editPreferences],
  );

  if (!host) return null;

  const preferences = state?.preferences;
  const platformName = describeHostPlatform(host.platform);

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-4" aria-label={HEADING}>
        <DesktopSettingsHeading title={HEADING} hint={HEADING_HINT} />

        {error !== null && (
          <p className="text-sm text-[var(--settings-destructive-text)]" role="alert">
            {error}
          </p>
        )}

        <div className="flex flex-col">
          <Row label={STARTUP_LABEL} hint={STARTUP_HINT}>
            <Switch
              checked={preferences?.launchAtLogin ?? false}
              disabled={!preferences}
              onCheckedChange={(checked) => write({ launchAtLogin: checked })}
              aria-label={STARTUP_LABEL}
            />
          </Row>

          {HOST_SHORTCUT_KEYS.map((key) => {
            const preferenceKey = HOST_SHORTCUT_PREFERENCE_KEYS[key];
            if (preferences && preferences[preferenceKey] === undefined) return null;
            const current =
              (preferences?.[preferenceKey] as string | undefined) ?? NO_HOST_SHORTCUT;
            const status = state?.shortcutStatus[key];
            const note = status ? STATUS_NOTE[status] : undefined;

            return (
              <Row
                key={key}
                label={SHORTCUT_ROWS[key].label}
                hint={
                  key === 'voice' && host.quickWrite
                    ? VOICE_WITH_QUICK_WRITE_HINT
                    : SHORTCUT_ROWS[key].hint
                }
                note={note}
              >
                <select
                  value={current}
                  disabled={!preferences}
                  aria-label={SHORTCUT_ROWS[key].label}
                  onChange={(event) => write({ [preferenceKey]: event.target.value })}
                  className="h-8 max-w-[220px] rounded-md border border-border bg-background px-2 text-sm text-foreground"
                >
                  {choicesFor(key, current).map((choice) => (
                    <option key={choice === NO_HOST_SHORTCUT ? 'none' : choice} value={choice}>
                      {shortcutLabel(choice, host.platform)}
                    </option>
                  ))}
                </select>
              </Row>
            );
          })}

          <Row
            label={CLI_PATH_LABEL}
            hint={CLI_PATH_HINT}
            note={cliStatus === null ? CLI_RESOLVING : cliStateLine(cliStatus)}
            noteIsFailure={
              cliStatus !== null && (!cliStatus.available || cliStatus.accountSyncError !== null)
            }
          >
            <CliPathField
              key={cliWrites}
              value={preferences?.cliPath ?? ''}
              disabled={!preferences}
              onCommit={(cliPath) => {
                void write({ cliPath }).then(() => {
                  setCliWrites((count) => count + 1);
                  resolveCli();
                });
              }}
              onResolve={resolveCli}
            />
          </Row>

          <Row label={MENU_BAR_LABEL} hint={MENU_BAR_HINT}>
            <Switch
              checked={preferences?.showInMenuBar ?? false}
              disabled={!preferences}
              onCheckedChange={(checked) => write({ showInMenuBar: checked })}
              aria-label={MENU_BAR_LABEL}
            />
          </Row>

          {host.shell === 'electron' && (
            <Row label={STORAGE_LABEL} hint={STORAGE_HINT}>
              <SettingsSectionLink
                section="storage"
                className={DESKTOP_SETTINGS_BUTTON_CLASS}
                style={{ border: '1px solid var(--settings-border)', padding: '0 var(--space-3)' }}
              >
                {STORAGE_MANAGE}
              </SettingsSectionLink>
            </Row>
          )}

          {preferences?.preventSleepWhileRunning !== undefined && (
            <Row label={KEEP_AWAKE_LABEL} hint={KEEP_AWAKE_HINT}>
              <Switch
                checked={preferences.preventSleepWhileRunning}
                onCheckedChange={(checked) => write({ preventSleepWhileRunning: checked })}
                aria-label={KEEP_AWAKE_LABEL}
              />
            </Row>
          )}

          {preferences?.agentNotifications === undefined ? (
            <>
              <Row label={COMPLETION_ALERTS_LABEL} hint={COMPLETION_ALERTS_HINT}>
                <select
                  value={preferences?.sessionCompletionAlerts ?? DEFAULT_SESSION_COMPLETION_ALERTS}
                  disabled={!preferences}
                  aria-label={COMPLETION_ALERTS_LABEL}
                  onChange={(event) =>
                    write({
                      sessionCompletionAlerts: event.target.value as SessionCompletionAlerts,
                    })
                  }
                  className="h-8 max-w-[220px] rounded-md border border-border bg-background px-2 text-sm text-foreground"
                >
                  {SESSION_COMPLETION_ALERTS.map((mode) => (
                    <option key={mode} value={mode}>
                      {SESSION_COMPLETION_ALERT_LABELS[mode]}
                    </option>
                  ))}
                </select>
              </Row>

              <Row label={APPROVAL_ALERTS_LABEL} hint={APPROVAL_ALERTS_HINT}>
                <Switch
                  checked={preferences?.sessionApprovalAlerts ?? false}
                  disabled={!preferences}
                  onCheckedChange={(checked) => write({ sessionApprovalAlerts: checked })}
                  aria-label={APPROVAL_ALERTS_LABEL}
                />
              </Row>
            </>
          ) : (
            <AgentNotificationRows
              value={effectiveAgentNotifications(preferences)}
              offersDrawAttention={preferences.agentNotifications.drawAttention !== undefined}
              platform={host.platform}
              onChange={editNotifications}
            />
          )}

          {preferences && <DesktopDownloadRows preferences={preferences} write={write} />}

          <DesktopUpdateRow />
        </div>

        {preferences?.agiCode !== undefined && (
          <AgiCodeGroup
            on={preferences.agiCode}
            onChange={(checked) => void write({ agiCode: checked })}
          />
        )}

        {platformName !== null && (
          <p className="text-sm text-[var(--text-3)]">
            {PRODUCT_NAMES.desktop} on {platformName}
          </p>
        )}
      </section>

      <QuickWriteSettings preferences={preferences} onEdit={editPreferences} />
      <BackgroundActivitySection />
      <DesktopPermissionsSection />
    </div>
  );
}

function AgiCodeGroup({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const { t } = useTranslation('settings');
  const names = { code: PRODUCT_NAMES.code, desktop: PRODUCT_NAMES.desktop };
  const places = [
    {
      href: AGI_CODE_SETTINGS_PATH,
      label: t('agiCode.settingsLabel', names),
      hint: t('agiCode.settingsHint'),
    },
    {
      href: EARLIER_CODE_SESSIONS_PATH,
      label: t('agiCode.earlier'),
      hint: t('agiCode.earlierHint', names),
    },
  ];
  return (
    <DesktopSettingsGroup title={t('agiCode.group')} hint={t('agiCode.groupHint', names)}>
      <Row label={PRODUCT_NAMES.code} hint={t('agiCode.settingHint', names)}>
        <Switch checked={on} onCheckedChange={onChange} aria-label={PRODUCT_NAMES.code} />
      </Row>
      {on &&
        places.map(({ href, label, hint }) => (
          <Row key={href} label={label} hint={hint}>
            <SettingsPageLink
              href={href}
              aria-label={`${t('agiCode.open')}: ${label}`}
              className={`${DESKTOP_SETTINGS_BUTTON_CLASS} inline-flex items-center`}
            >
              {t('agiCode.open')}
            </SettingsPageLink>
          </Row>
        ))}
    </DesktopSettingsGroup>
  );
}

function AgentNotificationRows({
  value,
  offersDrawAttention,
  platform,
  onChange,
}: {
  value: HostAgentNotificationPreferences;
  offersDrawAttention: boolean;
  platform: string;
  onChange: (
    edit: (current: HostAgentNotificationPreferences) => HostAgentNotificationPreferences,
  ) => void;
}) {
  const off = value.when === 'never';
  return (
    <>
      <Row label={NOTIFY_LABEL} hint={NOTIFY_HINT}>
        <select
          value={value.when}
          aria-label={NOTIFY_LABEL}
          onChange={(event) => {
            const when = event.target.value as HostAgentNotificationMode;
            onChange((current) => ({ ...current, when }));
          }}
          className="h-8 max-w-[220px] rounded-md border border-border bg-background px-2 text-sm text-foreground"
        >
          {HOST_AGENT_NOTIFICATION_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {NOTIFY_MODE_LABELS[mode]}
            </option>
          ))}
        </select>
      </Row>
      {HOST_AGENT_NOTIFICATION_KINDS.map((kind) => (
        <Row key={kind} label={NOTIFY_KIND_ROWS[kind].label} hint={NOTIFY_KIND_ROWS[kind].hint}>
          <Switch
            checked={!off && !value.muted.includes(kind)}
            disabled={off}
            onCheckedChange={(checked) =>
              onChange((current) => ({
                ...current,
                muted: checked
                  ? current.muted.filter((muted) => muted !== kind)
                  : current.muted.includes(kind)
                    ? current.muted
                    : [...current.muted, kind],
              }))
            }
            aria-label={NOTIFY_KIND_ROWS[kind].label}
          />
        </Row>
      ))}
      <Row label={NOTIFY_SOUND_LABEL} hint={NOTIFY_SOUND_HINT}>
        <Switch
          checked={!off && value.sound}
          disabled={off}
          onCheckedChange={(sound) => onChange((current) => ({ ...current, sound }))}
          aria-label={NOTIFY_SOUND_LABEL}
        />
      </Row>
      {offersDrawAttention && (
        <Row label={DRAW_ATTENTION_LABEL} hint={drawAttentionHint(platform)}>
          <Switch
            checked={!off && value.drawAttention === true}
            disabled={off}
            onCheckedChange={(drawAttention) =>
              onChange((current) => ({ ...current, drawAttention }))
            }
            aria-label={DRAW_ATTENTION_LABEL}
          />
        </Row>
      )}
    </>
  );
}

function CliPathField({
  value,
  disabled,
  onCommit,
  onResolve,
}: {
  value: string;
  disabled: boolean;
  onCommit: (value: string) => void;
  onResolve: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const committed = useRef(value);

  useEffect(() => {
    if (value === committed.current) return;
    committed.current = value;
    setDraft(value);
  }, [value]);

  const commit = () => {
    const next = draft.trim();
    if (next === committed.current) {
      onResolve();
      return;
    }
    committed.current = next;
    onCommit(next);
  };

  return (
    <input
      type="text"
      spellCheck={false}
      value={draft}
      disabled={disabled}
      aria-label={CLI_PATH_LABEL}
      placeholder={CLI_PATH_PLACEHOLDER}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !isImeComposingKey(event.nativeEvent)) {
          event.currentTarget.blur();
        }
      }}
      className="h-8 w-[220px] max-w-[220px] rounded-md border border-border bg-background px-2 text-sm text-foreground"
    />
  );
}
