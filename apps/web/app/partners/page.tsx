import { Check } from 'lucide-react';
import { buildMetadata } from '@/lib/seo/metadata';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { Action } from '@/features/site/components/Action';
import { Box } from '@/features/site/components/Box';
import { SitePage } from '@/features/site/components/SitePage';
import styles from '@/features/site/company/partners.module.css';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import {
  CLI_AVAILABILITY_NOTE,
  CLI_LOCAL_RUNTIMES,
  SURFACE_STATUS,
} from '@/lib/marketing-constants';
import { PartnerApplicationForm } from './PartnerApplicationForm';
import { partnerKindAnchor } from './partner-kind-anchor';

export const metadata = buildMetadata({
  title: 'Partners',
  description:
    'There is no partner program yet. Build an MCP server or a plugin that works with the product today, or write to us about something else.',
  path: '/partners',
});

const OPEN_NOW = [
  {
    meta: 'Open protocol',
    title: 'Build on MCP',
    body: `The CLI implements the Model Context Protocol, so a tool server you build against the open spec works with it, behind explicit tool-approval prompts. ${CLI_AVAILABILITY_NOTE} Desktop is ${SURFACE_STATUS.desktop.toLowerCase()}. You do not need an agreement with us, or our permission, to build one.`,
  },
  {
    meta: 'Available today',
    title: 'List a plugin in the directory',
    body: 'Upload or create a plugin in AGI, then submit it from its page in the plugin directory. Every submission is scanned and reviewed before it is listed; once it is approved anyone can find and install it, and you ship an update by submitting the next version.',
  },
] as const;

const EXPLORING = [
  {
    meta: 'Looking for',
    title: 'Implementation and delivery partners',
    kind: 'delivery',
    body: 'Consultancies and IT service providers who deploy AGI inside a client engagement, usually on local models or their own provider key, where the client’s data never reaches our infrastructure. We want to learn what the deployment actually requires before we design a program around it.',
  },
  {
    meta: 'Looking for',
    title: 'Local runtime and model ecosystems',
    kind: 'runtime',
    body: `The CLI routes to ${CLI_LOCAL_RUNTIMES.label} as local runtimes. If you build a local runtime or distribute open models and want AGI to work well with yours, that is a conversation we want.`,
  },
] as const;

const NOT_OFFERED = [
  {
    label: 'Reseller pricing',
    value:
      'No reseller or volume pricing program. Nothing of the kind exists yet. For a commercial conversation about a specific deal, talk to sales directly.',
  },
  {
    label: 'OEM / white label',
    value:
      'No OEM or white-label licence, and no embeddable gateway SDK. AGI is proprietary and is not currently licensed for embedding in another product.',
  },
  {
    label: 'Partner directory',
    value:
      'No partner directory, tiers, badges, or certification. If we build one, this page will say so.',
  },
] as const;

const APPLY = { href: '#apply', label: 'Apply to partner' } as const;
const CATALOGUE = { href: '/plugins', label: 'Browse the plugin catalogue' } as const;
const LISTING_STEPS = ['Uploaded', 'Scanned', 'Reviewed', 'Listed'] as const;

export default function PartnersPage() {
  const [protocol, directory] = OPEN_NOW;
  return (
    <SitePage>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby="agi-partners-title">
        <h1 className="s-hero" id="agi-partners-title">
          No partner program yet, <span className="s-tone">and two ways to work with us now.</span>
        </h1>
        <div className={styles['lead']}>
          <p className="s-lead">
            {`There is no partner program yet: no reseller agreement, no tiers, no certification. What exists is the ${PRODUCT_NAMES.cli}, which implements MCP so that a server built on that protocol works with it, and a community directory where a plugin you build can be listed once it is reviewed. ${CLI_AVAILABILITY_NOTE}`}
          </p>
          <div className="s-actions">
            <a href={APPLY.href} className="s-btn">
              {APPLY.label}
            </a>
            <Action href={CATALOGUE.href} kind="line">
              {CATALOGUE.label}
            </Action>
          </div>
        </div>
      </section>

      <section
        id="opportunities"
        className={`s-wrap ${styles['doors']}`}
        aria-labelledby="agi-partners-opps-title"
      >
        <div className={styles['doorsHead']}>
          <h2 className="s-h3" id="agi-partners-opps-title">
            Two things you can build now, two we are exploring.
          </h2>
          <p>
            Each of these says plainly whether it is available today or still a conversation, so you
            can tell which is which before you spend time on it.
          </p>
        </div>
        <div className={`s-boxes ${styles['open']}`}>
          <Box name={protocol.title} href="/help/mcp-connections" words={protocol.body} whole>
            <p className={`s-chip ${styles['meta']}`}>{protocol.meta}</p>
            <div className={styles['terminal']}>
              <p>
                <i>$</i> agi mcp add tickets --url https://mcp.example.com
              </p>
              <div>
                <b>Tool Approval</b>
                <p>Allow mcp__tickets__create_issue?</p>
                <p>
                  <em>[ y Yes ]</em> [ n No ] [ s Allow Session ]
                </p>
              </div>
            </div>
          </Box>
          <Box name={directory.title} href={CATALOGUE.href} words={directory.body} whole>
            <p className={`s-chip ${styles['meta']}`}>{directory.meta}</p>
            <ol className={styles['listing']}>
              {LISTING_STEPS.map((step) => (
                <li key={step}>
                  <Check />
                  {step}
                </li>
              ))}
            </ol>
          </Box>
        </div>
        <ul className={styles['talks']}>
          {EXPLORING.map((talk) => (
            <li key={talk.title}>
              <p className="s-chip">{talk.meta}</p>
              <h3 className="s-h3">{talk.title}</h3>
              <p>{talk.body}</p>
              <a href={`#${partnerKindAnchor(talk.kind)}`} className="s-link">
                Tell us about yours<span className="sr-only">: {talk.title}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section id="not-offering" className="s-coal" aria-labelledby="agi-partners-honest-title">
        <div className={`s-wrap ${styles['not']}`}>
          <h2 className="s-h1" id="agi-partners-honest-title">
            What we are not offering.
          </h2>
          <dl>
            {NOT_OFFERED.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section
        id="apply"
        className={`s-wrap ${styles['apply']}`}
        aria-labelledby="agi-partners-close-title"
      >
        <div className={styles['applyWords']}>
          <h2 className="s-h1" id="agi-partners-close-title">
            Tell us what you are trying to build.
          </h2>
          <p>
            {`Concrete proposals get an answer; we would rather say no clearly than leave you waiting on a program that does not exist. You can also email ${CONTACT_EMAIL}.`}
          </p>
          <div className="s-actions">
            <a href={contactMailto('Partnership enquiry')} className="s-btn" data-kind="line">
              Email partnerships
            </a>
            <Action href="/contact-sales" kind="text">
              Contact sales
            </Action>
          </div>
        </div>
        <PartnerApplicationForm />
      </section>
    </SitePage>
  );
}
