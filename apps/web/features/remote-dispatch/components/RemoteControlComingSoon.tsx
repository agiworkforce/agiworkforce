import {
  REMOTE_CONTROL_COMING_SOON_DETAIL,
  REMOTE_CONTROL_COMING_SOON_LABEL,
} from '@agiworkforce/types';

interface RemoteControlComingSoonProps {
  heading: string;
  headingLevel?: 'h1' | 'h3';
}

/**
 * What every Remote Control entry point shows while the feature is Coming
 * soon (decision E31): the name, the label and one line, with nothing to start.
 */
export function RemoteControlComingSoon({
  heading,
  headingLevel: Heading = 'h3',
}: RemoteControlComingSoonProps) {
  return (
    <section className="flex flex-col gap-2" aria-label={heading}>
      <Heading
        className={
          Heading === 'h1' ? 'text-2xl font-semibold' : 'text-sm font-medium text-foreground'
        }
      >
        {heading}
        <span className="ml-2 rounded-full border border-border/60 px-2 py-0.5 text-xs font-normal text-muted-foreground">
          {REMOTE_CONTROL_COMING_SOON_LABEL}
        </span>
      </Heading>
      <p className="text-xs text-muted-foreground">{REMOTE_CONTROL_COMING_SOON_DETAIL}</p>
    </section>
  );
}
