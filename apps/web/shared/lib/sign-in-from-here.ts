import { buildLoginUrl } from '@/features/auth/authRoutes';

/** The sign-in page, for a visitor who comes back afterwards to the page that is open now. */
export function signInFromHereUrl(): string {
  return buildLoginUrl({
    redirectTo: `${window.location.pathname}${window.location.search}`,
    requestedRedirect: true,
    desktopSurface: false,
    authRetry: false,
  });
}
