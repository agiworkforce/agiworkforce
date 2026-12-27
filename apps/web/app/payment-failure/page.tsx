import type { Metadata } from 'next';
import { Action } from '@/features/site/components/Action';
import { EntryPage } from '@/features/site/entry/EntryPage';
import styles from '@/features/site/entry/statement.module.css';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';

export const metadata: Metadata = {
  title: 'Payment issue',
  description: 'Something went wrong with your payment. Here is how to resolve it.',
  robots: { index: false },
};

export default function PaymentFailurePage() {
  return (
    <EntryPage>
      <div className={styles['payment']}>
        <h1 className="s-h1">Payment didn&rsquo;t go through.</h1>
        <div className={styles['cases']}>
          <section aria-labelledby="payment-renewal">
            <h2 id="payment-renewal" className="s-h3">
              If a renewal failed
            </h2>
            <p>
              Your plan&rsquo;s paid features are paused until it is paid. Pay the open invoice or
              update your payment method in Billing, and they come back as soon as the payment
              succeeds.
            </p>
            <Action href="/settings/billing">Open billing</Action>
          </section>
          <section aria-labelledby="payment-new-plan">
            <h2 id="payment-new-plan" className="s-h3">
              If you were starting a new plan
            </h2>
            <p>
              No subscription was created and you weren&rsquo;t charged. The usual causes are a
              decline by the card issuer, a 3D Secure check that closed before you confirmed, or a
              network error reaching your bank; the last two usually clear on a second try.
            </p>
            <Action href="/pricing" kind="line">
              See plans
            </Action>
          </section>
        </div>
        <p className="s-small">
          Still stuck? Email{' '}
          <a className="s-link" href={contactMailto()}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </div>
    </EntryPage>
  );
}
