import { translateUi } from '@agiworkforce/ui';
import { AUTH_LOGIN_PATH } from '@/features/auth/authRoutes';
import { httpStatusMessage } from '@/lib/user-error-message';

/** The way out beside an error that says the session ended. */
export function SignInAgain({ error }: { error: string | null | undefined }) {
  const ended = httpStatusMessage(401);
  if (!error || !ended || !error.includes(ended)) return null;
  const here = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  return (
    <a
      href={`${AUTH_LOGIN_PATH}?redirectTo=${encodeURIComponent(here)}`}
      className="whitespace-nowrap font-medium text-[var(--chat-accent-primary-text)] underline underline-offset-2"
    >
      {translateUi('errors', 'http.signInAgain', 'Sign in again')}
    </a>
  );
}
