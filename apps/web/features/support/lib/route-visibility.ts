/**
 * Public pages where a visitor comes to solve a problem, each served to a
 * signed-out visitor. The floating launcher shows only here: an allowlist, so a
 * new route never gains one by default. Signed-in product pages (chat, the
 * settings and billing modal) have a composer or a dialog in that corner, so
 * they open the same messenger from the account menu's Get help instead, as
 * Claude and ChatGPT keep their launchers on the help centre. The documentation
 * is left out too: its articles have no gutter for the launcher, so it would lie
 * over their text (e2e/support-messenger-placement.spec.ts measures it), and so
 * is /status, where it could cover a failing check.
 */
export const SUPPORT_WIDGET_ROUTE_PREFIXES: readonly string[] = [
  '/help',
  '/support',
  '/pricing',
  '/refund-policy',
  '/contact',
  '/sla',
];

export function isSupportWidgetVisible(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return SUPPORT_WIDGET_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
