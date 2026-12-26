'use client';

import type { ImprovementOverview } from '@agiworkforce/cloud-contracts/improvement';

import { formatAgo } from '../lib/format';
import { AUTONOMY_LABEL, AUTO_MERGE_LABEL } from '../lib/labels';
import type { ImprovementViewer } from '../lib/viewer';
import { LONE_LINK_CLASS, Mark } from './ConsoleParts';

/** Whether agents work at all, how far they go alone, and the way to stop everything. */
export function EngineState({
  engine,
  viewer,
  now,
}: {
  engine: ImprovementOverview['engine'] | null;
  viewer: ImprovementViewer;
  now: number;
}) {
  if (!engine) return null;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Mark tone={engine.enabled ? 'good' : 'plain'}>{engine.enabled ? 'On' : 'Off'}</Mark>
        {viewer.switchHref && (engine.enabled || viewer.mayConfigure) ? (
          <a href={viewer.switchHref} className={LONE_LINK_CLASS}>
            {engine.enabled ? 'Pause everything' : 'Switch it on'}
          </a>
        ) : null}
        {viewer.settingsHref ? (
          <a href={viewer.settingsHref} className={LONE_LINK_CLASS}>
            Limits and settings
          </a>
        ) : null}
      </div>
      <p className="max-w-3xl text-muted-foreground">
        {engine.enabled
          ? `${AUTONOMY_LABEL[engine.engineering] ?? ''} ${AUTO_MERGE_LABEL[engine.autoMerge] ?? ''} ${
              engine.runnerSeenAt
                ? `A runner last asked for work ${formatAgo(engine.runnerSeenAt, now)}.`
                : 'No runner has asked for work yet.'
            }`
          : `Reports are still stored. Nothing is read, fixed, merged or put live until it is on.${
              viewer.mayConfigure ? '' : ' Only the CEO can switch it on.'
            }`}
      </p>
    </div>
  );
}
