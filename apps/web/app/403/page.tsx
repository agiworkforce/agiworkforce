import { buildMetadata } from '@/lib/seo/metadata';
import { cookies } from 'next/headers';
import { Lock } from 'lucide-react';
import { Action } from '@/features/site/components/Action';
import { EntryPage } from '@/features/site/entry/EntryPage';
import styles from '@/features/site/entry/statement.module.css';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import { hasBrowserSessionCookie } from '@/lib/session-cookie';

export const metadata = buildMetadata({
  title: 'Access denied',
  description: 'You are signed in, but this account does not have access to this page.',
  path: '/403',
  robots: { index: false, follow: false },
});

export default async function ForbiddenPage() {
  const cookieStore = await cookies();
  const signedIn = hasBrowserSessionCookie(cookieStore.getAll());

  return (
    <EntryPage>
      <section className={styles['shut']} aria-labelledby="forbidden-title">
        <div className={styles['shutBar']}>
          <span className={styles['lights']} aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className={styles['address']}>
            <Lock aria-hidden="true" strokeWidth={2} />
            403
          </span>
        </div>
        <div className={styles['shutBody']}>
          <div className={styles['side']}>
            <h1 className="s-h1" id="forbidden-title">
              You don&rsquo;t have access to this.
            </h1>
            <p className="s-lead">
              {signedIn
                ? 'You are signed in, but this account is not permitted to open this page. Signing in again with this account will not change that.'
                : 'You are not signed in. Sign in to see whether your account has access to this page.'}
            </p>
            <Action href={signedIn ? '/chat' : '/login'}>
              {signedIn ? 'Back to your workspace' : 'Sign in'}
            </Action>
          </div>
          <div className={styles['reasons']}>
            <p>This can mean the page</p>
            <ul role="list">
              <li>belongs to a workspace you are not a member of,</li>
              <li>needs a role this account does not hold, or</li>
              <li>is limited to a plan this account is not on.</li>
            </ul>
            <p>
              A teammate can grant access from their workspace team settings; write to{' '}
              <a className="s-link" href={contactMailto('Access request')}>
                {CONTACT_EMAIL}
              </a>{' '}
              with the address you tried to open if none of that fits.
            </p>
          </div>
        </div>
      </section>
    </EntryPage>
  );
}
