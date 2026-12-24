import type { ReactNode } from 'react';
import { Section } from './Section';
import { Stack } from './Stack';

/** A ruled section that opens with its heading and, where there is one, a line under it. */
export function TitledSection({
  id,
  sectionId,
  title,
  lede,
  wide = false,
  children,
}: {
  /** The heading's id, which names the section. */
  id: string;
  /** The section's own anchor, where another page links to it. */
  sectionId?: string;
  title: ReactNode;
  lede?: ReactNode;
  /** Keeps the matter under the heading at full width instead of beside it. */
  wide?: boolean;
  children?: ReactNode;
}) {
  return (
    <Section id={sectionId} labelledBy={id} rule>
      <Stack gap="loose">
        <div data-wide={wide ? '' : undefined}>
          <h2 className="agi-ds-h2" id={id}>
            {title}
          </h2>
          {lede ? <p className="agi-ds-prose">{lede}</p> : null}
        </div>
        {children}
      </Stack>
    </Section>
  );
}
