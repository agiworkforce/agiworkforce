'use client';

import { Lock, Search } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Button,
  SearchInput,
  Spinner,
  isDirectoryActionConfirmation,
  isDirectoryActionNotice,
  useConfirmAction,
} from '@agiworkforce/ui';
import type { DirectoryAdapter, DirectorySectionKey } from '@agiworkforce/ui';
import { featureDefinition, featureMaturityLabel } from '@agiworkforce/types';
import { toUserMessage } from '@/lib/user-error-message';
import type { PluginsFilter } from '@/features/settings/lib/web-settings-sections';
import { usePluginsSections } from '../hooks/usePluginsSections';
import {
  buildPluginsRows,
  filterPluginsRows,
  groupPluginsRows,
  type PluginsRow,
} from '../lib/plugins-pane-model';
import {
  PLUGINS_EMPTY_COPY,
  PLUGINS_GROUP_HEADINGS,
  PLUGINS_KIND_FAILED_COPY,
  PLUGINS_LOADING_LABEL,
  PLUGINS_NO_MATCH_COPY,
  PLUGINS_RETRY_LABEL,
  PLUGINS_SEARCH_LABEL,
  PLUGINS_SEARCH_PLACEHOLDER,
  PLUGINS_SHOW_MORE_PREFIX,
  PLUGINS_SHOW_MORE_SUFFIX,
} from '../plugins-pane-copy';
import { PluginRow, type PluginRowHandlers } from './PluginRow';
import { PluginsFilterControl } from './PluginsFilterControl';

const INACTIVE_PAGE_SIZE = 25;
const CANCEL_LABEL = 'Cancel';
const PLUGINS_FEATURE_ID = 'plugins';

type Gates = Partial<Record<DirectorySectionKey, ReactNode>>;

function pluginMaturityLabel(): string | null {
  const definition = featureDefinition(PLUGINS_FEATURE_ID);
  return definition ? featureMaturityLabel(definition.maturity) : null;
}

