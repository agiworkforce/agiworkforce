import type { CSSProperties } from 'react';
import { COMPANY_SITE_NAME, PRODUCT_NAMES } from '@agiworkforce/types';
import Link from 'next/link';
import { PRIVACY_MODE_DISPLAY } from '@agiworkforce/types';
import { RELEASES, releasePath } from '@/lib/changelog-entries';
import { buildMetadata } from '@/lib/seo/metadata';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { Action, Arrow } from '@/features/site/components/Action';
import { Reveal } from '@/features/site/components/Reveal';
import { SitePage } from '@/features/site/components/SitePage';
import { Rules } from '@/features/site/company/Rules';
import styles from '@/features/site/company/about.module.css';
import {
  BYOK_SURFACES,
  CATALOG_AS_OF,
  CLI_AVAILABILITY_NOTE,
  POSITIONING,
  SURFACE_NAMES,
  SURFACE_STATUS,
  surfaceAvailabilitySummary,
  surfaceCta,
} from '../../lib/marketing-constants';
import { CATALOG_SCOPES } from '../../lib/catalog-scopes';
import { SURFACE_IDS, joinSurfaceNames } from '../../lib/surface-status';
import {
  FOUNDER_NAME,
  FOUNDER_ROLE,
  LEGAL_ENTITY,
  LEGAL_ENTITY_DESCRIPTOR,
  REGISTERED_AGENT_ADDRESS,
} from '../../lib/legal-constants';

const CLI_CTA = surfaceCta('cli');

const PROGRESS_COUNT = 5;
const PROGRESS = RELEASES.slice(0, PROGRESS_COUNT).toReversed();

const SURFACE_COUNT = SURFACE_IDS.length;
const ALL_SURFACE_NAMES = joinSurfaceNames(SURFACE_IDS.map((surface) => SURFACE_NAMES[surface]));

const SURFACE_STATES = SURFACE_IDS.map(
  (surface) => `${SURFACE_NAMES[surface]} · ${SURFACE_STATUS[surface]}.`,
).join(' ');

const CERTIFICATION_STATUS =
  'No certifications held. No SOC 2 report exists, no auditor is engaged, and no audit is in progress.';

export const metadata = buildMetadata({
  title: `About ${COMPANY_SITE_NAME}`,
  description: `${COMPANY_SITE_NAME} is an AI workspace made by ${LEGAL_ENTITY}, an independent US company. What it is, who makes it, how it differs and what the name means.`,
  path: '/about',
});

const PRINCIPLES = [
  {
    title: 'The route is always visible.',
    body: 'Local, BYOK, and cloud are separate trust boundaries. A Local thread stays Local. Moving work anywhere else takes a label and your consent, never a silent hand-off.',
  },
  {
    title: 'You bring the keys and pay the provider, with no markup.',
    body: `Bring your own provider keys in the CLI. ${BYOK_SURFACES.availability} Traffic goes straight to your provider, the CLI saves keys in the operating system credential store, or in owner-only files on Linux or when the keyring is turned off, and Desktop takes no key of its own: its local coding sessions use the CLI's.`,
  },
  {
    title: `One contract layer, ${SURFACE_COUNT} surfaces at different stages.`,
    body: `${ALL_SURFACE_NAMES} share one contract layer: the same model catalog, the same trust-boundary rules, the same capability gates. They are not all live at once. ${surfaceAvailabilitySummary()}`,
  },
];

