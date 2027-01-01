/**
 * The pages people open to ask for help, each served to a signed-out visitor.
 * The floating launcher shows only here: an allowlist, so a new route never gains
 * one by default. Selling and policy pages (pricing, refunds, service levels) link
 * to /support instead (founder, 2026-12-24). Signed-in product pages open the same
 * messenger from the account menu's Get help, as Claude and ChatGPT keep their
 * launchers on the help centre. The documentation is left out too: its articles
 * have no gutter for the launcher, so it would lie over their text
 * (e2e/support-messenger-placement.spec.ts measures it), and so are /status, where
 * it could cover a failing check, and /contact, where it lay over the fields of the
 * form; that page opens the messenger from its text.
 */
export const SUPPORT_WIDGET_ROUTE_PREFIXES: readonly string[] = ['/help', '/support'];

export function isSupportWidgetVisible(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return SUPPORT_WIDGET_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
