'use client';

import type { CouncilResolvedSeat } from '@agiworkforce/cloud-contracts';
import { useUiTranslation } from '@agiworkforce/ui';

import { ProviderLogo } from '@features/chat/components/Composer/ProviderLogo';

import { COUNCIL_SEAT_GROUPS } from '../lib/council-config';
import { memberName } from '../lib/council-copy';

/** Who takes part, in the order the council uses them. */
export function CouncilSeatList({ seats }: { seats: readonly CouncilResolvedSeat[] }) {
  const { t } = useUiTranslation('chat');
  const ordered = COUNCIL_SEAT_GROUPS.flatMap((fn) => seats.filter((seat) => seat.function === fn));
  return (
    <ul
      aria-label={t('council.setup.members', 'Who takes part')}
      className="divide-y divide-border/60"
    >
      {ordered.map((seat) => (
        <li key={seat.seatId} className="py-2.5 text-sm">
          <div className="flex items-center gap-3">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center">
              <ProviderLogo providerKey={seat.maker ?? undefined} size={16} />
            </span>
            <span className="min-w-0 flex-1 break-words text-foreground">
              {memberName(t, seat)}
            </span>
            <span className="max-w-[50%] truncate text-end text-muted-foreground">
              {seat.modelName ?? t('council.model.none', 'No model available')}
            </span>
          </div>
          {seat.issue ? (
            <p className="mt-1 ps-8 text-xs text-warning-text">{seat.issue.message}</p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
