import type { ReactNode } from 'react';
import Link from 'next/link';
import { ProductFrame, type ProductFrameVariant } from './ProductFrame';
import { WaitlistTrigger } from './WaitlistModal';
import { Band, ClosingBand, Columns, LinkRows, TitledSection } from './system';

/** Sections the app pages share. Each is an arrangement of the system's own parts. */

export interface SurfaceCta {
  href?: string;
  label: string;
  waitlist?: boolean;
}

type CtaKind = 'primary' | 'secondary' | 'ghost';

function CtaButton({ cta, kind }: { cta: SurfaceCta; kind: CtaKind }) {
  const className = `agi-fl-cta agi-fl-cta--${kind}`;
  if (cta.waitlist) {
    return <WaitlistTrigger label={cta.label} className={className} source="website" />;
  }
  return (
    <Link href={cta.href ?? '/'} className={className}>
      {cta.label}
    </Link>
  );
}

function Ctas({ ctas, first }: { ctas: readonly SurfaceCta[]; first: CtaKind }) {
  const kinds: readonly CtaKind[] =
    first === 'primary' ? ['primary', 'secondary', 'ghost'] : ['secondary', 'ghost'];
  return ctas.map((cta, index) => (
    <CtaButton key={cta.label} cta={cta} kind={kinds[Math.min(index, kinds.length - 1)]!} />
  ));
}

export interface SurfaceIndexItem {
  name: string;
  tagline: string;
  body: string;
  capabilities: readonly string[];
  platforms: string;
  status: string;
  href?: string;
  frame?: { variant: ProductFrameVariant; title: string };
  visual?: ReactNode;
}

/** One app a row, its picture beside it, the sides alternating down the page. */
export function SurfaceIndex({
  id = 'agi-surfaces-title',
  title,
  lede,
  items,
}: {
  id?: string;
  title: string;
  lede: string;
  items: readonly SurfaceIndexItem[];
}) {
  return (
    <TitledSection id={id} title={title} lede={lede} wide>
      <ul className="agi-ds-surfaces">
        {items.map((item, index) => (
          <li
            className="agi-ds-band"
            data-flip={index % 2 === 1 ? 'true' : undefined}
            key={item.name}
          >
            <div className="agi-ds-surface-copy">
              <h3 className="agi-ds-column-title">
                {item.href ? <Link href={item.href}>{item.name}</Link> : item.name}
              </h3>
              <p className="agi-ds-surface-tagline">{item.tagline}</p>
              <p className="agi-ds-column-body">{item.body}</p>
              <ul className="agi-ds-points">
                {item.capabilities.map((capability) => (
                  <li key={capability}>{capability}</li>
                ))}
              </ul>
              <p className="agi-ds-surface-meta">
                {item.platforms}. {item.status}.
              </p>
            </div>
            <div className="agi-ds-band-visual" data-nosnippet="">
              {item.visual ??
                (item.frame ? (
                  <ProductFrame variant={item.frame.variant} title={item.frame.title} />
                ) : null)}
            </div>
          </li>
        ))}
      </ul>
    </TitledSection>
  );
}

export interface TrustModeCard {
  mode: string;
  title: string;
  body: string;
  points: readonly string[];
  cta: SurfaceCta;
}

export function TrustTriptych({
  title,
  lede,
  cards,
}: {
  title: string;
  lede: string;
  cards: readonly TrustModeCard[];
}) {
  return (
    <TitledSection id="agi-fl-trust-title" title={title} lede={lede}>
      <Columns
        columns={cards.map((card) => ({
          label: card.mode,
          title: card.title,
          body: card.body,
          points: card.points,
          action: card.cta.waitlist ? (
            <CtaButton cta={card.cta} kind="secondary" />
          ) : (
            <Link href={card.cta.href ?? '/'} className="agi-ds-link">
              {card.cta.label}
            </Link>
          ),
        }))}
      />
    </TitledSection>
  );
}

export interface CapabilityItem {
  title: string;
  body: string;
  href: string;
}

export function CapabilityGrid({
  title,
  items,
}: {
  title: string;
  items: readonly CapabilityItem[];
}) {
  return (
    <TitledSection id="agi-fl-cap-title" title={title}>
      <LinkRows rows={items} />
    </TitledSection>
  );
}

export function DevBand({
  id,
  title,
  body,
  ctas,
  visual,
  flip,
}: {
  id: string;
  title: string;
  body: string;
  ctas: readonly SurfaceCta[];
  visual?: ReactNode;
  flip?: boolean;
}) {
  return (
    <Band
      id={id}
      title={title}
      body={body}
      flip={flip}
      actions={<Ctas ctas={ctas} first="secondary" />}
      visual={visual ?? <ProductFrame variant="terminal" title="agi · zsh" />}
    />
  );
}

export function FinalCta({
  title,
  body,
  ctas,
  note,
}: {
  title: string;
  body: string;
  ctas: readonly SurfaceCta[];
  note?: string;
}) {
  return (
    <ClosingBand
      id="agi-fl-final-title"
      title={title}
      body={body}
      actions={<Ctas ctas={ctas} first="primary" />}
      note={note}
    />
  );
}
