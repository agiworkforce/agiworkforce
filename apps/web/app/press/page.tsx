import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { OG_IMAGE } from '@/lib/seo/site';
import Image from 'next/image';
import Link from 'next/link';
import { Action } from '@/features/site/components/Action';
import { SitePage } from '@/features/site/components/SitePage';
import { Boilerplate } from '@/features/site/company/Boilerplate';
import { CopyText } from '@/features/site/company/CopyText';
import styles from '@/features/site/company/press.module.css';
import {
  BILLING_PLAN_PRICING,
  CONNECTORS_COMING_SOON_DETAIL,
  PRODUCT_NAMES,
  connectorsReleased,
} from '@agiworkforce/types';
import { PAID_UPGRADE_ACCESS_NOTE } from '@/lib/billing/paid-upgrade-copy';
import { CATALOG_SCOPES } from '@/lib/catalog-scopes';
import {
  AVAILABLE_NOW_LABEL,
  BYOK_SURFACES,
  CATALOG_AS_OF,
  COMING_SOON_LABEL,
  RELEASED_SURFACES,
  SURFACE_NAMES,
  SURFACE_STATUS,
  UNRELEASED_SURFACES,
  surfaceAvailabilitySummary,
} from '../../lib/marketing-constants';
import { SURFACE_IDS, joinSurfaceNames, type SurfaceId } from '../../lib/surface-status';
import {
  FOUNDER_NAME,
  FOUNDER_ROLE,
  CONTACT_EMAIL,
  GOVERNING_LAW,
  LEGAL_ENTITY,
  LEGAL_ENTITY_DESCRIPTOR,
  MANAGED_CLOUD_STATUS,
  PUBLIC_WEB_LAUNCH_DATE,
  REGISTERED_AGENT_ADDRESS,
  contactMailto,
} from '../../lib/legal-constants';

export const metadata = buildMetadata({
  title: 'Press kit and company facts',
  description: `Facts about ${COMPANY_SITE_NAME} for press: what it is, who makes it, which apps are released, short and long descriptions, logo files and what we do not claim.`,
  path: '/press',
});

const NESTED_SEPARATOR = ' · ';

const CONNECTORS_RELEASED = connectorsReleased();
const TOOLS_FACT = CONNECTORS_RELEASED ? 'tools and connectors' : 'tools';
const CONNECTORS_NOTE = CONNECTORS_RELEASED ? '' : ` ${CONNECTORS_COMING_SOON_DETAIL}`;

const SURFACE_PRODUCTS = {
  web: `${PRODUCT_NAMES.chat}, in any browser`,
  desktop: `${PRODUCT_NAMES.desktop} for macOS`,
  cli: `${PRODUCT_NAMES.cli} for macOS, Linux and Windows`,
  mobile: `${PRODUCT_NAMES.mobile} (iOS, Android)`,
  vscode: `${PRODUCT_NAMES.code} for VS Code`,
  chrome: `${PRODUCT_NAMES.extension} for Chrome`,
} as const satisfies Record<SurfaceId, string>;

const ALL_SURFACE_NAMES = joinSurfaceNames(SURFACE_IDS.map((surface) => SURFACE_NAMES[surface]));

function productList(surfaces: readonly SurfaceId[]): string {
  return surfaces.map((surface) => SURFACE_PRODUCTS[surface]).join(NESTED_SEPARATOR);
}

const RELEASED_FACT = { label: AVAILABLE_NOW_LABEL, value: productList(RELEASED_SURFACES) };
const UNRELEASED_FACT = {
  label: COMING_SOON_LABEL,
  value: `${productList(UNRELEASED_SURFACES)}. Each exists in the repository with a release workflow. The download page shows what is published.`,
};

const SURFACE_FACTS: { label: string; value: string }[] = [
  ...(RELEASED_SURFACES.length > 0 ? [RELEASED_FACT] : []),
  ...(UNRELEASED_SURFACES.length > 0 ? [UNRELEASED_FACT] : []),
];

