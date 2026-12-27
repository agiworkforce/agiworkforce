'use client';

import { BookOpen, Puzzle } from 'lucide-react';
import { useState } from 'react';
import { ConnectorLogo, hasConnectorLogo } from '@agiworkforce/ui';
import type { DirectoryEntry, DirectorySectionKey } from '@agiworkforce/ui';

const ICON_FRAME =
  'flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground';

function monogram(entry: DirectoryEntry): string {
  return entry.monogram ?? entry.name.slice(0, 1).toUpperCase();
}

export function PluginEntryIcon({
  section,
  entry,
}: {
  section: DirectorySectionKey;
  entry: DirectoryEntry;
}) {
  const [iconFailed, setIconFailed] = useState(false);
  if (section === 'skills') {
    return (
      <span aria-hidden className={ICON_FRAME}>
        <BookOpen className="size-4" />
      </span>
    );
  }
  if (entry.brandId && (hasConnectorLogo(entry.brandId) || !entry.iconUrl)) {
    return (
      <ConnectorLogo
        connectorId={entry.brandId}
        fallbackText={monogram(entry)}
        size="sm"
        className="border-border"
      />
    );
  }
  if (entry.iconUrl && !iconFailed) {
    return (
      <img
        src={entry.iconUrl}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setIconFailed(true)}
        className={`${ICON_FRAME} object-contain p-1`}
      />
    );
  }
  if (section === 'plugins') {
    return (
      <span aria-hidden className={ICON_FRAME}>
        <Puzzle className="size-4" />
      </span>
    );
  }
  return (
    <span aria-hidden className={`${ICON_FRAME} text-sm font-semibold text-foreground`}>
      {monogram(entry)}
    </span>
  );
}
