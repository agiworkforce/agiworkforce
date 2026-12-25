'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Input, Label, Spinner, Switch, useConfirmAction } from '@agiworkforce/ui';
import {
  MANAGED_CLOUD_TRIGGERS_PATH,
  ManagedCloudEventTriggerCreatedResponseSchema,
  ManagedCloudEventTriggerListResponseSchema,
  ManagedCloudEventTriggerSigningSecretResponseSchema,
  managedCloudTriggerPath,
  managedCloudTriggerSigningSecretPath,
  managedCloudTriggersForTaskPath,
  managedCloudTriggerWatchPath,
} from '@agiworkforce/cloud-contracts';
import { CONNECTORS_COMING_SOON_LABEL } from '@agiworkforce/types';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { toUserMessage } from '@/lib/user-error-message';
import { apiErrorMessage } from '@/shared/utils/api-error';
import { safeClipboard } from '@/shared/utils/browser-utils';
import {
  GITHUB_TRIGGER_EVENT_TYPES,
  GMAIL_TRIGGER_EVENT_TYPES,
  GOOGLE_CALENDAR_TRIGGER_EVENT_TYPES,
  triggerSourceAvailable,
  type EventTrigger,
  type TriggerSource,
} from '@/lib/triggers/trigger-types';
import {
  describeTriggerConditions,
  triggerConditionDraftsFrom,
  triggerConditionsFromDrafts,
  type TriggerConditionDraft,
} from '@agiworkforce/cloud-contracts';
import { TriggerConditionsEditor } from './TriggerConditionsEditor';
import { SignInAgain } from '@/features/settings/components/SignInAgain';

interface ScheduleTriggersPanelProps {
  scheduleId: string;
  scheduleName: string;
}

interface CreatedTriggerSecrets {
  triggerId: string;
  regenerated: boolean;
  verificationCode: string | null;
  signingSecret: string | null;
  webhookPath: string;
}

const SOURCES: ReadonlyArray<{
  value: TriggerSource;
  label: string;
  accountLabel: string | null;
  accountPlaceholder: string;
  eventTypes: readonly string[] | null;
  note: string;
}> = [
  {
    value: 'github',
    label: 'GitHub',
    accountLabel: 'Repository',
    accountPlaceholder: 'owner/name',
    eventTypes: GITHUB_TRIGGER_EVENT_TYPES,
    note: 'Fires for repositories your GitHub App installation covers.',
  },
  {
    value: 'slack',
    label: 'Slack',
    accountLabel: 'Workspace (team) id',
    accountPlaceholder: 'T0123ABCD',
    eventTypes: null,
    note: 'Post the verification code shown after saving in that workspace to prove it is yours.',
  },
  {
    value: 'gmail',
    label: 'Gmail',
    accountLabel: 'Mailbox address',
    accountPlaceholder: 'you@example.com',
    eventTypes: GMAIL_TRIGGER_EVENT_TYPES,
    note: 'Runs for each new email. Use the Gmail address connected in Connectors.',
  },
  {
    value: 'google_calendar',
    label: 'Google Calendar',
    accountLabel: null,
    accountPlaceholder: '',
    eventTypes: GOOGLE_CALENDAR_TRIGGER_EVENT_TYPES,
    note: 'Addressed by its own channel. Waits until the calendar watch is registered for it.',
  },
  {
    value: 'connector',
    label: 'Anything else (signed webhook)',
    accountLabel: null,
    accountPlaceholder: '',
    eventTypes: null,
    note: 'You get a URL and a signing secret to post events to.',
  },
];

const SOURCE_LABELS: Record<TriggerSource, string> = {
  github: 'GitHub',
  slack: 'Slack',
  gmail: 'Gmail',
  google_calendar: 'Google Calendar',
  connector: 'Webhook',
};

const FIELD_CLASS = 'text-xs text-muted-foreground';

function absoluteEndpoint(webhookPath: string): string {
  return typeof window === 'undefined'
    ? webhookPath
    : new URL(webhookPath, window.location.origin).toString();
}

