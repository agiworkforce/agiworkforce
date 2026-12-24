import type { ReactNode } from 'react';
import Link from 'next/link';
import { HeroSymbol } from './HeroSymbol';
import { ProductFrame, type ProductFrameImage, type ProductFrameVariant } from './ProductFrame';
import { Reveal } from './Reveal';
import { ScrollDeck } from './motion/ScrollDeck';
import { Stage } from './motion/Stage';

const TRUST_STAGGER_MS = 80;
const CAP_STAGGER_MS = 60;
const CAP_COLUMNS = 3;
const FRAME_DEPTH_PX = 12;
const SURFACE_DECK_LABEL = 'The six surfaces';

export interface LandingCta {
  href: string;
  label: string;
}

function CtaButton({ cta, kind }: { cta: LandingCta; kind: 'primary' | 'secondary' | 'ghost' }) {
  return (
    <Link href={cta.href} className={`agi-fl-cta agi-fl-cta--${kind}`}>
      {cta.label}
    </Link>
  );
}

function ctaKind(index: number): 'primary' | 'secondary' | 'ghost' {
  if (index === 0) return 'primary';
  if (index === 1) return 'secondary';
  return 'ghost';
}

export function LandingHero({
  title,
  lede,
  note,
  ctas,
  visual,
}: {
  title: string;
  lede: string;
  note?: string;
  ctas: LandingCta[];
  visual: ReactNode;
}) {
  return (
    <section className="agi-fl-hero agi-fl-hero--flagship" aria-labelledby="agi-fl-hero-title">
      <div className="agi-fl-hero-split">
        <div className="agi-fl-hero-copy">
          <div className="agi-fl-hero-brand-wrap">
            <HeroSymbol />
          </div>
          <h1 id="agi-fl-hero-title" className="agi-fl-h1">
            {title}
          </h1>
          <p className="agi-fl-lede">{lede}</p>
          <div className="agi-fl-cta-row">
            {ctas.map((cta, i) => (
              <CtaButton key={cta.label} cta={cta} kind={ctaKind(i)} />
            ))}
          </div>
          {note ? <p className="agi-fl-hero-note">{note}</p> : null}
        </div>
        <div className="agi-fl-hero-visual agi-fl-hero-frame--main" data-nosnippet="">
          {visual}
        </div>
      </div>
    </section>
  );
}

export interface SurfaceIndexItem {
  index: string;
  name: string;
  tagline: string;
  body: string;
  capabilities: string[];
  platforms: string;
  status: string;
  href: string;
  frame?: {
    variant: ProductFrameVariant;
    title: string;
    badge?: string;
    image?: ProductFrameImage;
  };
  visual?: ReactNode;
}

export function LandingSurfaceIndex({
  eyebrow,
  title,
  lede,
  items,
}: {
  eyebrow?: string;
  title: string;
  lede: string;
  items: SurfaceIndexItem[];
}) {
  return (
    <section className="agi-fl-section" aria-labelledby="agi-fl-surfaces-title">
      {eyebrow ? <p className="agi-fl-eyebrow">{eyebrow}</p> : null}
      <h2 id="agi-fl-surfaces-title" className="agi-fl-h2">
        {title}
      </h2>
      <p className="agi-fl-section-lede">{lede}</p>

      <ScrollDeck
        label={SURFACE_DECK_LABEL}
        items={items.map((item) => ({
          id: item.index,
          copy: (
            <div className="agi-fl-surface-copy">
              <h3 className="agi-fl-surface-name">
                <Link href={item.href} className="agi-fl-surface-link">
                  {item.name}
                </Link>
              </h3>
              <p className="agi-fl-surface-tagline">{item.tagline}</p>
              <p className="agi-fl-surface-body">{item.body}</p>
              <ul className="agi-fl-surface-caps">
                {item.capabilities.map((cap) => (
                  <li key={cap}>{cap}</li>
                ))}
              </ul>
              <p className="agi-fl-surface-meta">
                <span>{item.platforms}</span>
                <span className="agi-fl-surface-status">{item.status}</span>
              </p>
            </div>
          ),
          visual: (
            <Stage depthPx={FRAME_DEPTH_PX}>
              <div className="agi-fl-surface-visual" data-nosnippet="">
                {item.visual ??
                  (item.frame ? (
                    <ProductFrame
                      variant={item.frame.variant}
                      title={item.frame.title}
                      badge={item.frame.badge}
                      image={item.frame.image}
                    />
                  ) : null)}
              </div>
            </Stage>
          ),
        }))}
      />
    </section>
  );
}

