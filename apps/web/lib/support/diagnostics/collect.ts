import {
  MAX_DIAGNOSTIC_EVENTS,
  type DiagnosticEvent,
  type DiagnosticSurface,
  type SupportDiagnostics,
} from '@agiworkforce/cloud-contracts/support';

/**
 * Client-side collection. Every field is read from the runtime the caller is
 * already in, so this runs on any surface that has a DOM: the web app, the
 * desktop renderer, the Chrome extension and the VS Code webview. A surface
 * without one passes its own values in `overrides`.
 *
 * Nothing here reads storage, cookies or the document body. A bundle carries
 * what the runtime knows about itself, never what the user was working on.
 */

export interface DiagnosticsInput {
  surface: DiagnosticSurface;
  appVersion?: string | null;
  appBuild?: string | null;
  releaseSha?: string | null;
  deployEnv?: string | null;
  conversationId?: string | null;
  recentEvents?: readonly DiagnosticEvent[];
}

/**
 * The notice a web form that attaches a bundle shows beside its switch. The switch starts on, so
 * this is a notice and not consent: it says what is sent and that turning the switch off is how
 * to leave it out. Review diagnostics shows the bundle itself before it is sent.
 */
export const ATTACH_DIAGNOSTICS_NOTICE =
  'Attach diagnostics: your build, platform, language, time zone, window size and the last few errors this browser recorded. On unless you turn it off.';

/** What the bundle's schema allows; a longer user agent would have the whole bundle refused. */
export const DIAGNOSTIC_PLATFORM_MAX_CHARS = 200;

const recentEvents: DiagnosticEvent[] = [];

/**
 * A ring buffer fed by every client failure report. Bounded, so an error loop
 * cannot grow it without limit, and oldest first out, so a bundle carries what
 * happened just before the user gave up.
 */
export function recordDiagnosticEvent(event: DiagnosticEvent): void {
  recentEvents.push(event);
  while (recentEvents.length > MAX_DIAGNOSTIC_EVENTS) recentEvents.shift();
}

function readTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

export function collectDiagnostics(input: DiagnosticsInput): SupportDiagnostics {
  const hasWindow = typeof window !== 'undefined';
  const hasNavigator = typeof navigator !== 'undefined';

  return {
    collectedAt: new Date().toISOString(),
    surface: input.surface,
    appVersion: input.appVersion ?? null,
    ...(input.appBuild ? { appBuild: input.appBuild } : {}),
    releaseSha: input.releaseSha ?? null,
    deployEnv: input.deployEnv ?? null,
    platform: hasNavigator
      ? (navigator.userAgent?.slice(0, DIAGNOSTIC_PLATFORM_MAX_CHARS) ?? null)
      : null,
    locale: hasNavigator ? (navigator.language ?? null) : null,
    timeZone: readTimeZone(),
    viewport: hasWindow ? { width: window.innerWidth, height: window.innerHeight } : null,
    online: hasNavigator && typeof navigator.onLine === 'boolean' ? navigator.onLine : null,
    pagePath: hasWindow ? window.location.pathname : null,
    conversationId: input.conversationId ?? null,
    recentEvents: [...(input.recentEvents ?? recentEvents)].slice(-MAX_DIAGNOSTIC_EVENTS),
  };
}