function signedWebhookExampleCurl(endpoint: string, signingSecret: string): string {
  return [
    'ts=$(date +%s)',
    `body='{"id":"evt_1","type":"example.created","data":{}}'`,
    `sig=$(printf '%s.%s' "$ts" "$body" | openssl dgst -sha256 -hmac '${signingSecret}' | sed 's/^.* //')`,
    `curl -X POST '${endpoint}' \\`,
    `  -H 'content-type: application/json' \\`,
    `  -H "x-agi-timestamp: $ts" \\`,
    `  -H "x-agi-signature: sha256=$sig" \\`,
    `  -d "$body"`,
  ].join('\n');
}

/** Keeps the status, so an ended session reads as one. */
function triggerRefusal(response: Response, body: unknown): Error {
  const message = apiErrorMessage(body, `Request failed (${response.status})`);
  return Object.assign(new Error(message), { status: response.status });
}

function mailboxWatchNotice(trigger: EventTrigger): string | null {
  if (trigger.source !== 'gmail') return null;
  if (trigger.watchError) return trigger.watchError;
  if (trigger.verificationStatus === 'pending') {
    return 'The mailbox watch is not registered yet, so nothing fires.';
  }
  if (trigger.watchExpiresAt && Date.parse(trigger.watchExpiresAt) <= Date.now()) {
    return 'The mailbox watch lapsed, so new mail no longer starts this task.';
  }
  return null;
}

