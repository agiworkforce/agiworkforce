import * as vscode from 'vscode';
import { normalizeModelId } from '@agiworkforce/types';
import { turnFailureOffer } from '../sidebar-webview/errorPresentation';
import {
  isAutoPickerModelId,
  localModelPickerRows,
  ON_DEVICE_GROUP_LABEL,
  type GroupedQuickPickItem,
  type LocalPickerModel,
} from './modelConstants';

export type ModelTrustMode = 'local' | 'byok' | 'managed' | 'unknown';

export interface HostModelUnreachable {
  code: string;
  action:
    'sign_in_provider' | 'sign_in_account' | 'upgrade_plan' | 'open_settings' | 'retry' | 'none';
  provider?: string;
}

export interface HostModel {
  id: string;
  provider: string;
  reachable: boolean;
  unreachable?: HostModelUnreachable;
  trustMode: ModelTrustMode;
}

export interface ReachableQuickPickItem extends GroupedQuickPickItem {
  unreachable?: HostModelUnreachable;
  refusedBoundary?: ModelTrustMode;
}

export const UNREACHABLE_SECTION_LABEL = 'Needs setup on this machine';

const PRIVACY_ALLOWS: Readonly<Record<string, readonly ModelTrustMode[]>> = Object.freeze({
  local: ['local'],
  byok: ['local', 'byok'],
  managed: ['local', 'byok', 'managed'],
});

export function offerLabel(unreachable: HostModelUnreachable): string | undefined {
  return turnFailureOffer(unreachable)?.label;
}

function boundaryRefusal(
  trustMode: ModelTrustMode,
  privacyMode: string | undefined,
): ModelTrustMode | undefined {
  if (privacyMode === undefined) return undefined;
  const allowed = PRIVACY_ALLOWS[privacyMode];
  if (allowed === undefined) return undefined;
  return allowed.includes(trustMode) ? undefined : trustMode;
}

function separator(label: string): ReachableQuickPickItem {
  return { label, kind: vscode.QuickPickItemKind.Separator };
}

export function buildReachabilityQuickPickItems(input: {
  items: readonly GroupedQuickPickItem[];
  hostModels?: readonly HostModel[];
  privacyMode?: string;
}): ReachableQuickPickItem[] {
  const { items, hostModels, privacyMode } = input;
  if (hostModels === undefined || hostModels.length === 0) return [...items];

  const byId = new Map<string, HostModel>();
  for (const model of hostModels) {
    const id = normalizeModelId(model.id) ?? model.id;
    if (!byId.has(id)) byId.set(id, model);
  }

  const reachable: ReachableQuickPickItem[] = [];
  const unreachable: ReachableQuickPickItem[] = [];

  for (const item of items) {
    if (item.kind === vscode.QuickPickItemKind.Separator) {
      // A group whose rows all moved to the setup section leaves its header
      // behind. The later header labels the rows that follow it, so it wins.
      if (reachable.at(-1)?.kind === vscode.QuickPickItemKind.Separator) reachable.pop();
      reachable.push({ ...item });
      continue;
    }
    const host = item.modelId === undefined ? undefined : byId.get(item.modelId);
    if (host !== undefined && !host.reachable && host.unreachable !== undefined) {
      const label = offerLabel(host.unreachable);
      unreachable.push({
        ...item,
        ...(label === undefined ? {} : { description: label }),
        unreachable: host.unreachable,
      });
      continue;
    }
    const refused = host === undefined ? undefined : boundaryRefusal(host.trustMode, privacyMode);
    reachable.push({
      ...item,
      ...(refused === undefined ? {} : { refusedBoundary: refused }),
    });
  }

  while (reachable.at(-1)?.kind === vscode.QuickPickItemKind.Separator) reachable.pop();
  if (unreachable.length === 0) return reachable;
  return [...reachable, separator(UNREACHABLE_SECTION_LABEL), ...unreachable];
}

/** Puts the on-device models after the Auto rows, as the composer's pill does. */
export function withOnDeviceModels(
  items: readonly ReachableQuickPickItem[],
  localModels: readonly LocalPickerModel[],
): ReachableQuickPickItem[] {
  if (localModels.length === 0) return [...items];
  const rows: ReachableQuickPickItem[] = [
    { label: ON_DEVICE_GROUP_LABEL, kind: vscode.QuickPickItemKind.Separator },
    ...localModelPickerRows(localModels).map((row) => ({
      label: `$(home) ${row.label}`,
      description: row.description,
      modelId: row.id,
    })),
  ];
  const autoEnd = items.findIndex(
    (item, index) =>
      index > 0 &&
      item.kind === vscode.QuickPickItemKind.Separator &&
      items[index - 1]?.modelId !== undefined &&
      isAutoPickerModelId(items[index - 1]?.modelId ?? ''),
  );
  if (autoEnd < 0) return [...rows, ...items];
  return [...items.slice(0, autoEnd), ...rows, ...items.slice(autoEnd)];
}
