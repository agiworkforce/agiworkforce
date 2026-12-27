'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import {
  COUNCIL_LIMITS,
  type CouncilConfig,
  type CouncilPreset,
  type CouncilStarter,
} from '@agiworkforce/cloud-contracts';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  useConfirmAction,
  useUiTranslation,
} from '@agiworkforce/ui';
import { MoreHorizontal } from '@agiworkforce/icons';

import { toUserMessage } from '@/lib/user-error-message';

import { councilApi, type CouncilApi } from '../lib/council-client';
import { isUsableConfig, sameConfig } from '../lib/council-config';
import { starterName } from '../lib/council-copy';
import { textDirection } from '../lib/text-direction';

/** Where the configuration on screen was taken from. */
export type CouncilSource =
  { kind: 'default' } | { kind: 'starter'; id: string } | { kind: 'preset'; id: string };

const DEFAULT_VALUE = 'default';

function sourceValue(source: CouncilSource): string {
  return source.kind === 'default' ? DEFAULT_VALUE : `${source.kind}:${source.id}`;
}

type Naming = { purpose: 'save' | 'rename' | 'duplicate'; name: string };

export interface CouncilPresetBarProps {
  config: CouncilConfig;
  source: CouncilSource;
  /** The source's own configuration, held to this account's bounds. */
  sourceConfig: CouncilConfig;
  starters: readonly CouncilStarter[];
  presets: readonly CouncilPreset[];
  onPick: (source: CouncilSource) => void;
  onPresets: (update: (presets: CouncilPreset[]) => CouncilPreset[]) => void;
  onSource: (source: CouncilSource) => void;
  api?: CouncilApi;
}