export default function ScheduleTriggersPanel({
  scheduleId,
  scheduleName,
}: ScheduleTriggersPanelProps) {
  const [opened, setOpened] = useState(false);
  const [triggers, setTriggers] = useState<EventTrigger[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secrets, setSecrets] = useState<CreatedTriggerSecrets | null>(null);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [source, setSource] = useState<TriggerSource>('github');
  const [account, setAccount] = useState('');
  const [eventTypes, setEventTypes] = useState('');
  const [debounceSeconds, setDebounceSeconds] = useState('0');
  const [conditions, setConditions] = useState<TriggerConditionDraft[]>([]);
  const [editingConditions, setEditingConditions] = useState<{
    triggerId: string;
    drafts: TriggerConditionDraft[];
  } | null>(null);
  const [savingConditions, setSavingConditions] = useState(false);
  const [watching, setWatching] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { confirm, dialog } = useConfirmAction();

  const selected = SOURCES.find((entry) => entry.value === source)!;

  const load = useCallback(async () => {
    setError(null);
    try {
      const response = await fetch(managedCloudTriggersForTaskPath(scheduleId), {
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw triggerRefusal(response, body);
      }
      setTriggers(ManagedCloudEventTriggerListResponseSchema.parse(body).triggers);
    } catch (loadError) {
      setError(toUserMessage(loadError, 'Could not read the triggers for this schedule.'));
    }
  }, [scheduleId]);

  useEffect(() => {
    if (opened) void load();
  }, [opened, load]);

  async function createTrigger() {
    const parsedConditions = triggerConditionsFromDrafts(conditions);
    if (!parsedConditions.ok) {
      setError(parsedConditions.error);
      return;
    }
    setSaving(true);
    setError(null);
    setSecrets(null);
    const chosenTypes = eventTypes
      .split(',')
      .map((type) => type.trim())
      .filter(Boolean);
    try {
      const response = await fetch(MANAGED_CLOUD_TRIGGERS_PATH, {
        method: 'POST',
        headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          taskId: scheduleId,
          name: name.trim() || `${SOURCE_LABELS[source]} trigger`,
          source,
          eventTypes: chosenTypes.length > 0 ? chosenTypes : ['*'],
          ...(selected.accountLabel ? { sourceAccount: account.trim() } : {}),
          debounceSeconds: Number(debounceSeconds || '0'),
          conditions: parsedConditions.conditions,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw triggerRefusal(response, body);
      }
      const created = ManagedCloudEventTriggerCreatedResponseSchema.parse(body);
      setCopied(false);
      setSecrets({
        triggerId: created.trigger.id,
        regenerated: false,
        verificationCode: created.verificationCode,
        signingSecret: created.signingSecret,
        webhookPath: created.webhookPath,
      });
      setName('');
      setAccount('');
      setEventTypes('');
      setConditions([]);
      setAdding(false);
      await load();
    } catch (createError) {
      setError(toUserMessage(createError, 'Could not add that trigger.'));
    } finally {
      setSaving(false);
    }
  }

  async function setEnabled(trigger: EventTrigger, isEnabled: boolean) {
    setError(null);
    try {
      const response = await fetch(managedCloudTriggerPath(trigger.id), {
        method: 'PATCH',
        headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ isEnabled }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw triggerRefusal(response, body);
      }
      await load();
    } catch (toggleError) {
      setError(toUserMessage(toggleError, 'Could not change that trigger.'));
    }
  }

  async function saveConditions(trigger: EventTrigger, drafts: TriggerConditionDraft[]) {
    const parsed = triggerConditionsFromDrafts(drafts);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setSavingConditions(true);
    setError(null);
    try {
      const response = await fetch(managedCloudTriggerPath(trigger.id), {
        method: 'PATCH',
        headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ conditions: parsed.conditions }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw triggerRefusal(response, body);
      }
      setEditingConditions(null);
      await load();
    } catch (saveError) {
      setError(toUserMessage(saveError, 'Could not save the conditions for that trigger.'));
    } finally {
      setSavingConditions(false);
    }
  }

  async function registerWatch(trigger: EventTrigger) {
    setWatching(trigger.id);
    setError(null);
    try {
      const response = await fetch(managedCloudTriggerWatchPath(trigger.id), {
        method: 'POST',
        headers: await addCsrfHeaders({}),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw triggerRefusal(response, body);
      }
      await load();
    } catch (watchError) {
      setError(toUserMessage(watchError, 'Could not register the mailbox watch.'));
    } finally {
      setWatching(null);
    }
  }

  function regenerateSecret(trigger: EventTrigger) {
    confirm({
      title: `Regenerate the signing secret for “${trigger.name}”?`,
      description:
        'Every sender using the current secret stops working at once: its events are rejected ' +
        `and no longer start ${scheduleName}. The URL stays the same. The new secret is shown ` +
        'once, and the old one cannot be restored.',
      confirmLabel: 'Regenerate secret',
      destructive: true,
      onConfirm: async () => {
        setRegenerating(trigger.id);
        setError(null);
        try {
          const response = await fetch(managedCloudTriggerSigningSecretPath(trigger.id), {
            method: 'POST',
            headers: await addCsrfHeaders({}),
          });
          const body = await response.json().catch(() => null);
          if (!response.ok) {
            throw triggerRefusal(response, body);
          }
          const rotated = ManagedCloudEventTriggerSigningSecretResponseSchema.parse(body);
          setCopied(false);
          setSecrets({
            triggerId: rotated.trigger.id,
            regenerated: true,
            verificationCode: null,
            signingSecret: rotated.signingSecret,
            webhookPath: rotated.webhookPath,
          });
          await load();
        } catch (rotateError) {
          setError(toUserMessage(rotateError, 'Could not regenerate the signing secret.'));
        } finally {
          setRegenerating(null);
        }
      },
    });
  }

  async function copyExample(example: string) {
    setCopied(await safeClipboard.writeText(example));
  }

  async function remove(trigger: EventTrigger) {
    confirm({
      title: `Delete the ${SOURCE_LABELS[trigger.source]} trigger “${trigger.name}”?`,
      description:
        `${scheduleName} stops running when these events arrive, and the delivery history for this ` +
        `trigger is deleted with it. A connector trigger's URL and signing secret stop working and ` +
        `a new trigger gets new ones. This cannot be undone.`,
      confirmLabel: 'Delete trigger',
      destructive: true,
      onConfirm: async () => {
        setError(null);
        try {
          const response = await fetch(managedCloudTriggerPath(trigger.id), {
            method: 'DELETE',
            headers: await addCsrfHeaders({}),
          });
          if (!response.ok) {
            const body = await response.json().catch(() => null);
            throw triggerRefusal(response, body);
          }
          await load();
        } catch (deleteError) {
          setError(toUserMessage(deleteError, 'Could not delete that trigger.'));
        }
      },
    });
  }

  return (
    <details
      className="mt-6 border-t border-border/70 pt-5"
      onToggle={(event) => setOpened((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="cursor-pointer text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Triggers for {scheduleName}
      </summary>
      {dialog}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          An event from these sources starts this task.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setAdding((open) => !open)}
        >
          {adding ? 'Cancel' : 'Add trigger'}
        </Button>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error} <SignInAgain error={error} />
        </p>
      ) : null}

      {secrets ? (
        <div
          role="status"
          className="mt-3 space-y-2 rounded-lg border border-border bg-muted/30 p-3 text-sm"
        >
          <p className="font-medium text-foreground">
            {secrets.regenerated
              ? 'New signing secret. The previous one no longer works. Shown once.'
              : 'Shown once. Copy what you need now.'}
          </p>
          <p className="break-all">Endpoint: {absoluteEndpoint(secrets.webhookPath)}</p>
          {secrets.signingSecret ? (
            <p className="break-all font-mono">Signing secret: {secrets.signingSecret}</p>
          ) : null}
          {secrets.signingSecret ? (
            <details>
              <summary className="cursor-pointer font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Example request
              </summary>
              <pre className="mt-2 overflow-x-auto whitespace-pre rounded-md border border-border bg-background p-2 font-mono text-sm">
                {signedWebhookExampleCurl(
                  absoluteEndpoint(secrets.webhookPath),
                  secrets.signingSecret,
                )}
              </pre>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() =>
                  void copyExample(
                    signedWebhookExampleCurl(
                      absoluteEndpoint(secrets.webhookPath),
                      secrets.signingSecret ?? '',
                    ),
                  )
                }
              >
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </details>
          ) : null}
          {secrets.verificationCode ? (
            <p className="break-all font-mono">
              Post this code in the workspace to verify it: {secrets.verificationCode}
            </p>
          ) : null}
        </div>
      ) : null}

      {adding ? (
        <form
          className="mt-4 grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            void createTrigger();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor={`trigger-name-${scheduleId}`}>Name</Label>
            <Input
              id={`trigger-name-${scheduleId}`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Failed CI on main…"
              maxLength={200}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`trigger-source-${scheduleId}`}>Source</Label>
            <select
              id={`trigger-source-${scheduleId}`}
              className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={source}
              onChange={(event) => {
                setSource(event.target.value as TriggerSource);
                setConditions([]);
              }}
            >
              {SOURCES.map((entry) => {
                const available = triggerSourceAvailable(entry.value);
                return (
                  <option key={entry.value} value={entry.value} disabled={!available}>
                    {available ? entry.label : `${entry.label} (${CONNECTORS_COMING_SOON_LABEL})`}
                  </option>
                );
              })}
            </select>
            <p className={FIELD_CLASS}>{selected.note}</p>
          </div>
          {selected.accountLabel ? (
            <div className="space-y-1">
              <Label htmlFor={`trigger-account-${scheduleId}`}>{selected.accountLabel}</Label>
              <Input
                id={`trigger-account-${scheduleId}`}
                value={account}
                onChange={(event) => setAccount(event.target.value)}
                placeholder={selected.accountPlaceholder}
                spellCheck={false}
              />
            </div>
          ) : null}
          <div className="space-y-1">
            <Label htmlFor={`trigger-events-${scheduleId}`}>Event types</Label>
            <Input
              id={`trigger-events-${scheduleId}`}
              value={eventTypes}
              onChange={(event) => setEventTypes(event.target.value)}
              placeholder={
                selected.eventTypes ? selected.eventTypes.join(', ') : '* for everything'
              }
              spellCheck={false}
            />
            <p className={FIELD_CLASS}>
              Comma separated. Leave empty to listen to everything this source sends.
              {selected.eventTypes ? ` Available: ${selected.eventTypes.join(', ')}.` : ''}
            </p>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`trigger-debounce-${scheduleId}`}>Ignore repeats for (seconds)</Label>
            <Input
              id={`trigger-debounce-${scheduleId}`}
              type="number"
              inputMode="numeric"
              min={0}
              max={86400}
              step={1}
              value={debounceSeconds}
              onChange={(event) => setDebounceSeconds(event.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <TriggerConditionsEditor
              idPrefix={`trigger-conditions-${scheduleId}`}
              source={source}
              drafts={conditions}
              onChange={setConditions}
            />
          </div>
          <div className="flex items-end sm:col-span-2 sm:justify-end">
            <Button type="submit" size="sm" disabled={saving} aria-busy={saving}>
              {saving ? 'Adding…' : 'Add trigger'}
            </Button>
          </div>
        </form>
      ) : null}

      {triggers === null && error ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => void load()}
        >
          Retry
        </Button>
      ) : triggers === null ? (
        <div className="mt-4 flex items-center gap-2">
          <Spinner size="sm" />
          <span className="text-sm text-muted-foreground">Reading triggers…</span>
        </div>
      ) : triggers.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          No trigger yet. This task runs only on its schedule.
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {triggers.map((trigger) => {
            const watchNotice = mailboxWatchNotice(trigger);
            return (
              <li
                key={trigger.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{trigger.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {SOURCE_LABELS[trigger.source]}
                    {trigger.sourceAccount ? ` · ${trigger.sourceAccount}` : ''} ·{' '}
                    {trigger.eventTypes.join(', ')}
                    {trigger.debounceSeconds > 0
                      ? ` · repeats ignored for ${trigger.debounceSeconds}s`
                      : ''}
                  </p>
                  {trigger.conditions.length > 0 ? (
                    <p className="break-words text-xs text-muted-foreground">
                      Only when {describeTriggerConditions(trigger.conditions, trigger.source)}
                    </p>
                  ) : null}
                  {watchNotice ? (
                    <p
                      className={
                        trigger.watchError ? 'text-xs text-danger' : 'text-xs text-warning-text'
                      }
                    >
                      {watchNotice}
                    </p>
                  ) : trigger.verificationStatus === 'pending' ? (
                    <p className="text-xs text-warning-text">
                      Waiting until this account is verified; nothing fires until then.
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {watchNotice && trigger.isEnabled ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={watching === trigger.id}
                      aria-busy={watching === trigger.id}
                      onClick={() => void registerWatch(trigger)}
                    >
                      {watching === trigger.id ? <Spinner size="sm" /> : null}
                      Try again
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-expanded={editingConditions?.triggerId === trigger.id}
                    onClick={() =>
                      setEditingConditions((current) =>
                        current?.triggerId === trigger.id
                          ? null
                          : {
                              triggerId: trigger.id,
                              drafts: triggerConditionDraftsFrom(
                                trigger.conditions,
                                trigger.source,
                              ),
                            },
                      )
                    }
                  >
                    Conditions
                  </Button>
                  {trigger.source === 'connector' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={regenerating === trigger.id}
                      aria-busy={regenerating === trigger.id}
                      onClick={() => regenerateSecret(trigger)}
                    >
                      {regenerating === trigger.id ? <Spinner size="sm" /> : null}
                      Regenerate secret
                    </Button>
                  ) : null}
                  <Switch
                    checked={trigger.isEnabled}
                    onCheckedChange={(checked) => void setEnabled(trigger, checked)}
                    aria-label={`${trigger.isEnabled ? 'Disable' : 'Enable'} ${trigger.name}`}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void remove(trigger)}
                  >
                    Delete
                  </Button>
                </div>
                {editingConditions?.triggerId === trigger.id ? (
                  <form
                    className="w-full space-y-3 border-t border-border/70 pt-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void saveConditions(trigger, editingConditions.drafts);
                    }}
                  >
                    <TriggerConditionsEditor
                      idPrefix={`trigger-conditions-${trigger.id}`}
                      source={trigger.source}
                      drafts={editingConditions.drafts}
                      onChange={(drafts) => setEditingConditions({ triggerId: trigger.id, drafts })}
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingConditions(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={savingConditions}
                        aria-busy={savingConditions}
                      >
                        {savingConditions ? <Spinner size="sm" /> : null}
                        Save conditions
                      </Button>
                    </div>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </details>
  );
}