const FACTS = [
  { label: 'Company', value: `${LEGAL_ENTITY}, ${LEGAL_ENTITY_DESCRIPTOR}` },
  { label: 'Registered agent', value: REGISTERED_AGENT_ADDRESS },
  { label: 'Ownership', value: 'Independent and privately held. No outside funding announced.' },
  { label: 'License', value: 'Proprietary' },
  {
    label: 'Built with',
    value: 'Rust for the CLI, TypeScript and React across the app surfaces',
  },
  { label: 'Surfaces', value: SURFACE_STATES },
  {
    label: 'Model catalog',
    value: `${CATALOG_SCOPES.catalogueEntries.text} · ${CATALOG_SCOPES.providerRecords.text}, as of ${CATALOG_AS_OF}`,
  },
  {
    label: 'Trust modes',
    value: `${PRIVACY_MODE_DISPLAY.local.label} · ${PRIVACY_MODE_DISPLAY.byok.label} · ${PRIVACY_MODE_DISPLAY.managed.label}`,
  },
  { label: 'Data policy', value: POSITIONING.routeBoundary },
  { label: 'Set in', value: 'Mona Sans, with dates in Mona Sans Mono' },
  {
    label: 'Compliance',
    value: (
      <>
        {CERTIFICATION_STATUS}{' '}
        <Link href="/trust" className="s-link">
          See the full trust posture
        </Link>
        .
      </>
    ),
  },
];

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export default function AboutPage() {
  return (
    <SitePage>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby="agi-about-title">
        <h1 className="s-hero s-arrive" id="agi-about-title">
          {`About ${COMPANY_SITE_NAME}`}
        </h1>
        <p className={`s-arrive ${styles['opening']}`} style={order(1)}>
          <strong>{`${COMPANY_SITE_NAME} is an AI workspace made by ${LEGAL_ENTITY}, ${LEGAL_ENTITY_DESCRIPTOR}.`}</strong>{' '}
          It is founder-led, independent and privately held. It lets you choose which company’s
          model does your work, because being tied to one of them is a bad position to be in.
        </p>
      </section>

      <section
        id="name"
        className={`s-wrap ${styles['name']}`}
        aria-labelledby="agi-about-name-title"
      >
        <h2 className="s-h3" id="agi-about-name-title">
          What the name means
        </h2>
        <p className={styles['names']}>
          The apps carry the short name: <Link href="/web">{PRODUCT_NAMES.chat}</Link> on the web,{' '}
          <Link href="/cli">{PRODUCT_NAMES.cli}</Link> in the terminal,{' '}
          <Link href="/vscode-extension">{PRODUCT_NAMES.code}</Link> for VS Code and{' '}
          <Link href="/chrome-extension">{PRODUCT_NAMES.extension}</Link> for Chrome.
        </p>
        <p className={`s-lead ${styles['meaning']}`}>
          {COMPANY_SITE_NAME} is a product name. The product runs models made by other companies,
          such as OpenAI, Anthropic and Google, and does not claim to be artificial general
          intelligence. It is made by {LEGAL_ENTITY} and has no connection with AGI, Inc., Future
          AGI or Agentic Workforce, which are different companies.
        </p>
      </section>

      <section id="mission" className="s-coal" aria-labelledby="agi-about-mission-title">
        <div className={`s-wrap ${styles['mission']}`}>
          <div className={styles['missionHead']}>
            <h2 className="s-h3" id="agi-about-mission-title">
              Model choice and data controls.
            </h2>
            <p>
              An AI application suite across {SURFACE_COUNT} surfaces, with one difference that
              decides the rest: it is built so that you choose whether a request runs on Local
              models, on your own provider keys, or on Cloud. That choice is part of the
              architecture. These are the rules the product is built around.
            </p>
          </div>
          <Rules rules={PRINCIPLES} />
        </div>
      </section>

      <section
        id="founder"
        className={`s-wrap ${styles['founder']}`}
        aria-labelledby="agi-about-founder-title"
      >
        <Reveal className={styles['quote']}>
          <h2 className="s-hero" id="agi-about-founder-title">
            &ldquo;You should own the choice of model.&rdquo;
          </h2>
          <p className={styles['signed']}>
            <Link href="/founder" className="s-link">
              {FOUNDER_NAME}
            </Link>
            <span>
              {FOUNDER_ROLE}, {LEGAL_ENTITY}
            </span>
          </p>
        </Reveal>
        <p className={`s-lead ${styles['because']}`}>
          AGI is built on a single conviction: the person doing the work should decide where it runs
          and which model answers, not a vendor lock-in. Everything here follows from that, from
          Local Mode that keeps your conversations on your device to BYOK that keeps your keys on
          your machine.
        </p>
        <div id="judge" className={styles['judge']}>
          <h2 className="s-h3" id="agi-about-close-title">
            Judge the bet on its merits.
          </h2>
          <p>
            {`Try chat in the browser. The CLI runs local models and your own keys on your own hardware. ${CLI_AVAILABILITY_NOTE} Either way, you see where every request runs before it leaves your device.`}
          </p>
          <div className="s-actions">
            <Action href={WEB_ENTRY_HREF} arrow>
              Try chat
            </Action>
            <Action href={CLI_CTA.href} kind="line">
              {CLI_CTA.label}
            </Action>
            <Action href="/trust" kind="text">
              See the trust posture
            </Action>
          </div>
        </div>
      </section>

      <section id="progress" className="s-mist" aria-labelledby="agi-about-progress-title">
        <div className={`s-wrap ${styles['progress']}`}>
          <div className={styles['progressHead']}>
            <h2 className="s-h1" id="agi-about-progress-title">
              The latest releases, dated.
            </h2>
            <Link href="/release-notes" className={styles['all']}>
              All release notes
              <Arrow />
            </Link>
          </div>
          <ol className={styles['days']}>
            {PROGRESS.map((release) => (
              <li key={release.date}>
                <time dateTime={release.date}>{release.date}</time>
                <Link href={releasePath(release)}>{release.headline}</Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section
        id="colophon"
        className={`s-wrap ${styles['colophon']}`}
        aria-labelledby="agi-about-colophon-title"
      >
        <h2 className="s-h1" id="agi-about-colophon-title">
          Company and product facts.{' '}
          <span className="s-tone">
            The entity, the licence, and how the product is put together.
          </span>
        </h2>
        <dl className={styles['facts']}>
          {FACTS.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </SitePage>
  );
}
