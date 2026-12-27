'use client';

import { cloudCodeRepositoryLabel, type CloudCodeSession } from '@agiworkforce/types';
import { Cloud, Folder, GitBranch, type Icon } from '@agiworkforce/icons';
import { Popover, PopoverContent, PopoverTrigger } from '@agiworkforce/ui';
import { CODE_COPY, environmentChipLabel } from '../code-surface';
import { CodePlaceFact, CodePlaceItem } from './CodePlaceItem';

interface PlaceFact {
  name: string;
  word: string;
  icon: Icon;
}

function placeFacts(session: CloudCodeSession): [PlaceFact, ...PlaceFact[]] {
  const runs: PlaceFact = {
    name: CODE_COPY.placeRuns,
    word: environmentChipLabel('cloud', session.networkAccess),
    icon: Cloud,
  };
  if (!session.repositoryUrl) return [runs];
  const branch = session.workingBranch ?? session.repositoryBranch;
  return [
    {
      name: CODE_COPY.placeRepository,
      word: cloudCodeRepositoryLabel(session.repositoryUrl),
      icon: Folder,
    },
    ...(branch ? [{ name: CODE_COPY.placeBranch, word: branch, icon: GitBranch }] : []),
    runs,
  ];
}

/** What a started cloud chat works on and where, each said once; on a phone behind one button. */
export function CodeSessionPlace({ session }: { session: CloudCodeSession }) {
  const facts = placeFacts(session);
  const [first] = facts;
  return (
    <>
      <div className="flex min-w-0 shrink items-center gap-1 @max-[32.5rem]:hidden">
        {facts.map((fact) => (
          <CodePlaceFact key={fact.name} icon={fact.icon} word={fact.word} />
        ))}
      </div>
      <Popover>
        <PopoverTrigger asChild>
          <CodePlaceItem
            icon={first.icon}
            word={first.word}
            wordStays
            className="hidden @max-[32.5rem]:flex"
            aria-label={`${CODE_COPY.placeHeading}: ${facts.map((fact) => fact.word).join(', ')}`}
          />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          side="top"
          className="w-72"
          aria-label={CODE_COPY.placeHeading}
        >
          <h2 className="text-sm font-semibold text-foreground">{CODE_COPY.placeHeading}</h2>
          <dl className="mt-2 flex flex-col gap-2">
            {facts.map((fact) => (
              <div key={fact.name}>
                <dt className="text-xs text-muted-foreground">{fact.name}</dt>
                <dd className="text-sm text-foreground [overflow-wrap:anywhere]">{fact.word}</dd>
              </div>
            ))}
          </dl>
        </PopoverContent>
      </Popover>
    </>
  );
}
