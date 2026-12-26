'use client';

import type { FeedbackClient, FeedbackSource } from '@agiworkforce/cloud-contracts';
import { getHostBridge } from '@agiworkforce/local-runtime-contract';

const UNKNOWN_VERSION = 'unknown';

export interface ReportingClient {
  source: Extract<FeedbackSource, 'web' | 'desktop'>;
  platform: string;
  version: string;
  userAgent: string;
  client: FeedbackClient;
}

export function webAppVersion(): string {
  return process.env['NEXT_PUBLIC_APP_VERSION']?.trim() || UNKNOWN_VERSION;
}

const WORDS_ONLY = /^[a-z]+(?:-[a-z]+)*$/;

/**
 * The part of the product at `pathname`, as `chat` or `settings.billing`. A segment that could be
 * an id or a share token is left out.
 */
export function componentAt(pathname: string): string | undefined {
  const [area, part] = pathname.split('/').filter(Boolean);
  if (!area || !WORDS_ONLY.test(area)) return undefined;
  return (part && WORDS_ONLY.test(part) ? `${area}.${part}` : area).slice(0, 80);
}

/**
 * What sends the report. Public pages collect feedback too, so what only the desktop app needs is
 * loaded only there. The desktop app shows this same page, so there it is the shell that says
 * its version and the machine it is on, and the page's own build goes beside it.
 */
export async function describeReportingClient(): Promise<ReportingClient> {
  const userAgent = navigator.userAgent;
  const component = componentAt(window.location.pathname);
  const build = webAppVersion();
  const builtAs = build === UNKNOWN_VERSION ? undefined : build;
  const host = getHostBridge();
  if (!host) {
    return {
      source: 'web',
      platform: 'web',
      version: build,
      userAgent,
      client: {
        ...(builtAs ? { appVersion: builtAs } : {}),
        ...(component ? { component } : {}),
      },
    };
  }
  const { describeDesktopClient } = await import('./desktop-client');
  const desktop = await describeDesktopClient(host);
  return {
    source: 'desktop',
    platform: desktop.os ?? host.platform,
    version: desktop.appVersion ?? UNKNOWN_VERSION,
    userAgent,
    client: {
      ...desktop,
      ...(builtAs ? { appBuild: builtAs } : {}),
      ...(component ? { component } : {}),
    },
  };
}
