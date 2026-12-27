import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono, JetBrains_Mono, Mona_Sans, Newsreader } from 'next/font/google';
import localFont from 'next/font/local';
import { headers } from 'next/headers';
import { THEME_INIT_SCRIPT } from '@/shared/components/seo/theme-init-script';
import {
  BROWSER_SUPPORT_SCRIPT,
  JAVASCRIPT_REQUIRED_NOTICE,
  UNSUPPORTED_BROWSER_NOTICE,
  UNSUPPORTED_BROWSER_NOTICE_ID,
} from '@/lib/browser-support';
import './globals.css';
import '@/features/site/styles/tokens.css';
import '@/features/site/styles/base.css';
import '@/features/site/styles/surfaces.css';
import '@/features/site/styles/motion.css';
import Providers from './Providers';
import { AnalyticsConsentGate } from '@shared/components/AnalyticsConsentGate';
import { CookieConsent } from '@shared/components/CookieConsent';
import { SupportWidgetEntry } from '@/features/support/components/SupportWidgetEntry';
import { SkipLinks } from '@shared/components/accessibility/SkipLinks';
import { JsonLd } from '@shared/components/seo/JsonLd';
import { OrphanedHeadMetadata } from '@shared/components/seo/OrphanedHeadMetadata';
import { BrowserIdentityBoundary } from './BrowserIdentityBoundary';
import { EmbeddedPageProvider } from '@shared/components/layout/EmbeddedPage';
import { OG_IMAGE, SITE_DISPLAY_NAME, SITE_LEGAL_NAME, SITE_URL } from '@/lib/seo/site';
import { pageGraph } from '@/lib/seo/structured-data';

/* Only this face is loaded ahead: the pages of the site draw it first. The others come when a page
   draws a word in them, and a signed-in page draws `monaApp`. */
const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
  preload: false,
});

const monaSans = Mona_Sans({
  variable: '--font-mona',
  subsets: ['latin'],
  axes: ['wdth'],
  display: 'swap',
});

/* The signed-in app reads the same file as AGI Code, so a letter has one shape in both. */
const monaApp = localFont({
  src: '../../../packages/ui/design-tokens/assets/mona-sans/MonaSans.woff2',
  variable: '--font-mona-app',
  weight: '200 900',
  display: 'swap',
  preload: false,
});

const monaMono = localFont({
  src: '../../../packages/ui/design-tokens/assets/mona-sans/MonaSansMono.woff2',
  variable: '--font-mona-mono',
  weight: '200 900',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
  preload: false,
});

const newsreader = Newsreader({
  subsets: ['latin'],
  weight: ['300', '400', '500', '700', '800'],
  style: ['normal', 'italic'],
  variable: '--font-newsreader',
  display: 'swap',
  preload: false,
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains',
  display: 'swap',
  preload: false,
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

const DEFAULT_TITLE = `${SITE_DISPLAY_NAME}: one AI workspace for models from many makers`;
const DEFAULT_DESCRIPTION = `${SITE_DISPLAY_NAME} is an AI workspace for chat, research, files, projects and code, with models from OpenAI, Anthropic, Google and more.`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: `%s | ${SITE_DISPLAY_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  authors: [{ name: SITE_LEGAL_NAME }],
  creator: SITE_LEGAL_NAME,
  publisher: SITE_LEGAL_NAME,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: SITE_DISPLAY_NAME,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [
      {
        url: OG_IMAGE.url,
        width: OG_IMAGE.width,
        height: OG_IMAGE.height,
        alt: OG_IMAGE.alt,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [OG_IMAGE.url],
  },
  robots: {
    index: true,
    follow: true,
    'max-image-preview': 'large',
    'max-snippet': -1,
    'max-video-preview': -1,
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const headersList = await headers();
  const nonce = headersList.get('x-nonce') ?? '';

  const gaTrackingId = process.env['NEXT_PUBLIC_GA_TRACKING_ID'];

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${monaSans.variable} ${monaApp.variable} ${monaMono.variable} ${geistSans.variable} ${geistMono.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}
    >
      <body className="antialiased">
        {/*
         * No literal <head>: the App Router owns it, and one here streams into
         * <body> and breaks hydration. The theme script stays the first, inline,
         * blocking child of <body> so the first paint uses the right theme.
         */}
        {/* THEME_INIT_SCRIPT is a build-time constant with no interpolation and no
            request-derived input, and a <script> body cannot be text-rendered.
            llm-guardrail-allow: constant script body, nonce-gated by the CSP. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <div
          id={UNSUPPORTED_BROWSER_NOTICE_ID}
          hidden
          suppressHydrationWarning
          className="border-b border-border bg-background px-4 py-3 text-center text-sm text-foreground"
        >
          {UNSUPPORTED_BROWSER_NOTICE}
        </div>
        {/* llm-guardrail-allow: constant script body, nonce-gated by the CSP. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: BROWSER_SUPPORT_SCRIPT }} />
        <noscript>
          <p className="border-b border-border bg-background px-4 py-3 text-center text-sm text-foreground">
            {JAVASCRIPT_REQUIRED_NOTICE}
          </p>
        </noscript>
        {/* One graph per address: the company and the site everywhere, the product
            and the breadcrumb where the address calls for them. */}
        <JsonLd data={pageGraph(headersList.get('x-agi-pathname') ?? '/')} />
        <OrphanedHeadMetadata />
        {/*
         * DPDP consent gating: Clerk's own product telemetry is switched off.
         *
         * The cookie banner gates GA4 and nothing else, because GA4 was the
         * only tracker anyone had counted. Clerk's SDK ships an opt-OUT
         * telemetry collector that posts to clerk-telemetry.com on mount, for
         * every visitor, before any consent interaction, and unlike GA4 there
         * is no switch for a visitor to reach. Rather than add a third consent
         * category for a ping the product gets no value from, it is disabled
         * outright: `TelemetryCollector` treats `disabled: true` as final
         * (@clerk/shared telemetry collector, `#shouldRecord`).
         *
         * If this ever needs to come back, it needs a consent category and a
         * row on /cookies in the same change, not a silent re-enable.
         */}
        <BrowserIdentityBoundary>
          <EmbeddedPageProvider>
            <SkipLinks />
            {/*
             * No landmark here. Each route owns its `main`: the marketing pages
             * render `<main id="main-content">`, `WebAppShell` and the chat
             * column carry `role="main"` with the same id. A wrapper landmark
             * at this level sat around the sidebar navigation and doubled
             * every page that already had one.
             */}
            <Providers nonce={nonce}>{children}</Providers>
            {/*
             * The banner is the only thing that can turn analytics on, and
             * `AnalyticsConsentGate` is the only thing that may mount GA4, as the
             * /cookies policy promises ("Analytics is opt-in"). It is mounted
             * even without a GA4 id, because it also applies a withdrawal to
             * PostHog's browser storage on every page. The single switch
             * for that position is `ANALYTICS_REQUIRES_CONSENT` in
             * shared/lib/cookie-consent.ts.
             */}
            <CookieConsent />
            <SupportWidgetEntry nonce={nonce} />
            <AnalyticsConsentGate trackingId={gaTrackingId} nonce={nonce} />
          </EmbeddedPageProvider>
        </BrowserIdentityBoundary>
      </body>
    </html>
  );
}
