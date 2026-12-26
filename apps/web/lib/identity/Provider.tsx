'use client';

import { ClerkProvider } from '@clerk/nextjs';

const clerkLocalization = {
  signIn: {
    start: {
      title: 'Sign in to AGI',
      titleCombined: 'Sign in or create an AGI account',
      subtitle: 'Welcome back. Continue to your AGI workspace.',
      subtitleCombined: 'Use your AGI account to continue.',
    },
  },
  signUp: {
    start: {
      title: 'Create your AGI account',
      titleCombined: 'Create or sign in to AGI',
      subtitle:
        'Start with the Managed Cloud trial on the web, then move serious work to a local model or your own key.',
      subtitleCombined: 'Use your AGI account to continue.',
    },
  },
};

// Without this the SDK answers a request made offline as if it had worked, and the
// sign-in form then says a code was sent.
const REPORT_OFFLINE_REQUESTS = { rethrowOfflineNetworkErrors: true };

/**
 * `nonce` is the page's script nonce. The provider renders the tag that loads the identity
 * scripts into the server HTML, so under `'strict-dynamic'` that tag is trusted only when it carries
 * the nonce the policy names (WEB-CSP-SCRIPT-GADGET-HOSTS-01).
 */
export default function BrowserIdentityProvider({
  children,
  nonce,
}: {
  children: React.ReactNode;
  nonce?: string;
}) {
  return (
    <ClerkProvider
      localization={clerkLocalization}
      telemetry={{ disabled: true }}
      experimental={REPORT_OFFLINE_REQUESTS}
      {...(nonce ? { nonce } : {})}
    >
      {children}
    </ClerkProvider>
  );
}
