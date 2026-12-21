'use client';

import React, { useEffect, useState } from 'react';
import { Check, Ban, HelpCircle, RotateCcw } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  Spinner,
  useConfirmAction,
} from '@agiworkforce/ui';
import { TOOL_APPROVAL_ACTION_LABELS } from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';
import {
  ConnectorToolUnsavedLevelsResponseSchema,
  connectorCategoryToolName,
  connectorToolAvailability,
  connectorToolUnsavedLevelsPath,
  unsavedConnectorToolLevel,
  type ConnectorToolCategory,
  type ConnectorToolUnsavedLevelsResponse,
} from '@agiworkforce/cloud-contracts';
import { getDeclaredConnectorActions } from '@/lib/connectors/catalog';
import { describeConnectorActions } from '../data/connectors';
import { ConnectorCallLog } from './ConnectorCallLog';
import { OfficialConnectorLogo } from './OfficialConnectorLogo';
import { useToolPermissionsStore, type PermissionLevel } from '../stores/tool-permissions-store';
import { useConnectorCapabilities } from '../hooks/use-connector-capabilities';
import { CONNECTOR_NEEDS_UPDATE_COPY } from '@/lib/connectors/mcp-endpoint-failure';
import {
  WithheldConnectorTools,
  hasWithheldTools,
  type ReconnectConnector,
} from './WithheldConnectorTools';

interface ConnectorInfo {
  id: string;
  name: string;
  iconText: string;
  iconBg: string;
}

interface ToolPermissionsPanelProps {
  connector: ConnectorInfo | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inline?: boolean;
  onReconnect?: ReconnectConnector;
  grantRevision?: string;
}

const TITLE_SUFFIX = 'Tool Permissions';
const PANEL_DESCRIPTION = 'Control which tools this connector can run automatically.';
const DISCOVERING_COPY = 'Discovering connector tools';
const DISCOVERY_FAILED_COPY = 'Tool discovery could not be loaded.';
const DISCOVERY_DEGRADED_COPY = 'Live tool discovery failed; showing known tools.';
const RETRY_LABEL = 'Retry';
const RESET_LABEL = 'Reset all to default';
const RESET_CONFIRM_TITLE = 'Reset every tool permission?';
const RESET_CONFIRM_LABEL = 'Reset permissions';
const SAVING_LABEL = 'Saving this permission';
const READ_ONLY_CATEGORY = 'Read-only tools';
const WRITE_CATEGORY = 'Write and delete tools';

function resetConfirmDescription(connectorName: string): string {
  return `Every allow and deny you set for ${connectorName} is removed. Its tools that AGI does not recognise go back to asking before every call, and tools it knows only read data follow your Tool approvals default. This cannot be undone.`;
}

const INACTIVE_CLASS =
  'border-border bg-transparent text-muted-foreground hover:border-foreground/30 hover:text-foreground';

const PERMISSION_LEVELS: {
  level: PermissionLevel;
  label: string;
  description: string;
  icon: React.ReactNode;
  activeClass: string;
}[] = [
  {
    level: 'allow',
    label: TOOL_APPROVAL_ACTION_LABELS.allow,
    description: 'Always run without asking',
    icon: <Check className="h-3 w-3" aria-hidden="true" />,
    activeClass: 'border-success-fill bg-success-fill text-success-on-fill',
  },
  {
    level: 'ask',
    label: TOOL_APPROVAL_ACTION_LABELS.ask,
    description: 'Needs approval each time',
    icon: <HelpCircle className="h-3 w-3" aria-hidden="true" />,
    activeClass: 'border-warning-fill bg-warning-fill text-warning-on-fill',
  },
  {
    level: 'deny',
    label: TOOL_APPROVAL_ACTION_LABELS.deny,
    description: 'Never run this tool',
    icon: <Ban className="h-3 w-3" aria-hidden="true" />,
    activeClass: 'border-danger-fill bg-danger-fill text-danger-on-fill',
  },
];

const CRITICAL_ALWAYS_ASKS_COPY = 'Always asks: destructive';
const CRITICAL_ALLOW_REASON =
  'This tool can move money or delete data that cannot be recovered, so it asks every time.';