const PRODUCT_FACTS: { label: string; value: string }[] = [
  {
    label: 'What it is',
    value: `An AI assistant and agent platform: chat, code, research, files, projects, artifacts, ${TOOLS_FACT}, memory, and scheduled work.${CONNECTORS_NOTE}`,
  },
  ...SURFACE_FACTS,
  {
    label: 'Where inference runs',
    value: `Three separate routes: Local (models on the user’s own hardware, works offline), BYOK (the user’s own provider key, traffic goes directly to that provider), and Cloud (hosted and metered by AGI). Work does not move between routes without an explicit, labeled action. ${PRODUCT_NAMES.chat} runs on cloud. Local runs in the ${PRODUCT_NAMES.cli}. BYOK runs on ${BYOK_SURFACES.label}. ${BYOK_SURFACES.availability}`,
  },
  {
    label: 'Managed cloud status',
    value: `In ${MANAGED_CLOUD_STATUS}, not general availability. Chat launched publicly on ${PUBLIC_WEB_LAUNCH_DATE}. The ${BILLING_PLAN_PRICING.free.label} plan is open by default: sign in and start, with no waitlist and no invite. ${PAID_UPGRADE_ACCESS_NOTE}`,
  },
  {
    label: 'Model catalog',
    value: `${CATALOG_SCOPES.catalogueEntries.text} across ${CATALOG_SCOPES.providerRecords.text}, as of ${CATALOG_AS_OF}. The catalog is a versioned, dated file in the repository rather than a marketing figure.`,
  },
  {
    label: 'Model access by plan',
    value: `Tiered and enforced in shared code, not uniform: everyday models on ${BILLING_PLAN_PRICING.free.label}, an economy roster from ${BILLING_PLAN_PRICING.basic.label}, further models added on ${BILLING_PLAN_PRICING.premium.label}, and frontier models on ${BILLING_PLAN_PRICING.max.label} and above. A plan cannot reach a model above its tier, so lower plans do not get frontier access.`,
  },
  {
    label: 'Pricing posture',
    value: `AGI charges nothing for Local or BYOK: users pay their provider directly, or nothing at all when running locally. Managed cloud is metered. ${BILLING_PLAN_PRICING.team.label} is priced per seat, with current checkout availability shown on Pricing; ${BILLING_PLAN_PRICING.enterprise.label} is sales-assisted.`,
  },
];

const COMPANY_FACTS: { label: string; value: string }[] = [
  { label: 'Legal entity', value: `${LEGAL_ENTITY}, ${LEGAL_ENTITY_DESCRIPTOR}` },
  { label: 'Registered agent', value: REGISTERED_AGENT_ADDRESS },
  { label: 'Governing law', value: GOVERNING_LAW.replace(/^the /, '') },
  { label: 'Founder', value: `${FOUNDER_NAME}, ${FOUNDER_ROLE}` },
  { label: 'Ownership', value: 'Independent and privately held. No outside funding is announced.' },
  { label: 'Press contact', value: CONTACT_EMAIL },
];

const NOT_CLAIMED: string[] = [
  'No security certifications. SOC 2 and ISO 27001 are not held: no report or certificate exists, no auditor or certification body is engaged, and no audit is in progress. HIPAA workflows are not offered. The trust page carries the dated ledger.',
  'No named customers, logos, or testimonials, and no case studies. We publish those only with written permission, and we have none cleared to publish.',
  'No usage, revenue, headcount, or funding figures.',
  'No published uptime history or incident archive. The status page shows service levels measured over a rolling window, and the SLA page states targets, not guarantees.',
  'No general availability claim for cloud.',
];

const HERO_FACTS = [
  CATALOG_SCOPES.catalogueEntries.text,
  CATALOG_SCOPES.providerRecords.text,
  `Web ${SURFACE_STATUS.web.toLowerCase()}`,
  `CLI ${SURFACE_STATUS.cli.toLowerCase()}`,
  `Desktop ${SURFACE_STATUS.desktop.toLowerCase()}`,
  `As of ${CATALOG_AS_OF}`,
];

