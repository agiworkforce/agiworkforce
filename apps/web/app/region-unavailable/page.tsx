import { buildMetadata } from '@/lib/seo/metadata';
import { Action } from '@/features/site/components/Action';
import { EntryPage } from '@/features/site/entry/EntryPage';
import styles from '@/features/site/entry/statement.module.css';
import {
  CANONICAL_POLICY_ROUTES,
  CONTACT_EMAIL,
  CONTACT_SUBJECTS,
  LEGAL_ENTITY,
  contactMailto,
} from '@/lib/legal-constants';

export const metadata = buildMetadata({
  title: 'Not available in your region',
  description:
    'The page a visitor sees when AGI refuses access from their region. It says what that means and where availability is published.',
  path: '/region-unavailable',
  robots: { index: false, follow: false },
});

export default function RegionUnavailablePage() {
  return (
    <EntryPage>
      <div className={styles['ruled']}>
        <h1 className="s-hero">Not available in your region.</h1>
        <p className="s-lead">
          You see this page when {LEGAL_ENTITY} refuses access to AGI from the region a request
          comes from. If you opened this address yourself, nothing has been refused.
        </p>
        <div className={styles['columns']}>
          <p>
            A refusal by region is a decision about where we offer the service, not an outage. If
            you reached this page while travelling, the service should work again from a place where
            it is offered.
          </p>
          <p>
            Where that is, and where it is not, is published on the supported countries page. A
            refusal here does not change your data or your rights over it.
          </p>
        </div>
        <div className="s-actions">
          <Action href={CANONICAL_POLICY_ROUTES.supportedCountries}>Supported countries</Action>
          <a
            className="s-btn"
            data-kind="line"
            href={contactMailto(CONTACT_SUBJECTS.countryAvailability)}
          >
            Email {CONTACT_EMAIL}
          </a>
        </div>
      </div>
    </EntryPage>
  );
}
