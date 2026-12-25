'use client';

import { Action } from '@/features/site/components/Action';
import { useCurrentUser } from '@/lib/identity/client';

const SETTINGS_HREF = '/apps';
const SIGNUP_HREF = '/signup?redirectTo=%2Fapps';
const SIGNED_IN_LABEL = 'Open plugin settings';
const SIGNED_OUT_LABEL = 'Sign up to install';
const CATALOGUE_LABEL = 'How skills work';
const CATALOGUE_HREF = '/skills';

export function PluginsCta() {
  const { isLoaded, isSignedIn } = useCurrentUser();
  const signedIn = isLoaded && isSignedIn;

  return (
    <div className="s-actions">
      <Action href={signedIn ? SETTINGS_HREF : SIGNUP_HREF}>
        {signedIn ? SIGNED_IN_LABEL : SIGNED_OUT_LABEL}
      </Action>
      <Action href={CATALOGUE_HREF} kind="line">
        {CATALOGUE_LABEL}
      </Action>
    </div>
  );
}
