import type { ReactNode } from 'react';
import { Container } from './Container';
import { Section } from './Section';

/** Text beside a product frame, at the size of a section. */
export function Band({
  id,
  title,
  body,
  actions,
  visual,
  flip = false,
}: {
  id: string;
  title: string;
  body: ReactNode;
  actions?: ReactNode;
  visual: ReactNode;
  flip?: boolean;
}) {
  return (
    <Section labelledBy={id} rule>
      <div className="agi-ds-band" data-flip={flip ? 'true' : undefined}>
        <div className="agi-ds-band-copy">
          <h2 className="agi-ds-h2" id={id}>
            {title}
          </h2>
          <p className="agi-ds-prose">{body}</p>
          {actions ? <div className="agi-ds-actions">{actions}</div> : null}
        </div>
        <div className="agi-ds-band-visual" data-nosnippet="">
          {visual}
        </div>
      </div>
    </Section>
  );
}

/** The last section of a page: one large line, one paragraph and what to do next, on black. */
export function ClosingBand({
  id,
  title,
  body,
  actions,
  note,
}: {
  id: string;
  title: ReactNode;
  body: ReactNode;
  actions: ReactNode;
  note?: ReactNode;
}) {
  return (
    <section className="agi-lp-close agi-ds-slab" aria-labelledby={id}>
      <Container>
        <div className="agi-lp-close-inner">
          <h2 className="agi-ds-h2" id={id}>
            {title}
          </h2>
          <p className="agi-ds-prose">{body}</p>
          <div className="agi-ds-actions">{actions}</div>
          {note ? <p className="agi-ds-note">{note}</p> : null}
        </div>
      </Container>
    </section>
  );
}
