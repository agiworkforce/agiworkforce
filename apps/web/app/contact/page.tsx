import Link from 'next/link';
import { SUPPORT_ROWS } from '@/features/marketing/components/pages/company/support-content';
import { Action } from '@/features/site/components/Action';
import { ContactField } from '@/features/site/components/ContactField';
import { SitePage } from '@/features/site/components/SitePage';
import { ContactDraft } from '@/features/site/company/ContactDraft';
import { MessageSupportLink } from '@/features/support/components/MessageSupportLink';
import styles from '@/features/site/company/contact.module.css';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';

export default function ContactPage() {
  return (
    <SitePage contact={false}>
      <section className={`s-wrap ${styles['desk']}`} aria-labelledby="agi-contact-title">
        <div className={styles['words']}>
          <h1 className="s-hero" id="agi-contact-title">
            Contact us
          </h1>
          <p className="s-lead">
            <MessageSupportLink className="s-link">Message support</MessageSupportLink> for an
            answer right away, with or without an account. With an account, your conversations stay
            in{' '}
            <Link href="/settings/help" className="s-link">
              Settings, Help
            </Link>
            . The form on this page opens an email in your own mail app, and a person reads
            everything sent to {CONTACT_EMAIL}. We do not run a forum, a Discord or a Slack
            community.
          </p>
          <div className="s-actions">
            <a href={contactMailto()} className="s-btn" data-kind="line">
              Email {CONTACT_EMAIL}
            </a>
            <Action href="/contact-sales" kind="text">
              Contact sales
            </Action>
          </div>
        </div>
        <section
          id="composer"
          className={styles['composer']}
          aria-labelledby="agi-contact-composer-title"
        >
          <ContactDraft titleId="agi-contact-composer-title" />
        </section>
        <div className={styles['leave']}>
          <h2 className="s-h3">
            Nothing to ask yet?{' '}
            <span className="s-tone">Leave your email and a person will write to you.</span>
          </h2>
          <ContactField action="Leave my email" />
        </div>
      </section>

      <section
        id="response"
        className={`s-wrap ${styles['response']}`}
        aria-labelledby="agi-contact-response-title"
      >
        <h2 className="s-h1" id="agi-contact-response-title">
          When a person answers. <span className="s-tone">It depends on your plan.</span>
        </h2>
        <dl aria-label="Response commitments by plan">
          {SUPPORT_ROWS.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </SitePage>
  );
}
