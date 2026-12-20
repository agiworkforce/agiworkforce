'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BrandedGreeting } from '@agiworkforce/unified-chat';
import { NewChatWorkspace } from './NewChatWorkspace';
import { useGreeting } from './useGreeting';

interface GreetingBannerProps {
  showWorkspace?: boolean;
  agiWork?: boolean;
}

const RESERVED_CELL = 'col-start-1 row-start-1';

/**
 * Lays every headline the line may settle on into one grid cell, hidden until
 * the final one is known, so the cell is as tall as the tallest of them and the
 * composer below never moves when one appears or a long name wraps.
 */
function ReservedGreeting({
  headline,
  resolved,
  candidates,
}: {
  headline: string;
  resolved: boolean;
  candidates: string[];
}) {
  return (
    <div className="grid w-full justify-items-center">
      {candidates.map((candidate) => (
        <BrandedGreeting
          key={candidate}
          headline={candidate}
          className={
            resolved && candidate === headline ? RESERVED_CELL : `invisible ${RESERVED_CELL}`
          }
        />
      ))}
    </div>
  );
}

export function GreetingBanner({ showWorkspace = false, agiWork = false }: GreetingBannerProps) {
  const { headline: greeting, nameResolved, candidateHeadlines } = useGreeting();
  const { t } = useTranslation('v3');
  // A line that started out held keeps its reserved cell for the whole mount;
  // one that greeted at once from a known answer has nothing to reserve.
  const [heldOnMount] = useState(() => !nameResolved);

  const line =
    agiWork || (!heldOnMount && nameResolved) ? (
      <BrandedGreeting headline={agiWork ? t('agiWork.home.headline') : greeting} />
    ) : (
      <ReservedGreeting
        headline={greeting}
        resolved={nameResolved}
        candidates={candidateHeadlines}
      />
    );

  if (!showWorkspace) return line;

  return (
    <div className="flex w-full flex-col items-center gap-2">
      {line}
      <NewChatWorkspace />
    </div>
  );
}
