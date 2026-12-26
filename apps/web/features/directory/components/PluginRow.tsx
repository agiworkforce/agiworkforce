'use client';

import { BadgeCheck, ChevronDown, MoreHorizontal } from 'lucide-react';
import { useId, useState } from 'react';
import { Button, Menu, MenuItem, Spinner, Switch } from '@agiworkforce/ui';
import type { PluginsRow } from '../lib/plugins-pane-model';
import {
  PLUGINS_META_SEPARATOR,
  PLUGINS_ROW_INCLUDED_CONNECTORS,
  PLUGINS_ROW_INCLUDED_LABEL,
  PLUGINS_ROW_INCLUDED_SKILLS,
  PLUGINS_ROW_MENU_LABEL,
  PLUGINS_ROW_OPEN_DETAILS,
  PLUGINS_ROW_SWITCH_PREFIX,
  PLUGINS_ROW_TRY_IN_CHAT,
  PLUGINS_ROW_EDIT_SKILL,
  PLUGINS_ROW_DELETE_PLUGIN,
} from '../plugins-pane-copy';
import { PluginEntryIcon } from './PluginEntryIcon';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';
const ICON_BUTTON = `inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:size-11 ${FOCUS_RING}`;

export interface PluginRowHandlers {
  onOpen: (row: PluginsRow) => void;
  onPrimary: (row: PluginsRow) => void;
  onSwitch: (row: PluginsRow, checked: boolean) => void;
  onTryInChat?: (row: PluginsRow) => void;
  onEdit?: (row: PluginsRow) => void;
  onDelete?: (row: PluginsRow) => void;
}

function Meta({ row }: { row: PluginsRow }) {
  return (
    <p className="truncate text-sm text-muted-foreground">
      {[row.kindLabel, row.publisher].filter(Boolean).join(PLUGINS_META_SEPARATOR)}
    </p>
  );
}

function Included({ row }: { row: PluginsRow }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  if (row.bundledSkills.length === 0 && row.bundledConnectorStates.length === 0) return null;
  return (
    <div className="ps-11">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex min-h-8 items-center gap-1 rounded-md text-sm text-muted-foreground hover:text-foreground pointer-coarse:min-h-11 ${FOCUS_RING}`}
      >
        <ChevronDown
          aria-hidden
          className={`size-4 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
        {PLUGINS_ROW_INCLUDED_LABEL}
      </button>
      <div id={panelId} hidden={!open} className="flex flex-col gap-1 pb-1 text-sm text-foreground">
        {row.bundledSkills.length > 0 ? (
          <p>
            <span className="text-muted-foreground">{PLUGINS_ROW_INCLUDED_SKILLS}: </span>
            {row.bundledSkills.join(', ')}
          </p>
        ) : null}
        {row.bundledConnectorStates.length > 0 ? (
          <p>
            <span className="text-muted-foreground">{PLUGINS_ROW_INCLUDED_CONNECTORS}: </span>
            {row.bundledConnectorStates.map((connector, index) => (
              <span key={connector.id}>
                {index > 0 ? ', ' : null}
                <span>{connector.name}</span>
                {connector.state ? (
                  <span className="text-muted-foreground"> ({connector.state})</span>
                ) : null}
              </span>
            ))}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function PluginRow({
  row,
  busy,
  error,
  notice,
  handlers,
}: {
  row: PluginsRow;
  busy: boolean;
  error: string | null;
  /** What an action answered instead of doing, such as a locked section's reason. */
  notice: string | null;
  handlers: PluginRowHandlers;
}) {
  const verified = row.entry.badges?.includes('verified') === true;
  const message = error ?? row.error;
  return (
    <li data-testid="plugins-row" data-row-key={row.key} className="flex flex-col gap-1 py-3">
      <div className="flex items-center gap-3">
        <PluginEntryIcon section={row.section} entry={row.entry} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => handlers.onOpen(row)}
              className={`min-w-0 truncate rounded-sm text-start text-sm font-medium text-foreground hover:underline ${FOCUS_RING}`}
            >
              {row.name}
            </button>
            {verified ? (
              <BadgeCheck
                role="img"
                aria-label="Verified"
                className="size-4 shrink-0 text-muted-foreground"
              />
            ) : null}
            {row.statusChip ? (
              <span className="shrink-0 rounded-compact bg-muted px-2 py-0.5 text-sm text-muted-foreground">
                {row.statusChip}
              </span>
            ) : null}
          </div>
          <Meta row={row} />
        </div>
        {busy ? <Spinner aria-label="Working" /> : null}
        {row.action.type === 'connect' ||
        row.action.type === 'reconnect' ||
        row.action.type === 'add' ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            aria-label={`${row.action.label} ${row.name}`}
            onClick={() => handlers.onPrimary(row)}
          >
            {row.action.label}
          </Button>
        ) : null}
        {row.action.type === 'switch' ? (
          <Switch
            checked={row.action.checked}
            disabled={busy || row.action.locked}
            aria-label={`${PLUGINS_ROW_SWITCH_PREFIX} ${row.name}`}
            onCheckedChange={(checked) => handlers.onSwitch(row, checked)}
          />
        ) : null}
        {row.action.type === 'status' ? (
          <span className="shrink-0 text-sm text-muted-foreground">{row.action.label}</span>
        ) : null}
        <Menu
          align="end"
          portalled={false}
          menuClassName="w-48"
          trigger={({ toggle }) => (
            <button
              type="button"
              onClick={toggle}
              aria-label={`${PLUGINS_ROW_MENU_LABEL} ${row.name}`}
              className={ICON_BUTTON}
            >
              <MoreHorizontal aria-hidden className="size-4" />
            </button>
          )}
        >
          {({ close }) => (
            <>
              <MenuItem close={close} onSelect={() => handlers.onOpen(row)}>
                {PLUGINS_ROW_OPEN_DETAILS}
              </MenuItem>
              {row.section === 'skills' && row.group === 'active' && handlers.onTryInChat ? (
                <MenuItem close={close} onSelect={() => handlers.onTryInChat?.(row)}>
                  {PLUGINS_ROW_TRY_IN_CHAT}
                </MenuItem>
              ) : null}
              {row.section === 'skills' && row.entry.editable === true && handlers.onEdit ? (
                <MenuItem close={close} onSelect={() => handlers.onEdit?.(row)}>
                  {PLUGINS_ROW_EDIT_SKILL}
                </MenuItem>
              ) : null}
              {row.section === 'plugins' && row.entry.deletable === true && handlers.onDelete ? (
                <MenuItem close={close} onSelect={() => handlers.onDelete?.(row)}>
                  {PLUGINS_ROW_DELETE_PLUGIN}
                </MenuItem>
              ) : null}
            </>
          )}
        </Menu>
      </div>
      {message ? (
        <p role="alert" className="ps-11 text-sm text-danger">
          {message}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="ps-11 text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}
      <Included row={row} />
    </li>
  );
}