/** Starts from a ready-made or saved council, and keeps the person's own. */
export function CouncilPresetBar({
  config,
  source,
  sourceConfig,
  starters,
  presets,
  onPick,
  onPresets,
  onSource,
  api = councilApi,
}: CouncilPresetBarProps) {
  const { t } = useUiTranslation('chat');
  const { confirm, dialog } = useConfirmAction();
  const [naming, setNaming] = useState<Naming | null>(null);
  const [busy, setBusy] = useState(false);
  const saved =
    source.kind === 'preset' ? (presets.find((preset) => preset.id === source.id) ?? null) : null;
  const edited = !sameConfig(config, sourceConfig);
  const savable = isUsableConfig(config) && !busy;

  const run = async (work: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    try {
      await work();
      return true;
    } catch (error) {
      toast.error(
        toUserMessage(error, t('council.preset.failed', 'Your councils could not be changed.')),
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  const update = (preset: CouncilPreset) =>
    onPresets((current) => current.map((entry) => (entry.id === preset.id ? preset : entry)));

  const saveChanges = (preset: CouncilPreset) =>
    run(async () => update(await api.updatePreset(preset.id, { name: preset.name, config })));

  const submitName = async () => {
    const name = naming?.name.trim();
    if (!naming || !name) return;
    const done = await run(async () => {
      if (naming.purpose === 'rename' && saved) {
        update(await api.updatePreset(saved.id, { name, config: saved.config }));
        return;
      }
      const created = await api.savePreset({ name, config });
      onPresets((current) => [created, ...current]);
      onSource({ kind: 'preset', id: created.id });
    });
    if (done) setNaming(null);
  };

  const requestDelete = (preset: CouncilPreset) =>
    confirm({
      title: t('council.preset.deleteTitle', 'Delete “{{name}}”?', { name: preset.name }),
      description: t(
        'council.preset.deleteDetail',
        'This saved council is removed and cannot be recovered. Councils that already ran keep their answers.',
      ),
      confirmLabel: t('council.preset.delete', 'Delete'),
      cancelLabel: t('council.cancel', 'Cancel'),
      onConfirm: () =>
        run(async () => {
          await api.deletePreset(preset.id);
          onPresets((current) => current.filter((entry) => entry.id !== preset.id));
          onPick({ kind: 'default' });
        }),
    });

  /** Another council replaces what was changed here, which is asked about when it was not saved. */
  const pick = (next: CouncilSource) => {
    setNaming(null);
    if (!edited) {
      onPick(next);
      return;
    }
    confirm({
      title: t('council.preset.replaceTitle', 'Replace your changes?'),
      description: t(
        'council.preset.replaceDetail',
        'What you changed here was not saved, and cannot be brought back.',
      ),
      confirmLabel: t('council.preset.replace', 'Replace'),
      cancelLabel: t('council.cancel', 'Cancel'),
      onConfirm: () => onPick(next),
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Select
          dir={textDirection()}
          value={sourceValue(source)}
          onValueChange={(value) => {
            const [kind, id] = value.split(/:(.+)/);
            if (kind === 'starter' && id) pick({ kind, id });
            else if (kind === 'preset' && id) pick({ kind, id });
            else pick({ kind: 'default' });
          }}
        >
          <SelectTrigger
            aria-label={t('council.preset.start', 'Start from')}
            className="h-9 min-w-0 flex-1 pointer-coarse:min-h-11"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={DEFAULT_VALUE}>
              {t('council.setup.default', 'Default Council')}
            </SelectItem>
            <SelectGroup>
              <SelectLabel>{t('council.preset.starters', 'Ready-made')}</SelectLabel>
              {starters.map((starter) => (
                <SelectItem key={starter.id} value={`starter:${starter.id}`}>
                  {starterName(t, starter.id, starter.name)}
                </SelectItem>
              ))}
            </SelectGroup>
            {presets.length > 0 ? (
              <SelectGroup>
                <SelectLabel>{t('council.preset.saved', 'Saved')}</SelectLabel>
                {presets.map((preset) => (
                  <SelectItem key={preset.id} value={`preset:${preset.id}`}>
                    {preset.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            ) : null}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!savable || (saved !== null && !edited)}
          onClick={() =>
            saved ? void saveChanges(saved) : setNaming({ purpose: 'save', name: '' })
          }
          className="pointer-coarse:min-h-11"
        >
          {saved ? t('council.preset.save', 'Save') : t('council.preset.saveAs', 'Save as…')}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('council.preset.more', 'More for this council')}
              className="h-9 w-9 shrink-0 pointer-coarse:h-11 pointer-coarse:w-11"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              disabled={!savable}
              onSelect={() =>
                setNaming({
                  purpose: 'duplicate',
                  name: saved
                    ? t('council.preset.copyName', '{{name}} copy', { name: saved.name }).slice(
                        0,
                        COUNCIL_LIMITS.maxPresetNameChars,
                      )
                    : '',
                })
              }
            >
              {t('council.preset.duplicate', 'Save as a new council')}
            </DropdownMenuItem>
            {saved ? (
              <>
                <DropdownMenuItem
                  onSelect={() => setNaming({ purpose: 'rename', name: saved.name })}
                >
                  {t('council.preset.rename', 'Rename')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => requestDelete(saved)}>
                  {t('council.preset.delete', 'Delete')}
                </DropdownMenuItem>
              </>
            ) : null}
            <DropdownMenuItem onSelect={() => pick({ kind: 'default' })}>
              {t('council.preset.reset', 'Reset to the default')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {edited && naming === null ? (
        <p className="text-xs text-muted-foreground">
          {t('council.preset.edited', 'Changed since you picked it.')}
        </p>
      ) : null}
      {naming ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submitName();
          }}
        >
          <Input
            autoFocus
            value={naming.name}
            maxLength={COUNCIL_LIMITS.maxPresetNameChars}
            onChange={(event) => setNaming({ ...naming, name: event.target.value })}
            placeholder={t('council.preset.name', 'Name for this council')}
            aria-label={t('council.preset.name', 'Name for this council')}
            className="h-9 min-w-0 flex-1 basis-40 pointer-coarse:min-h-11"
          />
          <Button
            type="submit"
            size="sm"
            disabled={!naming.name.trim() || busy}
            isLoading={busy}
            className="pointer-coarse:min-h-11"
          >
            {busy
              ? t('council.preset.saving', 'Saving…')
              : naming.purpose === 'rename'
                ? t('council.preset.rename', 'Rename')
                : t('council.preset.save', 'Save')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setNaming(null)}
            className="pointer-coarse:min-h-11"
          >
            {t('council.cancel', 'Cancel')}
          </Button>
        </form>
      ) : null}
      {dialog}
    </div>
  );
}
