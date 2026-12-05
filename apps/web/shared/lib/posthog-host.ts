// The one PostHog origin the app may reach: US Cloud ingestion (decision E36).
// The client refuses any other configured host and proxy.ts allows only this
// one in connect-src, so the published "United States" rows hold in code.
export const POSTHOG_US_INGEST_ORIGIN = 'https://us.i.posthog.com';