export function PluginsList({
  adapter,
  filter,
  onFilterChange,
  gates,
  onOpenEntry,
  notice,
  lockActions,
}: {
  adapter: DirectoryAdapter;
  filter: PluginsFilter;
  onFilterChange: (filter: PluginsFilter) => void;
  gates: Gates;
  onOpenEntry: (section: DirectorySectionKey, id: string) => void;
  notice?: ReactNode;
  /** What a kind's closed-section notice offers, such as Upgrade. */
  lockActions?: Gates;
}) {
  const gated = useMemo(
    () => ({
      skills: gates.skills !== undefined,
      connectors: gates.connectors !== undefined,
      plugins: gates.plugins !== undefined,
    }),
    [gates],
  );
  usePluginsSections(adapter, gated);

  const [query, setQuery] = useState('');
  const [inactiveShown, setInactiveShown] = useState(INACTIVE_PAGE_SIZE);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Readonly<Record<string, string>>>({});
  const [rowNotices, setRowNotices] = useState<Readonly<Record<string, string>>>({});
  const { confirm, dialog } = useConfirmAction();

  const rows = useMemo(
    () =>
      buildPluginsRows(
        { skills: adapter.skills, connectors: adapter.connectors, plugins: adapter.plugins },
        { gated, pluginMaturityLabel: pluginMaturityLabel() },
      ),
    [adapter.skills, adapter.connectors, adapter.plugins, gated],
  );
  const visible = useMemo(() => filterPluginsRows(rows, filter, query), [rows, filter, query]);
  const groups = useMemo(() => groupPluginsRows(visible), [visible]);

  const setRowError = useCallback((key: string, message: string | null) => {
    setRowErrors((previous) => {
      const next = { ...previous };
      if (message === null) delete next[key];
      else next[key] = message;
      return next;
    });
  }, []);

  const setRowNotice = useCallback((key: string, message: string | null) => {
    setRowNotices((previous) => {
      const next = { ...previous };
      if (message === null) delete next[key];
      else next[key] = message;
      return next;
    });
  }, []);

  const run = useCallback(
    async (row: PluginsRow, work: () => Promise<string | void> | string | void): Promise<void> => {
      setBusyKey(row.key);
      setRowError(row.key, null);
      setRowNotice(row.key, null);
      try {
        const notice = await work();
        if (notice) setRowNotice(row.key, notice);
      } catch (caught: unknown) {
        if (isDirectoryActionConfirmation(caught)) {
          confirm({
            title: caught.title,
            description: caught.message,
            confirmLabel: caught.confirmLabel,
            cancelLabel: CANCEL_LABEL,
            destructive: true,
            onConfirm: () => run(row, caught.run),
          });
        } else if (isDirectoryActionNotice(caught)) {
          setRowNotice(row.key, toUserMessage(caught, PLUGINS_KIND_FAILED_COPY[row.section]));
        } else {
          setRowError(row.key, toUserMessage(caught, PLUGINS_KIND_FAILED_COPY[row.section]));
        }
      } finally {
        setBusyKey(null);
      }
    },
    [confirm, setRowError, setRowNotice],
  );

  const handlers = useMemo<PluginRowHandlers>(
    () => ({
      onOpen: (row) => onOpenEntry(row.section, row.id),
      onPrimary: (row) => {
        if (row.entry.connectableMode === 'api-key-form' && adapter.requestCredentials) {
          adapter.requestCredentials(row.section, row.id);
          onOpenEntry(row.section, row.id);
          return;
        }
        if (row.entry.installNotice) {
          onOpenEntry(row.section, row.id);
          return;
        }
        if (!adapter.install) {
          onOpenEntry(row.section, row.id);
          return;
        }
        const install = adapter.install;
        void run(row, () => install(row.section, row.id));
      },
      onSwitch: (row, checked) => {
        const change =
          row.section === 'skills' ? adapter.setSkillEnabled : adapter.setPluginEnabled;
        if (!change) return;
        void run(row, () => change(row.id, checked));
      },
      ...(adapter.trySkillInChat
        ? { onTryInChat: (row: PluginsRow) => adapter.trySkillInChat?.(row.id) }
        : {}),
      ...(adapter.openSettings
        ? { onEdit: (row: PluginsRow) => void adapter.openSettings?.(row.section, row.id) }
        : {}),
      ...(adapter.deleteEntry
        ? {
            onDelete: (row: PluginsRow) =>
              void run(row, () => adapter.deleteEntry?.(row.section, row.id)),
          }
        : {}),
    }),
    [adapter, onOpenEntry, run],
  );

  const shownKinds: DirectorySectionKey[] =
    filter === 'all' ? ['connectors', 'skills', 'plugins'] : [filter];
  const failures = shownKinds.filter(
    (kind) => gates[kind] === undefined && Boolean(adapter[kind]?.error),
  );
  const lockedKinds = shownKinds.filter(
    (kind) => gates[kind] === undefined && adapter[kind]?.locked !== undefined,
  );
  const notices = shownKinds.filter(
    (kind) => gates[kind] === undefined && Boolean(adapter[kind]?.notice),
  );
  const stillLoading =
    visible.length === 0 &&
    shownKinds.some((kind) => gates[kind] === undefined && adapter[kind]?.loading === true);
  const gateNotices = shownKinds.filter((kind) => gates[kind] !== undefined);

  const inactive = groups.inactive.slice(0, inactiveShown);
  const hidden = groups.inactive.length - inactive.length;

  const renderGroup = (heading: string, items: readonly PluginsRow[], id: string) =>
    items.length === 0 ? null : (
      <section key={id} aria-labelledby={`plugins-group-${id}`} className="flex flex-col">
        <h3
          id={`plugins-group-${id}`}
          className="pb-1 pt-4 text-sm font-medium text-muted-foreground"
        >
          {heading}
        </h3>
        <ul className="divide-y divide-border">
          {items.map((row) => (
            <PluginRow
              key={row.key}
              row={row}
              busy={busyKey === row.key}
              error={rowErrors[row.key] ?? null}
              notice={rowNotices[row.key] ?? null}
              handlers={handlers}
            />
          ))}
        </ul>
      </section>
    );

  return (
    <div className="flex flex-col gap-3">
      {dialog}
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          aria-label={PLUGINS_SEARCH_LABEL}
          placeholder={PLUGINS_SEARCH_PLACEHOLDER}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setInactiveShown(INACTIVE_PAGE_SIZE);
          }}
          containerClassName="min-w-48 flex-1"
        />
        <PluginsFilterControl value={filter} onChange={onFilterChange} />
      </div>
      {notice}
      {gateNotices.map((kind) => (
        <div key={kind} data-testid={`plugins-gate-${kind}`}>
          {gates[kind]}
        </div>
      ))}
      {failures.map((kind) => (
        <div
          key={kind}
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-foreground"
        >
          <p>{adapter[kind]?.error ?? PLUGINS_KIND_FAILED_COPY[kind]}</p>
          {adapter[kind]?.retry ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void adapter[kind]?.retry?.()}
            >
              {PLUGINS_RETRY_LABEL}
            </Button>
          ) : null}
        </div>
      ))}
      {lockedKinds.map((kind) => (
        <div
          key={kind}
          data-testid="directory-locked-notice"
          className="flex items-start gap-3 rounded-xl border border-border bg-muted p-4"
        >
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-foreground" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">{adapter[kind]?.locked?.label}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">{adapter[kind]?.locked?.message}</p>
          </div>
          {lockActions?.[kind]}
        </div>
      ))}
      {notices.map((kind) => (
        <div
          key={kind}
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground"
        >
          <p>{adapter[kind]?.notice}</p>
          {adapter[kind]?.noticeRetry ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void adapter[kind]?.noticeRetry?.()}
            >
              {PLUGINS_RETRY_LABEL}
            </Button>
          ) : null}
        </div>
      ))}
      {stillLoading ? (
        <div className="flex justify-center py-12">
          <Spinner aria-label={PLUGINS_LOADING_LABEL} />
        </div>
      ) : null}
      {renderGroup(PLUGINS_GROUP_HEADINGS.attention, groups.attention, 'attention')}
      {renderGroup(PLUGINS_GROUP_HEADINGS.active, groups.active, 'active')}
      {renderGroup(PLUGINS_GROUP_HEADINGS.inactive, inactive, 'inactive')}
      {hidden > 0 ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => setInactiveShown((count) => count + INACTIVE_PAGE_SIZE)}
        >
          {`${PLUGINS_SHOW_MORE_PREFIX} ${hidden} ${PLUGINS_SHOW_MORE_SUFFIX}`}
        </Button>
      ) : null}
      {!stillLoading &&
      visible.length === 0 &&
      failures.length === 0 &&
      gateNotices.length === 0 ? (
        <p role="status" className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Search aria-hidden className="size-4 shrink-0" />
          {query.trim() === '' ? PLUGINS_EMPTY_COPY : PLUGINS_NO_MATCH_COPY}
        </p>
      ) : null}
    </div>
  );
}