function shownLevel(level: PermissionLevel, critical: boolean): PermissionLevel {
  return critical && level === 'allow' ? 'ask' : level;
}

/**
 * What each tool with no saved verdict does: the workspace's rule or the
 * account's approval level, as the gate applies them. Until it loads, or if it
 * cannot, every such tool reads as Ask, which never overstates what runs.
 */
function useUnsavedLevels(
  connectorId: string,
  toolNames: readonly string[],
  enabled: boolean,
): ConnectorToolUnsavedLevelsResponse | null {
  const [levels, setLevels] = useState<ConnectorToolUnsavedLevelsResponse | null>(null);
  const path =
    enabled && toolNames.length > 0 ? connectorToolUnsavedLevelsPath(connectorId, toolNames) : null;
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    fetch(path, { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) =>
        response.ok
          ? ConnectorToolUnsavedLevelsResponseSchema.safeParse(await response.json())
          : null,
      )
      .then((parsed) => {
        if (!cancelled && parsed?.success) setLevels(parsed.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [path]);
  return levels;
}

interface ToolRowProps {
  connectorId: string;
  toolName: string;
  critical: boolean;
  unsaved: PermissionLevel;
  category?: ConnectorToolCategory;
}

function ToolRow({ connectorId, toolName, critical, unsaved, category }: ToolRowProps) {
  const setToolPermission = useToolPermissionsStore((s) => s.setToolPermission);
  const current = useToolPermissionsStore(
    (s) =>
      s.permissions[connectorId]?.[toolName] ??
      (category ? s.permissions[connectorId]?.[connectorCategoryToolName(category)] : undefined) ??
      unsaved,
  );
  const saving = useToolPermissionsStore((s) => s.saving[connectorId]?.includes(toolName) ?? false);
  const shown = shownLevel(current, critical);

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2.5">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm text-foreground">{toolName}</span>
        {critical ? (
          <span className="text-xs text-muted-foreground">{CRITICAL_ALWAYS_ASKS_COPY}</span>
        ) : null}
      </span>
      <div
        className="flex items-center gap-1"
        role="group"
        aria-label={`Permission for ${toolName}`}
        aria-busy={saving}
      >
        {saving ? <Spinner size="sm" className="h-3 w-3" aria-label={SAVING_LABEL} /> : null}
        {PERMISSION_LEVELS.map(({ level, label, icon, activeClass }) => {
          const refused = critical && level === 'allow';
          return (
            <button
              key={level}
              type="button"
              onClick={() => setToolPermission(connectorId, toolName, level)}
              aria-pressed={shown === level}
              disabled={refused}
              title={refused ? CRITICAL_ALLOW_REASON : label}
              className={cn(
                'flex h-7 min-w-7 items-center justify-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors duration-quick disabled:cursor-not-allowed disabled:opacity-50',
                shown === level ? activeClass : INACTIVE_CLASS,
              )}
            >
              {icon}
              <span className="hidden sm:inline">{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface ToolCategory {
  id: ConnectorToolCategory;
  label: string;
  tools: readonly string[];
}

function CategoryRow({
  connectorId,
  category,
  criticalTools,
  unsavedFor,
}: {
  connectorId: string;
  category: ToolCategory;
  criticalTools: ReadonlySet<string>;
  unsavedFor: (toolName: string) => PermissionLevel;
}) {
  const setToolsPermission = useToolPermissionsStore((s) => s.setToolsPermission);
  const permissions = useToolPermissionsStore((s) => s.permissions[connectorId]);
  const groupLevel = permissions?.[connectorCategoryToolName(category.id)];
  const levels = category.tools.map((name) =>
    shownLevel(permissions?.[name] ?? groupLevel ?? unsavedFor(name), criticalTools.has(name)),
  );
  const shared = levels.every((level) => level === levels[0]) ? levels[0] : null;
  const toolsFor = (level: PermissionLevel) =>
    level === 'allow' ? category.tools.filter((name) => !criticalTools.has(name)) : category.tools;

  return (
    <div className="flex items-center justify-between gap-3 px-1 pt-2">
      <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground">
        {category.label} ({category.tools.length})
      </span>
      <div
        className="flex items-center gap-1"
        role="group"
        aria-label={`Permission for all ${category.label.toLowerCase()}`}
      >
        {PERMISSION_LEVELS.map(({ level, label, icon, activeClass }) => (
          <button
            key={level}
            type="button"
            onClick={() => setToolsPermission(connectorId, toolsFor(level), level, category.id)}
            aria-pressed={shared === level}
            aria-label={`${label} all ${category.label.toLowerCase()}`}
            title={`${label} all ${category.label.toLowerCase()}`}
            className={cn(
              'flex h-7 min-w-7 items-center justify-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors duration-quick',
              shared === level ? activeClass : INACTIVE_CLASS,
            )}
          >
            {icon}
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function PermissionLegend() {
  return (
    <div className="flex flex-wrap gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2">
      {PERMISSION_LEVELS.map(({ level, label, description, icon, activeClass }) => (
        <div key={level} className="flex items-center gap-1.5">
          <span
            className={cn(
              'flex h-5 w-5 items-center justify-center rounded-compact border text-caption',
              activeClass,
            )}
          >
            {icon}
          </span>
          <span className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{label}</span>
            {' - '}
            {description}
          </span>
        </div>
      ))}
    </div>
  );
}

function PanelFrame({
  inline,
  open,
  onOpenChange,
  children,
}: Pick<ToolPermissionsPanelProps, 'inline' | 'open' | 'onOpenChange'> & {
  children: React.ReactNode;
}) {
  if (inline) return <>{children}</>;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {children}
    </Dialog>
  );
}

function PanelSurface({
  inline,
  connector,
  children,
}: {
  inline?: boolean;
  connector: ConnectorInfo;
  children: React.ReactNode;
}) {
  if (inline) return <>{children}</>;
  return (
    <DialogContent className="border-border bg-popover sm:max-w-lg">
      <DialogHeader>
        <div className="flex items-center gap-3">
          <OfficialConnectorLogo connector={connector} className="h-9 w-9 rounded-lg" />
          <div>
            <DialogTitle className="text-base font-semibold text-foreground">
              {connector.name} - {TITLE_SUFFIX}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {PANEL_DESCRIPTION}
            </DialogDescription>
          </div>
        </div>
      </DialogHeader>
      {children}
    </DialogContent>
  );
}

export function ToolPermissionsPanel({
  connector,
  open,
  onOpenChange,
  inline,
  onReconnect,
  grantRevision,
}: ToolPermissionsPanelProps) {
  const resetConnectorPermissions = useToolPermissionsStore((s) => s.resetConnectorPermissions);
  const { confirm, dialog } = useConfirmAction();
  const { catalog, loading, error, needsUpdate, retry } = useConnectorCapabilities(
    connector?.id ?? null,
    open && connector !== null,
    grantRevision,
  );
  const permissionConnectorId = catalog?.connectorId ?? connector?.id ?? '';
  const saveError = useToolPermissionsStore((s) => s.saveError[permissionConnectorId] ?? null);
  const runnableTools =
    catalog?.tools.filter((tool) => connectorToolAvailability(tool) === 'available') ?? [];
  const tools: readonly string[] = connector
    ? catalog
      ? runnableTools.map((tool) => tool.name)
      : getDeclaredConnectorActions(connector.id)
    : [];
  const unsavedLevels = useUnsavedLevels(
    permissionConnectorId,
    tools,
    open && connector !== null && !loading,
  );
  const unsavedFor = (toolName: string): PermissionLevel =>
    unsavedConnectorToolLevel(unsavedLevels, permissionConnectorId, toolName);

  if (!connector) return null;

  const criticalTools: ReadonlySet<string> = new Set(
    runnableTools.filter((tool) => tool.riskTier === 'critical').map((tool) => tool.name),
  );
  const categories: readonly ToolCategory[] = catalog
    ? [
        {
          id: 'read_only' as const,
          label: READ_ONLY_CATEGORY,
          tools: runnableTools.filter((tool) => tool.readOnly).map((tool) => tool.name),
        },
        {
          id: 'write' as const,
          label: WRITE_CATEGORY,
          tools: runnableTools.filter((tool) => !tool.readOnly).map((tool) => tool.name),
        },
      ].filter((category) => category.tools.length > 0)
    : [];
  const withheld = catalog !== null && hasWithheldTools(catalog.tools);
  const discovering = loading && tools.length === 0;
  const discoveryFailed = error !== null && tools.length === 0;

  return (
    <>
      <PanelFrame inline={inline} open={open} onOpenChange={onOpenChange}>
        <PanelSurface inline={inline} connector={connector}>
          <div className="space-y-3">
            <PermissionLegend />

            {saveError ? (
              <p
                role="alert"
                className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs text-danger-text"
              >
                {saveError}
              </p>
            ) : null}

            {discovering ? (
              <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-muted/50 px-4 py-6 text-sm text-muted-foreground">
                <Spinner size="sm" aria-label={DISCOVERING_COPY} />
                {DISCOVERING_COPY}
              </div>
            ) : discoveryFailed && needsUpdate ? (
              <div className="rounded-lg border border-border bg-muted/50 px-4 py-5 text-center">
                <p className="text-sm text-muted-foreground">{CONNECTOR_NEEDS_UPDATE_COPY}</p>
              </div>
            ) : discoveryFailed ? (
              <div className="rounded-lg border border-border bg-muted/50 px-4 py-5 text-center">
                <p className="text-sm text-muted-foreground">{DISCOVERY_FAILED_COPY}</p>
                <button
                  type="button"
                  onClick={retry}
                  className="mt-2 inline-flex min-h-6 items-center px-1 text-xs font-medium underline"
                >
                  {RETRY_LABEL}
                </button>
              </div>
            ) : tools.length > 0 ? (
              <div className={cn('space-y-1.5 pe-0.5', !inline && 'max-h-80 overflow-y-auto')}>
                {error && needsUpdate ? (
                  <div className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                    {CONNECTOR_NEEDS_UPDATE_COPY}
                  </div>
                ) : error ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                    <span>{DISCOVERY_DEGRADED_COPY}</span>
                    <button
                      type="button"
                      onClick={retry}
                      className="inline-flex min-h-6 items-center px-1 font-medium underline"
                    >
                      {RETRY_LABEL}
                    </button>
                  </div>
                ) : null}
                {categories.length > 0
                  ? categories.map((category) => (
                      <div key={category.label} className="space-y-1.5">
                        <CategoryRow
                          connectorId={permissionConnectorId}
                          category={category}
                          criticalTools={criticalTools}
                          unsavedFor={unsavedFor}
                        />
                        {category.tools.map((toolName) => (
                          <ToolRow
                            key={toolName}
                            connectorId={permissionConnectorId}
                            toolName={toolName}
                            critical={criticalTools.has(toolName)}
                            unsaved={unsavedFor(toolName)}
                            category={category.id}
                          />
                        ))}
                      </div>
                    ))
                  : tools.map((toolName) => (
                      <ToolRow
                        key={toolName}
                        connectorId={permissionConnectorId}
                        toolName={toolName}
                        critical={criticalTools.has(toolName)}
                        unsaved={unsavedFor(toolName)}
                      />
                    ))}
              </div>
            ) : withheld ? null : (
              <div className="rounded-lg border border-border bg-muted/50 px-4 py-6">
                <p className="text-xs text-muted-foreground">
                  {describeConnectorActions(connector.id)}
                </p>
              </div>
            )}

            {catalog && !discovering && !discoveryFailed ? (
              <WithheldConnectorTools
                connectorName={connector.name}
                tools={catalog.tools}
                onReconnect={onReconnect}
              />
            ) : null}

            <div className="border-t border-border pt-3">
              <ConnectorCallLog connectorId={permissionConnectorId} />
            </div>

            <div className="flex justify-end border-t border-border pt-2">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={() =>
                  confirm({
                    title: RESET_CONFIRM_TITLE,
                    description: resetConfirmDescription(connector.name),
                    confirmLabel: RESET_CONFIRM_LABEL,
                    onConfirm: () => resetConnectorPermissions(permissionConnectorId),
                  })
                }
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                {RESET_LABEL}
              </Button>
            </div>
          </div>
        </PanelSurface>
      </PanelFrame>
      {dialog}
    </>
  );
}