export interface TrustModeCard {
  mode: string;
  glyph?: string;
  title: string;
  body: string;
  points: string[];
  cta: LandingCta;
}

export function LandingTrustTriptych({
  eyebrow,
  title,
  lede,
  cards,
}: {
  eyebrow?: string;
  title: string;
  lede: string;
  cards: TrustModeCard[];
}) {
  return (
    <section className="agi-fl-section" aria-labelledby="agi-fl-trust-title">
      {eyebrow ? <p className="agi-fl-eyebrow">{eyebrow}</p> : null}
      <h2 id="agi-fl-trust-title" className="agi-fl-h2">
        {title}
      </h2>
      <p className="agi-fl-section-lede">{lede}</p>
      <div className="agi-fl-trust-grid">
        {cards.map((card, i) => (
          <Reveal key={card.mode} delay={i * TRUST_STAGGER_MS} className="agi-fl-trust-card">
            <p className="agi-fl-trust-mode">{card.mode}</p>
            <h3 className="agi-fl-trust-title">{card.title}</h3>
            <p className="agi-fl-trust-body">{card.body}</p>
            <ul className="agi-fl-trust-points">
              {card.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            <CtaButton cta={card.cta} kind="ghost" />
          </Reveal>
        ))}
      </div>
    </section>
  );
}

export interface CapabilityItem {
  meta?: string;
  title: string;
  body: string;
  href: string;
}

export function LandingCapabilityGrid({
  id = 'agi-fl-cap-title',
  title,
  items,
}: {
  id?: string;
  title: string;
  items: CapabilityItem[];
}) {
  return (
    <section className="agi-fl-section" aria-labelledby={id}>
      <h2 id={id} className="agi-fl-h2">
        {title}
      </h2>
      <div className="agi-fl-cap-grid">
        {items.map((item, i) => (
          <Reveal
            key={item.title}
            delay={(i % CAP_COLUMNS) * CAP_STAGGER_MS}
            className="agi-fl-cap-cardwrap"
          >
            <Link href={item.href} className="agi-fl-cap-card">
              {item.meta ? <span className="agi-fl-cap-meta">{item.meta}</span> : null}
              <span className="agi-fl-cap-title">{item.title}</span>
              <span className="agi-fl-cap-body">{item.body}</span>
              <span className="agi-fl-cap-arrow" aria-hidden="true">
                →
              </span>
            </Link>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

export function LandingDevBand({
  id,
  eyebrow,
  title,
  body,
  ctas,
  visual,
}: {
  id?: string;
  eyebrow?: string;
  title: string;
  body: string;
  ctas: LandingCta[];
  visual: ReactNode;
}) {
  const titleId =
    id ??
    `agi-fl-dev-title-${(eyebrow || title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')}`;
  return (
    <section className="agi-fl-devband" aria-labelledby={titleId}>
      <div className="agi-fl-devband-copy">
        {eyebrow ? <p className="agi-fl-eyebrow">{eyebrow}</p> : null}
        <h2 id={titleId} className="agi-fl-h2">
          {title}
        </h2>
        <p className="agi-fl-section-lede">{body}</p>
        <div className="agi-fl-cta-row">
          {ctas.map((cta, i) => (
            <CtaButton key={cta.label} cta={cta} kind={i === 0 ? 'secondary' : 'ghost'} />
          ))}
        </div>
      </div>
      <Reveal className="agi-fl-devband-term">
        <div data-nosnippet="">
          <Stage depthPx={FRAME_DEPTH_PX}>{visual}</Stage>
        </div>
      </Reveal>
    </section>
  );
}

export interface ProofFact {
  value: string;
  label: string;
}

export function ProofRow({ facts, label }: { facts: ProofFact[]; label: string }) {
  return (
    <section className="agi-fl-proof" aria-label={label}>
      <dl className="agi-fl-proof-grid">
        {facts.map((fact) => (
          <div className="agi-fl-proof-item" key={fact.label}>
            <dd className="agi-fl-proof-value">{fact.value}</dd>
            <dt className="agi-fl-proof-label">{fact.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}

export interface LatestEntry {
  date: string;
  headline: string;
  summary: string;
  href: string;
}

export function LatestBlock({
  eyebrow,
  title,
  entries,
  more,
}: {
  eyebrow?: string;
  title: string;
  entries: LatestEntry[];
  more: LandingCta;
}) {
  return (
    <section className="agi-fl-section agi-fl-latest" aria-labelledby="agi-fl-latest-title">
      <div className="agi-fl-latest-head">
        <div>
          {eyebrow ? <p className="agi-fl-eyebrow">{eyebrow}</p> : null}
          <h2 id="agi-fl-latest-title" className="agi-fl-h2">
            {title}
          </h2>
        </div>
        <Link href={more.href} className="agi-fl-latest-more">
          {more.label} →
        </Link>
      </div>
      <div className="agi-fl-latest-grid">
        {entries.map((entry) => (
          <Link href={entry.href} className="agi-fl-latest-card" key={entry.href}>
            <span className="agi-fl-latest-date">{entry.date}</span>
            <span className="agi-fl-latest-headline">{entry.headline}</span>
            <span className="agi-fl-latest-summary">{entry.summary}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export interface StartCard {
  title: string;
  body: string;
  points: string[];
  cta: LandingCta;
}

export function StartCards({
  eyebrow,
  title,
  cards,
}: {
  eyebrow?: string;
  title: string;
  cards: StartCard[];
}) {
  return (
    <section className="agi-fl-section agi-fl-start" aria-labelledby="agi-fl-start-title">
      {eyebrow ? <p className="agi-fl-eyebrow">{eyebrow}</p> : null}
      <h2 id="agi-fl-start-title" className="agi-fl-h2">
        {title}
      </h2>
      <div className="agi-fl-start-grid">
        {cards.map((card, index) => (
          <article className="agi-fl-start-card" key={card.title}>
            <h3 className="agi-fl-start-card-title">{card.title}</h3>
            <p className="agi-fl-start-card-body">{card.body}</p>
            <ul className="agi-fl-start-points">
              {card.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            <div className="agi-fl-cta-row">
              <CtaButton cta={card.cta} kind={index === 0 ? 'primary' : 'secondary'} />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export interface LandingPlan {
  name: string;
  price: string;
  summary: string;
}

export function LandingPlans({
  title,
  lede,
  plans,
  note,
  ctas,
}: {
  title: string;
  lede: string;
  plans: readonly LandingPlan[];
  note: string;
  ctas: readonly LandingCta[];
}) {
  return (
    <section className="agi-fl-section" aria-labelledby="agi-fl-plans-title">
      <h2 id="agi-fl-plans-title" className="agi-fl-h2">
        {title}
      </h2>
      <p className="agi-fl-section-lede">{lede}</p>
      <ul className="agi-fl-plan-grid">
        {plans.map((plan) => (
          <li key={plan.name} className="agi-fl-plan-card">
            <h3 className="agi-fl-plan-name">{plan.name}</h3>
            <p className="agi-fl-plan-price">{plan.price}</p>
            <p className="agi-fl-plan-summary">{plan.summary}</p>
          </li>
        ))}
      </ul>
      <p className="agi-fl-section-note">{note}</p>
      <div className="agi-fl-cta-row">
        {ctas.map((cta, index) => (
          <CtaButton key={cta.label} cta={cta} kind={index === 0 ? 'secondary' : 'ghost'} />
        ))}
      </div>
    </section>
  );
}

export interface LandingQuestion {
  question: string;
  answer: ReactNode;
}

export function LandingQuestions({
  title,
  questions,
  more,
}: {
  title: string;
  questions: readonly LandingQuestion[];
  more: LandingCta;
}) {
  return (
    <section className="agi-fl-section" aria-labelledby="agi-fl-questions-title">
      <div className="agi-fl-latest-head">
        <h2 id="agi-fl-questions-title" className="agi-fl-h2">
          {title}
        </h2>
        <Link href={more.href} className="agi-fl-latest-more">
          {more.label} →
        </Link>
      </div>
      <div className="agi-fl-question-grid">
        {questions.map((entry) => (
          <div key={entry.question}>
            <h3 className="agi-fl-question">{entry.question}</h3>
            <p className="agi-fl-answer">{entry.answer}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
