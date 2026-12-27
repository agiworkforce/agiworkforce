import { enterpriseSsoAvailabilityNote, enterpriseSsoListLabel } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { Action } from '@/features/site/components/Action';
import { ContactField } from '@/features/site/components/ContactField';
import { SitePage } from '@/features/site/components/SitePage';
import { Facts } from '@/features/site/organisations/Facts';
import { SalesLetter } from '@/features/site/organisations/SalesLetter';
import styles from '@/features/site/organisations/contact-sales.module.css';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';

const AUDIENCE_ROUTES_CAPTION = 'Where each account type starts';

const AUDIENCE_ROUTES = [
  { label: 'Individuals', value: 'Sign in and start, no contract' },
  {
    label: 'Teams',
    value:
      'Per-seat plan on the pricing page, self-serve; the upgrade waitlist or an access code applies only while upgrades are not open to your account',
  },
  { label: 'Enterprise', value: 'Security review, rollout, and contract terms' },
] as const;

export const metadata = buildMetadata({
  title: 'Contact sales',
  description:
    'Talk to us about a team or enterprise plan: seats, security review, contract terms and which models and data settings your organization needs.',
  path: '/contact-sales',
});

const SURFACES = ['Desktop', 'Mobile', 'Web', 'CLI', 'Extensions'] as const;

const CONTROLS = [
  'Directory provisioning',
  enterpriseSsoListLabel(),
  'Audit export',
  'Retention and legal holds',
  'No cloud compute',
] as const;

export default function ContactSalesPage() {
  return (
    <SitePage contact={false}>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby="agi-contact-sales-title">
        <div className={styles['words']}>
          <h1 className="s-hero" id="agi-contact-sales-title">
            Talk to sales.
          </h1>
          <p className="s-lead">
            Email{' '}
            <a className="s-link" href={contactMailto()}>
              {CONTACT_EMAIL}
            </a>{' '}
            with what you&rsquo;re trying to do, how big your team is, and what your security review
            needs.
          </p>
          <div className={styles['field']}>
            <h2 className="s-h3">Or leave your email and a person will write back</h2>
            <ContactField action="Contact sales" />
          </div>
          <div className="s-actions">
            <a className="s-btn" data-kind="line" href={contactMailto()}>
              Email {CONTACT_EMAIL}
            </a>
            <Action href="/enterprise" kind="text">
              See what Enterprise includes
            </Action>
          </div>
        </div>
        <div className={styles['routes']}>
          <h2 className="s-h3">{AUDIENCE_ROUTES_CAPTION}</h2>
          <Facts caption={AUDIENCE_ROUTES_CAPTION} rows={AUDIENCE_ROUTES} dense />
        </div>
      </section>

      <section
        id="what-to-include"
        className={`s-wrap ${styles['include']}`}
        aria-labelledby="agi-contact-sales-include-title"
      >
        <h2 className="s-h1" id="agi-contact-sales-include-title">
          Tell us this up front. <span className="s-tone">It writes the email for you.</span>
        </h2>
        <SalesLetter
          surfaces={SURFACES}
          controls={CONTROLS}
          parts={[
            {
              title: 'Team size and surfaces',
            },
            {
              title: 'Which controls matter first',
              note: (
                <>
                  SCIM provisioning is implemented and configured by your org owner.{' '}
                  {enterpriseSsoAvailabilityNote()} Audit events are recorded append-only and your
                  owner can read, filter and export them as JSONL; per-organization retention
                  windows and legal holds are shipped, with enforcement off until your owner turns
                  it on; your owner can disallow cloud compute for the whole workspace so every seat
                  runs local or on your own keys. Dedicated capacity is not built: every plan draws
                  on the same managed pool. The <a href="/enterprise">enterprise page</a> states
                  which is which, row by row.
                </>
              ),
            },
            {
              title: 'When you want to be live',
            },
          ]}
        />
      </section>

      <section
        id="reach-us"
        className={`s-wrap ${styles['reach']}`}
        aria-labelledby="agi-contact-sales-reach-title"
      >
        <h2 className="s-h2" id="agi-contact-sales-reach-title">
          Email us for a reply from a person.
        </h2>
        <div className="s-actions">
          <a className="s-btn" data-kind="line" href={contactMailto()}>
            Email {CONTACT_EMAIL}
          </a>
          <Action href="/enterprise" kind="text">
            See what Enterprise includes
          </Action>
        </div>
      </section>
    </SitePage>
  );
}
