'use client';

import { Check, Copy, CopyPlus, Lock, Pencil, Send, ShieldAlert, Terminal } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { cn } from '../cn';
import { Spinner } from '../primitives/Spinner';
import { Switch } from '../primitives/Switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../primitives/Tabs';
import {
  CONNECT_LABEL,
  DELETE_PLUGIN_HINT,
  DELETE_PLUGIN_LABEL,
  INSTALLED_LABEL,
  INSTALL_LABEL,
  PLUGIN_CONNECTORS_TAB_COPY,
  PLUGIN_CONNECTORS_TAB_EMPTY,
  PLUGIN_CONNECTORS_TAB_LABEL,
  PLUGIN_CONNECTORS_HEADING,
  PLUGIN_CONNECTORS_NEVER_CONNECTED_NOTE,
  PLUGIN_CONNECTOR_STATUS_LABELS,
  PLUGIN_UNREVIEWED_NOTE,
  UNREVIEWED_BADGE,
  PLUGIN_LAST_UPDATED_LABEL,
  PLUGIN_SKILLS_TAB_COPY,
  PLUGIN_SKILLS_TAB_EMPTY,
  PLUGIN_SKILLS_TAB_LABEL,
  PLUGIN_SKILL_SLASH_PREFIX,
  PLUGIN_SOURCE_LABEL,
  PLUGIN_TABS_LABEL,
  PLUGIN_ENABLED_HINT,
  PLUGIN_ENABLED_LABEL,
  PLUGIN_UNAVAILABLE_HINT,
  PLUGIN_UNAVAILABLE_LABEL,
  PLUGIN_SETTINGS_LOADING_LABEL,
  PLUGIN_SKILL_TOGGLE_PREFIX,
  PLUGIN_AGENTS_LABEL,
  PLUGIN_AGENTS_NOTE,
  PLUGIN_COMMANDS_LABEL,
  PLUGIN_COMMAND_COPIED_LABEL,
  PLUGIN_COMMAND_COPIED_RESET_MS,
  PLUGIN_COMPONENTS_HEADING,
  PLUGIN_DESKTOP_ONLY_LABEL,
  PLUGIN_HOMEPAGE_LABEL,
  PLUGIN_HOOKS_LABEL,
  PLUGIN_HOOKS_VALUE,
  CUSTOMIZE_PLUGIN_HINT,
  CUSTOMIZE_PLUGIN_LABEL,
  EDIT_PLUGIN_LABEL,
  SUBMISSION_REVIEW_NOTE_LABEL,
  SUBMIT_PLUGIN_HINT,
  SUBMIT_PLUGIN_LABEL,
  SUBMIT_PLUGIN_UPDATE_LABEL,
  WITHDRAW_SUBMISSION_LABEL,
  PLUGIN_CATEGORY_LABEL,
  PLUGIN_COMMUNITY_NOTE,
  PLUGIN_PERMISSIONS_COPY,
  PLUGIN_PERMISSIONS_HEADING,
  PLUGIN_PUBLISHER_LABEL,
  PLUGIN_PUBLISHER_MORE_PREFIX,
  PLUGIN_PUBLISHER_WEBSITE_LABEL,
  PLUGIN_REPAIRS_HEADING,
  PLUGIN_SCAN_DATE_PREFIX,
  PLUGIN_SCAN_HEADING,
  PLUGIN_SCAN_NONE_COPY,
  PLUGIN_SCAN_VERDICT_LABELS,
  PLUGIN_VERSION_CHOOSE_LABEL,
  PLUGIN_VERSION_CURRENT_SUFFIX,
  PLUGIN_VERSION_INSTALLED_LABEL,
  PLUGIN_VERSION_SWITCH_LABEL,
  PLUGIN_VERSION_UPDATE_PREFIX,
  PLUGIN_INSTALL_COMMAND_COPY_LABEL,
  PLUGIN_INSTALL_COMMAND_LABEL,
  PLUGIN_LSP_SERVERS_LABEL,
  PLUGIN_MARKETPLACE_LABEL,
  PLUGIN_MCP_SERVERS_LABEL,
  PLUGIN_MCP_TRANSPORT_SEPARATOR,
  PLUGIN_MORE_INFO_LABEL,
  PLUGIN_PROMPTS_LABEL,
  PLUGIN_REPOSITORY_LABEL,
  PLUGIN_SKILLS_LABEL,
  PLUGIN_VERSION_LABEL,
  PLUGIN_WORKS_WITH_LABEL,
  UNINSTALL_LABEL,
  VERIFIED_GLYPH_BADGE,
  COMMUNITY_BADGE,
} from './constants';
import { DirectoryBadge } from './DirectoryBadges';
import {
  DetailMonogram,
  DirectoryBackLink,
  DirectoryDetailHeader,
  OutboundLink,
} from './DirectoryDetailHeader';
import {
  DETAIL_HEADER_BAND,
  DETAIL_HEADING,
  DETAIL_LABEL,
  DETAIL_NOTICE,
  DIRECTORY_CREATE_BUTTON,
  DIRECTORY_FOCUS_RING,
  DIRECTORY_ICON_BUTTON,
} from './styles';
import type {
  DirectoryLockNotice,
  DirectoryPluginComponents,
  DirectoryPluginConnectorSetting,
  DirectoryPluginDetail,
  DirectoryPluginRepair,
  DirectoryPluginScan,
  DirectoryPluginScanVerdict,
  DirectoryPluginSettings,
  DirectoryPluginVersionOption,
  DirectoryPluginVersions,
} from './types';