const PRESS_MAIL = contactMailto('Press enquiry');
const SOCIAL_CARD_WIDTH = 720;

const MARKS = [
  { file: '/logo-512.png', side: 512, ground: 'white' },
  { file: '/logo-192.png', side: 192, ground: 'black' },
] as const;

function FactRows({
  caption,
  rows,
}: {
  caption: string;
  rows: readonly { label: string; value: string }[];
}) {
  return (
    <dl className={styles['facts']} aria-label={caption}>
      {rows.map((fact) => (
        <div key={fact.label}>
          <dt>{fact.label}</dt>
          <dd>{fact.value}</dd>
          <dd className={styles['take']}>
            <CopyText quiet label={fact.label} text={`${fact.label}: ${fact.value}`} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** What is not claimed is the first sentence; the rest says what is true instead. */
function claimParts(item: string): [string, string] {
  const end = item.indexOf('. ') + 1;
  return end > 0 ? [item.slice(0, end), item.slice(end)] : [item, ''];
}

export default function PressPage() {
  return (
    <SitePage>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby="agi-press-title">
        <div className={styles['words']}>
          <h1 className="s-hero" id="agi-press-title">
            Company facts and press resources.
          </h1>
          <p className="s-lead">
            {`Product facts as of ${CATALOG_AS_OF}, checked against the product source. Where we have nothing to show (customers, certifications, usage numbers), this page says so.`}
          </p>
          <div className="s-actions">
            <a href={PRESS_MAIL} className="s-btn">
              Email the press contact
            </a>
            <Action href="/trust" kind="text">
              See the trust posture
            </Action>
          </div>
        </div>
        <section
          id="boilerplate"
          className={styles['boilerplate']}
          aria-labelledby="agi-press-boiler-title"
        >
          <h2 className="s-h3" id="agi-press-boiler-title">
            Boilerplate in two lengths.
          </h2>
          <Boilerplate
            lengths={[
              {
                name: 'Short',
                text: (
                  <>
                    AGI is an AI assistant designed to work across the web, desktop, and terminal,
                    and to let you choose whether each request runs on your own hardware, on your
                    own provider key, or on AGI&rsquo;s hosted service. {PRODUCT_NAMES.chat} runs on
                    the hosted service. The {PRODUCT_NAMES.cli} runs models on your own hardware,
                    and your own provider key works on {BYOK_SURFACES.label}.{' '}
                    {surfaceAvailabilitySummary()}
                  </>
                ),
              },
              {
                name: 'Long',
                text: (
                  <>
                    AGI is an AI assistant and agent platform built by {LEGAL_ENTITY},{' '}
                    {LEGAL_ENTITY_DESCRIPTOR}. It spans {SURFACE_IDS.length} surfaces (
                    {ALL_SURFACE_NAMES}). {surfaceAvailabilitySummary()} Its distinguishing design
                    choice is that the user selects where inference happens: locally on their own
                    hardware, through their own provider API key, or on AGI&rsquo;s cloud. Those
                    three routes are separate trust boundaries, and work does not move between them
                    without an explicit, labeled action. {PRODUCT_NAMES.chat} runs on cloud. The
                    local route runs in the {PRODUCT_NAMES.cli}, and the provider-key route runs on{' '}
                    {BYOK_SURFACES.label}.
                  </>
                ),
              },
            ]}
          />
          <p className={styles['note']}>
            Both are written to be accurate on their own, out of context. Please use them as-is
            rather than paraphrasing the status of a surface.
          </p>
        </section>
        <ul className={`s-chips ${styles['state']}`} aria-label="Product state">
          {HERO_FACTS.map((fact) => (
            <li key={fact} className="s-chip">
              {fact}
            </li>
          ))}
        </ul>
      </section>

      <section
        id="assets"
        className={`s-wrap ${styles['assets']}`}
        aria-labelledby="agi-press-assets-title"
      >
        <div className={styles['assetsHead']}>
          <h2 className="s-h1" id="agi-press-assets-title">
            Logo files.
          </h2>
          <p>
            The AGI mark, served directly from this site. Please use it unmodified: do not recolor,
            rotate, add effects, or place it on a busy background. The name is written
            &ldquo;AGI&rdquo;, and the company is {LEGAL_ENTITY}.
          </p>
        </div>
        <ul className={styles['plates']}>
          {MARKS.map((mark) => (
            <li key={mark.file} data-ground={mark.ground}>
              <Image src={mark.file} alt="" width={mark.side} height={mark.side} unoptimized />
              <a href={mark.file} download>
                AGI mark: PNG, {mark.side}&times;{mark.side}
              </a>
            </li>
          ))}
          <li data-ground="card">
            <Image
              src={OG_IMAGE.url}
              alt=""
              width={SOCIAL_CARD_WIDTH}
              height={(SOCIAL_CARD_WIDTH * OG_IMAGE.height) / OG_IMAGE.width}
              unoptimized
            />
            <a href={OG_IMAGE.url} download="agi-social-card.png">
              Social card: PNG
            </a>
          </li>
        </ul>
      </section>

      <div className={`s-wrap ${styles['record']}`}>
        <section id="product" aria-labelledby="agi-press-product-title">
          <div className={styles['recordHead']}>
            <h2 className="s-h2" id="agi-press-product-title">
              Product facts.
            </h2>
            <p>
              {`“${AVAILABLE_NOW_LABEL}” means the surface is released. “${COMING_SOON_LABEL}” means the code exists and the surface is not released. Please do not describe those as products readers can get.`}
            </p>
          </div>
          <FactRows caption="Product facts" rows={PRODUCT_FACTS} />
          <p className={styles['note']}>
            Pricing figures change and are deliberately not restated here. See{' '}
            <Link href="/pricing" className="s-link">
              the pricing page
            </Link>{' '}
            for current numbers.
          </p>
        </section>
        <section id="company" aria-labelledby="agi-press-company-title">
          <div className={styles['recordHead']}>
            <h2 className="s-h2" id="agi-press-company-title">
              Who builds it.
            </h2>
          </div>
          <FactRows caption="Company facts" rows={COMPANY_FACTS} />
        </section>
      </div>

      <section id="not-claimed" className="s-coal" aria-labelledby="agi-press-notclaimed-title">
        <div className={`s-wrap ${styles['not']}`}>
          <h2 className="s-h1" id="agi-press-notclaimed-title">
            What we do not claim.{' '}
            <span className="s-tone">
              If you are checking a claim made about AGI somewhere else, and it appears on this
              list, it did not come from us.
            </span>
          </h2>
          <ul aria-label="Not claimed">
            {NOT_CLAIMED.map((item) => {
              const [claim, truth] = claimParts(item);
              return (
                <li key={item}>
                  <strong>{claim}</strong>
                  {truth}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section
        id="contact"
        className={`s-wrap ${styles['contact']}`}
        aria-labelledby="agi-press-contact-title"
      >
        <h2 className="s-h1" id="agi-press-contact-title">
          Interviews, demos, and fact-checks.
        </h2>
        <div>
          <p className="s-lead">
            Email {CONTACT_EMAIL} with your outlet, deadline, and angle. If you are checking a
            specific number before you publish, say so in the subject line and we will confirm or
            correct it.
          </p>
          <div className="s-actions">
            <a href={PRESS_MAIL} className="s-btn" data-kind="dark">
              Email the press contact
            </a>
            <Action href="/about" kind="line">
              Read about AGI
            </Action>
            <Action href="/trust" kind="text">
              See the trust posture
            </Action>
          </div>
        </div>
      </section>
    </SitePage>
  );
}
