'use client';

import { useMemo, useState } from 'react';
import {
  COUNCIL_DIVERSITY,
  COUNCIL_PRIORITIES,
  type CouncilConfig,
  type CouncilDiversity,
  type CouncilEstimateReply,
  type CouncilOverviewReply,
  type CouncilPreset,
} from '@agiworkforce/cloud-contracts';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  SegmentedControl,
  Switch,
  useUiTranslation,
} from '@agiworkforce/ui';
import { ChevronRight } from '@agiworkforce/icons';
import { cn } from '@shared/lib/utils';

import { COUNCIL_SEAT_GROUPS, fitToBounds } from '../lib/council-config';
import { PRIORITY_DUTY, PRIORITY_NAME, say, type Copy } from '../lib/council-copy';
import { CouncilLimitFields } from './CouncilLimitFields';
import type { CouncilModelChoices } from './CouncilModelPicker';
import { CouncilPresetBar, type CouncilSource } from './CouncilPresetBar';
import { CouncilSeatGroup } from './CouncilSeatGroup';

const DIVERSITY_NAME: Readonly<Record<CouncilDiversity, Copy>> = {
  different_makers: ['council.diversity.different', 'One per maker'],
  any: ['council.diversity.any', 'Any'],
};

type SwitchField = 'webResearch' | 'codeExecution' | 'delegation' | 'approvePlan';

const SWITCHES: readonly { field: SwitchField; label: Copy; detail: Copy }[] = [
  {
    field: 'webResearch',
    label: ['council.switch.web', 'Web research'],
    detail: ['council.switch.webDetail', 'Agents that need sources may search the web.'],
  },
  {
    field: 'codeExecution',
    label: ['council.switch.code', 'Run code'],
    detail: ['council.switch.codeDetail', 'Agents may calculate and test in a sandbox.'],
  },
  {
    field: 'delegation',
    label: ['council.switch.delegation', 'Let the council add specialists'],
    detail: ['council.switch.delegationDetail', 'The architect may add agents within your limits.'],
  },
  {
    field: 'approvePlan',
    label: ['council.switch.approve', 'Ask me before starting'],
    detail: ['council.switch.approveDetail', 'You see the plan first and approve it.'],
  },
];

const SECTION_TITLE_CLASS = 'px-2 text-sm font-semibold text-foreground';

export function sourceConfigOf(
  source: CouncilSource,
  overview: CouncilOverviewReply,
): CouncilConfig {
  const found =
    source.kind === 'starter'
      ? overview.starters.find((starter) => starter.id === source.id)?.config
      : source.kind === 'preset'
        ? overview.presets.find((preset) => preset.id === source.id)?.config
        : undefined;
  return fitToBounds(found ?? overview.defaultCouncil.config, overview.bounds);
}

/** Every choice a person has about their council. */
export function CouncilCustomize({
  overview,
  config,
  source,
  reply,
  choices,
  flagged,
  onChange,
  onSource,
  onPresets,
}: {
  overview: CouncilOverviewReply;
  config: CouncilConfig;
  source: CouncilSource;
  reply: CouncilEstimateReply | null;
  choices: CouncilModelChoices;
  flagged: ReadonlySet<string>;
  onChange: (config: CouncilConfig) => void;
  onSource: (source: CouncilSource) => void;
  onPresets: (update: (presets: CouncilPreset[]) => CouncilPreset[]) => void;
}) {
  const { t } = useUiTranslation('chat');
  const [limitsOpen, setLimitsOpen] = useState(false);
  const { bounds, roles } = overview;
  const resolved = useMemo(
    () => new Map((reply?.seats ?? []).map((seat) => [seat.seatId, seat])),
    [reply],
  );
  const offered: Readonly<Record<SwitchField, boolean>> = {
    webResearch: bounds.webResearch,
    codeExecution: bounds.codeExecution,
    delegation: true,
    approvePlan: true,
  };

  return (
    <div className="space-y-6">
      <CouncilPresetBar
        config={config}
        source={source}
        sourceConfig={sourceConfigOf(source, overview)}
        starters={overview.starters}
        presets={overview.presets}
        onPick={(next) => {
          onSource(next);
          onChange(sourceConfigOf(next, overview));
        }}
        onPresets={onPresets}
        onSource={onSource}
      />

      <section>
        <h3 className={SECTION_TITLE_CLASS}>{t('council.setup.members', 'Who takes part')}</h3>
        <div className="mt-1 divide-y divide-border/60">
          {COUNCIL_SEAT_GROUPS.map((fn) => (
            <CouncilSeatGroup
              key={fn}
              fn={fn}
              config={config}
              roles={roles}
              bounds={bounds}
              resolved={resolved}
              choices={choices}
              flagged={flagged}
              onChange={onChange}
            />
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className={SECTION_TITLE_CLASS}>{t('council.setup.how', 'How it runs')}</h3>
        <div className="space-y-1.5 px-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm">{t('council.priority.label', 'Priority')}</span>
            <SegmentedControl
              aria-label={t('council.priority.label', 'Priority')}
              options={COUNCIL_PRIORITIES.map((value) => ({
                value,
                label: say(t, PRIORITY_NAME[value]),
              }))}
              value={config.priority}
              onValueChange={(priority) => onChange({ ...config, priority })}
            />
          </div>
          <p className="text-xs text-muted-foreground">{say(t, PRIORITY_DUTY[config.priority])}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-2">
          <span className="text-sm">
            {t('council.diversity.label', 'Models the council picks')}
          </span>
          <SegmentedControl
            aria-label={t('council.diversity.label', 'Models the council picks')}
            options={COUNCIL_DIVERSITY.map((value) => ({
              value,
              label: say(t, DIVERSITY_NAME[value]),
            }))}
            value={config.diversity}
            onValueChange={(diversity) => onChange({ ...config, diversity })}
          />
        </div>
        <div className="space-y-1">
          {SWITCHES.map(({ field, label, detail }) => (
            <label
              key={field}
              className={cn(
                'flex min-h-11 items-center justify-between gap-4 px-2 py-1',
                offered[field] ? 'cursor-pointer' : 'cursor-not-allowed',
              )}
            >
              <span className="min-w-0">
                <span className="block text-sm text-foreground">{say(t, label)}</span>
                <span className="block text-xs text-muted-foreground">
                  {offered[field]
                    ? say(t, detail)
                    : t('council.switch.unavailable', 'Not available for your account.')}
                </span>
              </span>
              <Switch
                checked={config[field]}
                disabled={!offered[field]}
                onCheckedChange={(checked) => onChange({ ...config, [field]: checked })}
                aria-label={say(t, label)}
              />
            </label>
          ))}
        </div>
      </section>

      <Collapsible open={limitsOpen} onOpenChange={setLimitsOpen}>
        <CollapsibleTrigger className="flex min-h-9 w-full items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11">
          <ChevronRight
            className={cn('h-4 w-4 transition-transform', limitsOpen && 'rotate-90')}
            aria-hidden="true"
          />
          {t('council.limits.title', 'Limits')}
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-2">
          <CouncilLimitFields
            config={config}
            bounds={bounds}
            estimate={reply?.estimate ?? null}
            onChange={onChange}
          />
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