const EMPTY_VALUES: readonly string[] = [];
const EMPTY_CONNECTORS: readonly DirectoryPluginConnectorSetting[] = [];

function formatUpdatedAt(value: string | undefined): string {
  if (!value) return '';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString();
}
const CHIP_CLASS = 'rounded-full bg-muted px-2.5 py-0.5 text-xs text-foreground';
const MONO_CHIP_CLASS =
  'truncate rounded-md bg-muted px-2.5 py-1.5 font-mono text-xs text-foreground';

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className={DETAIL_LABEL}>{label}</dt>
      <dd className="min-w-0 text-sm text-foreground">{children}</dd>
    </div>
  );
}

function MonoList({ values }: { values: readonly string[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {values.map((value) => (
        <li key={value} className={MONO_CHIP_CLASS} title={value}>
          {value}
        </li>
      ))}
    </ul>
  );
}

interface ListedInTabs {
  skills: boolean;
  commands: boolean;
  agents: boolean;
}

function componentRows(
  components: DirectoryPluginComponents,
  listed: ListedInTabs,
): { label: string; body: ReactNode }[] {
  const rows: { label: string; body: ReactNode }[] = [];
  if (components.skills.length > 0 && !listed.skills) {
    rows.push({ label: PLUGIN_SKILLS_LABEL, body: <MonoList values={components.skills} /> });
  }
  if (components.commands > 0 && !listed.commands) {
    rows.push({ label: PLUGIN_COMMANDS_LABEL, body: String(components.commands) });
  }
  if (components.agents > 0 && !listed.agents) {
    rows.push({
      label: PLUGIN_AGENTS_LABEL,
      body: (
        <>
          {components.agents}
          <span className="block text-xs text-muted-foreground">{PLUGIN_AGENTS_NOTE}</span>
        </>
      ),
    });
  }
  if (components.mcpServers.length > 0) {
    rows.push({
      label: PLUGIN_MCP_SERVERS_LABEL,
      body: (
        <MonoList
          values={components.mcpServers.map(
            (server) => `${server.name}${PLUGIN_MCP_TRANSPORT_SEPARATOR}${server.transport}`,
          )}
        />
      ),
    });
  }
  if (components.hooks) rows.push({ label: PLUGIN_HOOKS_LABEL, body: PLUGIN_HOOKS_VALUE });
  if (components.lspServers.length > 0) {
    rows.push({
      label: PLUGIN_LSP_SERVERS_LABEL,
      body: <MonoList values={components.lspServers} />,
    });
  }
  return rows;
}

function ComponentsSummary({
  components,
  listed,
}: {
  components: DirectoryPluginComponents;
  listed: ListedInTabs;
}) {
  const rows = componentRows(components, listed);
  if (rows.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h4 className={DETAIL_HEADING}>{PLUGIN_COMPONENTS_HEADING}</h4>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
        {rows.map((row) => (
          <DetailRow key={row.label} label={row.label}>
            {row.body}
          </DetailRow>
        ))}
      </dl>
    </section>
  );
}

function InstallFromCli({
  note,
  command,
  onCopyValue,
}: {
  note?: string | null;
  command?: string | null;
  onCopyValue?: (value: string) => Promise<void> | void;
}) {
  const [copied, setCopied] = useState(false);
  const resetRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    },
    [],
  );
  if (!note && !command) return null;
  const copy = () => {
    if (!command || !onCopyValue) return;
    void Promise.resolve(onCopyValue(command)).then(() => {
      setCopied(true);
      if (resetRef.current !== null) window.clearTimeout(resetRef.current);
      resetRef.current = window.setTimeout(() => setCopied(false), PLUGIN_COMMAND_COPIED_RESET_MS);
    });
  };
  return (
    <div className="flex items-start gap-3 rounded-lg border border-border bg-muted p-3">
      <Terminal aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-sm font-medium text-foreground">{PLUGIN_INSTALL_COMMAND_LABEL}</p>
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
        {command ? (
          <div className="flex items-center gap-1 rounded-md border border-border bg-background py-1 ps-2.5 pe-1">
            <code
              data-testid="plugin-install-command"
              className="min-w-0 flex-1 truncate font-mono text-xs text-foreground"
            >
              {command}
            </code>
            {onCopyValue ? (
              <button
                type="button"
                onClick={copy}
                aria-label={PLUGIN_INSTALL_COMMAND_COPY_LABEL}
                title={copied ? PLUGIN_COMMAND_COPIED_LABEL : PLUGIN_INSTALL_COMMAND_COPY_LABEL}
                className={cn(DIRECTORY_ICON_BUTTON, DIRECTORY_FOCUS_RING)}
              >
                {copied ? (
                  <Check aria-hidden className="size-3.5 text-success-text" />
                ) : (
                  <Copy aria-hidden className="size-3.5" />
                )}
              </button>
            ) : null}
            <span role="status" className="sr-only">
              {copied ? PLUGIN_COMMAND_COPIED_LABEL : ''}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

const SETTINGS_ROW_CLASS =
  'flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5';

const SCAN_VERDICT_TONE: Record<DirectoryPluginScanVerdict, string> = {
  pass: 'text-success-text',
  review: 'text-warning-text',
  block: 'text-danger',
};

function PermissionsSection({ permissions }: { permissions: readonly string[] }) {
  if (permissions.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h4 className={DETAIL_HEADING}>{PLUGIN_PERMISSIONS_HEADING}</h4>
      <p className="text-xs text-muted-foreground">{PLUGIN_PERMISSIONS_COPY}</p>
      <MonoList values={permissions} />
    </section>
  );
}

function ScanSection({ scan }: { scan: DirectoryPluginScan | null }) {
  const scannedOn = scan ? formatUpdatedAt(scan.scannedAt) : '';
  return (
    <section className="flex flex-col gap-2">
      <h4 className={DETAIL_HEADING}>{PLUGIN_SCAN_HEADING}</h4>
      {scan ? (
        <>
          <p className={cn('text-sm', SCAN_VERDICT_TONE[scan.verdict])}>
            {PLUGIN_SCAN_VERDICT_LABELS[scan.verdict]}
          </p>
          {scan.findings.length > 0 ? (
            <ul className="flex list-disc flex-col gap-1 ps-4 text-xs text-foreground">
              {scan.findings.map((finding) => (
                <li key={finding} className="break-words">
                  {finding}
                </li>
              ))}
            </ul>
          ) : null}
          {scannedOn ? (
            <p className="text-xs text-muted-foreground">{`${PLUGIN_SCAN_DATE_PREFIX} ${scannedOn}`}</p>
          ) : null}
        </>
      ) : (
        <p className="text-xs text-muted-foreground">{PLUGIN_SCAN_NONE_COPY}</p>
      )}
    </section>
  );
}

function RepairList({
  repairs,
  busy,
  onRepair,
}: {
  repairs: readonly DirectoryPluginRepair[];
  busy: boolean;
  onRepair: (repair: DirectoryPluginRepair) => void;
}) {
  if (repairs.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h4 className={DETAIL_HEADING}>{PLUGIN_REPAIRS_HEADING}</h4>
      <ul className="flex flex-col gap-2">
        {repairs.map((repair) => (
          <li key={repair.id} className={SETTINGS_ROW_CLASS}>
            <span className="min-w-0 flex-1 text-sm text-foreground">{repair.label}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => onRepair(repair)}
              className={cn(DIRECTORY_CREATE_BUTTON, 'shrink-0 disabled:opacity-60')}
            >
              {repair.actionLabel}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function VersionControl({
  versions,
  busy,
  onChangeVersion,
}: {
  versions: DirectoryPluginVersions;
  busy: boolean;
  onChangeVersion: (option: DirectoryPluginVersionOption) => void;
}) {
  const selectId = useId();
  const [choice, setChoice] = useState(versions.latest ?? versions.installed);
  const chosen = versions.options.find((option) => option.version === choice);
  const latest = versions.latest
    ? versions.options.find((option) => option.version === versions.latest)
    : undefined;
  return (
    <section className="flex flex-col gap-3">
      <h4 className={DETAIL_HEADING}>{PLUGIN_VERSION_LABEL}</h4>
      <p className="text-sm text-foreground">
        {PLUGIN_VERSION_INSTALLED_LABEL}{' '}
        <span className="font-mono text-xs">{versions.installed}</span>
      </p>
      {latest ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => onChangeVersion(latest)}
          className={cn(DIRECTORY_CREATE_BUTTON, 'self-start disabled:opacity-60')}
        >
          {`${PLUGIN_VERSION_UPDATE_PREFIX} ${latest.version}`}
        </button>
      ) : null}
      {versions.options.length > 1 ? (
        <div className="flex flex-wrap items-end gap-2">
          <label htmlFor={selectId} className="flex flex-col gap-1 text-xs text-muted-foreground">
            {PLUGIN_VERSION_CHOOSE_LABEL}
            <select
              id={selectId}
              value={choice}
              onChange={(event) => setChoice(event.target.value)}
              className={cn(
                'min-h-8 rounded-lg border border-border bg-background px-2 font-mono text-xs text-foreground pointer-coarse:min-h-11',
                DIRECTORY_FOCUS_RING,
              )}
            >
              {versions.options.map((option) => (
                <option key={option.version} value={option.version}>
                  {option.version === versions.installed
                    ? `${option.version} ${PLUGIN_VERSION_CURRENT_SUFFIX}`
                    : option.version}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={busy || !chosen || chosen.version === versions.installed}
            onClick={() => {
              if (chosen) onChangeVersion(chosen);
            }}
            className={cn(DIRECTORY_CREATE_BUTTON, 'disabled:opacity-60')}
          >
            {PLUGIN_VERSION_SWITCH_LABEL}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function EnabledRow({
  id,
  enabled,
  busy,
  onSetEnabled,
}: {
  id: string;
  enabled: boolean;
  busy: boolean;
  onSetEnabled: (enabled: boolean) => Promise<void> | void;
}) {
  const switchId = `plugin-enabled-${id}`;
  return (
    <div className={SETTINGS_ROW_CLASS}>
      <label htmlFor={switchId} className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground">{PLUGIN_ENABLED_LABEL}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{PLUGIN_ENABLED_HINT}</span>
      </label>
      <Switch
        id={switchId}
        checked={enabled}
        disabled={busy}
        onCheckedChange={(checked) => void onSetEnabled(checked)}
        aria-label={PLUGIN_ENABLED_LABEL}
      />
    </div>
  );
}

const TAB_COMMANDS = 'commands';
const TAB_SKILLS = 'skills';
const TAB_AGENTS = 'agents';
const TAB_CONNECTORS = 'connectors';

const CARD_GRID_CLASS = 'grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3';
const CARD_CLASS =
  'flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card px-3 py-2.5';

function CommandCards({
  names,
  descriptions,
}: {
  names: readonly string[];
  descriptions: ReadonlyMap<string, string>;
}) {
  return (
    <ul className={CARD_GRID_CLASS} data-testid="plugin-commands">
      {names.map((name) => {
        const description = descriptions.get(name);
        return (
          <li key={name} className={CARD_CLASS}>
            {description ? (
              <span className="line-clamp-2 text-sm text-foreground">{description}</span>
            ) : null}
            <span
              className={cn(
                'truncate font-mono text-sm',
                description ? 'text-muted-foreground' : 'text-foreground',
              )}
              title={`${PLUGIN_SKILL_SLASH_PREFIX}${name}`}
            >
              {`${PLUGIN_SKILL_SLASH_PREFIX}${name}`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function NameCards({ names }: { names: readonly string[] }) {
  return (
    <ul className={CARD_GRID_CLASS}>
      {names.map((name) => (
        <li key={name} className={CARD_CLASS}>
          <span className="truncate font-mono text-sm text-foreground" title={name}>
            {name}
          </span>
        </li>
      ))}
    </ul>
  );
}

function SkillRows({
  settings,
  onSetSkillEnabled,
}: {
  settings: DirectoryPluginSettings;
  onSetSkillEnabled?: (skill: string, enabled: boolean) => Promise<void> | void;
}) {
  if (settings.skills.length === 0) {
    return <p className="text-sm text-muted-foreground">{PLUGIN_SKILLS_TAB_EMPTY}</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {settings.skills.map((skill) => {
        const switchId = `plugin-skill-${settings.pluginId}-${skill.name}`;
        return (
          <li key={skill.name} className={SETTINGS_ROW_CLASS}>
            <label htmlFor={switchId} className="min-w-0 flex-1">
              <span className="block truncate font-mono text-xs text-foreground">
                {`${PLUGIN_SKILL_SLASH_PREFIX}${skill.name}`}
              </span>
              {skill.description ? (
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {skill.description}
                </span>
              ) : null}
            </label>
            <Switch
              id={switchId}
              checked={skill.enabled}
              disabled={settings.saving || !onSetSkillEnabled}
              onCheckedChange={(checked) => void onSetSkillEnabled?.(skill.name, checked)}
              aria-label={`${PLUGIN_SKILL_TOGGLE_PREFIX} ${skill.name}`}
            />
          </li>
        );
      })}
    </ul>
  );
}

function ConnectorStatus({
  connector,
  locked,
  onOpenConnector,
}: {
  connector: DirectoryPluginConnectorSetting;
  locked?: DirectoryLockNotice;
  onOpenConnector?: (connectorId: string) => void;
}) {
  const lockedLabel = connector.lockedLabel ?? locked?.label;
  if (lockedLabel) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
        <Lock aria-hidden className="size-3.5" />
        {lockedLabel}
      </span>
    );
  }
  const status =
    connector.status ??
    (connector.connected ? 'connected' : connector.bundled ? undefined : 'not-connected');
  if (status === 'connected') {
    return (
      <span className="shrink-0 text-xs text-success-text">
        {PLUGIN_CONNECTOR_STATUS_LABELS.connected}
      </span>
    );
  }
  return (
    <span className="flex shrink-0 items-center gap-3">
      {status ? (
        <span className="text-xs text-muted-foreground">
          {PLUGIN_CONNECTOR_STATUS_LABELS[status]}
        </span>
      ) : null}
      {onOpenConnector && connector.bundled !== true ? (
        <button
          type="button"
          onClick={() => onOpenConnector(connector.id)}
          className={cn(DIRECTORY_CREATE_BUTTON, 'shrink-0')}
        >
          {CONNECT_LABEL}
        </button>
      ) : null}
    </span>
  );
}

function PluginConnectorList({
  connectors,
  locked,
  note,
  onOpenConnector,
}: {
  connectors: readonly DirectoryPluginConnectorSetting[];
  locked?: DirectoryLockNotice;
  note?: string;
  onOpenConnector?: (connectorId: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3" data-testid="plugin-connectors">
      <p className="text-xs text-muted-foreground">{PLUGIN_CONNECTORS_TAB_COPY}</p>
      {locked || note ? (
        <p className={DETAIL_NOTICE} data-testid="plugin-connectors-note">
          <Lock aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {note ?? locked?.message}
        </p>
      ) : null}
      {connectors.length === 0 ? (
        locked || note ? null : (
          <p className="text-sm text-muted-foreground">{PLUGIN_CONNECTORS_TAB_EMPTY}</p>
        )
      ) : (
        <ul className="flex flex-col gap-2">
          {connectors.map((connector) => (
            <li key={connector.id} className={SETTINGS_ROW_CLASS}>
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                {connector.name}
              </span>
              <ConnectorStatus
                connector={connector}
                locked={locked}
                onOpenConnector={onOpenConnector}
              />
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">{PLUGIN_CONNECTORS_NEVER_CONNECTED_NOTE}</p>
    </div>
  );
}

interface ContentsTab {
  value: string;
  label: string;
  filled: boolean;
  body: ReactNode;
}

interface ContentsTabsProps {
  components?: DirectoryPluginComponents;
  settings?: DirectoryPluginSettings;
  connectors: readonly DirectoryPluginConnectorSetting[];
  connectorsLocked?: DirectoryLockNotice;
  connectorsNote?: string;
  onSetSkillEnabled?: (skill: string, enabled: boolean) => Promise<void> | void;
  onOpenConnector?: (connectorId: string) => void;
}

function ContentsTabs(props: ContentsTabsProps) {
  const { settings } = props;
  if (settings?.loading) {
    return (
      <div className="flex items-center justify-center py-6">
        <Spinner size="sm" aria-label={PLUGIN_SETTINGS_LOADING_LABEL} />
      </div>
    );
  }
  if (settings?.error) {
    return (
      <p
        role="alert"
        className="rounded-lg border border-border bg-muted px-3 py-2 text-sm text-danger"
      >
        {settings.error}
      </p>
    );
  }
  const tabs = contentsTabs(props);
  const initial = tabs.find((tab) => tab.filled) ?? tabs[0];
  if (!initial) return null;
  return (
    <Tabs defaultValue={initial.value}>
      <TabsList aria-label={PLUGIN_TABS_LABEL}>
        {tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value}>
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.value} value={tab.value} className="flex flex-col gap-3">
          {tab.body}
        </TabsContent>
      ))}
    </Tabs>
  );
}

function contentsTabs({
  components,
  settings,
  connectors,
  connectorsLocked,
  connectorsNote,
  onSetSkillEnabled,
  onOpenConnector,
}: ContentsTabsProps): ContentsTab[] {
  const commandNames = components?.commandNames ?? EMPTY_VALUES;
  const agentNames = components?.agentNames ?? EMPTY_VALUES;
  const settingsTabs =
    settings !== undefined && (settings.skills.length > 0 || connectors.length > 0);
  if (!settingsTabs && commandNames.length === 0 && agentNames.length === 0) return [];
  const tabs: ContentsTab[] = [];
  if (commandNames.length > 0) {
    const descriptions = new Map(
      (settings?.skills ?? [])
        .filter((skill) => skill.description)
        .map((skill) => [skill.name, skill.description ?? '']),
    );
    tabs.push({
      value: TAB_COMMANDS,
      label: PLUGIN_COMMANDS_LABEL,
      filled: true,
      body: <CommandCards names={commandNames} descriptions={descriptions} />,
    });
  }
  if (settingsTabs && settings) {
    tabs.push({
      value: TAB_SKILLS,
      label: PLUGIN_SKILLS_TAB_LABEL,
      filled: settings.skills.length > 0,
      body: (
        <>
          <p className="text-xs text-muted-foreground">{PLUGIN_SKILLS_TAB_COPY}</p>
          <SkillRows settings={settings} onSetSkillEnabled={onSetSkillEnabled} />
        </>
      ),
    });
  } else if (components && components.skills.length > 0) {
    tabs.push({
      value: TAB_SKILLS,
      label: PLUGIN_SKILLS_TAB_LABEL,
      filled: true,
      body: <NameCards names={components.skills} />,
    });
  }
  if (agentNames.length > 0) {
    tabs.push({
      value: TAB_AGENTS,
      label: PLUGIN_AGENTS_LABEL,
      filled: true,
      body: (
        <>
          <p className="text-sm text-muted-foreground">{PLUGIN_AGENTS_NOTE}</p>
          <NameCards names={agentNames} />
        </>
      ),
    });
  }
  if (settingsTabs) {
    tabs.push({
      value: TAB_CONNECTORS,
      label: PLUGIN_CONNECTORS_TAB_LABEL,
      filled: connectors.length > 0,
      body: (
        <PluginConnectorList
          connectors={connectors}
          locked={connectorsLocked}
          note={connectorsNote}
          onOpenConnector={onOpenConnector}
        />
      ),
    });
  }
  return tabs;
}

export function PluginDetailView({
  detail,
  onBack,
  onInstall,
  onUninstall,
  onCopyLink,
  onCopyValue,
  onOpenHref,
  settings,
  onSetEnabled,
  onSetSkillEnabled,
  onOpenConnector,
  onShowPublisher,
  onChangeVersion,
  onRepair,
  onEdit,
  onCustomize,
  onSubmit,
  onWithdrawSubmission,
  onDelete,
  busy,
}: {
  detail: DirectoryPluginDetail;
  onBack: () => void;
  onInstall?: () => void;
  onUninstall?: () => void;
  onCopyLink?: () => void;
  onCopyValue?: (value: string) => Promise<void> | void;
  onOpenHref?: (href: string) => Promise<void> | void;
  settings?: DirectoryPluginSettings;
  onSetEnabled?: (enabled: boolean) => Promise<void> | void;
  onSetSkillEnabled?: (skill: string, enabled: boolean) => Promise<void> | void;
  onOpenConnector?: (connectorId: string) => void;
  onShowPublisher?: () => void;
  onChangeVersion?: (option: DirectoryPluginVersionOption) => void;
  onRepair?: (repair: DirectoryPluginRepair) => void;
  onEdit?: () => void;
  onCustomize?: () => void;
  onSubmit?: () => void;
  onWithdrawSubmission?: () => void;
  onDelete?: () => void;
  busy?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const shownIdRef = useRef(detail.id);
  useEffect(() => {
    if (shownIdRef.current === detail.id) return;
    shownIdRef.current = detail.id;
    rootRef.current?.scrollIntoView?.({ block: 'start' });
  }, [detail.id]);

  const installed = detail.installed === true;
  const installable = detail.installable !== false;
  const locked = detail.locked === true;
  const publisherProfile = detail.publisherProfile;
  const worksWith = detail.worksWith ?? EMPTY_VALUES;
  const moreInfo: { label: string; href: string }[] = [
    { label: PLUGIN_HOMEPAGE_LABEL, href: detail.homepageUrl ?? '' },
    { label: PLUGIN_REPOSITORY_LABEL, href: detail.repositoryUrl ?? '' },
    {
      label: detail.marketplaceName ?? PLUGIN_MARKETPLACE_LABEL,
      href: detail.marketplaceUrl ?? '',
    },
  ].filter(
    (row, index, rows) =>
      row.href.length > 0 && rows.findIndex((r) => r.href === row.href) === index,
  );
  const showCli = !installed && !installable;
  const updated = formatUpdatedAt(detail.updatedAt);
  const showsSettings = installed && settings !== undefined;
  const tabSettings = showsSettings ? settings : undefined;
  const commandsNamed = (detail.components?.commandNames?.length ?? 0) > 0;
  const agentsNamed = (detail.components?.agentNames?.length ?? 0) > 0;
  const listedInTabs: ListedInTabs = {
    skills: showsSettings || commandsNamed || agentsNamed,
    commands: commandsNamed,
    agents: agentsNamed,
  };
  const connectors = detail.connectors ?? settings?.connectors ?? EMPTY_CONNECTORS;
  const versionControl =
    installed && detail.versions !== undefined && onChangeVersion !== undefined
      ? { versions: detail.versions, onChangeVersion }
      : null;

  return (
    <div ref={rootRef} className="flex flex-col gap-5">
      <DirectoryBackLink onBack={onBack} />
      <div className={DETAIL_HEADER_BAND}>
        <DirectoryDetailHeader
          title={detail.name}
          name={detail.name}
          icon={<DetailMonogram monogram={detail.name.slice(0, 1).toUpperCase()} />}
          badge={
            detail.verified ? (
              <DirectoryBadge badge={VERIFIED_GLYPH_BADGE} />
            ) : detail.unreviewed ? (
              <DirectoryBadge badge={UNREVIEWED_BADGE} />
            ) : detail.community ? (
              <DirectoryBadge badge={COMMUNITY_BADGE} />
            ) : null
          }
          subtitle={
            detail.publisher || detail.category ? (
              <span className="flex flex-wrap items-center gap-x-1.5">
                {detail.publisher ? <span>{detail.publisher}</span> : null}
                {detail.publisher && detail.category ? <span aria-hidden>&middot;</span> : null}
                {detail.category ? <span>{detail.category}</span> : null}
              </span>
            ) : undefined
          }
          primaryLabel={installed ? INSTALLED_LABEL : INSTALL_LABEL}
          primaryDone={installed}
          onPrimary={installable ? onInstall : undefined}
          statusNote={showCli ? (detail.availabilityNote ?? PLUGIN_DESKTOP_ONLY_LABEL) : undefined}
          {...(installed && onUninstall && detail.removable !== false
            ? { onRemove: onUninstall, removeLabel: UNINSTALL_LABEL }
            : {})}
          onCopyLink={onCopyLink}
          busy={busy}
        />
      </div>

      {onEdit || onCustomize ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {onEdit ? (
            <button
              type="button"
              onClick={onEdit}
              disabled={busy}
              className={cn(DIRECTORY_CREATE_BUTTON, 'gap-2 disabled:opacity-60')}
            >
              <Pencil aria-hidden className="size-3.5" />
              {EDIT_PLUGIN_LABEL}
            </button>
          ) : null}
          {onCustomize ? (
            <>
              <button
                type="button"
                onClick={onCustomize}
                disabled={busy}
                className={cn(DIRECTORY_CREATE_BUTTON, 'gap-2 disabled:opacity-60')}
              >
                <CopyPlus aria-hidden className="size-3.5" />
                {CUSTOMIZE_PLUGIN_LABEL}
              </button>
              <span className="text-xs text-muted-foreground">{CUSTOMIZE_PLUGIN_HINT}</span>
            </>
          ) : null}
        </div>
      ) : null}

      {onSubmit || detail.submission ? (
        <div className="flex flex-col gap-2">
          {detail.submission ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="text-sm text-foreground">{detail.submission.statusLabel}</span>
              {detail.submission.withdrawable && onWithdrawSubmission ? (
                <button
                  type="button"
                  onClick={onWithdrawSubmission}
                  disabled={busy}
                  className={cn(DIRECTORY_CREATE_BUTTON, 'disabled:opacity-60')}
                >
                  {WITHDRAW_SUBMISSION_LABEL}
                </button>
              ) : null}
            </div>
          ) : null}
          {detail.submission?.note ? (
            <p className="text-xs text-muted-foreground">
              {`${SUBMISSION_REVIEW_NOTE_LABEL}: ${detail.submission.note}`}
            </p>
          ) : null}
          {onSubmit ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <button
                type="button"
                onClick={onSubmit}
                disabled={busy}
                className={cn(DIRECTORY_CREATE_BUTTON, 'gap-2 disabled:opacity-60')}
              >
                <Send aria-hidden className="size-3.5" />
                {detail.submission ? SUBMIT_PLUGIN_UPDATE_LABEL : SUBMIT_PLUGIN_LABEL}
              </button>
              <span className="text-xs text-muted-foreground">{SUBMIT_PLUGIN_HINT}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {detail.community ? <p className={DETAIL_NOTICE}>{PLUGIN_COMMUNITY_NOTE}</p> : null}

      {detail.unreviewed ? (
        <p className={DETAIL_NOTICE} data-testid="plugin-unreviewed-note">
          <ShieldAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {PLUGIN_UNREVIEWED_NOTE}
        </p>
      ) : null}

      {detail.managedNote ? <p className={DETAIL_NOTICE}>{detail.managedNote}</p> : null}

      {installed && settings?.repairs && onRepair ? (
        <RepairList repairs={settings.repairs} busy={busy === true} onRepair={onRepair} />
      ) : null}

      {showCli ? (
        <InstallFromCli
          note={detail.runtimeNote}
          command={detail.installCommand}
          onCopyValue={onCopyValue}
        />
      ) : null}

      {/* A plugin the server no longer runs must not offer a switch reading
          Enabled: the account still has it installed, but turning it on changes
          nothing. The grid already branches on the same flag. */}
      {installed && detail.installable === false ? (
        <div className={SETTINGS_ROW_CLASS}>
          <div className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-foreground">
              {PLUGIN_UNAVAILABLE_LABEL}
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              {detail.availabilityNote ?? PLUGIN_UNAVAILABLE_HINT}
            </span>
          </div>
        </div>
      ) : installed && onSetEnabled && !locked ? (
        <EnabledRow
          id={detail.id}
          enabled={detail.enabled !== false}
          busy={busy === true || settings?.saving === true}
          onSetEnabled={onSetEnabled}
        />
      ) : null}

      <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">
        {detail.description}
      </p>

      <ContentsTabs
        components={detail.components}
        settings={tabSettings}
        connectors={connectors}
        connectorsLocked={detail.connectorsLocked}
        connectorsNote={detail.connectorsNote}
        onSetSkillEnabled={locked ? undefined : onSetSkillEnabled}
        onOpenConnector={onOpenConnector}
      />

      {!showsSettings &&
      (connectors.length > 0 || detail.connectorsLocked || detail.connectorsNote) ? (
        <section className="flex flex-col gap-3">
          <h4 className={DETAIL_HEADING}>{PLUGIN_CONNECTORS_HEADING}</h4>
          <PluginConnectorList
            connectors={connectors}
            locked={detail.connectorsLocked}
            note={detail.connectorsNote}
            onOpenConnector={onOpenConnector}
          />
        </section>
      ) : null}

      {detail.components ? (
        <ComponentsSummary components={detail.components} listed={listedInTabs} />
      ) : null}

      {versionControl ? (
        <VersionControl
          key={versionControl.versions.installed}
          versions={versionControl.versions}
          busy={busy === true}
          onChangeVersion={versionControl.onChangeVersion}
        />
      ) : null}

      {detail.permissions ? <PermissionsSection permissions={detail.permissions} /> : null}

      {detail.scan !== undefined ? <ScanSection scan={detail.scan} /> : null}

      {detail.examplePrompts.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h4 className={DETAIL_HEADING}>{PLUGIN_PROMPTS_LABEL}</h4>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-lg border border-border">
            {detail.examplePrompts.map((prompt) => (
              <li key={prompt} className="bg-card px-3 py-2.5 text-sm text-foreground">
                {prompt}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {worksWith.length > 0 ||
      detail.version ||
      detail.sourceLabel ||
      publisherProfile ||
      detail.category ||
      updated ||
      moreInfo.length > 0 ? (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4">
            {publisherProfile ? (
              <DetailRow label={PLUGIN_PUBLISHER_LABEL}>
                <div className="flex flex-col items-start gap-1.5">
                  <span className="flex flex-wrap items-center gap-x-1.5">
                    <span>{publisherProfile.name}</span>
                    {publisherProfile.kindLabel ? (
                      <>
                        <span aria-hidden>&middot;</span>
                        <span className="text-muted-foreground">{publisherProfile.kindLabel}</span>
                      </>
                    ) : null}
                  </span>
                  {publisherProfile.url ? (
                    <OutboundLink href={publisherProfile.url} onOpenHref={onOpenHref}>
                      {PLUGIN_PUBLISHER_WEBSITE_LABEL}
                    </OutboundLink>
                  ) : null}
                  {onShowPublisher ? (
                    <button
                      type="button"
                      onClick={onShowPublisher}
                      className={cn(
                        'inline-flex min-h-8 items-center text-sm text-foreground underline underline-offset-4',
                        DIRECTORY_FOCUS_RING,
                      )}
                    >
                      {`${PLUGIN_PUBLISHER_MORE_PREFIX} ${publisherProfile.name}`}
                    </button>
                  ) : null}
                </div>
              </DetailRow>
            ) : null}
            {detail.category ? (
              <DetailRow label={PLUGIN_CATEGORY_LABEL}>{detail.category}</DetailRow>
            ) : null}
            {detail.sourceLabel ? (
              <DetailRow label={PLUGIN_SOURCE_LABEL}>
                {detail.sourceUrl ? (
                  <OutboundLink href={detail.sourceUrl} onOpenHref={onOpenHref}>
                    {detail.sourceLabel}
                  </OutboundLink>
                ) : (
                  detail.sourceLabel
                )}
              </DetailRow>
            ) : null}
            {worksWith.length > 0 ? (
              <DetailRow label={PLUGIN_WORKS_WITH_LABEL}>
                <ul className="flex flex-wrap gap-1.5">
                  {worksWith.map((value) => (
                    <li key={value} className={CHIP_CLASS}>
                      {value}
                    </li>
                  ))}
                </ul>
              </DetailRow>
            ) : null}
            {detail.version && !versionControl ? (
              <DetailRow label={PLUGIN_VERSION_LABEL}>
                <span className="font-mono text-xs">{detail.version}</span>
              </DetailRow>
            ) : null}
            {updated ? <DetailRow label={PLUGIN_LAST_UPDATED_LABEL}>{updated}</DetailRow> : null}
          </div>
          {moreInfo.length > 0 ? (
            <DetailRow label={PLUGIN_MORE_INFO_LABEL}>
              <ul className="flex flex-col gap-1.5">
                {moreInfo.map((row) => (
                  <li key={row.label}>
                    <OutboundLink href={row.href} onOpenHref={onOpenHref}>
                      {row.label}
                    </OutboundLink>
                  </li>
                ))}
              </ul>
            </DetailRow>
          ) : null}
        </dl>
      ) : null}

      {onDelete ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">{DELETE_PLUGIN_HINT}</p>
          <button
            type="button"
            onClick={onDelete}
            disabled={busy}
            className={cn(DIRECTORY_CREATE_BUTTON, 'shrink-0 text-danger disabled:opacity-50')}
          >
            {DELETE_PLUGIN_LABEL}
          </button>
        </div>
      ) : null}
    </div>
  );
}
